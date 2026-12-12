import assert from "node:assert/strict";
import {test,before,after} from "node:test";
import {concat,id,ZeroAddress,hexlify,randomBytes,keccak256} from "ethers";
import {localChain,stack,openRound,measure,admission,intent,mine,day,usd,testKeys,jump,now,keySign,signedData,abi} from "../scripts/chain.js";
import {samplePacket} from "../scripts/fixtures.js";
import {identity,policyHash,prepareReport,assembleProof} from "../oracle/reports.js";
import {reviewQueue,accounts} from "../oracle/queue.js";
import {sweep} from "../scripts/keeper.js";

let chain,ctx,keys,policy;
before(async()=>{
  chain=await localChain();
  ctx=await stack(chain);
  keys=testKeys(5);
  policy={operators:keys.map(k=>k.address)};
});
after(async()=>await chain?.stop());
const refused=async promise=>assert.rejects(promise,e=>e.code==="CALL_EXCEPTION"||/revert/i.test(e.message));
const open=async(mode,extra={},p={},panel=[])=>openRound(ctx,
  {mode,policy:policyHash,delivery:usd(20),rate:usd(1),tipMeasure:usd("0.1"),...extra},
  {...policy,...p},[...keys,...panel],hexlify(randomBytes(32)));

async function enter(r,n=1) {
  const i=intent(ctx.creator.address,r.t,n);
  const ids=identity(r.t.mode,"1234",String(1000+n));
  i.route.account=ids.account;i.post=ids.post;
  await mine(r.vault.connect(ctx.creator).register(i,"0x","0x",[],...await admission(ctx,r,i,keys.slice(0,4))));
  return Number((await r.vault.entry(n)).start);
}
async function sign(v,n,packet) {
  const result=await prepareReport(v,n,packet,ctx.keeper.address);
  return [result.fact,assembleProof(result,keys.slice(0,4).reverse().map(k=>keySign(k,result.digest)),policy.operators)];
}

test("profile hash, service consent and fixed-only mode are enforced",async()=>{
  assert.equal(await ctx.factory.ANALYTICS_POLICY(),policyHash);
  await refused(open(4,{policy:id("another")}));
  await refused(open(5,{pool:true,cap:0,delivery:0,rate:0,maxWeight:1}));
  await refused(open(6,{}, {operators:[...policy.operators.slice(0,4),ZeroAddress]}));
});

test("a spike opens a review lead, preserves payout and cannot be forged or replayed",async()=>{
  const r=await open(4),v=r.vault;
  const start=await enter(r), second=await enter(r,2);
  await jump(ctx.provider,second+32*day);
  const clip=samplePacket(4,start,100000,{pattern:"stop",events:499});
  const [f,proof]=await sign(v,1,clip);
  const other=samplePacket(4,second,100000,{pattern:"stop",post:"1002"});
  const [g,next]=await sign(v,2,other);
  await refused(v.report(1,...await measure(ctx,v,1,keys.slice(0,4),100000)));
  await refused(v.report(1,f,proof.slice(0,-130)));
  await refused(v.report(1,f,proof.slice(0,-130)+proof.slice(-260,-130)));
  await refused(v.report(1,{...f,units:1},proof));
  await refused(v.report(1,f,next));
  await refused(v.report(2,f,proof));
  await mine(v.connect(ctx.buyer).report(1,f,proof));
  await refused(v.report(1,f,proof));
  await mine(v.report(2,g,next));
  const page=await reviewQueue(v,ctx.court,{limit:1});
  assert.equal(page.items[0].flags,3);
  const more=await reviewQueue(v,ctx.court,{first:page.next,blockTag:page.block});
  assert.equal(accounts([page,more])[0].repeat,true);
  assert.throws(()=>accounts([page,page]));
  await refused(v.finish(1));
  await jump(ctx.provider,second+40*day);
  await mine(v.finish(1));await mine(v.finish(2));
  assert.equal(await v.earned(),usd(200));
  assert.equal(await v.creditOf(ctx.creator.address),usd(200)+2n*BigInt(r.t.tipDelivery));
  await mine(v.close());
  assert.equal(await v.ledger(),await ctx.usdc.balanceOf(v.target));
});

test("upward correction replaces zero, downward correction replaces positive, bounty stays first",async()=>{
  const r=await open(5),v=r.vault;
  const start=await enter(r);
  await mine(ctx.usdc.approve(ctx.orders.target,usd(2)));
  await mine(ctx.orders.post(v.target,1,ZeroAddress,usd(2)));
  assert.equal((await ctx.orders.orders(1)).deadline,BigInt(start+40*day));
  await refused(v.connect(ctx.creator).requestCorrection(1,id("early")));
  await jump(ctx.provider,start+34*day);
  const send=async(units,rev)=>sign(v,1,samplePacket(5,start,units,{revision:rev}));
  const [f,p]=await send(0,start+34*day);
  await mine(v.report(1,f,p));
  await refused(v.requestCorrection(1,id("sponsor")));
  await mine(v.connect(ctx.creator).requestCorrection(1,id("check again")));
  await refused(v.connect(ctx.creator).requestCorrection(1,id("repeat")));
  const first=await v.firstReport(1);
  const same=await send(100,start+34*day);
  await refused(v.report(1,...same));
  await mine(v.report(1,...await send(60000,await now(ctx.provider))));
  assert.equal((await v.entry(1)).units,60000n);
  await refused(v.report(1,f,p));
  await mine(v.report(1,...await send(50000,await now(ctx.provider))));
  assert.deepEqual(Array.from(await v.firstReport(1)),Array.from(first));
  assert.equal((await v.entry(1)).units,50000n);
  await mine(ctx.orders.settle(1));
  assert.equal(await ctx.orders.creditOf(ctx.keeper.address),usd(2));
  await jump(ctx.provider,start+40*day);
  await refused(v.report(1,f,p));
  await mine(v.finish(1));await mine(v.close());
  assert.equal(await v.earned(),usd(70));
});

test("source times are bounded onchain even if operators sign the wrong interval or contradictory flags",async()=>{
  const r=await open(6),v=r.vault;
  const start=await enter(r);
  await jump(ctx.provider,start+38*day);
  const observed=start+37*day;
  const submit=async(at,revision,flags)=>{
    const prefix=abi.encode(["uint48","uint8","bytes32"],[revision,flags,id("redacted")]);
    const f={published:(await v.entry(1)).published,observed:at,expiry:start+40*day,valid:true,
      units:10000,evidence:keccak256(prefix),worker:ctx.keeper.address};
    const digest=await v.factDigest(await v.reportContext(1),f);
    await mine(v.report(1,f,concat([prefix,signedData(keys.slice(0,4),digest)])));
  };
  for(const args of [[observed-1,observed,0],[observed+day,observed+day,0],[observed,observed-1,0],
    [observed,observed+day*2,0],[observed,observed,17],[observed,observed,34],[observed,observed,64]])
    await refused(submit(...args));
  await submit(observed,observed,48);
  await refused(submit(observed+1,observed+1,0));
  await submit(observed,observed+2,0);
  await jump(ctx.provider,start+40*day);
  await refused(v.connect(ctx.creator).requestCorrection(1,id("late")));
  await mine(v.finish(1));
  assert.equal(await v.earned(),usd(30));
});

test("missing evidence and zero permit recovery requests, then time out without disturbing delivery",async()=>{
  const r=await open(4),v=r.vault;
  const start=await enter(r), second=await enter(r,2);
  await jump(ctx.provider,second+33*day);
  await mine(v.connect(ctx.creator).requestCorrection(1,id("missing")));
  await mine(v.connect(ctx.creator).requestCorrection(2,id("missing again")));
  await mine(v.report(1,...await sign(v,1,samplePacket(4,start,0))));
  await refused(v.finish(2));
  await jump(ctx.provider,second+40*day);
  assert.equal((await reviewQueue(v,ctx.court)).items.filter(x=>x.missing).length,1);
  await mine(v.finish(1));await mine(v.finish(2));await mine(v.close());
  assert.equal(await v.earned(),usd(40));
});

test("only a bonded case can contest a flagged bonus, keeper respects analytics timing",async()=>{
  const panel=testKeys(12);
  const r=await open(4,{}, {bonusReasons:1,initialFee:usd(5),appealFee:usd(7),challengeBond:usd(3),
    panel:panel.map(k=>k.address)},panel),v=r.vault;
  const start=await enter(r);
  await jump(ctx.provider,start+32*day);
  await mine(v.report(1,...await sign(v,1,samplePacket(4,start,100000,{pattern:"stop"}))));
  const {court,usdc,challenger}=ctx;
  await mine(usdc.connect(challenger).approve(court.target,usd(8)));
  const file=()=>court.connect(challenger).open(v.target,1,true,0,id("independent evidence"));
  await jump(ctx.provider,start+39*day);
  await refused(file());
  await jump(ctx.provider,start+40*day);
  await mine(file());
  await jump(ctx.provider,start+45*day);
  await refused(v.finish(1));
  await jump(ctx.provider,start+46*day);
  const jobs=await sweep(ctx,r.receipt.blockNumber);
  assert.deepEqual(jobs.failed,[]);
  assert.equal(await v.closed(),true);
  assert.equal(await v.earned(),usd(100));
  assert.equal(await court.outstanding(),0n);
});
