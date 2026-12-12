// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20, IERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @dev One issuance. The Governor uses supply at the vote snapshot, including undelegated holdings.
contract KLIPD is ERC20Burnable {
    using Checkpoints for Checkpoints.Trace208;
    uint256 public constant GENESIS = 100_000_000 ether;
    Checkpoints.Trace208 private supplies;

    constructor(address[] memory recipients, uint256[] memory amounts) ERC20("Klipd DAO", "KLIPD") {
        require(recipients.length == amounts.length && recipients.length <= 256, "allocation");
        for (uint256 i; i < recipients.length; ++i) {
            require(amounts[i] != 0, "zero");
            _mint(recipients[i], amounts[i]);
        }
        require(totalSupply() == GENESIS, "supply");
    }

    function _update(address from, address to, uint256 amount) internal override {
        super._update(from, to, amount);
        if (from == address(0) || to == address(0)) {
            supplies.push(uint48(block.timestamp), uint208(totalSupply()));
        }
    }

    function supplyAt(uint48 time) external view returns (uint256) {
        require(time < block.timestamp, "future");
        return supplies.upperLookupRecent(time);
    }
}

/// @dev Separate non-transferable voting receipts. Each deposit matures independently.
contract VoteLock is ERC20Votes {
    using SafeERC20 for IERC20;
    IERC20 public immutable asset;
    struct Position { address owner; uint96 amount; uint48 ready; uint48 withdrawAt; bool active; }
    mapping(uint256 => Position) public positions;
    uint256 public count;
    event Locked(uint256 indexed id, address indexed owner, uint256 amount);
    event Activated(uint256 indexed id);
    event ExitRequested(uint256 indexed id, uint48 availableAt);
    event Released(uint256 indexed id);

    constructor(IERC20 token) ERC20("Locked KLIPD", "vKLIPD") EIP712("Locked KLIPD", "1") {
        asset = token;
    }

    function clock() public view override returns (uint48) { return uint48(block.timestamp); }
    function CLOCK_MODE() public pure override returns (string memory) { return "mode=timestamp"; }

    function _update(address from, address to, uint256 value) internal override {
        require(from == address(0) || to == address(0), "nontransferable");
        super._update(from, to, value);
    }

    function deposit(uint96 amount) external returns (uint256 id) {
        require(amount > 0, "empty");
        asset.safeTransferFrom(msg.sender, address(this), amount);
        id = ++count;
        positions[id] = Position(msg.sender, amount, clock() + 14 days, 0, false);
        emit Locked(id, msg.sender, amount);
    }

    function activate(uint256 id) external {
        Position storage p = positions[id];
        require(p.owner != address(0) && !p.active && p.withdrawAt == 0 && clock() >= p.ready, "inactive");
        p.active = true;
        _mint(p.owner, p.amount);
        emit Activated(id);
    }

    function requestExit(uint256 id) external {
        Position storage p = positions[id];
        require(msg.sender == p.owner && p.withdrawAt == 0, "owner");
        p.withdrawAt = clock() + 35 days;
        if (p.active) {
            p.active = false;
            _burn(p.owner, p.amount);
        }
        emit ExitRequested(id, p.withdrawAt);
    }

    function release(uint256 id) external {
        Position memory p = positions[id];
        require(p.withdrawAt != 0 && clock() >= p.withdrawAt, "locked");
        delete positions[id];
        asset.safeTransfer(p.owner, p.amount);
        emit Released(id);
    }
}

struct Fees { uint16 gross; uint16 discount; uint64 quote; }

/// @dev No arbitrary calls, roles, ownership, token approvals or upgrade entry point.
contract KlipdDAO is ReentrancyGuard {
    using SafeERC20 for IERC20;
    KLIPD public immutable token;
    VoteLock public immutable votes;
    IERC20 public immutable usdc;
    Fees private schedule = Fees(600, 200, 1e13);
    uint48 public lastQuoteChange;
    uint256 public count;

    enum Action { Grant, Parameters }
    struct Motion {
        Action action;
        address recipient;
        uint128 amount;
        Fees next;
        bytes32 description;
    }
    struct Proposal {
        uint48 snapshot;
        uint48 end;
        uint48 eta;
        bool executed;
        bool extended;
        uint96 yes;
        uint96 no;
        uint96 abstain;
    }
    struct Epoch { uint256 opening; uint256 spent; }
    mapping(uint256 => Epoch) public budgets;
    mapping(uint256 => Motion) public motions;
    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(address => bool)) public cast;
    event Proposed(uint256 indexed id, address indexed author, Motion motion, uint48 snapshot, uint48 end);
    event Voted(uint256 indexed id, address indexed delegate, uint8 choice, uint96 weight);
    event Extended(uint256 indexed id, uint48 end);
    event Queued(uint256 indexed id, uint48 eta);
    event Executed(uint256 indexed id);
    event Grant(address indexed to, uint256 amount);
    event Parameters(Fees fees);

    constructor(KLIPD token_, IERC20 usdc_) {
        require(address(usdc_).code.length > 0 && token_.totalSupply() > 0, "assets");
        token = token_;
        usdc = usdc_;
        votes = new VoteLock(token_);
        lastQuoteChange = uint48(block.timestamp);
    }

    function fees() external view returns (Fees memory) { return schedule; }

    function _bounds(Fees memory f) private pure {
        require(f.gross >= 400 && f.gross <= 600 && f.discount <= f.gross - 400, "fee");
        require(f.quote >= 1e10 && f.quote <= 1e15, "quote");
    }

    function propose(Motion calldata m) external returns (uint256 id) {
        uint48 now_ = uint48(block.timestamp);
        uint256 eligible = votes.getPastTotalSupply(now_ - 1);
        require(eligible > 0 && votes.getPastVotes(msg.sender, now_ - 1) >= Math.ceilDiv(eligible, 200), "threshold");
        require(m.description != 0, "description");
        if (m.action == Action.Grant) {
            require(m.recipient != address(0) && m.recipient != address(this) && m.amount > 0, "grant");
            require(m.next.gross == 0 && m.next.discount == 0 && m.next.quote == 0, "unused");
        } else {
            require(m.recipient == address(0) && m.amount == 0, "unused");
            _bounds(m.next);
        }
        id = ++count;
        motions[id] = m;
        Proposal storage p = proposals[id];
        p.snapshot = now_ + 2 days;
        p.end = p.snapshot + 7 days;
        emit Proposed(id, msg.sender, m, p.snapshot, p.end);
    }

    function _quorum(Proposal storage p) private view returns (bool) {
        uint256 eligible = votes.getPastTotalSupply(p.snapshot);
        uint256 supply = token.supplyAt(p.snapshot);
        return eligible > 0 && supply > 0 && uint256(p.yes) + p.no + p.abstain >= Math.ceilDiv(eligible, 5)
            && p.yes >= Math.ceilDiv(supply, 50);
    }

    function vote(uint256 id, uint8 choice) external {
        Proposal storage p = proposals[id];
        require(block.timestamp > p.snapshot && block.timestamp < p.end && choice <= 2, "vote");
        require(!cast[id][msg.sender], "voted");
        uint96 weight = uint96(votes.getPastVotes(msg.sender, p.snapshot));
        require(weight > 0, "power");
        cast[id][msg.sender] = true;
        bool hadQuorum = _quorum(p);
        if (choice == 0) p.no += weight;
        else if (choice == 1) p.yes += weight;
        else p.abstain += weight;
        if (!hadQuorum && _quorum(p) && !p.extended && block.timestamp + 2 days > p.end) {
            p.extended = true;
            p.end += 2 days;
            emit Extended(id, p.end);
        }
        emit Voted(id, msg.sender, choice, weight);
    }

    function queue(uint256 id) external {
        Proposal storage p = proposals[id];
        require(p.eta == 0 && block.timestamp >= p.end && block.timestamp < p.end + 1 days, "queue");
        require(_quorum(p) && p.yes >= 2 * p.no, "defeated");
        p.eta = uint48(block.timestamp + 14 days);
        emit Queued(id, p.eta);
    }

    function execute(uint256 id) external nonReentrant {
        Proposal storage p = proposals[id];
        require(!p.executed && p.eta != 0 && block.timestamp >= p.eta && block.timestamp < p.eta + 7 days, "delay");
        p.executed = true;
        Motion memory m = motions[id];
        if (m.action == Action.Grant) {
            uint256 epoch = block.timestamp / 30 days;
            Epoch storage e = budgets[epoch];
            Epoch storage prior = budgets[epoch - 1];
            uint256 balance = usdc.balanceOf(address(this));
            if (e.spent == 0) e.opening = balance;
            e.spent += m.amount;
            require(e.spent <= e.opening / 12, "epoch cap");
            require(prior.spent == 0 || prior.spent + e.spent <= prior.opening / 6, "rolling cap");
            uint256 before_ = usdc.balanceOf(m.recipient);
            usdc.safeTransfer(m.recipient, m.amount);
            require(usdc.balanceOf(address(this)) + m.amount == balance &&
                usdc.balanceOf(m.recipient) == before_ + m.amount, "asset delta");
            emit Grant(m.recipient, m.amount);
        } else {
            _bounds(m.next);
            uint256 old = schedule.quote;
            uint256 next = m.next.quote;
            if (old != next) {
                require(block.timestamp >= lastQuoteChange + 30 days && next * 4 >= old * 3 && next * 4 <= old * 5, "change");
                lastQuoteChange = uint48(block.timestamp);
            }
            schedule = m.next;
            emit Parameters(schedule);
        }
        emit Executed(id);
    }
}
