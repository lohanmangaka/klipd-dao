// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Mode, Terms, Rules, Cash} from "./Protocol.sol";
import {KlipdDAO, Fees} from "./Governance.sol";
import {RoundVault} from "./RoundVault.sol";
import {ReviewCourt} from "./ReviewCourt.sol";

contract RoundFactory is ReentrancyGuard {
    using Cash for IERC20;
    // keccak256 of the UTF-8 JSON.stringify representation of oracle/policy.json.
    bytes32 public constant ANALYTICS_POLICY = 0x3a08b31cd2c2cc818c209c69db6d00460fd4493740ee2f426b8c2b479671085f;
    IERC20 public immutable usdc;
    KlipdDAO public immutable dao;
    ReviewCourt public immutable court;
    address public immutable implementation;
    mapping(address => bytes32) public seriesOf;
    mapping(bytes32 => uint8) public exclusivity;
    mapping(bytes32 => mapping(bytes32 => bool)) public consumed;
    event RoundCreated(address indexed sponsor, bytes32 indexed series, address indexed vault,
        bytes32 termsHash, uint256 deposit, Terms terms, Fees fees);
    event Offer(address indexed provider, bytes32 indexed service, bytes32 manifest);
    error InvalidTerms();

    constructor(KlipdDAO governance) {
        dao = governance;
        usdc = governance.usdc();
        if (IERC20Metadata(address(usdc)).decimals() != 6) revert InvalidTerms();
        court = new ReviewCourt(usdc);
        implementation = address(new RoundVault(usdc,governance.token(),address(dao),court));
    }

    function announce(bytes32 service, bytes32 manifest) external { emit Offer(msg.sender,service,manifest); }

    function _validate(Terms calldata t) private view {
        if (t.series == 0 || t.brief == 0 || t.policy == 0 || t.open == 0 || t.close <= t.open ||
            t.close <= block.timestamp || t.close - t.open > 30 days || t.open > block.timestamp + 90 days ||
            t.budget == 0 || t.budget > 10_000_000e6 || t.seats == 0 || t.seats > 100_000 ||
            t.accountLimit == 0 || t.accountLimit > t.seats || t.commission > 3000 ||
            t.agencyLimit > t.seats || (t.agencyLimit == 0) != (t.commission == 0)) revert InvalidTerms();
        if (t.mode >= Mode.Reels && (t.policy != ANALYTICS_POLICY || t.pool || t.delivery == t.cap)) revert InvalidTerms();
        if (t.pool) {
            if (t.mode < Mode.Signed || t.cap != 0 || t.delivery != 0 || t.rate != 0 || t.maxWeight == 0 ||
                t.advance || t.matchBps != 0) revert InvalidTerms();
        } else {
            if (uint256(t.seats)*t.cap != t.budget || t.delivery > t.cap || t.maxWeight != 0 ||
                t.tipAllocate != 0) revert InvalidTerms();
            if (t.mode == Mode.Support) {
                if (t.delivery != 0 || t.matchBps == 0 || t.matchBps > 2000 || t.rate != 0 ||
                    t.minimum != 0 || t.advance) revert InvalidTerms();
            } else {
                if (t.matchBps != 0) revert InvalidTerms();
                if (t.cap == t.delivery) {
                    if (t.rate != 0 || t.minimum != 0 || t.tipMeasure != 0 || t.advance) revert InvalidTerms();
                } else if (t.mode == Mode.Receipt || t.rate == 0) revert InvalidTerms();
            }
        }
    }

    function preview(address owner, Terms calldata t, Rules calldata rules, bytes32 salt)
        public view returns (bytes32 commitment, uint256 deposit, address predicted)
    {
        _validate(t);
        Fees memory f = dao.fees();
        commitment = keccak256(abi.encode(block.chainid,address(this),implementation,owner,t,rules,salt,f));
        deposit = t.budget + uint256(t.budget)*f.gross/10_000 +
            uint256(t.seats)*(uint256(t.tipDelivery) + t.tipMeasure + t.tipAllocate);
        predicted = Clones.predictDeterministicAddress(implementation,commitment,address(this));
    }

    function createRound(Terms calldata t, Rules calldata rules, bytes32 salt, bytes32 expected,
        uint256 maxDeposit, bytes[] calldata serviceAuth) external nonReentrant returns (address vault)
    {
        (bytes32 commitment, uint256 deposit,) = preview(msg.sender,t,rules,salt);
        if (commitment != expected || deposit > maxDeposit) revert InvalidTerms();
        Fees memory f = dao.fees();
        bytes32 series = keccak256(abi.encode(msg.sender,t.series));
        uint8 choice = t.exclusive ? 2 : 1;
        if (exclusivity[series] != 0 && exclusivity[series] != choice) revert InvalidTerms();
        exclusivity[series] = choice;
        vault = Clones.cloneDeterministic(implementation,commitment);
        court.bind(vault,msg.sender,t.mode,commitment,rules,serviceAuth);
        usdc.move(msg.sender,vault,deposit);
        RoundVault(vault).initialize(msg.sender,commitment,t,f);
        seriesOf[vault] = series;
        emit RoundCreated(msg.sender,series,vault,commitment,deposit,t,f);
    }

    function consume(bytes32 post) external {
        bytes32 series = seriesOf[msg.sender];
        if (series == 0 || exclusivity[series] != 2 || consumed[series][post]) revert InvalidTerms();
        consumed[series][post] = true;
    }
}
