import {test} from "node:test";
import assert from "node:assert/strict";
import {readReel,readShort,readTikTokOwner} from "../oracle/readers.js";
import {unitsFor} from "../oracle/reports.js";
const token="local-fake-token";

function mock(t,list) {
  const urls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(options.headers.Authorization,"Bearer "+token);
    assert.equal(options.redirect,"error");
    assert.equal(url.includes(token),false);
    const i=urls.length;
    urls.push(new URL(url));
    assert.ok(i<list.length);
    return Response.json(list[i]);
  });
  return urls;
}

test("Instagram reader checks publisher, requests only views and never self-certifies surface",async t=>{
  const urls=mock(t,[{user_id:"33"},{owner:{id:"33"},id:"77",media_product_type:"REELS"},{data:[]}]);
  const staged=await readReel({token,post:"77",version:"v23.0"});
  assert.equal(staged.complete,false);
  assert.equal(urls[2].searchParams.get("metric"),"views");
  assert.ok(urls.every(u=>u.host==="graph.instagram.com"));
  assert.throws(()=>unitsFor(4,1,staged));
});

test("YouTube reader binds the authenticated channel and video filter, never assumes closed dates",async t=>{
  const post="AbCdEFg_123";
  const urls=mock(t,[{items:[{id:"XYZ"}]},{items:[{id:post,snippet:{channelId:"XYZ"}}]},{rows:[]}]);
  const staged=await readShort({token,post,start:1700000000});
  assert.equal(staged.complete,false);
  assert.equal(urls[2].searchParams.get("filters"),"video=="+post);
  assert.equal(urls[2].searchParams.get("metrics"),"engagedViews");
  assert.equal(urls[2].searchParams.get("dimensions"),"creatorContentType,insightTrafficSourceType");
  assert.throws(()=>unitsFor(5,1700000000,staged));
});

test("TikTok Display verifies ownership only, never converts total plays to organic",async t=>{
  const urls=mock(t,[{data:{user:{open_id:"123"}}},{data:{videos:[{id:"321",view_count:99999}]}}]);
  const staged=await readTikTokOwner({token,post:"321"});
  assert.ok(urls.every(u=>u.host==="open.tiktokapis.com"));
  assert.equal(staged.source,"ownership-only");
  assert.equal(staged.organicVideoViews,undefined);
  assert.throws(()=>unitsFor(6,1,{...staged,complete:true}));
});

test("bad IDs, injected hosts, wrong owners and API errors are never observations",async t=>{
  const urls=mock(t,[{user_id:"1"},{owner:{id:"2"},id:"77",media_product_type:"REELS"},{error:{code:403}}]);
  await assert.rejects(readShort({token,post:"other/...?x",start:1}));
  await assert.rejects(readReel({token,post:"77",version:"https://invalid"}));
  await assert.rejects(readTikTokOwner({token,post:"//invalid"}));
  assert.equal(urls.length,0);
  await assert.rejects(readReel({token,post:"77",version:"v23.0"}),/owner/);
  await assert.rejects(readTikTokOwner({token,post:"22"}),/error/);
});
