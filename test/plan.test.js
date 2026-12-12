import assert from "node:assert/strict";
import {test} from "node:test";
import {getCreateAddress,keccak256,ZeroAddress} from "ethers";
import {plan} from "../scripts/plan.js";

test("offline deployment binds the chain, stablecoin, supply, constructor data and CREATE sequence",async()=>{
  const deployer="0x1111111111111111111111111111111111111111";
  const allocations=[{recipient:deployer,tokens:"100000000"}];
  for(const chainId of [84532,8453]) {
    const p=await plan({deployer,nonce:2,chainId,allocations});
    assert.equal(p.transactions.length,4);
    assert.equal(p.usdc.slice(0,7),chainId===8453?"0x83358":"0x036Cb");
    for(const [i,item] of p.transactions.entries()){
      assert.equal(item.address,getCreateAddress({from:deployer,nonce:2+i}));
      assert.equal(item.initCodeHash,keccak256(item.request.data));
      assert.equal(item.request.chainId,chainId);
    }
    assert.ok(p.transactions[1].request.data.toLowerCase().includes(p.usdc.slice(2).toLowerCase()));
  }
  await assert.rejects(plan({deployer,nonce:0,chainId:1,allocations}));
  await assert.rejects(plan({deployer,nonce:0,chainId:8453,allocations:[{recipient:ZeroAddress,tokens:"1"}]}));
});
