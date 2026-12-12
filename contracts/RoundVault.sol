// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {reportDeadline, Mode, Terms, Route, Intent, Fact, Advance, Credits, Cash, Sign} from "./Protocol.sol";
import {KLIPD, Fees} from "./Governance.sol";
import {ReviewCourt} from "./ReviewCourt.sol";

interface IFactory {
    function consume(bytes32 post) external;
}

contract RoundVault is Credits, EIP712 {
    using Cash for IERC20;

    address public immutable factory;
    ReviewCourt public immutable court;
    KLIPD public immutable token;
    address public immutable treasury;

    address public sponsor;
    bytes32 public termsHash;
    Terms private config;
    Fees public fees;
    uint32 public registered;
    uint32 public activeBookings;
    uint32 public terminal;
    uint32 public allocated;
    uint256 public bookingCount;
    uint256 public totalWeight;
    uint256 public reserved;
    uint256 public earned;
    uint256 public work;
    uint256 public bondHeld;
    uint256 public feeHeld;
    uint256 public rebate;
    uint48 public rebateDeadline;
    bool public poolSealed;
    bool public closed;

    struct Seat { bytes32 routeHash; address payer; uint48 start; bytes32 account; address agency; }
    struct Entry {
        Route route;
        bytes32 post;
        uint48 start;
        uint48 published;
        bool delivered;
        bool done;
        bool paid;
        uint64 units;
        uint96 gross;
        address buyer;
        uint256 receipts;
    }
    struct Report { address worker; bytes32 digest; uint48 submitted; }

    mapping(uint256 => Seat) public bookings;
    mapping(bytes32 => uint256) public pending;
    mapping(uint256 => Entry) private entries;
    mapping(uint256 => Report) public firstReport;
    mapping(bytes32 => bool) public used;
    mapping(bytes32 => uint32) public byAccount;
    mapping(address => uint32) public byAgency;
    mapping(address => mapping(uint256 => uint256)) public invalid;

    error Unauthorized();
    error Unavailable();
    error WrongTime();
    error InvalidEvidence();
    error InvalidRoute();
    error UsedNonce();
    error InvalidAward();

    event Booked(uint256 indexed seat, bytes32 indexed account, address payer, uint48 until);
    event BookingExpired(uint256 indexed seat);
    event Registered(uint256 indexed id, address indexed creator, bytes32 indexed post, bytes32 artifact, address agency, uint16 cut);
    mapping(uint256 => bytes32) public correction;
    event CorrectionRequested(uint256 indexed id, bytes32 commitment);
    event ReportAccepted(uint256 indexed id, bytes32 digest, uint64 units, address worker);
    event Supported(uint256 indexed id, address indexed from, uint256 amount);
    event DeliveryResolved(uint256 indexed id, bool valid);
    event Assigned(uint256 indexed id, address indexed buyer, uint256 price);
    event EntryFinished(uint256 indexed id, uint256 gross, uint256 weight);
    event PoolSealed(uint256 weight);
    event Allocated(uint256 indexed id, uint256 gross);
    event RoundClosed(uint256 gross, uint256 refund, uint256 fee, uint256 discount);
    event DiscountBurned(uint256 amount, uint256 cost);
    event DiscountExpired(uint256 amount);
    event Cancelled(address indexed signer, uint256 word, uint256 mask);

    constructor(IERC20 asset, KLIPD klipd, address sink, ReviewCourt reviews)
        Credits(asset) EIP712("Klipd Round","1")
    {
        factory = msg.sender;
        court = reviews;
        treasury = sink;
        token = klipd;
        sponsor = address(1); // Permanently lock the implementation.
    }

    function initialize(address owner, bytes32 commitment, Terms calldata t, Fees calldata f) external {
        if (msg.sender != factory || sponsor != address(0) || owner == address(this)) revert Unauthorized();
        sponsor = owner;
        termsHash = commitment;
        config = t;
        fees = f;
        feeHeld = uint256(t.budget) * f.gross / 10_000;
        work = uint256(t.seats) * (uint256(t.tipDelivery) + t.tipMeasure + t.tipAllocate);
        if (usdc.balanceOf(address(this)) < ledger()) revert InvalidAward();
    }

    function terms() external view returns (Terms memory) { return config; }
    function entry(uint256 id) external view returns (Entry memory) { return entries[id]; }

    function ledger() public view returns (uint256) {
        return (closed ? 0 : config.budget - earned) + feeHeld + work + bondHeld + rebate + totalCredit;
    }

    function invalidateNonces(uint256 word, uint256 mask) external {
        invalid[msg.sender][word] |= mask;
        emit Cancelled(msg.sender,word,mask);
    }

    function _use(address signer, uint256 nonce, uint48 expiry) private {
        if (block.timestamp >= expiry) revert WrongTime();
        uint256 bit = 1 << uint8(nonce);
        uint256 word = nonce >> 8;
        if ((invalid[signer][word] & bit) != 0) revert UsedNonce();
        invalid[signer][word] |= bit;
    }

    function _authorize(Route calldata r, bytes32 digest, bytes calldata creatorAuth, bytes calldata agencyAuth) private view {
        if (r.creator == address(0) || r.creator == address(this) || r.account == 0 || r.creator == r.agency ||
            (r.agency == address(0)) != (r.cut == 0) || r.agency == address(this) ||
            r.cut > config.commission) revert InvalidRoute();
        if (msg.sender != r.creator) Sign.check(r.creator,digest,creatorAuth);
        if (r.agency != address(0)) Sign.check(r.agency,digest,agencyAuth);
        // A receipt requires a different signer from either party to the payout.
        if (config.mode == Mode.Receipt && (sponsor == r.creator || sponsor == r.agency)) revert InvalidRoute();
        if (config.mode < Mode.Signed && r.account != keccak256(abi.encode(r.creator))) revert InvalidRoute();
    }

    function _reserve(Route calldata r, bytes32[] calldata invite) private {
        if (registered + activeBookings >= config.seats || byAccount[r.account] >= config.accountLimit) revert Unavailable();
        if (config.inviteRoot != 0) {
            bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(r.creator, r.account))));
            if (invite.length > 32 || !MerkleProof.verifyCalldata(invite,config.inviteRoot,leaf)) revert Unauthorized();
        }
        ++byAccount[r.account];
        if (r.agency != address(0) && ++byAgency[r.agency] > config.agencyLimit) revert Unavailable();
        reserved += config.cap;
        if (reserved > config.budget - earned) revert InvalidAward();
    }

    function _live() private view {
        if (block.timestamp < config.open || block.timestamp >= config.close) revert WrongTime();
    }

    function bookingDigest(Route calldata r, address payer, uint256 nonce, uint48 expiry) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            keccak256("Booking(bytes32 termsHash,address creator,address agency,uint16 cut,bytes32 account,address payer,uint256 nonce,uint48 expiry)"),
            termsHash, r, payer, nonce, expiry)));
    }

    function book(Route calldata route, uint256 nonce, uint48 expiry, bytes calldata creatorAuth,
        bytes calldata agencyAuth, bytes32[] calldata invite, Fact calldata fact, bytes calldata proof)
        external nonReentrant returns (uint256 id)
    {
        _live();
        if (config.bond == 0 || block.timestamp + 1 days > config.close || pending[route.account] != 0) revert Unavailable();
        bytes32 digest = bookingDigest(route,msg.sender,nonce,expiry);
        _authorize(route,digest,creatorAuth,agencyAuth);
        _use(route.creator,nonce,expiry);
        if (config.mode >= Mode.Signed) _admission(digest,fact,proof,0,true);
        _reserve(route,invite);
        id = ++bookingCount;
        bookings[id] = Seat(keccak256(abi.encode(route)),msg.sender,uint48(block.timestamp),route.account,route.agency);
        pending[route.account] = id;
        ++activeBookings;
        bondHeld += config.bond;
        usdc.move(msg.sender,address(this),config.bond);
        emit Booked(id, route.account, msg.sender, uint48(block.timestamp + 1 days));
    }

    function _clear(uint256 id, bytes32 account) private {
        delete pending[account];
        delete bookings[id];
        --activeBookings;
        bondHeld -= config.bond;
    }

    function expireBooking(uint256 id) external nonReentrant {
        Seat memory s = bookings[id];
        if (s.payer == address(0) || block.timestamp < s.start + 1 days) revert WrongTime();
        _clear(id,s.account);
        --byAccount[s.account];
        if (s.agency != address(0)) --byAgency[s.agency];
        reserved -= config.cap;
        uint256 tip = config.bond / 2;
        _credit(msg.sender,tip);
        _credit(sponsor, config.bond - tip);
        emit BookingExpired(id);
    }

    function intentDigest(Intent calldata intent) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            keccak256("Entry(bytes32 termsHash,address creator,address agency,uint16 cut,bytes32 account,bytes32 post,bytes32 artifact,uint256 booking,uint256 nonce,uint48 expiry)"),
            termsHash, intent)));
    }

    function factDigest(bytes32 context, Fact calldata f) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            keccak256("Observation(bytes32 termsHash,bytes32 context,uint48 published,uint48 observed,uint48 expiry,uint64 units,bool valid,bytes32 evidence,address worker)"),
            termsHash, context, f)));
    }

    function _admission(bytes32 digest, Fact calldata f, bytes calldata proof, uint48 bookedAt, bool booking) private view {
        if (!f.valid || f.evidence == 0 || f.units != 0 || f.expiry <= block.timestamp ||
            f.observed > block.timestamp || block.timestamp - f.observed > 1 days) revert InvalidEvidence();
        if (booking ? f.published != 0 : (f.published > f.observed || f.published < config.open ||
            f.published < bookedAt || block.timestamp - f.published > 1 days)) revert InvalidEvidence();
        court.checkFact(factDigest(digest,f),proof);
    }

    function register(Intent calldata intent, bytes calldata creatorAuth, bytes calldata agencyAuth,
        bytes32[] calldata invite, Fact calldata fact, bytes calldata proof) external nonReentrant returns (uint256 id)
    {
        _live();
        bytes32 digest = intentDigest(intent);
        Route calldata r = intent.route;
        _authorize(r,digest,creatorAuth,agencyAuth);
        _use(r.creator,intent.nonce,intent.expiry);
        if (intent.post == 0 || intent.artifact == 0 || used[intent.post]) revert Unavailable();
        uint48 bookedAt;
        if (intent.booking == 0) {
            _reserve(r,invite);
        } else {
            Seat memory s = bookings[intent.booking];
            if (s.routeHash != keccak256(abi.encode(r)) || block.timestamp >= s.start + 1 days) revert Unavailable();
            bookedAt = s.start;
            _clear(intent.booking,r.account);
            _credit(s.payer,config.bond);
        }
        Mode mode = config.mode;
        if (mode == Mode.Receipt) Sign.check(sponsor,digest,proof);
        if (mode >= Mode.Signed) _admission(digest,fact,proof,bookedAt,false);
        used[intent.post] = true;
        if (config.exclusive) IFactory(factory).consume(intent.post);
        id = ++registered;
        Entry storage e = entries[id];
        e.route = r;
        e.post = intent.post;
        e.start = uint48(block.timestamp);
        if (mode >= Mode.Signed) e.published = fact.published;
        emit Registered(id,r.creator,intent.post,intent.artifact,r.agency,r.cut);
        (uint48 due,) = court.result(address(this),id,false,e.start);
        if (due == e.start) _delivery(id,e);
    }

    function reportContext(uint256 id) public view returns (bytes32) {
        Entry storage e = entries[id];
        return keccak256(abi.encode("measurement",id,e.post,e.route.creator,e.route.account,e.start));
    }

    /// @notice A creator can request another reading, including for missing or zero reports.
    /// This never extends the clock or assigns value without operator signatures.
    function requestCorrection(uint256 id, bytes32 commitment) external {
        Entry storage e = entries[id];
        if (config.mode < Mode.Reels || e.route.creator != msg.sender || e.done || commitment == 0 ||
            correction[id] != 0 || block.timestamp < e.start + 30 days ||
            block.timestamp >= reportDeadline(config.mode,e.start)) revert Unavailable();
        correction[id] = commitment;
        emit CorrectionRequested(id,commitment);
    }

    function report(uint256 id, Fact calldata f, bytes calldata proof) external nonReentrant {
        Entry storage e = entries[id];
        if (config.mode < Mode.Signed || e.start == 0 || e.done) revert Unavailable();
        if (!e.delivered) _delivery(id,e);
        bool analytics = config.mode >= Mode.Reels;
        if (e.done || block.timestamp >= reportDeadline(config.mode,e.start) ||
            f.observed > block.timestamp || f.expiry <= block.timestamp ||
            f.evidence == 0 || f.published != e.published || f.worker == address(0) || (!f.valid && f.units != 0)) {
            revert InvalidEvidence();
        }
        bytes32 digest = factDigest(reportContext(id),f);
        if (analytics) {
            if (!f.valid) revert InvalidEvidence();
            court.checkAnalytics(id,digest,f.evidence,proof,config.mode,e.start,f.observed);
        } else {
            if (f.observed < e.start + 30 days || f.observed >= e.start + 31 days) revert InvalidEvidence();
            court.checkFact(digest,proof);
        }
        if (firstReport[id].submitted == 0) {
            firstReport[id] = Report(f.worker,digest,uint48(block.timestamp));
        } else if (!analytics && e.units <= f.units) revert Unavailable();
        e.units = f.units;
        emit ReportAccepted(id,digest,f.units,f.worker);
    }

    function support(uint256 id, uint96 amount) external nonReentrant {
        Entry storage e = entries[id];
        if (config.mode != Mode.Support || !e.delivered || block.timestamp >= e.start + 30 days) revert Unavailable();
        usdc.move(msg.sender,sponsor,amount);
        e.receipts += amount;
        emit Supported(id,msg.sender,amount);
    }

    function assignmentDigest(Advance calldata a) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(
            keccak256("Assignment(bytes32 termsHash,uint256 id,address buyer,uint96 price,uint96 maxNet,uint256 nonce,uint48 expiry)"),
            termsHash,a)));
    }

    /// @dev Buyer submits the transaction and provides its own funds. Only the creator signs the sale.
    function sellBonus(Advance calldata a, bytes calldata signature) external nonReentrant {
        Entry storage e = entries[a.id];
        if (!config.advance || !e.delivered || e.done || e.buyer != address(0) || msg.sender != a.buyer ||
            a.buyer == e.route.creator || a.price == 0 || block.timestamp >= e.start + 30 days) revert Unavailable();
        uint256 maxNet = config.cap - e.gross + _cut(e.gross,e.route.cut) - _cut(config.cap,e.route.cut);
        if (a.maxNet != maxNet || maxNet == 0) revert InvalidAward();
        _use(e.route.creator,a.nonce,a.expiry);
        Sign.check(e.route.creator,assignmentDigest(a),signature);
        e.buyer = a.buyer;
        usdc.move(msg.sender,address(this),a.price);
        _credit(e.route.creator,a.price);
        emit Assigned(a.id,a.buyer,a.price);
    }

    function window(uint256 id, bool bonus) external view returns (uint48 opens, address creator) {
        Entry storage e = entries[id];
        if (e.start == 0 || e.done || (bonus ? !e.delivered || e.units == 0 || e.units < config.minimum : e.delivered)) {
            revert Unavailable();
        }
        return (bonus ? reportDeadline(config.mode,e.start) : e.start,e.route.creator);
    }

    function _cut(uint256 amount, uint16 bps) private pure returns (uint256) { return amount * bps / 10_000; }

    function _award(Entry storage e, uint256 amount) private {
        if (amount == 0) return;
        uint256 cumulative = uint256(e.gross) + amount;
        if ((!config.pool && cumulative > config.cap) || earned + amount > config.budget) revert InvalidAward();
        uint256 commission = _cut(cumulative,e.route.cut) - _cut(e.gross,e.route.cut);
        earned += amount;
        e.gross = uint96(cumulative);
        _credit(e.route.agency,commission);
        _credit(e.buyer == address(0) ? e.route.creator : e.buyer,amount - commission);
    }

    function _tip(uint256 value) private {
        work -= value;
        _credit(msg.sender,value);
    }

    function _end(uint256 id, Entry storage e, uint64 weight) private {
        e.done = true;
        ++terminal;
        if (config.pool) {
            e.units = weight;
            totalWeight += weight;
        }
        emit EntryFinished(id,e.gross,weight);
    }

    function resolveDelivery(uint256 id) external nonReentrant { _delivery(id,entries[id]); }

    function _delivery(uint256 id, Entry storage e) private {
        if (e.start == 0 || e.delivered || e.done) revert Unavailable();
        (uint48 due,bool bad) = court.result(address(this),id,false,e.start);
        if (block.timestamp < due) revert WrongTime();
        _tip(config.tipDelivery);
        emit DeliveryResolved(id,!bad);
        if (bad) {
            reserved -= config.cap;
            _end(id,e,0);
            return;
        }
        e.delivered = true;
        reserved -= config.delivery;
        _award(e,config.delivery);
        if (!config.pool && config.delivery == config.cap) _end(id,e,0);
    }

    function nextAction(uint256 id) public view returns (uint48 due, bool invalidated) {
        Entry storage e = entries[id];
        if (e.start == 0 || e.done) revert Unavailable();
        if (!e.delivered) return court.result(address(this),id,false,e.start);
        if (config.mode == Mode.Support) return (e.start + 30 days,false);
        if (e.units == 0 || e.units < config.minimum) return (reportDeadline(config.mode,e.start),false);
        return court.result(address(this),id,true,reportDeadline(config.mode,e.start));
    }

    function finish(uint256 id) external nonReentrant {
        Entry storage e = entries[id];
        if (e.done) revert Unavailable();
        if (!e.delivered) {
            _delivery(id,e);
            if (e.done) return;
        }
        (uint48 due, bool bad) = nextAction(id);
        if (block.timestamp < due) revert WrongTime();
        _tip(config.tipMeasure);
        uint64 units = bad || e.units < config.minimum ? 0 : e.units;
        if (config.pool) {
            _end(id,e,units > config.maxWeight ? config.maxWeight : units);
        } else {
            uint256 room = config.cap - e.gross;
            reserved -= room;
            uint256 raw = config.mode == Mode.Support ? Math.mulDiv(e.receipts,config.matchBps,10_000)
                : uint256(units) * config.rate / 1000;
            _award(e,Math.min(room,raw));
            _end(id,e,0);
        }
    }

    function _complete() private view {
        if (block.timestamp < config.close || terminal != registered || activeBookings != 0 ||
            reserved != 0 || bondHeld != 0) revert Unavailable();
    }

    function sealPool() external nonReentrant {
        if (!config.pool || poolSealed) revert Unavailable();
        _complete();
        poolSealed = true;
        emit PoolSealed(totalWeight);
    }

    function allocate(uint256 id) external nonReentrant {
        Entry storage e = entries[id];
        if (!poolSealed || !e.done || e.paid) revert Unavailable();
        e.paid = true;
        ++allocated;
        _award(e,totalWeight == 0 ? 0 : Math.mulDiv(config.budget,e.units,totalWeight));
        _tip(config.tipAllocate);
        emit Allocated(id,e.gross);
    }

    function close() external nonReentrant {
        _complete();
        if (closed || (config.pool && (!poolSealed || allocated != registered))) revert Unavailable();
        closed = true;
        uint256 grossFee = _cut(earned,fees.gross);
        uint256 refund = config.budget - earned + feeHeld - grossFee + work;
        feeHeld = 0;
        work = 0;
        rebate = _cut(earned,fees.discount);
        rebateDeadline = uint48(block.timestamp + 30 days);
        _credit(sponsor,refund);
        _credit(treasury,grossFee - rebate);
        emit RoundClosed(earned,refund,grossFee,rebate);
    }

    function redeemDiscount(uint256 amount, uint256 maxBurn) external nonReentrant {
        if (msg.sender != sponsor || !closed || block.timestamp >= rebateDeadline || amount == 0 || amount > rebate) {
            revert Unavailable();
        }
        uint256 cost = amount * fees.quote;
        if (cost > maxBurn) revert InvalidAward();
        rebate -= amount;
        _credit(sponsor,amount);
        uint256 supply = token.totalSupply();
        uint256 balance = token.balanceOf(sponsor);
        token.burnFrom(sponsor,cost);
        if (token.totalSupply() + cost != supply || token.balanceOf(sponsor) + cost != balance) revert InvalidAward();
        emit DiscountBurned(amount,cost);
    }

    function expireDiscount() external nonReentrant {
        if (rebate == 0 || block.timestamp < rebateDeadline) revert Unavailable();
        uint256 amount = rebate;
        rebate = 0;
        _credit(treasury,amount);
        emit DiscountExpired(amount);
    }
}
