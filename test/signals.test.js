import {test} from "node:test";
import assert from "node:assert/strict";
import {F,analyze,describe} from "../oracle/signals.js";
import {analyzePacket,shortsDates,unitsFor} from "../oracle/reports.js";
import {samplePacket} from "../scripts/fixtures.js";

const start=1709870400;
const minute={resolution:60};
const flat=(views=100000)=>Array.from({length:17},(_,i)=>({t:i*60,views:i?views:0}));

test("burst needs a contiguous 15-minute plateau, no decline, and minute-level resolution",()=>{
  const yes=flat();
  assert.equal(analyze(yes,minute).flags,F.BURST_STOP|F.NO_ENGAGEMENT_TEST);
  for(const no of [flat(99999),yes.slice(0,-1),yes.filter((_,i)=>i!==5),
    [...yes.slice(0,-1),{t:960,views:100001}],[...yes.slice(0,-1),{t:960,views:99999}]])
    assert.equal(analyze(no,minute).flags&F.BURST_STOP,0);
  assert.equal(analyze(yes).flags,F.NO_MINUTE_WINDOW|F.NO_ENGAGEMENT_TEST);
  assert.equal(analyze(yes,{resolution:3600}).review,false);
  const split=[yes[0],{t:20,views:40000},...yes.slice(1)];
  assert.equal(analyze(split,minute).example.gain,100000);
  assert.equal(analyzePacket(samplePacket(4,start,130000,{pattern:"viral"})).diagnostics.review,false);
});

test("engagement threshold is strict and integer-exact with missing values and small clips excluded",()=>{
  const sample=(views,likes,shares=1)=>analyze([{views,t:1,likes,comments:1,shares}]);
  assert.equal(sample(10000,48).review,false);
  assert.equal(sample(10000,47).flags&F.LOW_ENGAGEMENT,2);
  assert.equal(sample(9999,0).flags&F.NO_ENGAGEMENT_TEST,32);
  assert.equal(sample(10000,1,null).review,false);
  assert.equal(sample(100000,497).review,true);
  assert.equal(sample(100000,498).review,false);
  assert.equal(sample(100000,499).review,false);
  assert.equal(analyze([]).review,false);
  assert.throws(()=>describe(17));
  assert.throws(()=>describe(34));
});

test("loss flags require both the absolute and fractional boundary",()=>{
  const one={t:1,views:10000,likes:400,comments:0,shares:0};
  const two={...one,t:2,views:9000,likes:300};
  assert.equal(analyze([one,two]).flags&12,F.VIEW_DROP|F.INTERACTION_DROP);
  assert.equal(analyze([one,{...two,views:9001,likes:301}]).flags&12,0);
  assert.equal(analyze([{...one,views:20000,likes:500},{...two,views:19000,likes:400}]).flags&12,0);
});

test("no guessing on absent, stale or invalid observations",()=>{
  for(const v of [-1,NaN,Number.MAX_SAFE_INTEGER+1,"12",null,undefined,2.1])
    assert.throws(()=>analyze([{views:v,t:1}]));
  for(const t of [1,0])assert.throws(()=>analyze([{views:0,t:1},{views:1,t}]));
  assert.throws(()=>analyze(flat(),{from:10}));
  assert.throws(()=>analyze(flat(),{through:940}));
  assert.throws(()=>analyze(new Array(60001)));
  const p=samplePacket(4,start,80000);
  p.series.authorized=false;assert.throws(()=>analyzePacket(p));
  p.series.authorized=true;p.series.owner="42";assert.throws(()=>analyzePacket(p));
  p.series=null;
  assert.equal(analyzePacket(p).diagnostics.flags,48);
});

test("platform adapters constrain units and bind diagnostics to the salted evidence hash",()=>{
  for(const mode of [4,5,6]){
    const p=samplePacket(mode,start,60000);
    const clean=analyzePacket(p);
    assert.equal(clean.units,60000);
    p.series.points.at(-1).likes=1;
    const changed=analyzePacket(p);
    assert.notEqual(changed.evidence,clean.evidence);
    assert.equal(changed.units,clean.units);
    assert.equal(changed.diagnostics.review,true);
    p.source.complete=false;assert.throws(()=>analyzePacket(p));
  }
  const ig=samplePacket(4,start,5000).source;
  ig.insights.data[0].name="total_views";assert.throws(()=>unitsFor(4,start,ig));
  ig.insights.data=[];assert.throws(()=>unitsFor(4,start,ig));
  const cross=samplePacket(4,start,1000).source;cross.facebookSharing="unknown";
  assert.throws(()=>unitsFor(4,start,cross));
  const tt=samplePacket(6,start,3000).source;tt.source="display";tt.view_count=50000;
  assert.throws(()=>unitsFor(6,start,tt));
  tt.source="tiktok-one-project";delete tt.organicVideoViews;
  assert.throws(()=>unitsFor(6,start,tt));
});

test("Shorts requires both format and referral, closed calendar dates across DST and no duplicates",()=>{
  assert.deepEqual(shortsDates(Date.parse("2026-03-08T06:00:00Z")/1000),
    {startDate:"2026-03-08",endDate:"2026-04-06"});
  const s=samplePacket(5,start,0).source;
  assert.equal(unitsFor(5,start,s),0);
  s.report.rows.push(["SHORTS","SHORTS",5]);
  assert.throws(()=>unitsFor(5,start,s));
  s.report.rows.splice(2);assert.throws(()=>unitsFor(5,start,s));
  s.report.rows.push(["SHORTS","SHORTS",2]);s.coveredThrough=s.startDate;
  assert.throws(()=>unitsFor(5,start,s));
});
