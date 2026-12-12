// Deploys only to a disposable Hardhat node. Never fund these unlocked accounts.
import fs from "node:fs";
import { keccak256 } from "ethers";
import { localChain, stack, openRound } from "./chain.js";

const chain = await localChain(true);
try {
  const client = await chain.provider.send("web3_clientVersion", []);
  if (!client.toLowerCase().includes("hardhat")) throw Error("Start a local Hardhat node first");
  const ctx = await stack(chain);
  const reserved = await openRound(ctx,{});
  const match = await openRound(ctx,{mode:1,delivery:0,matchBps:2000});
  const deployed = {};
  for (const [name, address] of Object.entries({
    MockUSDC:ctx.usdc.target, KLIPD:ctx.token.target, VoteLock:ctx.lock.target,
    KlipdDAO:ctx.dao.target, RoundFactory:ctx.factory.target, ReviewCourt:ctx.court.target,
    ProofOrders:ctx.orders.target, RoundVault:await ctx.factory.implementation(),
    receipt:reserved.vault.target, support:match.vault.target
  })) {
    deployed[name] = {address, codeHash:keccak256(await ctx.provider.getCode(address))};
  }
  fs.mkdirSync("deployments",{recursive:true});
  const state = {chainId:31337, client, deployed, accounts:ctx.users.map(s=>s.address)};
  fs.writeFileSync("deployments/local.json",JSON.stringify(state,null,2)+"\n");
  console.log("Disposable local chain only. These accounts have no real value.");
  console.table(Object.fromEntries(Object.entries(deployed).map(([k,v])=>[k,v.address])));
  console.log("Two rounds funded. To exercise them, run npm run exercise.");
} finally {await chain.stop();}
