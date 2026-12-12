import {TypedDataEncoder,AbiCoder,ZeroHash,id,keccak256,isHexString,concat,getAddress,ZeroAddress,recoverAddress} from "ethers";
import {policy,analyze,count} from "./signals.js";

const abi=AbiCoder.defaultAbiCoder();
const day=86400;
export const policyHash=id(JSON.stringify(policy));
export const modes=Object.freeze({reels:4,shorts:5,tiktok:6});
export const firstDay=Object.freeze({4:32,5:34,6:37});
const requireThat=(valid,issue)=>{if(!valid) throw Error(issue)};
function text(x) {
  requireThat(typeof x==="string" && /^[a-zA-Z0-9._-]{1,160}$/.test(x),"Invalid platform ID");
  return x;
}
function canonical(v) {
  if(v===null||typeof v==="boolean"||typeof v==="string")return JSON.stringify(v);
  if(typeof v==="number")return JSON.stringify(count(v));
  if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
  requireThat(v && Object.getPrototypeOf(v)===Object.prototype,"Non-JSON value");
  return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
}
export function identity(mode,account,post) {
  requireThat(Object.hasOwn(policy.profiles,mode),"Unsupported analytics mode");
  const key=(kind,value)=>keccak256(abi.encode(["string","uint8","string"],[kind,mode,text(value)]));
  return {account:key("Klipd account",account),post:key("Klipd post",post)};
}
export function shortsDates(start) {
  // A calendar day in Los Angeles can be 23 or 25 hours. Increment the date label.
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",
    month:"2-digit",day:"2-digit"}).formatToParts(new Date(count(start)*1000));
  const part=name=>Number(parts.find(k=>k.type===name).value);
  const date=i=>new Date(Date.UTC(part("year"),part("month")-1,part("day")+i)).toISOString().slice(0,10);
  return {startDate:date(1),endDate:date(30)};
}

// The input is an operator-verified envelope. Parsing one does not authenticate it.
// A missing field is never an implicit zero. No cross-platform fallback.
export function unitsFor(mode,start,s) {
  if(s?.complete!==true)throw Error("Coverage unconfirmed");
  identity(mode,s.owner,s.post);
  if(mode===4) {
    requireThat(s.product==="REELS" && s.facebookSharing==="excluded","Ambiguous Instagram surface");
    const metrics=s.insights?.data;
    requireThat(Array.isArray(metrics) && metrics.length===1,"Expected one Instagram metric");
    const m=metrics[0];
    requireThat(m.name==="views" && m.id===s.post+"/insights/views/lifetime" && m.period==="lifetime" &&
      Array.isArray(m.values) && m.values.length===1,"Expected Instagram organic lifetime views");
    return count(m.values[0].value);
  }
  if(mode===5) {
    const dates=shortsDates(start);
    requireThat(s.startDate===dates.startDate && s.endDate===dates.endDate &&
      s.coveredThrough===dates.endDate && s.videoFilter===s.post,"Shorts period or coverage mismatch");
    const {columnHeaders,rows}=s.report;
    const names=columnHeaders.map(h=>h.name);
    const [type,ref,num]=["creatorContentType","insightTrafficSourceType","engagedViews"].map(n=>names.indexOf(n));
    requireThat(names.length===3 && Math.min(type,ref,num)>=0 && Array.isArray(rows),"Unexpected Shorts schema");
    const seen=new Set();let eligible=null;
    for(const row of rows) {
      requireThat(Array.isArray(row)&&row.length===3,"Truncated Shorts row");
      const key=text(row[type])+":"+text(row[ref]);
      requireThat(!seen.has(key),"Duplicate Shorts row");seen.add(key);
      count(row[num]);
      if(key==="SHORTS:SHORTS")eligible=row[num];
    }
    requireThat(eligible!==null,"Shorts swipe row missing or suppressed");
    return eligible;
  }
  // Explicitly normalized TikTok One project evidence. Display API view_count and
  // creator-list video_views never qualify, even with valid ownership.
  requireThat(s.source==="tiktok-one-project" && s.delivery==="non-spark" &&
    s.externalPromotionChecked===true && s.project && text(s.project),"Need verified TikTok One project breakdown");
  return count(s.organicVideoViews);
}

export function analyzePacket(packet) {
  const {mode,start,source,series,salt,observed,revision}=packet;
  requireThat(Number.isInteger(mode)&&Object.hasOwn(firstDay,mode),"Unsupported mode");
  count(start);count(observed);count(revision);
  const lower=start+firstDay[mode]*day, upper=mode===5?start+39*day:lower+day;
  requireThat(observed>=lower && observed<upper && revision>=observed && revision<start+40*day,
    "Observation or revision outside policy");
  requireThat(isHexString(salt,32) && salt.toLowerCase()!==ZeroHash,"Supply a random 32-byte evidence salt");
  const units=unitsFor(mode,start,source);
  if(series!=null) {
    requireThat(series.owner===source.owner && series.post===source.post && series.mode===mode &&
      series.authorized===true && series.scope==="same-post-aligned-cumulative","Unmatched or unauthorized diagnostics");
    requireThat(Array.isArray(series.points),"Missing series");
  }
  const diagnostics=analyze(series?.points??[],{resolution:series?.resolution??null,from:start,through:observed});
  const root=id(canonical(packet));
  const prefix=abi.encode(["uint48","uint8","bytes32"],[revision,diagnostics.flags,root]);
  return {diagnostics,units,prefix,root,evidence:keccak256(prefix)};
}

// Every operator must validate data custody, ownership, scope, version ordering
// and completeness before signing. Do not expose this as an automated signing API.
export async function prepareReport(vault,entryId,packet,worker) {
  const {source,mode,observed,start}=packet;
  const [terms,e,ctx,head]=await Promise.all([vault.terms(),vault.entry(entryId),
    vault.reportContext(entryId),vault.runner.provider.getBlock("latest")]);
  const key=identity(mode,source.owner,source.post);
  requireThat(BigInt(mode)===terms.mode && terms.policy===policyHash && e.start===BigInt(start)
    && !e.done && key.post===e.post && key.account===e.route.account,"Entry or policy mismatch");
  requireThat(packet.revision<=head.timestamp && head.timestamp<start+policy.cutoffDays*day,
    "Report outside submission window");
  requireThat(getAddress(worker)!==ZeroAddress,"Missing worker");
  const result=analyzePacket(packet);
  const fact={published:e.published,observed,expiry:start+policy.cutoffDays*day,valid:true,
    units:result.units,evidence:result.evidence,worker};
  const context=keccak256(abi.encode(["string","uint256","bytes32","address","bytes32","uint48"],
    ["measurement",entryId,e.post,e.route.creator,e.route.account,e.start]));
  const domain={name:"Klipd Round",version:"1",chainId:(await vault.runner.provider.getNetwork()).chainId,
    verifyingContract:vault.target};
  const fields="bytes32 termsHash,bytes32 context,uint48 published,uint48 observed,uint48 expiry,uint64 units,bool valid,bytes32 evidence,address worker";
  const types={Observation:fields.split(",").map(field=>{
    const [type,name]=field.split(" ");
    return {type,name};
  })};
  const value={termsHash:await vault.termsHash(),context,...fact};
  const digest=TypedDataEncoder.hash(domain,types,value);
  requireThat(ctx===context && digest===await vault.factDigest(ctx,fact),"Signing context mismatch");
  return {...result,fact,digest,typedData:{domain,types,value}};
}

export function assembleProof(report,signatures,operators) {
  const allowed=new Set(operators.map(a=>getAddress(a)));
  const signed=signatures.map(sig=>[recoverAddress(report.digest,sig),sig]);
  requireThat(allowed.size===5 && signatures.length===4 && new Set(signed.map(([a])=>a)).size===4
    && signed.every(([a,s])=>allowed.has(a)&&isHexString(s,65)),"Invalid operator set");
  signed.sort(([a],[b])=>BigInt(a)<BigInt(b)?-1:1);
  return concat([report.prefix,...signed.map(([,sig])=>sig)]);
}
