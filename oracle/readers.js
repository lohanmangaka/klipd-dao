// Optional read-only staging. Require a creator-authorized token. Never transfer
// credentials to the browser lab, third-party URLs, logs or receipt commitments.
import {shortsDates} from "./reports.js";

function ensure(ok,msg){ if(!ok) throw Error(msg); }
async function read(url,token,postBody) {
  ensure(typeof token==="string" && token.length>0 && !/[\r\n]/.test(token),"Missing credential");
  const headers={Authorization:"Bearer "+token,Accept:"application/json"};
  if(postBody)headers["Content-Type"]="application/json";
  const res=await fetch(url,{headers,redirect:"error",signal:AbortSignal.timeout(12000),
    method:postBody?"POST":"GET",body:postBody?JSON.stringify(postBody):undefined});
  ensure(res.ok,"Provider unavailable ("+res.status+")");
  ensure(res.headers.get("content-type")?.toLowerCase().includes("application/json"),"Unexpected response");
  const chunks=[];let size=0;
  for await(const chunk of res.body) {
    size+=chunk.length;
    ensure(size<=1024*1024,"Response too large");
    chunks.push(chunk);
  }
  let value;
  try { value=JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Error("Invalid response"); }
  ensure(value && (!value.error||value.error.code==="ok"),"Provider returned an error");
  return value;
}
function decimal(x) { ensure(typeof x==="string"&&/^[0-9]{1,32}$/.test(x),"Expected a decimal ID"); }

export async function readReel({token,version,post}) {
  decimal(post);
  ensure(typeof version==="string"&&/^v[0-9]{2}\.0$/.test(version),"Pin an approved Meta API version");
  const base="https://graph.instagram.com/"+version+"/";
  const me=await read(base+"me?fields=user_id",token);
  const media=await read(base+post+"?fields=id,owner,media_product_type,timestamp",token);
  ensure(me.user_id && String(me.user_id)===media.owner?.id && media.id===post &&
    media.media_product_type==="REELS","Unexpected Reel or owner");
  const insights=await read(base+post+"/insights?metric=views",token);
  return {owner:media.owner.id,post,product:"REELS",version,publication:media.timestamp,
    insights,facebookSharing:"unconfirmed",complete:false};
}

export async function readShort({token,post,start}) {
  ensure(typeof post==="string"&&/^[A-Za-z0-9_-]{11}$/.test(post),"Invalid video ID");
  const base="https://www.googleapis.com/youtube/v3/";
  const mine=await read(base+"channels?part=id&mine=true&maxResults=50",token);
  const videos=await read(base+"videos?part=snippet&id="+post,token);
  const v=videos.items?.[0],owner=v?.snippet?.channelId;
  ensure(owner && v.id===post && mine.items?.some(c=>c.id===owner),"Unexpected Short or channel");
  const dates=shortsDates(start);
  const query=new URLSearchParams({...dates,ids:"channel==MINE",metrics:"engagedViews",
    dimensions:"creatorContentType,insightTrafficSourceType",filters:"video=="+post});
  const report=await read("https://youtubeanalytics.googleapis.com/v2/reports?"+query,token);
  // Recent days can be omitted. Only an authorized verifier can certify coverage.
  return {owner,post,videoFilter:post,...dates,report,publication:v.snippet.publishedAt,complete:false};
}

export async function readTikTokOwner({token,post}) {
  decimal(post);
  const base="https://open.tiktokapis.com/v2/";
  const me=await read(base+"user/info/?fields=open_id",token);
  const media=await read(base+"video/query/?fields=id,create_time",token,{filters:{video_ids:[post]}});
  const owner=me.data?.user?.open_id;
  ensure(owner && media.data?.videos?.length===1 && media.data.videos[0].id===post,"Unconfirmed TikTok owner");
  return {owner,post,publication:media.data.videos[0].create_time,source:"ownership-only",complete:false};
}
