// Provider timestamps in seconds. A polling timestamp cannot establish minute resolution.
import data from "./policy.json" with {type:"json"};

function freeze(obj) {
  for (const v of Object.values(obj)) if (v && typeof v==="object") freeze(v);
  return Object.freeze(obj);
}
export const policy=freeze(data);
export const F=policy.flags;
export const riskMask=F.BURST_STOP|F.LOW_ENGAGEMENT|F.VIEW_DROP|F.INTERACTION_DROP;
export function count(n) {
  if (!Number.isSafeInteger(n)||n<0) throw Error("Expected a nonnegative safe integer");
  return n;
}
function interactions(p) {
  if (p==null) return null;
  const values=policy.engagement.numerator.map(k=>p[k]==null?null:BigInt(count(p[k])));
  return values.includes(null)?null:values.reduce((a,b)=>a+b);
}
function loss(a,b,rule) {
  return a!==null && b!==null && a-b>=BigInt(rule.minimum) && (a-b)*10000n>=a*BigInt(rule.bps);
}
export function describe(flags) {
  if (count(flags)>63 || (flags&17)===17 || (flags&34)===34) throw Error("Inconsistent flags");
  return {flags,review:(flags & riskMask)!==0,
    reasons:Object.keys(F).filter(k=>F[k]&flags&riskMask),
    unavailable:Object.keys(F).filter(k=>F[k]&flags&~riskMask)};
}

// One pass per post. No unbounded search, interpolation, missing-as-zero or sorting.
export function analyze(points,{resolution=null,from=0,through=Number.MAX_SAFE_INTEGER}={}) {
  if (!Array.isArray(points)||points.length>policy.seriesLimit) throw Error("Invalid series length");
  if (resolution!==null && !count(resolution)) throw Error("Invalid source resolution");
  count(from);count(through);
  const b=policy.burst, g=policy.engagement;
  let flags=0, start=0, left=0, spike=null, example=null, dense=false, lastTotal=null;
  for(let i=0;i<points.length;i++) {
    const p=points[i], prev=points[i-1];
    count(p.views);count(p.t);
    if(p.t<from||p.t>through||(prev && p.t<=prev.t))throw Error("Series outside window or out of order");
    const total=interactions(p);
    if(prev) {
      if(loss(BigInt(prev.views),BigInt(p.views),policy.viewLoss))flags|=F.VIEW_DROP;
      if(loss(lastTotal,total,policy.interactionLoss))flags|=F.INTERACTION_DROP;
      if(resolution!==null && resolution<=b.seconds) {
        if(p.t-prev.t>b.maxGapSeconds || p.views<prev.views) {
          start=left=i; spike=null;
        } else {
          while(left<i && p.t-points[left].t>b.seconds)left++;
          if(p.views!==prev.views) {
            spike=p.views-points[left].views>=b.minViews ?
              {from:points[left].t,peak:p.t,gain:p.views-points[left].views}:null;
          }
          if(p.t-points[start].t>=b.seconds+b.flatSeconds)dense=true;
          if(spike && p.t-spike.peak>=b.flatSeconds) {
            flags|=F.BURST_STOP;
            example??={...spike,flatUntil:p.t};
          }
        }
      }
    }
    lastTotal=total;
  }
  if(!dense && !example)flags|=F.NO_MINUTE_WINDOW;
  const last=points.at(-1);
  let engagementBps=null;
  if(lastTotal===null || last.views<g.minimumViews)flags|=F.NO_ENGAGEMENT_TEST;
  else {
    const product=lastTotal*10000n;
    if(product<BigInt(last.views)*BigInt(g.belowBps))flags|=F.LOW_ENGAGEMENT;
    engagementBps=Number(product/BigInt(last.views));
  }
  return {...describe(flags),engagementBps,example};
}
