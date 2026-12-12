import assert from "node:assert/strict";
import {formatUnits} from "ethers";
import {localChain,stack,mine,testKeys,openRound,intent,admission,measure,signRound,usd,day,jump} from "./chain.js";

const chain=await localChain();
try {
  const ctx=await stack(chain);
  const {usdc,token,dao,creator,agency,keeper,sponsor,provider}=ctx;
  const keys=testKeys(5);
  const round=await openRound(ctx,{mode:2,delivery:usd(20),rate:usd(1),tipMeasure:usd("0.10")},
    {operators:keys.map(w=>w.address)},keys);
  const {t,vault,funding}=round;
  console.log("Local Hardhat campaign",vault.target,"funded",formatUnits(funding,6),"mock USDC");
  const order=intent(creator.address,t,1,agency.address,2000);
  const sig=await signRound(agency,vault,"Entry",order);
  const report=await admission(ctx,round,order,keys.slice(0,4));
  const consent=await signRound(creator,vault,"Entry",order);
  await mine(vault.connect(keeper).register(order,consent,sig,[],...report));
  const start=Number((await vault.entry(1)).start);
  await jump(provider,start+30*day);
  await mine(vault.report(1,...await measure(ctx,vault,1,keys.slice(0,4),60000)));
  await jump(provider,start+33*day);
  await mine(vault.connect(keeper).finish(1));
  await mine(vault.close());
  const rebate=await vault.rebate();
  assert.equal(rebate, usd("1.60"));
  assert.equal(await vault.creditOf(sponsor.address),usd("127.35"));
  const cost=rebate*(await vault.fees()).quote;
  await mine(token.approve(vault.target,cost));
  await mine(vault.redeemDiscount(rebate,cost));
  assert.equal(await vault.earned(),usd(80));
  assert.equal(await vault.creditOf(keeper.address),usd("0.15"));
  assert.equal(await vault.creditOf(creator.address),usd(64));
  assert.equal(await vault.creditOf(agency.address),usd(16));
  assert.equal(await vault.creditOf(dao.target),usd("3.20"));
  assert.equal(await vault.creditOf(sponsor.address),funding - usd(80) - usd("3.20") - usd("0.15"));
  for(const [role,address] of Object.entries({creator:creator.address,agency:agency.address,
    sponsor:sponsor.address,keeper:keeper.address,treasury:dao.target})){
    const amount=await vault.creditOf(address);
    const before=await usdc.balanceOf(address);
    await mine(vault.connect(keeper).withdrawFor(address));
    assert.equal(await usdc.balanceOf(address),before+amount);
    console.log(role,formatUnits(amount,6));
  }
  assert.equal(await vault.ledger(),0n);
  assert.equal(await usdc.balanceOf(vault.target),0n);
  console.log("Burned",formatUnits(cost,18),"local KLIPD. All balances reconciled.");
} finally {await chain.stop();}
