// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Mode, Rules, Credits, Cash, IVaultView, IProofAdapter} from "./Protocol.sol";

/// @notice Fixed policy registry and opt-in adjudication. Holds case funds only.
/// A ruling can deny one claim. No ruling can specify an amount or a recipient.
contract ReviewCourt is Credits, EIP712 {
    using Cash for IERC20;
    address private immutable factory;
    mapping(address => Rules) private policies;
    mapping(address => bytes32) public bound;
    uint256 public outstanding;
    struct Case {
        address vault;
        address creator;
        address challenger;
        address appellant;
        uint48 cutoff;
        uint32 allowed;
        uint32 submitted;
        uint16 voted;
        bool rejected;
        bool reversed;
        bool settled;
        bytes32 root;
    }
    mapping(bytes32 => Case) public cases;
    mapping(bytes32 => mapping(uint8 => uint8)) public counts;
    // Advisory metadata, never read by result(), settle() or the allocation path.
    struct Signal { uint48 observed; uint48 revision; uint8 flags; bytes32 root; }
    mapping(address => mapping(uint256 => Signal)) public signals;
    event SignalRecorded(address indexed vault, uint256 indexed entry, uint48 revision, uint8 flags, bytes32 root);
    event Opened(bytes32 indexed key, address indexed vault, uint256 indexed entry, bool bonus, address challenger, uint48 cutoff);
    event Evidence(bytes32 indexed key, address indexed author, uint8 reason, bytes32 commitment, bytes32 root);
    event Ballot(bytes32 indexed key, address indexed reviewer, bool reverseOrReject, uint8 reason, bytes32 rationale);
    event Appealed(bytes32 indexed key, address indexed appellant);
    event Resolved(bytes32 indexed key, bool invalid);
    error BadPolicy();
    error BadCase();
    error BadVote();

    constructor(IERC20 asset) Credits(asset) EIP712("Klipd Review", "1") { factory = msg.sender; }

    function policy(address vault) external view returns (Rules memory) { return policies[vault]; }

    function consentDigest(bytes32 terms) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(keccak256("Service(bytes32 termsHash)"), terms)));
    }

    /// @dev Only the factory may bind a newly created vault. Each service key consents independently.
    function bind(address vault, address sponsor, Mode mode, bytes32 terms, Rules calldata r, bytes[] calldata signatures) external {
        if (msg.sender != factory || bound[vault] != 0 || terms == 0) revert BadPolicy();
        bool reviewed = r.deliveryReasons != 0 || r.bonusReasons != 0;
        if (reviewed) {
            if (mode < Mode.Signed || r.challengeBond == 0 || r.initialFee == 0 || r.appealFee == 0) revert BadPolicy();
        } else if ((r.challengeBond | r.initialFee | r.appealFee) != 0) revert BadPolicy();
        if (mode == Mode.Proof) {
            if (r.adapter.code.length == 0 || r.adapter.codehash != r.codehash) revert BadPolicy();
        } else if (r.adapter != address(0) || r.codehash != 0) revert BadPolicy();
        bytes32 digest = consentDigest(terms);
        uint256 used;
        for (uint256 i; i < 17; ++i) {
            address key = i < 5 ? r.operators[i] : r.panel[i-5];
            if (i < 5 ? (mode != Mode.Signed && mode < Mode.Reels) : !reviewed) {
                if (key != address(0)) revert BadPolicy();
                continue;
            }
            if (key == address(0) || key == sponsor || used >= signatures.length ||
                ECDSA.recoverCalldata(digest, signatures[used++]) != key) revert BadPolicy();
            for (uint256 j; j < i; ++j) {
                if (key == (j < 5 ? r.operators[j] : r.panel[j-5])) revert BadPolicy();
            }
        }
        if (used != signatures.length) revert BadPolicy();
        policies[vault] = r;
        bound[vault] = terms;
    }

    function checkFact(bytes32 fact, bytes calldata proof) external view {
        _check(fact,proof);
    }

    /// @dev The calling vault computed fact with evidence inside its signed observation.
    /// The prefix is canonical ABI (revision, flags, root). A quorum attests the
    /// source revision and analysis. No social credentials or series are required here.
    function checkAnalytics(uint256 id, bytes32 fact, bytes32 evidence, bytes calldata proof,
        Mode mode, uint48 start, uint48 observed) external {
        if (proof.length != 356 || keccak256(proof[:96]) != evidence) revert BadPolicy();
        (uint48 revision, uint8 flags, bytes32 root) = abi.decode(proof[:96],(uint48,uint8,bytes32));
        Signal storage old = signals[msg.sender][id];
        uint48 lower = start + (mode == Mode.Reels ? uint48(32 days) :
            mode == Mode.Shorts ? uint48(34 days) : uint48(37 days));
        // Lifetime counters must refer to the same sample on every correction.
        if (root == 0 || flags > 63 || (flags & 17) == 17 || (flags & 34) == 34 ||
            observed < lower ||
            observed >= (mode == Mode.Shorts ? start + 39 days : lower + 1 days) ||
            revision < observed || revision > block.timestamp || revision <= old.revision ||
            (old.observed != 0 && (observed < old.observed || (mode != Mode.Shorts && observed != old.observed)))) {
            revert BadPolicy();
        }
        _check(fact,proof[96:]);
        signals[msg.sender][id] = Signal(observed,revision,flags,root);
        emit SignalRecorded(msg.sender,id,revision,flags,root);
    }

    function _check(bytes32 fact, bytes calldata proof) private view {
        Rules storage r = policies[msg.sender];
        if (r.adapter != address(0)) {
            address target = r.adapter;
            if (proof.length > 65536 || target.codehash != r.codehash) revert BadPolicy();
            bytes memory data = abi.encodeCall(IProofAdapter.verify, (fact, proof));
            bool ok;
            // Do not allocate arbitrary returndata from a sponsor-selected adapter.
            assembly ("memory-safe") {
                ok := staticcall(1500000, target, add(data, 32), mload(data), 0, 32)
                ok := and(ok, and(eq(returndatasize(), 32), eq(mload(0), 1)))
            }
            if (!ok) revert BadPolicy();
        } else {
            if (proof.length != 260) revert BadPolicy();
            address last;
            for (uint256 i; i < 4; ++i) {
                address signer = ECDSA.recoverCalldata(fact, proof[65*i:65*i+65]);
                if (signer <= last) revert BadPolicy();
                last = signer;
                bool found;
                for (uint256 j; j < 5; ++j) if (r.operators[j] == signer) found = true;
                if (!found) revert BadPolicy();
            }
        }
    }

    function keyOf(address vault, uint256 id, bool bonus) public pure returns (bytes32) {
        return keccak256(abi.encode(vault, id, bonus));
    }

    function open(address vault, uint256 id, bool bonus, uint8 reason, bytes32 evidence) external nonReentrant {
        Rules storage r = policies[vault];
        bytes32 key = keyOf(vault,id,bonus);
        Case storage c = cases[key];
        uint32 allowed = bonus ? r.bonusReasons : r.deliveryReasons;
        if (allowed == 0 || c.cutoff != 0) revert BadCase();
        (uint48 start, address creator) = IVaultView(vault).window(id, bonus);
        if (block.timestamp < start || block.timestamp >= start + 3 days) revert BadCase();
        c.cutoff = start + 3 days;
        c.vault = vault;
        c.creator = creator;
        c.challenger = msg.sender;
        c.allowed = allowed;
        uint256 funding = uint256(r.challengeBond) + r.initialFee;
        outstanding += funding;
        usdc.move(msg.sender, address(this), funding);
        emit Opened(key, vault, id, bonus, msg.sender, c.cutoff);
        _record(c, key, reason, evidence);
    }

    function _record(Case storage c, bytes32 key, uint8 reason, bytes32 evidence) private {
        if (evidence == 0 || (c.allowed & (uint32(1) << reason)) == 0) revert BadCase();
        c.submitted |= uint32(1) << reason;
        c.root = keccak256(abi.encode(c.root,msg.sender,reason,evidence));
        emit Evidence(key,msg.sender,reason,evidence,c.root);
    }

    function addEvidence(bytes32 key, uint8 reason, bytes32 evidence) external {
        Case storage c = cases[key];
        if (c.cutoff == 0 || (c.appellant == address(0) ? block.timestamp >= c.cutoff + 1 days :
            block.timestamp < c.cutoff + 3 days || block.timestamp >= c.cutoff + 4 days)) revert BadCase();
        _record(c,key,reason,evidence);
    }

    /// @dev Direct ballots authenticate the reviewer via msg.sender. Positive votes
    /// mean reject in the first panel or reverse in the appeal panel.
    function vote(bytes32 key, uint8 index, bool change, uint8 reason, bytes32 rationale, bytes32 expectedRoot) external {
        Case storage c = cases[key];
        bool appealStage = index >= 5;
        if (index >= 12 || policies[c.vault].panel[index] != msg.sender || rationale == 0 ||
            c.root != expectedRoot || (c.submitted & (uint32(1) << reason)) == 0) revert BadVote();
        uint16 bit = uint16(1) << index;
        if ((c.voted & bit) != 0) revert BadVote();
        if (appealStage) {
            if (c.appellant == address(0) || block.timestamp < c.cutoff + 4 days ||
                block.timestamp >= c.cutoff + 6 days) revert BadVote();
        } else if (block.timestamp < c.cutoff + 1 days || block.timestamp >= c.cutoff + 2 days) revert BadVote();
        c.voted |= bit;
        if (change) {
            uint8 n = ++counts[key][appealStage ? reason + 32 : reason];
            if (appealStage && n >= 5) c.reversed = true;
            else if (!appealStage && n >= 4) c.rejected = true;
        }
        emit Ballot(key, msg.sender, change, reason, rationale);
    }

    function appeal(bytes32 key, uint8 reason, bytes32 evidence) external nonReentrant {
        Case storage c = cases[key];
        if (c.cutoff == 0 || c.appellant != address(0) || block.timestamp < c.cutoff + 2 days ||
            block.timestamp >= c.cutoff + 3 days) revert BadCase();
        c.appellant = msg.sender;
        uint256 amount = policies[c.vault].appealFee;
        outstanding += amount;
        usdc.move(msg.sender,address(this),amount);
        _record(c,key,reason,evidence);
        emit Appealed(key,msg.sender);
    }

    /// @dev Purely local state. No token, reviewer or verifier calls on a timeout.
    function result(address vault, uint256 id, bool bonus, uint48 start) external view returns (uint48 due, bool invalid) {
        Rules storage r = policies[vault];
        if ((bonus ? r.bonusReasons : r.deliveryReasons) == 0) return (start, false);
        Case storage c = cases[keyOf(vault,id,bonus)];
        if (c.cutoff == 0) return (start + 3 days, false);
        return (_due(c), c.rejected != c.reversed);
    }

    function _due(Case storage c) private view returns (uint48) {
        return c.cutoff + (c.appellant == address(0) ? uint48(3 days) : uint48(6 days));
    }

    function settle(bytes32 key) external nonReentrant {
        Case storage c = cases[key];
        if (c.cutoff == 0 || c.settled || block.timestamp < _due(c)) revert BadCase();
        c.settled = true;
        Rules storage r = policies[c.vault];
        bool invalid = c.rejected != c.reversed;
        outstanding -= r.challengeBond;
        _credit(invalid ? c.challenger : c.creator,r.challengeBond);
        _payPanel(c,r,0,5,r.initialFee,c.challenger);
        if (c.appellant != address(0)) _payPanel(c,r,5,12,r.appealFee,c.appellant);
        emit Resolved(key,invalid);
    }

    function _payPanel(Case storage c, Rules storage r, uint8 start, uint8 end, uint256 fee, address payer) private {
        outstanding -= fee;
        uint256 n;
        for (uint8 i=start; i<end; ++i) if ((c.voted & (uint16(1)<<i)) != 0) ++n;
        if (n < (start == 0 ? 4 : 5)) { _credit(payer, fee); return; }
        for (uint8 i=start; i<end; ++i) if ((c.voted & (uint16(1)<<i)) != 0) _credit(r.panel[i], fee/n);
        _credit(payer, fee%n);
    }
}
