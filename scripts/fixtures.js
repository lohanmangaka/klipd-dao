// Synthetic data for local testing only. No platform credentials.
import {hexlify,randomBytes} from "ethers";
import {firstDay,shortsDates} from "../oracle/reports.js";

export function samplePacket(mode,start,units,{post="1001",owner="1234",pattern="steady",events,
    observed=start+firstDay[mode]*86400,revision=observed}={}) {
  const source={owner,post,complete:true};
  if(mode===4)Object.assign(source,{product:"REELS",facebookSharing:"excluded",
    insights:{data:[{name:"views",period:"lifetime",id:post+"/insights/views/lifetime",values:[{value:units}]}]}});
  else if(mode===5) {
    const dates=shortsDates(start);
    Object.assign(source,{...dates,coveredThrough:dates.endDate,videoFilter:post,
      report:{columnHeaders:["creatorContentType","insightTrafficSourceType","engagedViews"].map(name=>({name})),
        rows:[["SHORTS","ADVERTISING",50000],["VIDEO_ON_DEMAND","SHORTS",1400],["SHORTS","SHORTS",units]]}});
  } else if(mode===6)Object.assign(source,{source:"tiktok-one-project",project:"123",
    delivery:"non-spark",organicVideoViews:units,externalPromotionChecked:true});
  else throw Error("Unknown source");
  const record={mode,start,source,observed,revision,salt:hexlify(randomBytes(32))};
  if(pattern==="unavailable")return record;
  if(!["steady","stop","viral","drop"].includes(pattern))throw Error("Unknown timeline");
  const points=Array.from({length:21},(_,i)=>{
    const t=observed-(20-i)*60;
    let views=Math.floor(units*i/20);
    if(pattern==="stop")views=i<4?0:units;
    if(pattern==="viral")views=i<4?0:Math.floor(units*(.9+.1*(i-4)/16));
    if(pattern==="drop"&&i>=10&&i<15)views=Math.floor(units*1.5);
    return {t,views};
  });
  Object.assign(points.at(-1),{likes:events??Math.floor(units/50),comments:0,shares:0});
  return {...record,series:{owner,post,mode,authorized:true,scope:"same-post-aligned-cumulative",resolution:60,points}};
}
