import {describe} from "./signals.js";
import {policyHash} from "./reports.js";

// Re-read the latest state at one block so a superseded warning is never counted
// twice. Page by entry ID. Aggregate only within a single campaign.
export async function reviewQueue(vault,court,{first=1,limit=100,blockTag}={}) {
  if(!Number.isSafeInteger(first)||first<1||!Number.isSafeInteger(limit)||limit<1||limit>250)
    throw Error("Invalid page");
  const provider=vault.runner.provider;
  const block=await provider.getBlock(blockTag??"latest");
  const opts={blockTag:block.number};
  const t=await vault.terms(opts);
  if(t.mode<4n||t.policy!==policyHash||await vault.court(opts)!==court.target||
     await court.bound(vault.target,opts)!==await vault.termsHash(opts))throw Error("Unrecognized analytics vault");
  const size=Number(await vault.registered(opts));
  const items=[];
  for(let i=first;i<=Math.min(first+limit-1,size);i++) {
    const [e,signal,request]=await Promise.all([vault.entry(i,opts),court.signals(vault.target,i,opts),vault.correction(i,opts)]);
    if(e.done && !e.delivered)continue;
    const status=describe(Number(signal.flags));
    const cutoff=Number(e.start)+40*86400;
    const missing=signal.revision===0n && block.timestamp>=cutoff;
    if(!status.review && !missing && BigInt(request)===0n)continue;
    items.push({entry:i,account:e.route.account,revision:Number(signal.revision),...status,missing,
      correctionRequested:BigInt(request)!==0n,correctionOpen:!e.done&&block.timestamp>=Number(e.start)+30*86400&&block.timestamp<cutoff,
      settled:e.done,deadline:cutoff});
  }
  return {vault:vault.target,block:block.number,items,next:first+limit<=size?first+limit:null};
}

export function accounts(pages) {
  const byAccount=new Map();
  let last=0;
  for(const page of pages) {
    if(page.vault!==pages[0].vault||page.block!==pages[0].block)throw Error("Mixed campaigns or blocks");
    for(const item of page.items) {
      if(item.entry<=last)throw Error("Duplicate or unordered entry");
      last=item.entry;
      if(!item.review)continue;
      const ids=byAccount.get(item.account)??[];
      ids.push(item.entry);
      byAccount.set(item.account,ids);
    }
  }
  return [...byAccount].map(([account,entries])=>({account,entries,repeat:entries.length>=2}));
}
