// Browser lab for an isolated in-process Hardhat network. No arbitrary RPC, wallets or external assets.
import http from "node:http";
import {readFileSync} from "node:fs";
import {formatUnits,id,ZeroAddress} from "ethers";
import {localChain,stack,mine,signRound,openRound,testKeys,intent,now,jump,admission,keySign,usd,klip,day} from "./chain.js";

import {policyHash,firstDay,identity,prepareReport,assembleProof} from "../oracle/reports.js";
import {samplePacket} from "./fixtures.js";
import {reviewQueue} from "../oracle/queue.js";

const chain=await localChain();
const ctx=await stack(chain);
const {provider,sponsor,creator,agency,buyer,keeper,token,usdc,lock,dao,factory}=ctx;
const actors={Creator:creator.address,Agency:agency.address,Sponsor:sponsor.address,
  Keeper:keeper.address,Treasury:dao.target};
const fmt=n=>formatUnits(n,6);
const stamp=async()=>now(provider);
const host="127.0.0.1:4173";
const keys=testKeys(5),panel=testKeys(12);
let session,round,creatorCut,baseline;
async function fresh(){
  if(baseline!==undefined) await provider.send("evm_revert",[baseline]);
  baseline=await provider.send("evm_snapshot",[]);
  session={step:0,events:[],accounts:actors,dao:dao.target,factory:factory.target,paid:{},credits:{}};
  round=undefined;
}
await fresh();

async function state(){
  const v=round?.vault;
  if(v){
    session.credits=Object.fromEntries(await Promise.all(Object.entries(actors).map(async ([who,addr])=>
      [who,fmt(await v.creditOf(addr))])));
    session.earned=fmt(await v.earned());
    session.vault=v.target;
    session.available=fmt(await v.reserved());
    session.held=fmt(await usdc.balanceOf(v.target));
    session.accounted=fmt(await v.ledger());
    session.rebate=fmt(await v.rebate());
  }
  session.treasury=fmt(await usdc.balanceOf(dao.target));
  session.block=await provider.getBlockNumber();
  session.clock=await stamp();
  return session;
}
function log(label,receipt){
  session.events.unshift({label,hash:receipt.hash,gas:Number(receipt.gasUsed),block:receipt.blockNumber});
}
async function tx(label,submission){log(label,await mine(submission));}
async function record(views,pattern,events) {
  if(pattern==="unavailable")events=null;
  if(!Number.isSafeInteger(views)||views<0||views>1e9||
     (events!=null&&(!Number.isSafeInteger(events)||events<0||events>3e9)))throw Error("Check the simulated counts.");
  const v=round.vault;
  const packet=samplePacket(session.mode,session.start,views,{pattern,events,revision:await stamp()});
  const reading=await prepareReport(v,1,packet,keeper.address);
  const signatures=keys.slice(0,4).map(k=>keySign(k,reading.digest));
  const proof=assembleProof(reading,signatures,keys.map(k=>k.address));
  await tx("Four operators signed "+views.toLocaleString("en-US")+" eligible units",v.report(1,reading.fact,proof));
  const signal=await ctx.court.signals(v.target,1);
  if(signal.root!==reading.root||Number(signal.flags)!==reading.diagnostics.flags)throw Error("Signal mismatch");
  session.analysis={...reading.diagnostics,views,revision:Number(signal.revision),
    points:packet.series?.points.map(p=>p.views)??[],root:signal.root};
  session.inQueue=(await reviewQueue(v,ctx.court)).items.some(item=>item.review);
}
const stepActions=[
  async ({cut,mode})=>{
    if(![4,5,6].includes(mode))throw Error("Select a platform.");
    session.mode=mode;
    if(!Number.isInteger(cut)||cut<0||cut>30)throw Error("Commission must be between 0 and 30.");
    creatorCut=cut*100;
    round=await openRound(ctx,{mode,policy:policyHash,delivery:usd(20),rate:usd(1),tipMeasure:usd("0.1"),commission:3000},
      {operators:keys.map(k=>k.address),panel:panel.map(p=>p.address),bonusReasons:1,
       challengeBond:usd(3),initialFee:usd(5),appealFee:usd(7)},[...keys,...panel]);
    log("Round funded with "+fmt(round.funding)+" USDC",round.receipt);
    session.cut=cut;
  },
  async ()=>{
    const v=round.vault, o=intent(creator.address,round.t,1,creatorCut?agency.address:ZeroAddress,creatorCut);
    const ids=identity(session.mode,"1234","1001");
    o.post=ids.post;
    o.route.account=ids.account;
    const consent=await signRound(creator,v,"Entry",o);
    const route=creatorCut?await signRound(agency,v,"Entry",o):"0x";
    await tx("Edit accepted and delivery earned",v.connect(keeper).register(o,consent,route,[],
      ...await admission(ctx,round,o,keys.slice(0,4))));
  },
  async ({views,missing,pattern,events})=>{
    session.start=Number((await round.vault.entry(1)).start);
    await jump(provider,session.start+firstDay[session.mode]*day);
    if(!missing)await record(views,pattern,events);
    session.missing=!!missing;
    session.pattern=pattern;
    session.interactions=events;
  },
  async ({correct,revised})=>{
    const v=round.vault;
    if(correct){
      await tx("Creator requested a correction",v.connect(creator).requestCorrection(1,id("check coverage")));
      await record(revised,session.pattern,session.interactions);
      session.missing=false;
    }
    const {start,missing}=session;
    // The demo files no bonded dispute. Flags alone never change a payout.
    await jump(provider,start+43*day);
    await tx(missing?"No report · delivery preserved":"Performance finalized",v.connect(keeper).finish(1));
    await tx("Refund and fees credited",v.connect(keeper).close());
  },
  async ({burn})=>{
    const v=round.vault;
    if(burn){
      const amount=await v.rebate(),cost=amount*(await v.fees()).quote;
      await mine(token.approve(v.target,cost));
      await tx("Burned "+formatUnits(cost,18)+" KLIPD",v.redeemDiscount(amount,cost));
    }else{
      await jump(provider,await v.rebateDeadline());
      await tx("Discount expired",v.connect(keeper).expireDiscount());
    }
  },
  async ()=>{
    const v=round.vault;
    for(const [name,addr] of Object.entries(actors)){
      const amount=await v.creditOf(addr);
      session.paid[name]=fmt(amount);
      if(amount)await tx(name+" withdrew "+fmt(amount)+" USDC",v.connect(keeper).withdrawFor(addr));
    }
    if(await usdc.balanceOf(v.target)!==0n||await v.ledger()!==0n)throw Error("Reconciliation failed");
  },
  async ()=>{
    await mine(token.approve(lock.target,klip(3000000)));
    await tx("Locked 3M local KLIPD",lock.deposit(klip(3000000)));
    await mine(lock.delegate(sponsor.address));
    await jump(provider,(await lock.positions(1)).ready);
    await tx("Voting power activated after 14 days",lock.activate(1));
    const amount=(await usdc.balanceOf(dao.target))/12n;
    session.grant=fmt(amount);
    await tx("Grant proposed",dao.propose({action:0,recipient:buyer.address,amount,
      next:{gross:0,discount:0,quote:0},description:id("test security grant")}));
  },
  async ({yes})=>{
    const p=await dao.proposals(1);
    await jump(provider,Number(p.snapshot)+1);
    await tx(yes?"Voted for":"Voted against",dao.vote(1,yes?1:0));
    await jump(provider,p.end);
    if(yes)await tx("Grant queued",dao.connect(keeper).queue(1));
    session.yes=!!yes;
  },
  async ()=>{
    if(session.yes){
      await jump(provider,(await dao.proposals(1)).eta);
      await tx("Grant executed after 14 days",dao.connect(keeper).execute(1));
    } else {
      const blocked=await dao.queue.staticCall(1).then(()=>false,()=>true);
      if(!blocked)throw Error("Unexpected approval");
      session.rejected=true;
    }
  }
];

const files = {"/":["lab/index.html","text/html"],"/lab.js":["lab/lab.js","text/javascript"],
  "/lab.css":["lab/lab.css","text/css"],"/logo.svg":["docs/art/klipd.svg","image/svg+xml"],
  "/inter.woff2":["docs/art/inter-400.woff2","font/woff2"]};
let busy=false;
const server=http.createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; form-action 'none'; object-src 'none'");
  res.setHeader("X-Content-Type-Options","nosniff");
  const reply=(status,payload)=>{
    res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(payload));
  };
  if(req.headers.host!==host) return reply(403,{});
  if(req.method==="GET"&&Object.hasOwn(files,req.url)){
    const [file,type]=files[req.url];
    res.writeHead(200,{"Content-Type":type});return res.end(readFileSync(file));
  }
  if(!["/state","/step","/reset"].includes(req.url)||req.method!=="POST"||
     req.headers.origin!=="http://"+host||req.headers["content-type"]!=="application/json")return reply(403,{});
  if(busy)return reply(409,{error:"A transaction is still running."});
  busy=true;
  try{
    let data="";
    for await(const chunk of req){data+=chunk;if(data.length>1024)throw Error("Request too large");}
    const input=JSON.parse(data);
    if(req.url==="/reset")await fresh();
    if(req.url==="/step"){
      if(input.step!==session.step||session.step>=stepActions.length)throw Error("Refresh the page for current state.");
      const save=await provider.send("evm_snapshot",[]);
      const old=structuredClone(session),previous=round;
      try {await stepActions[session.step](input);session.step++;}
      catch(err){await provider.send("evm_revert",[save]);session=old;round=previous;throw err;}
    }
    reply(200,await state());
  } catch(err){reply(400,{error:err.shortMessage||err.message});}
  finally{busy=false;}
});
server.listen(4173,"127.0.0.1",()=>console.log("Disposable Hardhat lab ready at http://"+host));
process.on("SIGINT",async()=>{server.close();await chain.stop();});
