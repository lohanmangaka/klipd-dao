// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IProofAdapter} from "../Protocol.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract MockUSDC is ERC20 {
    mapping(address => bool) public blocked;
    constructor() ERC20("Local USDC","TEST") { require(block.chainid == 31337); }
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to,amount); }
    function blockAccount(address who,bool status) external { blocked[who] = status; }
    function _update(address from,address to,uint256 value) internal override {
        require(!blocked[from] && !blocked[to], "blocked");
        super._update(from,to,value);
    }
}

/// @dev Exercises only the interface. No external facts are verified by this mock.
contract MockProof is IProofAdapter {
    constructor() { require(block.chainid == 31337); }
    function verify(bytes32 statement,bytes calldata proof) external pure returns (bool) {
        return proof.length == 32 && bytes32(proof) == statement;
    }
}

contract MockWallet is IERC1271 {
    address public immutable owner;
    constructor(address eoa) { require(block.chainid == 31337); owner = eoa; }
    function isValidSignature(bytes32 digest,bytes calldata sig) external view returns (bytes4) {
        return ECDSA.recoverCalldata(digest,sig) == owner ? IERC1271.isValidSignature.selector : bytes4(0);
    }
}
