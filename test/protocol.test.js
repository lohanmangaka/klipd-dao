import {sweep} from "../scripts/keeper.js";
import {test,before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {ZeroAddress,ZeroHash,keccak256,id,concat} from "ethers";
import {localChain,stack,at,mine,deploy,now,jump,terms,rules,empty,signRound,openRound,
  intent,testKeys,admission,measure,usd,klip,day,abi,keySign,hashAccount} from "../scripts/chain.js";

let chain,ctx,snapshot,provider,sponsor,creator,agency,buyer,keeper,challenger,usdc,dao,lock,token,court,orders,factory;
let keys,ops,policy;
const zeros={gross:0,discount:0,quote:0};
const social={mode:2,delivery:usd(20),rate:usd(1),tipMeasure:usd("0.10")};
const fails = async tx => assert.rejects(mine(tx),err=>{
  assert.match(err.message,/revert|CALL_EXCEPTION|execution failed|invalid opcode/i);
  return true;
});
async function backed(v, extra=0n) {
  assert.equal(await usdc.balanceOf(v.target),await v.ledger()+extra);
  assert.ok(await v.reserved() <= (await v.terms()).budget - await v.earned());
}
async function enroll(round,user=creator,n=1,agencyAddr=ZeroAddress,bps=0) {
  const i=intent(user.address,round.t,n,agencyAddr,bps);
  const sig=agencyAddr===ZeroAddress?"0x":await signRound(agency,round.vault,"Entry",i);
  const fact=await admission(ctx,round,i,ops);
  await mine(round.vault.connect(user).register(i,"0x",sig,[],...fact));
  return Number((await round.vault.entry(await round.vault.registered())).start);
}
before(async()=>{
  chain=await localChain();
  ctx=await stack(chain);
  ({provider,sponsor,creator,agency,buyer,keeper,challenger,usdc,dao,lock,token,court,orders,factory}=ctx);
  keys=testKeys(5);
  ops=keys.slice(0,4);
  policy={operators:keys.map(k=>k.address)};
  snapshot=await provider.send("evm_snapshot",[]);
});
beforeEach(async()=>{
  assert.equal(await provider.send("evm_revert",[snapshot]),true);
  snapshot=await provider.send("evm_snapshot",[]);
});
after(async()=>{await chain?.stop();});

test("factory rejects insufficient backing and out-of-policy terms, and locks implementations",async()=>{
  const t=terms(await now(provider)),r=rules();
  for(const bad of [{budget:1},{seats:0},{commission:3001},{delivery:0},{agencyLimit:0},{bond:0,advance:true},
    {mode:1,matchBps:2001,delivery:0},{pool:true},{brief:ZeroHash},{close:t.open+31*day}]) {
    await assert.rejects(factory.preview(sponsor.address,{...t,...bad},r,ZeroHash));
  }
  const [hash,cost,expected]=await factory.preview(sponsor.address,t,r,ZeroHash);
  await mine(usdc.approve(factory.target,cost));
  await fails(factory.createRound(t,r,ZeroHash,hash,cost-1n,[]));
  await fails(factory.createRound(t,r,ZeroHash,ZeroHash,cost,[]));
  await fails(factory.connect(creator).createRound(t,r,ZeroHash,hash,cost,[]));
  assert.equal(await usdc.balanceOf(expected),0n);
  await mine(factory.createRound(t,r,ZeroHash,hash,cost,[]));
  const f={gross:600,discount:200,quote:10n**13n};
  for(const addr of [expected,await factory.implementation()]) {
    await fails(at("RoundVault",addr,buyer).initialize(buyer.address,hash,t,f));
  }
  await fails(factory.createRound(t,r,ZeroHash,hash,cost,[]));
});

test("signed receipt, invitation, nonce cancellation, donation and isolated blocked transfer",async()=>{
  const account=hashAccount(creator.address);
  const leaf=keccak256(keccak256(abi.encode(["address","bytes32"],[creator.address,account])));
  const {t,vault:v,funding}=await openRound(ctx,{inviteRoot:leaf});
  const i=intent(creator.address,t);
  await fails(v.connect(creator).register(i,"0x","0x",[],empty,"0x"));
  await mine(v.connect(creator).invalidateNonces(0,2));
  const receipt=await signRound(sponsor,v,"Entry",i);
  await fails(v.connect(creator).register(i,"0x","0x",[],empty,receipt));
  const valid=intent(creator.address,t,2);
  const sig=await signRound(creator,v,"Entry",valid);
  const approved=await signRound(sponsor,v,"Entry",valid);
  await fails(v.connect(buyer).register({...valid,post:id("replacement")},sig,"0x",[],empty,approved));
  await mine(v.connect(keeper).register(valid,sig,"0x",[],empty,approved));
  await fails(v.connect(keeper).register(valid,sig,"0x",[],empty,approved));
  await fails(v.finish(1));
  await fails(v.close());
  await mine(usdc.transfer(v.target,100n));
  await mine(usdc.blockAccount(creator.address,true));
  await fails(v.withdrawFor(creator.address));
  assert.equal(await v.creditOf(creator.address),usd(100));
  await jump(provider,t.close);
  await mine(v.connect(keeper).close());
  assert.equal(await v.creditOf(sponsor.address),funding-usd("106.05"));
  await mine(v.withdrawFor(sponsor.address));
  await mine(usdc.blockAccount(creator.address,false));
  await mine(v.withdrawFor(creator.address));
  await fails(v.withdrawFor(creator.address));
  await backed(v,100n);
});

test("reservations convert once or release capacity and split the booking bond",async()=>{
  const {vault:v,t}=await openRound(ctx,{seats:1,accountLimit:1,agencyLimit:1,budget:usd(100)});
  const i=intent(creator.address,t,2,ZeroAddress,0,1);
  await mine(usdc.connect(creator).approve(v.target,usd(2)));
  await mine(v.connect(creator).book(i.route,1,t.close,"0x","0x",[],empty,"0x"));
  assert.equal(await v.reserved(),usd(100));
  await fails(v.expireBooking(1));
  const receipt=await signRound(sponsor,v,"Entry",i);
  await mine(v.connect(creator).register(i,"0x","0x",[],empty,receipt));
  assert.equal(await v.activeBookings(),0n);
  assert.equal(await v.reserved(),0n);
  assert.equal(await v.creditOf(creator.address),usd("102.05"));
  await backed(v);
  const b=await openRound(ctx);
  await mine(usdc.connect(buyer).approve(b.vault.target,usd(2)));
  const consent=await signRound(creator,b.vault,"Booking",{route:i.route,payer:buyer.address,nonce:3,expiry:t.close});
  await mine(b.vault.connect(buyer).book(i.route,3,t.close,consent,"0x",[],empty,"0x"));
  await jump(provider,Number((await b.vault.bookings(1)).start)+day);
  await mine(b.vault.connect(keeper).expireBooking(1));
  assert.equal(await b.vault.creditOf(keeper.address),usd(1));
  assert.equal(await b.vault.byAccount(i.route.account),0n);
  await fails(b.vault.expireBooking(1));
  await backed(b.vault);
});

test("onchain matching transfers actual receipts and caps gross rewards",async()=>{
  const {vault:v,t}=await openRound(ctx,{mode:1,matchBps:2000,delivery:0});
  await mine(v.connect(creator).register(intent(creator.address,t),"0x","0x",[],empty,"0x"));
  const before=await usdc.balanceOf(sponsor.address);
  await mine(usdc.connect(buyer).approve(v.target,usd(600)));
  await mine(v.connect(buyer).support(1,usd(600)));
  assert.equal(await usdc.balanceOf(sponsor.address),before+usd(600));
  await fails(v.support(1,1));
  await fails(v.finish(1));
  await jump(provider,Number((await v.entry(1)).start)+30*day);
  await fails(v.connect(buyer).support(1,1));
  await mine(v.finish(1));
  assert.equal(await v.earned(),usd(100));
  await mine(v.close());
  await backed(v);
});


test("four distinct service signatures, minimum observation, first worker, partial burn and expiry",async()=>{
  const r=await openRound(ctx,social,policy,keys);
  const v=r.vault;
  const i=intent(creator.address,r.t);
  const [f,sig]=await admission(ctx,r,i,ops);
  await fails(v.connect(creator).register(i,"0x","0x",[],f,concat([sig.slice(0,132),sig.slice(0,132),sig.slice(0,132),sig.slice(0,132)])));
  await fails(v.connect(creator).register(i,"0x","0x",[],{...f,evidence:id("bad")},sig));
  await mine(v.connect(creator).register(i,"0x","0x",[],f,sig));
  const start=Number((await v.entry(1)).start);
  await mine(usdc.approve(orders.target,usd(5)));
  await mine(orders.post(v.target,1,ZeroAddress,usd(5)));
  await fails(orders.settle(1));
  const positive=await measure(ctx,v,1,ops,60000);
  await fails(v.report(1,...positive));
  await jump(provider,start+30*day);
  await mine(v.report(1,...positive));
  await mine(v.report(1,...await measure(ctx,v,1,ops,9000,buyer.address)));
  await fails(v.report(1,...positive));
  await jump(provider,start+33*day);
  await fails(v.report(1,...positive));
  await mine(orders.settle(1));
  assert.equal(await orders.creditOf(keeper.address),usd(5));
  await fails(orders.settle(1));
  await mine(v.connect(keeper).finish(1));
  await mine(v.close());
  assert.equal(await v.earned(),usd(29));
  assert.equal(await v.rebate(),usd("0.58"));
  const supply=await token.totalSupply();
  await mine(token.approve(v.target,klip(3)));
  await fails(v.connect(buyer).redeemDiscount(usd("0.3"),klip(3)));
  await fails(v.redeemDiscount(usd("0.3"),klip(2)));
  await mine(v.redeemDiscount(usd("0.3"),klip(3)));
  assert.equal(await token.totalSupply(),supply-klip(3));
  await jump(provider,await v.rebateDeadline());
  await fails(v.redeemDiscount(1,klip(3)));
  await mine(v.expireDiscount());
  assert.equal(await v.creditOf(dao.target),usd("1.44"));
  await fails(v.expireDiscount());
  await backed(v);
});

test("assigned net bonus pays buyer only, and a missing report leaves all advance risk with buyer",async()=>{
  const r=await openRound(ctx,{...social,advance:true},policy,keys);
  const v=r.vault;
  await enroll(r,creator,1,agency.address,2000);
  const start=await enroll(r,creator,2,agency.address,2000);
  await mine(usdc.connect(buyer).approve(v.target,usd(60)));
  for(const n of [1,2]) {
    const a={id:n,buyer:buyer.address,price:usd(30),maxNet:usd(64),nonce:20+n,expiry:r.t.close};
    const sig=await signRound(creator,v,"Assignment",a);
    await fails(v.connect(agency).sellBonus(a,sig));
    await fails(v.connect(buyer).sellBonus({...a,price:1},sig));
    await mine(v.connect(buyer).sellBonus(a,sig));
    await fails(v.connect(buyer).sellBonus(a,sig));
  }
  await jump(provider,start+30*day);
  await mine(v.report(1,...await measure(ctx,v,1,ops,60000)));
  await jump(provider,start+100*day);
  for(const n of [2,1])await mine(v.connect(keeper).finish(n));
  assert.equal(await v.creditOf(buyer.address),usd(48));
  assert.equal(await v.creditOf(agency.address),usd(20));
  assert.equal(await v.creditOf(creator.address),usd("92.1"));
  assert.equal(await v.earned(),usd(100));
  await mine(v.close());
  await backed(v);
});

test("pool freezes denominator before any allocation, pays exact pro-rata shares and returns dust",async()=>{
  const r=await openRound(ctx,{...social,seats:3,accountLimit:3,pool:true,delivery:0,cap:0,rate:0,
    maxWeight:4,budget:usd(1000),tipAllocate:50000},policy,keys);
  const v=r.vault;
  let start;
  for(const i of [1,2,3]) start=await enroll(r,creator,i);
  await jump(provider,start+30*day);
  for(const i of [1,2,3])await mine(v.report(i,...await measure(ctx,v,i,ops,[1,2,8][i-1])));
  await jump(provider,start+33*day);
  await mine(v.finish(1));
  await fails(v.sealPool());
  await fails(v.allocate(1));
  await mine(v.finish(3));
  await mine(v.finish(2));
  await mine(v.sealPool());
  assert.equal(await v.totalWeight(),7n);
  await fails(v.close());
  for(const n of [3,1,2]) {
    await mine(v.allocate(n));
    assert.equal((await v.entry(n)).gross,[142857142n,285714285n,571428571n][n-1]);
    await fails(v.allocate(n));
    await backed(v);
  }
  await mine(v.close());
  assert.equal(await v.earned(),usd(1000)-2n);
  await backed(v);
});

test("empty reports and expired proof jobs leave a zero-weight pool closable by strangers",async()=>{
  const r=await openRound(ctx,{...social,pool:true,cap:0,rate:0,delivery:0,maxWeight:5},policy,keys);
  const start=await enroll(r);
  await mine(usdc.approve(orders.target,100));
  await mine(orders.post(r.vault.target,1,keeper.address,100));
  await jump(provider,start+365*day);
  const v=r.vault.connect(keeper);
  for(const tx of [()=>v.finish(1),()=>v.sealPool(),()=>v.allocate(1),()=>v.close(),()=>orders.connect(keeper).settle(1)]) {
    await mine(tx());
  }
  assert.equal(await orders.creditOf(sponsor.address),100n);
  assert.equal(await v.earned(),0n);
  assert.equal(await v.creditOf(dao.target),0n);
  await backed(v);
});

test("proof interface binds code hash and action, series exclusivity survives separate clones",async()=>{
  const adapter=await deploy("MockProof",sponsor);
  const proofPolicy={adapter:adapter.target,codehash:keccak256(await provider.getCode(adapter.target))};
  const extra={...social,mode:3,exclusive:true};
  const r=await openRound(ctx,extra,proofPolicy);
  const second=await openRound(ctx,extra,proofPolicy,[],id("next"));
  const i=intent(creator.address,r.t);
  const [fact,digest]=await admission(ctx,r,i,null);
  await fails(r.vault.connect(creator).register(i,"0x","0x",[],fact,ZeroHash));
  await mine(r.vault.connect(creator).register(i,"0x","0x",[],fact,digest));
  await fails(second.vault.connect(creator).register(i,"0x","0x",[],...await admission(ctx,second,i,null)));
  const e=await r.vault.entry(1);
  await jump(provider,Number(e.start)+30*day);
  await mine(r.vault.report(1,...await measure(ctx,r.vault,1,null,80000)));
  await jump(provider,Number(e.start)+33*day);
  await mine(r.vault.finish(1));
  assert.equal(await r.vault.earned(),usd(100));
});

test("smart account creator consent and USDC pull have independent authorization",async()=>{
  const walletKey=testKeys(1)[0];
  const wallet=await deploy("MockWallet",sponsor,walletKey.address);
  const {vault:v,t}=await openRound(ctx);
  const i=intent(wallet.target,t);
  const auth=await signRound(walletKey,v,"Entry",i);
  const receipt=await signRound(sponsor,v,"Entry",i);
  await mine(v.connect(keeper).register(i,auth,"0x",[],empty,receipt));
  await mine(v.connect(buyer).withdrawFor(wallet.target));
  assert.equal(await usdc.balanceOf(wallet.target),usd(100));
});


async function reviewed() {
  const jurors=testKeys(12);
  const r=await openRound(ctx,social,{...policy,panel:jurors.map(k=>k.address),
    deliveryReasons:3,bonusReasons:1,initialFee:usd(5),appealFee:usd(7),challengeBond:usd(3)},[...keys,...jurors]);
  const start=await enroll(r);
  await mine(usdc.connect(challenger).approve(court.target,usd(16)));
  return {v:r.vault,start,jurors};
}
async function ballot(juror,key,index,change=true,reason=0) {
  const wallet=juror.connect(provider);
  await provider.send("hardhat_setBalance",[wallet.address,"0xde0b6b3a7640000"]);
  const root=(await court.cases(key)).root;
  await mine(court.connect(wallet).vote(key,index,change,reason,id("decision"),root));
}

test("bonded delivery review, appeal reversal and accounting for both panels",async()=>{
  const {v,start,jurors}=await reviewed();
  const key=await court.keyOf(v.target,1,false);
  await fails(court.connect(challenger).open(v.target,1,false,3,id("other")));
  await mine(court.connect(challenger).open(v.target,1,false,0,id("objection")));
  await fails(court.connect(challenger).open(v.target,1,false,0,id("again")));
  await mine(court.connect(creator).addEvidence(key,0,id("reply")));
  await jump(provider,start+4*day);
  await fails(v.resolveDelivery(1));
  for(let i=0;i<4;i++)await ballot(jurors[i],key,i);
  assert.equal((await court.cases(key)).rejected,true);
  await assert.rejects(ballot(jurors[0],key,0));
  await jump(provider,start+5*day);
  await mine(usdc.connect(creator).approve(court.target,usd(7)));
  await mine(court.connect(creator).appeal(key,0,id("appeal")));
  await jump(provider,start+7*day);
  await fails(v.resolveDelivery(1));
  for(let i=5;i<10;i++)await ballot(jurors[i],key,i);
  await jump(provider,start+9*day);
  await mine(v.resolveDelivery(1));
  assert.equal((await v.entry(1)).delivered,true);
  assert.equal(await v.earned(),usd(20));
  await mine(court.connect(keeper).settle(key));
  assert.equal(await court.creditOf(creator.address),usd(3));
  assert.equal(await court.creditOf(jurors[0].address),usd("1.25"));
  assert.equal(await court.creditOf(jurors[5].address),usd("1.4"));
  assert.equal(await court.totalCredit(),usd(15));
  assert.equal(await court.outstanding(),0n);
  await fails(court.settle(key));
  await backed(v);
});

test("inactive panels cannot block withdrawals and do not get paid",async()=>{
  const {v,start}=await reviewed();
  const key=await court.keyOf(v.target,1,false);
  await mine(court.connect(challenger).open(v.target,1,false,0,id("case")));
  await jump(provider,start+6*day);
  await mine(v.connect(keeper).resolveDelivery(1));
  await jump(provider,start+90*day);
  await mine(v.connect(keeper).finish(1));
  await mine(v.connect(keeper).close());
  await mine(v.withdrawFor(creator.address));
  assert.equal(await v.earned(),usd(20));
  await mine(court.settle(key));
  assert.equal(await court.creditOf(challenger.address),usd(5));
  assert.equal(await court.creditOf(creator.address),usd(3));
  await backed(v);
});

test("successful bonus challenge leaves irrevocable delivery, credits challenger and refunds remainder",async()=>{
  const {v,start,jurors}=await reviewed();
  await jump(provider,start+30*day);
  await mine(v.report(1,...await measure(ctx,v,1,ops,1000000)));
  await jump(provider,start+33*day);
  const key=await court.keyOf(v.target,1,true);
  await mine(court.connect(challenger).open(v.target,1,true,0,id("traffic")));
  await jump(provider,start+37*day);
  for(let i=0;i<4;i++)await ballot(jurors[i],key,i);
  await jump(provider,start+39*day);
  await mine(v.connect(keeper).finish(1));
  await mine(v.close());
  await mine(court.settle(key));
  assert.equal(await v.earned(),usd(20));
  assert.equal(await court.creditOf(challenger.address),usd(3));
  assert.equal(await v.creditOf(creator.address),usd(20));
  await backed(v);
});

async function power(amount=klip(6000000)) {
  await mine(token.approve(lock.target,amount));
  await mine(lock.deposit(amount));
  await mine(lock.delegate(sponsor.address));
  await fails(lock.activate(1));
  await jump(provider,(await lock.positions(1)).ready);
  await mine(lock.connect(keeper).activate(1));
  assert.equal(await lock.getVotes(sponsor.address),amount);
  await fails(lock.transfer(buyer.address,1));
}
const params=(updates={})=>({action:1,recipient:ZeroAddress,amount:0,
  next:{gross:500,discount:100,quote:11n*10n**12n,...updates},description:id("future fees")});
const grant=amount=>({action:0,recipient:creator.address,amount,next:zeros,description:id("audits")});

test("mature locks, historical votes, exit cooldown and immutable live fee terms",async()=>{
  await fails(dao.propose(params()));
  await power();
  await fails(dao.propose(params({discount:101})));
  await fails(dao.propose(params({gross:700})));
  await mine(dao.propose(params()));
  const p=await dao.proposals(1);
  await fails(dao.vote(1,1));
  const old=await openRound(ctx);
  await jump(provider,Number(p.snapshot)+1);
  await mine(lock.requestExit(1));
  assert.equal(await lock.getVotes(sponsor.address),0n);
  await fails(lock.release(1));
  await mine(dao.vote(1,1));
  await fails(dao.vote(1,1));
  await fails(dao.queue(1));
  await jump(provider,p.end);
  await mine(dao.connect(keeper).queue(1));
  await fails(dao.execute(1));
  await jump(provider,(await dao.proposals(1)).eta);
  await mine(dao.connect(keeper).execute(1));
  await fails(dao.execute(1));
  const fresh=await openRound(ctx);
  assert.equal((await old.vault.fees()).gross,600n);
  assert.equal((await fresh.vault.fees()).gross,500n);
  assert.equal((await fresh.vault.fees()).quote,11n*10n**12n);
  await jump(provider,(await lock.positions(1)).withdrawAt);
  await mine(lock.connect(creator).release(1));
  await fails(lock.release(1));
  assert.equal(await token.balanceOf(lock.target),0n);
});

test("late quorum extends voting, grants are rate limited and expire",async()=>{
  await power();
  await mine(usdc.transfer(dao.target,usd(1200)));
  await mine(dao.propose(grant(usd(100))));
  await mine(dao.propose(grant(1)));
  const earlyEnd=Number((await dao.proposals(1)).end);
  await jump(provider,earlyEnd-day);
  for(const n of [1,2]) await mine(dao.vote(n,1));
  assert.equal((await dao.proposals(1)).end,BigInt(earlyEnd+2*day));
  await jump(provider,(await dao.proposals(2)).end);
  for(const n of [1,2])await mine(dao.queue(n));
  await jump(provider,(await dao.proposals(2)).eta);
  await mine(dao.execute(1));
  await mine(usdc.transfer(dao.target,usd(1200)));
  await fails(dao.execute(2));
  await jump(provider,Number((await dao.proposals(2)).eta)+7*day);
  await fails(dao.execute(2));
  assert.equal(await usdc.balanceOf(dao.target),usd(2300));
});

test("thin participation cannot pass even with unanimous locked votes",async()=>{
  await power(klip(1000));
  await mine(dao.propose(grant(1)));
  const p=await dao.proposals(1);
  await jump(provider,Number(p.snapshot)+1);
  await mine(dao.vote(1,1));
  await jump(provider,p.end);
  await fails(dao.queue(1));
});


test("the depositor cannot implicitly approve receipts as the agency",async()=>{
  const {vault:v,t}=await openRound(ctx);
  const i=intent(creator.address,t,1,sponsor.address,2000);
  const sig=await signRound(sponsor,v,"Entry",i);
  await fails(v.connect(creator).register(i,"0x",sig,[],empty,sig));
  await backed(v);
});

test("threshold operators cannot be repeated or consent for another round",async()=>{
  const t=terms(await now(provider),social);
  const r=rules(policy);
  const [hash,cost]=await factory.preview(sponsor.address,t,r,ZeroHash);
  await mine(usdc.approve(factory.target,cost));
  const auth=keys.map(k=>keySign(k,hash));
  await fails(factory.createRound(t,r,ZeroHash,hash,cost,auth));
  const doubled=[keys[0],keys[0],...keys.slice(2)];
  const repeated=rules({operators:doubled.map(w=>w.address)});
  const [bad]=await factory.preview(sponsor.address,t,repeated,ZeroHash);
  const digest=await court.consentDigest(bad);
  await fails(factory.createRound(t,repeated,ZeroHash,bad,cost,doubled.map(w=>keySign(w,digest))));
});

test("a delivery rejection releases the entire reservation and no measurement job is paid",async()=>{
  const {v,start,jurors}=await reviewed();
  await mine(court.connect(challenger).open(v.target,1,false,0,id("not licensed")));
  const key=await court.keyOf(v.target,1,false);
  await jump(provider,start+4*day);
  await assert.rejects(ballot(jurors[0],key,0,true,1));
  for(let i=0;i<4;i++)await ballot(jurors[i],key,i);
  await jump(provider,start+45*day);
  await mine(v.connect(keeper).finish(1));
  await mine(v.connect(buyer).close());
  assert.equal(await v.earned(),0n);
  assert.equal(await v.reserved(),0n);
  assert.equal(await v.creditOf(keeper.address),usd("0.05"));
  assert.equal(await v.creditOf(sponsor.address),usd("212.25"));
  await mine(court.settle(key));
  await backed(v);
});

test("late timeouts settle many entries in reverse order and conserve every micro-unit",async()=>{
  const n=12,cap=100000003n,base=9876543n,rate=2345678n;
  const r=await openRound(ctx,{...social,cap,delivery:base,rate,seats:n,accountLimit:n,agencyLimit:n,
    budget:cap*BigInt(n),tipDelivery:0,tipMeasure:0},policy,keys);
  const v=r.vault;
  let start,earned=0n,cuts=0n;
  for(let i=1;i<=n;i++){
    start=await enroll(r,creator,i,agency.address,1777);
    assert.equal(await v.reserved(),BigInt(i)*(cap-base));
    await backed(v);
  }
  await jump(provider,start+day*30);
  for(let i=1;i<=n;i++){
    const units=(i*13331)%77213;
    const gross=base+BigInt(units)*rate/1000n;
    const award=i%4===0?base:gross>cap?cap:gross;
    earned+=award;
    cuts+=award*1777n/10000n;
    if(i%4!==0)await mine(v.report(i,...await measure(ctx,v,i,ops,units)));
  }
  await jump(provider,start+200*day);
  for(let i=n;i>0;i--){
    await mine(v.connect(buyer).finish(i));
    await backed(v);
  }
  await mine(v.connect(keeper).close());
  assert.equal(await v.earned(),earned);
  assert.equal(await v.creditOf(agency.address),cuts);
  assert.equal(await v.creditOf(creator.address),earned-cuts);
  assert.equal(await v.creditOf(sponsor.address),r.funding-earned-earned*600n/10000n);
  await backed(v);
});

test("keeper retries a blocked payout, processes bookings, cases and orders, and never double pays",async()=>{
  const {v,start}=await reviewed();
  await mine(court.connect(challenger).open(v.target,1,false,0,id("case")));
  const pool=await openRound(ctx,{mode:2,pool:true,cap:0,delivery:0,maxWeight:1000,
    tipAllocate:usd("0.10")},policy,keys);
  await enroll(pool,creator);
  const last=await enroll(pool,buyer,2);
  await mine(usdc.approve(orders.target,usd(5)));
  await mine(orders.post(pool.vault.target,1,ZeroAddress,usd(3)));
  await mine(orders.post(pool.vault.target,2,ZeroAddress,usd(2)));
  const idle=await openRound(ctx);
  const {route}=intent(creator.address,idle.t);
  await mine(usdc.connect(creator).approve(idle.vault.target,usd(2)));
  await mine(idle.vault.connect(creator).book(route,1,idle.t.close,"0x","0x",[],empty,"0x"));
  const pending=await sweep(ctx);
  assert.deepEqual(pending.failed,[]);
  assert.deepEqual(pending.actions.map(a=>a.method),["withdrawFor","withdrawFor"]);
  assert.equal(await v.closed(),false);
  assert.equal(await idle.vault.activeBookings(),1n);
  await jump(provider,start+7*day);
  const afterCase=await sweep(ctx);
  assert.deepEqual(afterCase.failed,[]);
  for (const method of ["settle","expireBooking","resolveDelivery","close"])
    assert.ok(afterCase.actions.some(a=>a.method===method));
  assert.equal(await court.outstanding(),0n);
  assert.equal(await idle.vault.ledger(),0n);
  await jump(provider,last+30*day);
  await mine(pool.vault.report(1,...await measure(ctx,pool.vault,1,ops,500)));
  await mine(usdc.blockAccount(creator.address,true));
  await jump(provider,last+34*day);
  const result=await sweep(ctx);
  assert.equal(result.failed.length,1);
  assert.equal(result.failed[0].arg,creator.address);
  assert.equal(await orders.funded(),0n);
  assert.equal(await orders.totalCredit(),0n);
  assert.equal(await pool.vault.creditOf(creator.address),usd(200));
  assert.equal(await pool.vault.allocated(),2n);
  assert.equal(await pool.vault.closed(),true);
  assert.equal(await v.closed(),true);
  const before=await usdc.balanceOf(creator.address);
  await mine(usdc.blockAccount(creator.address,false));
  const retry=await sweep({...ctx,keeper:buyer});
  assert.deepEqual(retry.failed,[]);
  assert.deepEqual(retry.actions.map(a=>a.method),["withdrawFor"]);
  assert.equal(await usdc.balanceOf(creator.address)-before,usd(200));
  await jump(provider,last+70*day);
  const final=await sweep(ctx);
  assert.deepEqual(final.failed,[]);
  assert.equal(final.actions.filter(a=>a.method==="expireDiscount").length,2);
  assert.deepEqual((await sweep(ctx)).actions,[]);
  for(const vault of [v,pool.vault,idle.vault]) {
    await backed(vault);
    assert.equal(await vault.ledger(),0n);
  }
});

test("seeded cross-round accounting, including a 100,000-seat 10 million mock USDC budget",async()=>{
  let seed=0x4b4c4950;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
  await mine(usdc.mint(sponsor.address,usd(11000000)));
  await mine(usdc.mint(buyer.address,usd(500000)));
  const accounts=[sponsor,creator,buyer,keeper,dao];
  const balances=()=>Promise.all(accounts.map(a=>usdc.balanceOf(a.address??a.target)));
  const expected=await balances();
  const rounds=[];
  for (let i=0;i<8;i++) {
    const seats=i===0?100000:3+rand(5);
    const cap=i===0?usd(100):BigInt(1+rand(1000000000));
    const budget=cap*BigInt(seats);
    const matchBps=1+rand(2000), tipMeasure=BigInt(rand(50001));
    const round=await openRound(ctx,{mode:1,seats,accountLimit:seats,budget,cap,delivery:0,
      matchBps,tipDelivery:0,tipMeasure});
    const {vault:v,t,funding}=round;
    const count=1+rand(Math.min(seats,5));
    await mine(usdc.connect(buyer).approve(v.target,usd(50000)));
    let gross=0n;
    for (let j=1;j<=count;j++) {
      await mine(v.connect(creator).register(intent(creator.address,t,j),"0x","0x",[],empty,"0x"));
      const support=BigInt(rand(4000000000));
      if (support>0n) await mine(v.connect(buyer).support(j,support));
      const raw=support*BigInt(matchBps)/10000n;
      gross+=raw<cap?raw:cap;
      expected[0]+=support;
      expected[2]-=support;
      await backed(v);
    }
    const tips=BigInt(count)*tipMeasure;
    const fee=gross*600n/10000n;
    expected[0]-=gross+tips+fee;
    expected[1]+=gross;
    expected[3]+=tips;
    expected[4]+=fee;
    assert.equal(await v.ledger(),funding);
    rounds.push({v,gross,count});
  }
  await jump(provider,(await now(provider))+31*day);
  // An unrelated account settles a random subset first. A restarted keeper
  // has to discover partial progress, including credit owed to that account.
  for (const {v,count} of rounds) for(let j=count;j>0;j--) {
    if (rand(3)!==0) continue;
    await mine(v.connect(creator).finish(j));
    const tip=(await v.terms()).tipMeasure;
    expected[1]+=tip;
    expected[3]-=tip;
    await backed(v);
  }
  const pass=await sweep(ctx);
  assert.deepEqual(pass.failed,[]);
  for(const {v,gross} of rounds) {
    assert.equal(await v.earned(),gross);
    assert.equal(await v.closed(),true);
    assert.equal(await v.ledger(),gross*200n/10000n);
    await backed(v);
  }
  await jump(provider,(await now(provider))+31*day);
  assert.deepEqual((await sweep(ctx)).failed,[]);
  for (const {v} of rounds) {
    assert.equal(await v.ledger(),0n);
    await backed(v);
  }
  assert.deepEqual(await balances(),expected);
});
