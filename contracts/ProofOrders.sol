// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits, Cash, Mode, Terms, reportDeadline} from "./Protocol.sol";
import {RoundFactory} from "./RoundFactory.sol";
import {RoundVault} from "./RoundVault.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @dev An independent bounty. The report binds the worker, never the relayer.
contract ProofOrders is Credits {
    using Cash for IERC20;
    RoundFactory public immutable factory;
    struct Order {
        RoundVault vault;
        uint32 entry;
        address payer;
        address worker;
        uint48 deadline;
        uint96 amount;
    }
    mapping(uint256 => Order) public orders;
    uint256 public count;
    uint256 public funded;
    event Posted(uint256 indexed id, address indexed vault, uint32 indexed entry, address worker, uint96 amount);
    event Claimed(uint256 indexed id, address indexed recipient, bytes32 digest);

    constructor(RoundFactory origin) Credits(origin.usdc()) { factory = origin; }

    function post(RoundVault vault, uint32 entryId, address worker, uint96 amount) external nonReentrant {
        require(factory.seriesOf(address(vault)) != 0 && amount > 0 && worker != address(this), "order");
        Terms memory t = vault.terms();
        RoundVault.Entry memory e = vault.entry(entryId);
        require(t.mode >= Mode.Signed && (t.pool || t.cap > t.delivery) && !e.done &&
            e.start != 0 && block.timestamp < e.start + 30 days, "entry");
        funded += amount;
        usdc.move(msg.sender,address(this),amount);
        orders[++count] = Order(vault,entryId,msg.sender,worker,reportDeadline(t.mode,e.start),amount);
        emit Posted(count,address(vault),entryId,worker,amount);
    }

    function settle(uint256 id) external nonReentrant {
        Order memory order = orders[id];
        require(order.amount != 0,"missing");
        (address worker,bytes32 digest,uint48 submitted) = order.vault.firstReport(order.entry);
        bool ok = submitted != 0 && submitted < order.deadline && worker != address(this) &&
            (order.worker == address(0) || worker == order.worker);
        require(ok || block.timestamp >= order.deadline,"pending");
        delete orders[id];
        funded -= order.amount;
        address payee = ok ? worker : order.payer;
        _credit(payee,order.amount);
        emit Claimed(id,payee,digest);
    }
}
