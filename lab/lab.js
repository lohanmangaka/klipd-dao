const el = id => document.getElementById(id);
let step;
const fmt = n => Number(n || 0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:6});
function item(tag,value,cls) {
  const x=document.createElement(tag);
  if(cls)x.className=cls;
  x.textContent=value;
  return x;
}
function row(label,value) {
  const r=item("div","","row");
  r.append(item("span",label),item("b",value));
  return r;
}
function drawSignals(s) {
  el("analysis").hidden=s.step<3;
  el("series").replaceChildren();
  const box=el("signals");box.replaceChildren();
  const a=s.analysis;
  el("outcome").className=s.inQueue?"review":"";
  if(!a) {
    el("outcome").textContent="No verified report";
    box.append(item("p","Missing evidence is not proof of fraud. Delivery is protected."));
    return;
  }
  el("outcome").textContent=s.inQueue?"Review suggested":a.unavailable.length?"Limited coverage":"No review signals";
  if(a.points.length){
    const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg");
    svg.setAttribute("viewBox","0 0 400 112");svg.setAttribute("role","img");
    svg.setAttribute("aria-label","Cumulative views, sampled once per minute over 20 minutes");
    const max=Math.max(...a.points,1);
    const points=a.points.map((v,i)=>[4+i*392/(a.points.length-1),90-84*v/max].join(",")).join(" ");
    const path=document.createElementNS(ns,"polyline");
    path.setAttribute("points",points);path.setAttribute("fill","none");
    path.setAttribute("stroke",s.inQueue?"#ffc67e":"#4ce37a");path.setAttribute("stroke-width","3");
    svg.append(path);
    for(const [x,label] of [[4,"0 min"],[178,"10 min"],[348,"20 min"]]){
      const text=document.createElementNS(ns,"text");text.textContent=label;
      text.setAttribute("x",x);text.setAttribute("y",109);text.setAttribute("fill","#abb8ae");
      text.setAttribute("font-size",12);svg.append(text);
    }
    el("series").append(svg);
  }
  const labels={BURST_STOP:"At least 100k in 60 seconds, then flat for 15 minutes.",
    LOW_ENGAGEMENT:"Engagement below 0.5% with at least 10k views.",
    VIEW_DROP:"Views fell at least 10% and 1,000 between readings.",
    INTERACTION_DROP:"Interactions fell at least 25% and 100 between readings.",
    NO_MINUTE_WINDOW:"No suitable minute-level window.",
    NO_ENGAGEMENT_TEST:"No comparable interactions or too few views to evaluate."};
  box.append(row("Eligible views",a.views.toLocaleString("en-US")),
    row("Engagement",a.engagementBps==null?"Unavailable":(a.engagementBps/100).toFixed(2)+"%"));
  for(const reason of [...a.reasons,...a.unavailable])box.append(item("p",labels[reason]));
  box.append(item("p","Only a substantiated case can reject a reported bonus. Flags alone do not change rewards."),
    item("p","Evidence commitment"),item("code",a.root));
}
function draw(s) {
  step=s.step;
  const stages=[
    ["Fund a campaign","Deposit 212.30 mock USDC for two 100 USDC places, fees and keeper work. Set the commission for one creator.","Create funded round"],
    ["Register a clip", "A creator signs an entry with "+s.cut+"% agency commission. Four local operators attest to delivery. A separate keeper submits the work.","Sign and register"],
    ["Measure performance",({4:"Instagram organic plays",5:"Shorts swipe engaged views",6:"TikTok One non-Spark plays"})[s.mode]+". Delivery pays 20 USDC plus 1 per 1,000 eligible units, up to 80 more.","Check the report"],
    ["Review the evidence","The creator can request a replacement until day 40. This simulation skips to day 43 without a bonded challenge.","Finalize and close"],
    ["Settle the fee","The sponsor can burn "+fmt(Number(s.rebate)*10)+" KLIPD to recover "+fmt(s.rebate)+" mock USDC or let the discount expire.","Apply fee decision"],
    ["Withdraw balances","A keeper calls each withdrawal. USDC can only go to the recorded recipients.","Pay all recipients"],
    ["Propose a grant","Lock 3 million disposable KLIPD, advance 14 days and propose a grant of one twelfth of treasury cash.","Lock and propose"],
    ["Cast a vote","Advance the voting window and vote on the "+fmt(s.grant)+" mock USDC grant. The test voter has enough power to pass it.","Vote and close voting"],
    [s.yes?"Execute the grant":"Verify rejection",s.yes?"Advance the 14-day delay. A third party submits the approved grant.":"Check that the rejected grant cannot enter the execution queue.",s.yes?"Advance and execute":"Check rejection"],
    ["Round complete",s.rejected?"The grant was rejected. All campaign funds have been paid out.":"The grant executed. All campaign funds have been paid out.","Run another scenario"]
  ];
  el("steps").replaceChildren(...Array.from({length:9},(_,i)=>item("i","",i<step?"done":"")));
  el("stage").textContent=step===9?"VERIFIED":"STEP "+(step+1)+" / 9";
  [el("title").textContent,el("description").textContent,el("action").textContent]=stages[step];
  for(const [field,index] of Object.entries({commission:0,measure:2,correction:3,discount:4,ballot:7}))el(field).hidden=step!==index;
  drawSignals(s);
  el("amount").textContent=fmt(s.held);
  el("ledger").replaceChildren(row("Total obligations",fmt(s.accounted)),row("Unpaid reservations",fmt(s.available)),row("Gross awards",fmt(s.earned)),row("Discount available",fmt(s.rebate)));
  el("credits").textContent=step>=6?"Paid by the vault":"Available credits";
  el("shares").replaceChildren(...Object.keys(s.accounts).map(k=>row(k,fmt((step>=6?s.paid:s.credits)[k]))));
  el("treasury").replaceChildren(row("Treasury USDC",fmt(s.treasury)),row("Proposed grant",fmt(s.grant)));
  el("contracts").replaceChildren(row("Block",s.block),row("Chain date",new Date(s.clock*1000).toISOString().slice(0,10)));
  for(const k of ["factory","dao","vault"])if(s[k])el("contracts").append(item("p",k.toUpperCase()),item("code",s[k]));
  el("history").replaceChildren(...s.events.map(e=>{
    const n=item("article","");
    n.append(row(e.label,e.gas.toLocaleString()+" gas"),item("code",e.hash));
    return n;
  }));
  if(!s.events.length)el("history").append(item("p","Fund a round to see transaction hashes and gas use."));
}
async function update(path) {
  el("action").disabled=el("reset").disabled=true;
  el("feedback").textContent="Waiting for Hardhat…";
  try {
    const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({step,views:el("views").valueAsNumber,cut:el("cut").valueAsNumber,
        mode:Number(el("source").value),pattern:el("pattern").value,events:el("events").value===""?-1:el("events").valueAsNumber,
        correct:el("correct").checked,revised:el("revised").valueAsNumber,
        missing:el("missing").checked,burn:el("burn").checked,yes:el("yes").checked})});
    const state=await response.json();
    if(!response.ok)throw Error(state.error||"Could not reach the local chain.");
    if(path==="/reset"){
      el("correct").checked=false;el("revised").disabled=true;
      el("missing").checked=false;toggleInputs();
    }
    draw(state);
    el("feedback").textContent="";
    if(path==="/reset")window.scrollTo(0,0);
  }catch(error){el("feedback").textContent=error.message;}
  finally{el("action").disabled=el("reset").disabled=false;}
}
el("action").onclick=()=>update(step===9?"/reset":"/step");
el("reset").onclick=()=>update("/reset");
function toggleInputs() {
  el("views").disabled=el("missing").checked;
  el("events").disabled=el("missing").checked||el("pattern").value==="unavailable";
}
el("missing").onchange=toggleInputs;
el("correct").onchange=()=>{el("revised").disabled=!el("correct").checked;};
el("pattern").onchange=()=>{
  const preset={steady:[60000,1200],stop:[100000,400],viral:[130000,1800],drop:[75000,1200],
    unavailable:[60000,0]}[el("pattern").value];
  el("views").value=preset[0];el("events").value=preset[1];toggleInputs();
};
update("/state");
