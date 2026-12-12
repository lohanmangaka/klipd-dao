// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

enum Mode { Receipt, Support, Signed, Proof, Reels, Shorts, TikTokOne }

// The new modes reserve a correction interval before the ordinary bonus court opens.
function reportDeadline(Mode mode, uint48 start) pure returns (uint48) {
    return start + (mode >= Mode.Reels ? uint48(40 days) : uint48(33 days));
}

struct Terms {
    bytes32 series;
    bytes32 brief;
    bytes32 policy;
    bytes32 inviteRoot;
    Mode mode;
    bool pool;
    bool advance;
    bool exclusive;
    uint48 open;
    uint48 close;
    uint32 seats;
    uint32 accountLimit;
    uint32 agencyLimit;
    uint16 commission;
    uint16 matchBps;
    uint96 budget;
    uint96 cap;
    uint96 delivery;
    uint96 rate;
    uint64 minimum;
    uint64 maxWeight;
    uint64 bond;
    uint64 tipDelivery;
    uint64 tipMeasure;
    uint64 tipAllocate;
}

struct Rules {
    address adapter;
    bytes32 codehash;
    address[5] operators;
    address[12] panel;
    uint64 challengeBond;
    uint64 initialFee;
    uint64 appealFee;
    uint32 deliveryReasons;
    uint32 bonusReasons;
}

struct Route {
    address creator;
    address agency;
    uint16 cut;
    bytes32 account;
}

struct Intent {
    Route route;
    bytes32 post;
    bytes32 artifact;
    uint256 booking;
    uint256 nonce;
    uint48 expiry;
}

// For admission, units must be zero and the observation must attest eligibility.
// For measurement, a definitive negative observation has zero units.
struct Fact {
    uint48 published;
    uint48 observed;
    uint48 expiry;
    uint64 units;
    bool valid;
    bytes32 evidence;
    address worker;
}

struct Advance {
    uint256 id;
    address buyer;
    uint96 price;
    uint96 maxNet;
    uint256 nonce;
    uint48 expiry;
}

interface IVaultView {
    function window(uint256 id, bool bonus) external view returns (uint48 opens, address creator);
    function firstReport(uint256 id) external view returns (address worker, bytes32 digest, uint48 submitted);
}

interface IProofAdapter {
    /// @notice A production verifier must prove every field committed by the statement.
    function verify(bytes32 statement, bytes calldata proof) external view returns (bool);
}

library Sign {
    error InvalidSignature();

    function check(address signer, bytes32 digest, bytes calldata signature) internal view {
        if (signer == address(0) || signature.length > 2048 ||
            !SignatureChecker.isValidSignatureNowCalldata(signer, digest, signature)) revert InvalidSignature();
    }
}

library Cash {
    using SafeERC20 for IERC20;
    error AssetMismatch();

    function move(IERC20 usdc, address from, address to, uint256 amount) internal {
        if (from == to || to == address(0) || amount == 0) revert AssetMismatch();
        uint256 beforeFrom = usdc.balanceOf(from);
        uint256 beforeTo = usdc.balanceOf(to);
        if (from == address(this)) usdc.safeTransfer(to, amount);
        else usdc.safeTransferFrom(from, to, amount);
        if (usdc.balanceOf(to) != beforeTo + amount || usdc.balanceOf(from) + amount != beforeFrom) {
            revert AssetMismatch();
        }
    }
}

/// @dev Used by the campaign, case and optional work escrows. No recipient callbacks in settlement.
abstract contract Credits is ReentrancyGuard {
    using Cash for IERC20;
    IERC20 public immutable usdc;
    mapping(address => uint256) public creditOf;
    uint256 public totalCredit;
    event Credited(address indexed beneficiary, uint256 amount);
    event Withdrawn(address indexed beneficiary, uint256 amount);
    error InvalidCredit();

    constructor(IERC20 asset) { usdc = asset; }

    function _credit(address who, uint256 amount) internal {
        if (amount == 0) return;
        if (who == address(0) || who == address(this)) revert InvalidCredit();
        creditOf[who] += amount;
        totalCredit += amount;
        emit Credited(who, amount);
    }

    function withdrawFor(address who) external nonReentrant {
        uint256 amount = creditOf[who];
        if (amount == 0) revert InvalidCredit();
        delete creditOf[who];
        totalCredit -= amount;
        usdc.move(address(this), who, amount);
        emit Withdrawn(who, amount);
    }
}
