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
function draw(s) {
  step=s.step;
  const stages=[
    ["Fund a campaign","Deposit 212.30 mock USDC for two 100 USDC places, fees and keeper work. Set the commission for one creator.","Create funded round"],
    ["Register a clip", "A creator signs an entry with "+s.cut+"% agency commission. Four local operators attest to delivery. A separate keeper submits the work.","Sign and register"],
    ["Measure performance","Delivery pays 20 USDC. Pay another 1 USDC per 1,000 qualifying views, capped at 80 more. The lab advances 33 days.","Finalize and close"],
    ["Settle the fee","The sponsor can burn "+fmt(Number(s.rebate)*10)+" KLIPD to recover "+fmt(s.rebate)+" mock USDC or let the discount expire.","Apply fee decision"],
    ["Withdraw balances","A keeper calls each withdrawal. USDC can only go to the recorded recipients.","Pay all recipients"],
    ["Propose a grant","Lock 3 million disposable KLIPD, advance 14 days and propose a grant of one twelfth of treasury cash.","Lock and propose"],
    ["Cast a vote","Advance the voting window and vote on the "+fmt(s.grant)+" mock USDC grant. The test voter has enough power to pass it.","Vote and close voting"],
    [s.yes?"Execute the grant":"Verify rejection",s.yes?"Advance the 14-day delay. A third party submits the approved grant.":"Check that the rejected grant cannot enter the execution queue.",s.yes?"Advance and execute":"Check rejection"],
    ["Round complete",s.rejected?"The grant was rejected. All campaign funds have been paid out.":"The grant executed. All campaign funds have been paid out.","Run another scenario"]
  ];
  el("steps").replaceChildren(...Array.from({length:8},(_,i)=>item("i","",i<step?"done":"")));
  el("stage").textContent=step===8?"VERIFIED":"STEP "+(step+1)+" / 8";
  [el("title").textContent,el("description").textContent,el("action").textContent]=stages[step];
  for(const [field,index] of Object.entries({commission:0,measure:2,discount:3,ballot:6}))el(field).hidden=step!==index;
  el("amount").textContent=fmt(s.held);
  el("ledger").replaceChildren(row("Total obligations",fmt(s.accounted)),row("Unpaid reservations",fmt(s.available)),row("Gross awards",fmt(s.earned)),row("Discount available",fmt(s.rebate)));
  el("credits").textContent=step>=5?"Paid by the vault":"Available credits";
  el("shares").replaceChildren(...Object.keys(s.accounts).map(k=>row(k,fmt((step>=5?s.paid:s.credits)[k]))));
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
      body:JSON.stringify({step,views:Number(el("views").value),cut:Number(el("cut").value),
        missing:el("missing").checked,burn:el("burn").checked,yes:el("yes").checked})});
    const state=await response.json();
    if(!response.ok)throw Error(state.error||"Could not reach the local chain.");
    draw(state);
    el("feedback").textContent="";
    if(path==="/reset")window.scrollTo(0,0);
  }catch(error){el("feedback").textContent=error.message;}
  finally{el("action").disabled=el("reset").disabled=false;}
}
el("action").onclick=()=>update(step===8?"/reset":"/step");
el("reset").onclick=()=>update("/reset");
el("missing").onchange=()=>{el("views").disabled=el("missing").checked;};
update("/state");
