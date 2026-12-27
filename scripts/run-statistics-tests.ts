import assert from "node:assert/strict";
import { calculateDay } from "../src/domain/deliveryCalc";
import { buildDailyReport, buildDailyReportView } from "../src/domain/reportBuilder";
import { buildStatsModel, validStatsDate, shiftStatsDate, formatStatsDate } from "../src/analytics/statistics";
import { renderStatistics, renderEstimate, clock, zoneLabels } from "../src/ui/statisticsView";
import { validActualFinish } from "../src/analytics/closing";
import type { DayRecord, TimelineEvent } from "../src/domain/types";

function fixture(date="2026-09-09",quantity=100):DayRecord {
  const at=(m:number)=>new Date(Date.parse(date+"T08:00:00+09:00")+m*60000).toISOString();
  const event=(id:string,type:TimelineEvent["type"],m:number,zoneId?:string,payload?:Record<string,unknown>):TimelineEvent=>({id,type,at:at(m),zoneId,payload,source:"manual",createdAt:at(m),updatedAt:at(m)});
  return {schemaVersion:1,id:"day-"+date,date,status:"closed",zones:[{id:"visit",name:"힐스테이트",kind:"hils",order:1}],timeline:[
    event("depart","depart_jinjeop",0,undefined,{total:quantity-1}),event("arrival","arrive_cheongnyangni",60),event("start","zone_start",60,"visit"),event("sort","sorting_start",60,"visit"),event("sorted","sorting_end",90,"visit"),event("delivery","delivery_start",90,"visit"),event("end","zone_end",190,"visit",{total:quantity,delivered:quantity,failed:0,extra:0}),event("close","day_close",190)],helpers:[],adjustments:[],meta:{createdAt:at(0),updatedAt:at(190),recoveryStatus:"none"}};
}
const model=(days:DayRecord[])=>buildStatsModel(days,"month","2026-09-01","2026-09-30","2026-09-09");
let checks=0;
function test(name:string,run:()=>void){run();checks++;console.log("PASS "+name);}
test("known independent totals, duration conservation and weighted rate",()=>{
  const s=model([fixture()]).current;assert.equal(s.quantity,100);assert.equal(s.rate,60);assert.equal(s.elapsed,190);
  assert.deepEqual(s.parts,{drive:60,movement:0,sorting:30,delivery:100,handling:0,other:0,unknown:0});assert.equal(s.scan,1);
  const b=fixture("2026-09-08",200);b.timeline.find(e=>e.id==="end")!.at="2026-09-08T12:50:00+09:00";b.timeline.find(e=>e.id==="close")!.at="2026-09-08T12:50:00+09:00";
  assert.equal(model([fixture(),b]).current.rate,60);
});
test("missing expected never inflates scan difference; zero expected is known",()=>{
  const a=fixture("2026-09-08",200);a.timeline[0]!.payload={};const s=model([fixture(),a]).current;assert.equal(s.scan,1);assert.equal(s.scanDays,1);
  a.timeline[0]!.payload={total:0};assert.equal(model([a]).current.scan,200);
});
test("copies, active, future, duplicates, input order and source immutability",()=>{
  const copy=fixture();copy.date+="__copy_123";const active=fixture("2026-09-08");active.status="active";
  const newer=fixture();newer.id="newer";newer.meta.updatedAt="2026-09-09T23:00:00Z";
  const records=[fixture(),copy,active,fixture("2026-09-10"),newer],original=JSON.stringify(records);
  assert.equal(model(records).current.quantity,100);assert.equal(model(records).pending,1);
  assert.deepEqual(model(records).current,model([...records].reverse()).current);assert.equal(JSON.stringify(records),original);
});
test("time reversal, missing delivery, one-minute extremes and huge counts",()=>{
  for(const time of ["bad", "2026-09-09T07:00:00+09:00", "2026-09-09T09:30:01+09:00"]){const d=fixture();d.timeline.find(e=>e.id==="end")!.at=time;const m=model([d]);assert.equal(m.current.quantity,100);assert.equal(m.current.rate,undefined);}
  const d=fixture();d.timeline=d.timeline.filter(e=>e.id!=="delivery");assert.equal(model([d]).current.rate,60);assert.equal(model([d]).current.autoDays,1);
  const huge=model([fixture("2026-09-09",99999)]);assert.equal(huge.current.quantity,99999);assert.equal(huge.current.rate,undefined);
});
test("paid contribution is subset, free excluded only from efficiency",()=>{
  for(const kind of ["paid_received","free_received"]){const d=fixture();d.timeline.push({...d.timeline[0]!,id:"helper",type:"helper_add",payload:{helperId:"h",helperKind:kind,sourceZoneId:"visit",quantity:50}});const s=model([d]).current;assert.equal(s.quantity,100);assert.equal(s.rate,kind==="paid_received"?60:30);assert.equal(s.separate,0);}
});
test("standalone helper counted once, ratio denominator remains zones",()=>{
  const d=fixture();d.timeline.push({...d.timeline[0]!,id:"helper",type:"helper_add",payload:{helperId:"h",helperKind:"free_received",quantity:50}});const s=model([d]).current;assert.equal(s.quantity,150);assert.equal(s.separate,50);assert.equal(s.rate,60);assert.equal(s.buckets.reduce((a,b)=>a+b.quantity,0),100);
});
test("Miju A detail, names do not alter category, cached counts ignored",()=>{
  const d=fixture();d.zones[0]!.name="<img onerror=alert(1)>";d.zones[0]!.kind="miju";
  d.timeline.find(e=>e.id==="end")!.payload={total:100,delivered:100,aTotal:20};
  const m=model([d]);assert.equal(m.miju.a,20);assert.equal(m.miju.b,80);assert.equal(m.current.buckets[0]!.percent,100);assert(!renderStatistics(m).includes("<img"));
});
test("month partial comparison and leap days",()=>{
  const m=buildStatsModel([fixture("2026-08-09"),fixture("2026-08-10")],"month","2026-09-01","2026-09-30","2026-09-09");assert.equal(m.previous.quantity,100);assert.equal(m.previousEnd,"2026-08-09");
  assert(validStatsDate("2024-02-29"));assert(!validStatsDate("2026-02-29"));assert(!validStatsDate("2026-02-31"));assert.equal(shiftStatsDate("2024-03-01",-1),"2024-02-29");
  const feb=buildStatsModel([],"month","2024-03-01","2024-03-31","2024-03-31");assert.equal(feb.previousEnd,"2024-02-29");
});
test("empty and zero days do not render NaN/Infinity; auto inferred visible",()=>{
  assert(!/NaN|Infinity/.test(renderStatistics(model([]))));
  const d=fixture("2026-09-09",0);d.timeline[0]!.payload={total:0};d.timeline.find(e=>e.id==="sorted")!.payload={autoCleanup:true};const m=model([d]);assert.equal(m.current.quantity,0);assert.equal(m.current.autoDays,1);assert(!/NaN|Infinity/.test(renderStatistics(m)));
});
test("duplicate events and malformed shape cannot pollute totals",()=>{
  const d=fixture();d.timeline.push({...d.timeline.find(e=>e.id==="end")!,id:"double"});assert.equal(model([d]).current.days,0);
  const bad={...fixture(),timeline:null} as unknown as DayRecord;assert.equal(model([bad]).current.days,0);
});
test("negative, fractional, nonfinite and string quantity never yields fake efficiency",()=>{
  for(const n of [-1,1.5,NaN,Infinity,"1e9",Number.MAX_SAFE_INTEGER+1]){const d=fixture();d.timeline.find(e=>e.id==="end")!.payload={delivered:n,total:n};const m=model([d]);assert.equal(m.current.rate,undefined);assert(!/NaN|Infinity/.test(renderStatistics(m)));}
});
test("600 mutation combinations preserve source and numeric finiteness",()=>{
  for(let i=0;i<600;i++){
    const d=fixture("2026-09-09",i%13===0?99999:i%500);if(i%7===0)d.timeline[0]!.payload={};if(i%11===0)d.timeline.find(e=>e.id==="delivery")!.at=d.timeline[0]!.at;if(i%17===0)d.status="active";
    d.zones[0]!.kind=(["hils","miju","alt","custom"] as const)[i%4];
    const before=JSON.stringify(d),m=model([d]);assert.equal(JSON.stringify(d),before);assert(!/NaN|Infinity/.test(renderStatistics(m)));assert(m.current.buckets.every(b=>b.percent>=0&&b.percent<=100));
  }
});
test("bad references, missing counts, overrun helper and unsafe sums",()=>{
  const d=fixture();d.zones[0]!.endEventId="arrival";assert.equal(model([d]).current.days,0);
  const missing=fixture();missing.timeline.find(e=>e.id==="end")!.payload={};assert.equal(model([missing]).current.days,0);
  const h=fixture();h.timeline.push({...h.timeline[0]!,id:"helper",type:"helper_add",payload:{helperKind:"paid_received",sourceZoneId:"visit",quantity:101}});assert.equal(model([h]).current.quantity,100);assert.equal(model([h]).current.rate,undefined);
  assert.equal(model([fixture("2026-09-09",Number.MAX_SAFE_INTEGER)]).current.days,0);
});
test("scoped handling conservation, conflicting incident and invalid clock exclusion",()=>{
  const d=fixture();d.timeline.push({...d.timeline[0]!,id:"handling",type:"incident",zoneId:"visit",payload:{kind:"handling_time",minutes:30,affectsEfficiency:true}});
  const s=model([d]).current;assert.equal(s.parts.handling,30);assert.equal(s.parts.delivery,70);assert.equal(s.elapsed,190);assert.equal(s.rate,100*60/70);
  d.timeline.find(e=>e.id==="handling")!.payload={kind:"handling_time",minutes:999,affectsEfficiency:true};assert.equal(model([d]).current.timeDays,0);
  d.timeline.find(e=>e.id==="close")!.at="2026-09-09T07:00:00+09:00";assert.equal(model([d]).current.clockDays,0);
});
test("calendar edges, precision rounding and known expected positive/negative cancellation",()=>{
  assert.throws(()=>buildStatsModel([],"month","2026-10-01","2026-10-31","2026-09-09"));
  const week=buildStatsModel([],"week","2026-09-06","2026-09-12","2026-09-09");assert.equal(week.previousEnd,"2026-09-02");
  const a=fixture(),b=fixture("2026-09-08");b.timeline[0]!.payload={total:101};const m=model([a,b]);assert.equal(m.current.scan,0);assert.equal(m.current.scanAbsolute,2);
  m.current.startClock=539.8;m.current.parts.drive=59.8;const html=renderStatistics(m);assert(html.includes("09:00"));assert(!html.includes("0시간 60분"));
});
test("date weekdays stay correct across leap day, year boundary and device timezones",()=>{
  const before=process.env.TZ;
  try {
    for(const timezone of ["Asia/Seoul","America/Los_Angeles","Pacific/Honolulu"]){
      process.env.TZ=timezone;
      assert.equal(formatStatsDate("2024-02-29"),"2024-02-29 (목)");
      assert.equal(formatStatsDate("2026-12-31"),"2026-12-31 (목)");
      assert.equal(formatStatsDate("2027-01-01"),"2027-01-01 (금)");
      assert.equal(formatStatsDate("2026-09-06",true),"09/06 (일)");
      assert.equal(formatStatsDate("2026-02-30"),"2026-02-30");
    }
  } finally { if(before===undefined)delete process.env.TZ;else process.env.TZ=before; }
});
test("weekday average uses actual closed days including zero, not empty or pending days",()=>{
  const zero=fixture("2026-09-09",0);zero.timeline[0]!.payload={total:0};
  const active=fixture("2026-09-07",500);active.status="active";
  const m=model([fixture("2026-09-01",100),fixture("2026-09-08",300),fixture("2026-09-02",200),zero,active]);
  assert.equal(m.weekdays.find(w=>w.label==="화")!.stats.dailyAverage,200);
  assert.equal(m.weekdays.find(w=>w.label==="수")!.stats.dailyAverage,100);
  assert.equal(m.weekdays.find(w=>w.label==="일")!.stats.dailyAverage,undefined);
  assert.equal(m.weekdays.find(w=>w.label==="월")!.stats.days,0);
  assert.equal(m.current.days,4);assert.equal(m.current.quantity,600);
  const html=renderStatistics(m);
  assert(html.includes("200개/일"));assert(html.includes("2026-09-08 (화)"));
  assert(html.includes('data-date="2026-09-08"'));assert(html.includes('data-date="2026-09-09"'));
});
test("automatic handling is visible as estimated time, manual change and cancel remove that estimate flag",()=>{
  const d=fixture();
  d.timeline.push({...d.timeline[0]!,id:"handling",type:"incident",zoneId:"visit",payload:{kind:"handling_time",minutes:30,automaticHandling:true}});
  assert.equal(model([d]).current.autoDays,1);assert.equal(model([d]).current.parts.handling,30);
  d.timeline.at(-1)!.payload!.automaticHandling=false;assert.equal(model([d]).current.autoDays,0);
  d.timeline.at(-1)!.payload={kind:"handling_time",minutes:0,automaticHandling:true};assert.equal(model([d]).current.autoDays,0);
});
test("weekly labels include weekday and partial year-boundary comparison retains exact range",()=>{
  const m=buildStatsModel([],"week","2026-12-27","2027-01-02","2027-01-01");
  assert.equal(m.previousStart,"2026-12-20");assert.equal(m.previousEnd,"2026-12-25");
  assert.equal(m.trend.at(-1)!.label,"12/27 (일)");
  const html=renderStatistics(m);assert(html.includes("2027-01-01 (금)"));assert(html.includes("2026-12-25 (금)"));
});
function unclosed(date:string,expected=100) {
  const d=fixture(date);
  d.status="active";
  d.timeline.pop();
  d.timeline[0]!.payload={total:expected};
  return d;
}
function closed(date:string,expected:number,minute:number) {
  const d=fixture(date);
  d.timeline[0]!.payload={total:expected};
  d.timeline.at(-1)!.at=new Date(Date.parse(date+"T00:00:00+09:00")+minute*60000).toISOString();
  return d;
}
test("four recent weekdays before annual closest departure counts, never writes back",()=>{
  const d=unclosed("2026-09-02");
  const days=[d,closed("2026-08-26",90,720),closed("2026-07-08",110,780),
    closed("2026-07-01",100,880),closed("2026-08-25",100,990),closed("2026-08-19",111,1010),
    closed("2026-08-12",89,870),closed("2026-09-09",100,960)];
  const before=structuredClone(days);
  const stats=model(days);
  assert.equal(stats.missed.length,1);
  assert.deepEqual(stats.missed[0]!.samples.map(s=>s.date),["2026-08-26","2026-08-19","2026-08-12","2026-07-01"]);
  assert.equal(stats.missed[0]!.minute,870);
  assert(renderEstimate(stats.missed[0]!).includes("추정 마감 14:30"));
  const actual=model(days.slice(1)).current;
  assert.equal(stats.current.quantity,actual.quantity+100);
  assert.equal(stats.current.days,actual.days+1);
  assert.equal(stats.current.clockDays,actual.clockDays);
  assert.equal(stats.current.endClock,actual.endClock);
  assert.equal(stats.current.rate,actual.rate);
  assert.deepEqual(stats.closeGroups,model(days.slice(1)).closeGroups);
  assert.deepEqual(days,before);
});
test("no feedback into the next estimate, no helper, today, invalid, duplicate or copied dates",()=>{
  const older=unclosed("2026-08-26"), target=unclosed("2026-09-02");
  const source=closed("2026-08-19",100,810);
  const edited=closed("2026-08-12",100,720);edited.timeline.at(-1)!.source="recovery";
  const m=model([older,target,source,edited,unclosed("2026-09-09"),unclosed("2026-09-01",0)]);
  assert.equal(m.missed.length,1);
  assert.equal(m.missed[0]!.samples.length,1);
  assert.equal(m.missed[0]!.minute,810);
  assert.equal(m.current.days,1);
  assert.equal(m.current.quantity,100);
  const copy={...source,date:source.date+"__copy_1"};
  const broken=closed("2026-08-05",100,850);broken.timeline[1]!.at="broken";
  assert.equal(model([target,source,structuredClone(source),copy,broken]).missed[0]!.minute,undefined);
  assert.equal(model([target,structuredClone(target)]).missed.length,0);
  assert.equal(model([closed("2026-09-02",100,890),source]).missed.length,0);
});
test("after midnight averages across the date boundary; latest event floors a missed finish",()=>{
  const day=unclosed("2026-09-02");
  const late=model([day,closed("2026-08-26",100,1430),closed("2026-08-19",100,1470)]);
  assert.equal(clock(late.missed[0]!.minute),"다음 날 00:10");
  day.timeline.at(-1)!.at="2026-09-02T17:31:05+09:00";
  const clamped=model([day,closed("2026-08-26",100,735)]).missed[0]!;
  assert.equal(clamped.average,735);assert.equal(clock(clamped.minute),"17:32");
  const now=Date.parse("2026-09-03T02:00:00+09:00");
  assert(!validActualFinish(day,"2026-09-02T13:00:00+09:00",now));
  assert(!validActualFinish(day,"2026-09-03T03:00:00+09:00",now));
  assert(validActualFinish(day,"2026-09-02T17:32:00+09:00",now));
});
test("departure volume counts even without a time sample or zone completion",()=>{
  const d=unclosed("2026-09-02");d.timeline=d.timeline.slice(0,1);d.zones=[];
  const m=model([d]);
  assert.equal(m.missed[0]!.minute,undefined);assert.equal(m.current.quantity,100);
  assert.equal(m.current.rateDays,0);assert.equal(m.current.clockDays,0);
  assert(renderEstimate(m.missed[0]!).includes("비교 자료 부족"));
  const estimated=model([d,closed("2026-08-26",100,800)]).missed[0]!;
  assert.equal(estimated.minute,800);assert(estimated.incomplete);
  assert(!renderEstimate(estimated).includes("save-actual-close"));
});
test("weekday by 50 departure-count bins uses real records only; every month trend shows its weekday",()=>{
  const m=model([closed("2026-09-01",100,800),closed("2026-09-08",51,900),closed("2026-09-02",101,750)]);
  assert.deepEqual(m.closeGroups.map(g=>[g.weekday,g.upper,g.average]),[["화",100,850],["수",150,750]]);
  assert(m.trend.every(t=>t.label.includes("(")));
  assert(renderStatistics(m).includes("화요일 · 51~100개"));
});
test("v40 inline edits and missing last zone do not hide missed closing or invent actuals",()=>{
  const d=unclosed("2026-09-02");
  d.meta.recoveryStatus="needsReview";
  d.timeline.pop();
  const edited=closed("2026-08-26",100,810);
  edited.meta.recoveryStatus="needsReview";
  const m=model([d,edited]);
  assert.equal(m.missed[0]?.minute,810);
  assert.equal(m.current.days,1);
  assert.equal(m.current.quantity,100);
  assert.equal(m.missed[0]?.incomplete,true);
  d.timeline[5]!.at=d.timeline[1]!.at;
  const warn=model([d,edited]).missed[0]!;
  assert.equal(warn.review,true);assert(!renderEstimate(warn).includes("save-actual-close"));
});
test("unfinished day with an out-of-shift edit still has a separate estimate but cannot become an actual sample",()=>{
  const day=unclosed("2026-09-02");
  day.timeline.push({...day.timeline[0]!,type:"incident",id:"prior",at:"2026-09-02T07:00:00+09:00"});
  const result=model([day,closed("2026-08-26",100,810)]);
  assert.equal(result.missed[0]!.minute,810);
  assert(result.missed[0]!.review);assert.equal(result.current.days,1);
  assert.equal(result.current.clockDays,0);
  assert(!validActualFinish(day,"2026-09-02T17:00:00+09:00",Date.now()));
});
test("reports and totals use departure once until actual close, even for small differences",()=>{
  const day=unclosed("2026-09-02",200);
  const calc=calculateDay(day);
  const view=buildDailyReportView(day,calc,"마감 누락");
  assert.equal(view.total,"200개");assert.equal(view.entered,100);
  assert.equal(buildDailyReportView(day,calc).useDeparture,false);
  assert.equal(model([unclosed(day.date,101)]).current.quantity,101);
  const text=buildDailyReport(day,calc,{missedClose:"마감 누락"}).text;
  assert(text.includes("총 배송 수량: 200개 (출발 기준)"));assert(!text.includes("스캔미스"));
  const done=closed(day.date,200,780);
  assert.equal(model([done]).current.quantity,100);
  assert.equal(buildDailyReportView(done,calculateDay(done)).useDeparture,false);
});
test("completed quantities survive missing close without inventing a target for unmatched volume",()=>{
  const day=unclosed("2026-09-05",96);
  day.timeline.at(-1)!.payload={total:43,delivered:43};
  day.timeline.push({...day.timeline[0]!,type:"incident",id:"prior",at:day.date+"T07:00:00+09:00"});
  const records=[day,closed("2026-08-29",100,940),fixture("2026-09-04",104)];
  const before=structuredClone(records);
  for(const m of [model(records),buildStatsModel(records,"week","2026-08-31","2026-09-06","2026-09-09")]){
    assert.equal(m.current.quantity,200);assert.equal(m.current.dailyAverage,100);
    assert.equal(m.weekdays[6]!.stats.quantity,96);assert.equal(m.weekdays[6]!.stats.days,1);
    assert.equal(m.trend.at(-1)?.stats.quantity,200);assert.equal(m.current.scanDays,1);
    assert.equal(m.current.scan,1);assert.equal(m.current.rateDays,1);
    assert.equal(m.current.clockDays,1);assert.equal(m.closeGroups.length,1);
    assert.equal(m.missed[0]?.minute,940);
    assert.equal(m.current.buckets.reduce((n,b)=>n+b.quantity,0),147);
    assert.equal(m.current.visits[1]?.validVisits,1);
    assert.match(m.missed[0]!.allocationWarning!,/미배정 53개/);
    assert.equal(m.helpers.reduce((n,h)=>n+h.stats.days,0),1);
    assert(renderStatistics(m).includes("배송 수량 포함"));
  }
  assert.deepEqual(records,before);
});
test("no departure volume for today, helper, duplicate departure or repeated date",()=>{
  const d=unclosed("2026-09-02",150);
  const helper=unclosed("2026-09-03",150);helper.timeline[0]!.payload={total:150,helperDay:true};
  const twice=unclosed("2026-09-04",150);twice.timeline.push({...twice.timeline[0]!,id:"again"});
  assert.equal(model([d,structuredClone(d),helper,twice,unclosed("2026-09-09",150)]).current.quantity,0);
});
test("same district durations, late shift floor and copied report",()=>{
  const target=unclosed("2026-09-02",96);
  target.timeline.pop();
  target.timeline.at(-1)!.at=target.date+"T16:00:00+09:00";
  const other=closed("2026-08-26",100,810);
  other.zones[0]!.kind="miju";
  const first=closed("2026-08-19",100,780),second=closed("2026-08-12",100,810);
  second.timeline.at(-2)!.at=second.date+"T11:30:00+09:00";
  const before=structuredClone(target);
  const m=model([target,other,first,second]).missed[0]!;
  assert.equal(m.zones[0]?.average,110);
  assert.equal(m.zones[0]?.samples.length,2);
  assert.equal(m.minute,1070);
  const options={missedClose:"추정 마감 17:50",zoneFinishes:zoneLabels(m)};
  assert(buildDailyReport(target,calculateDay(target),options).text.includes("추정 완료 17:50"));
  assert.deepEqual(target,before);
  assert.equal(model([target,other]).missed[0]!.zones[0]!.minute,undefined);
});
test("zone starts without delivery timestamps, next route cap, no feedback",()=>{
  const d=unclosed("2026-09-02");d.timeline.splice(5);
  const source=closed("2026-08-25",100,770);
  const m=model([d,source]).missed[0]!;
  assert.equal(m.zones[0]?.average,130);assert.equal(m.minute,670);
  assert.equal(m.samples.length,0);
  d.zones.push({...d.zones[0]!,kind:"miju",name:"미주",id:"second",order:2});
  d.timeline.push({...d.timeline[2]!,id:"second-start",zoneId:"second",at:d.date+"T10:40:00+09:00"});
  const capped=model([d,source]).missed[0]!;
  assert.equal(capped.zones[0]?.minute,640);
  assert.equal(capped.zones[1]?.minute,undefined);
  assert.equal(model([d,unclosed("2026-08-26")]).missed[0]!.zones[0]?.samples.length,0);
});
function partial(date:string,total:number,entered:number){
  const d=unclosed(date,total);
  d.zones[0]!.kind="miju";d.zones[0]!.name="미주";
  d.timeline.at(-1)!.payload={total:entered,delivered:entered,aTotal:10,restTotal:entered-10};
  d.zones.push({id:"last",name:"힐스테이트",kind:"hils",order:2},{id:"planned",name:"대체배송",kind:"alt",order:3});
  d.timeline.push({...d.timeline[2]!,zoneId:"last",id:"last-start",at:date+"T13:00:00+09:00"});
  return d;
}
test("single unfinished visit gets the balance once across periods and both report formats",()=>{
  const d=partial("2026-09-02",180,115), before=structuredClone(d);
  const actual=fixture("2026-09-03",120);
  for(const m of [model([d,actual]),buildStatsModel([d,actual],"week","2026-08-31","2026-09-06","2026-09-09")]){
    assert.equal(m.current.quantity,300);
    assert.deepEqual(m.current.buckets.map(b=>b.quantity),[115,185,0]);
    assert.equal(m.current.buckets[1]!.percent,18500/300);
    assert.deepEqual(m.current.visits.map(v=>[v.quantity,v.validVisits]),[[115,0],[185,1],[0,0],[0,0]]);
    assert.equal(m.current.visits[1]!.rate,72);
    assert.equal(m.current.rate,72);
    assert.equal(m.current.clockDays,1);assert.equal(m.current.scanDays,1);
    assert.deepEqual(m.miju,{a:10,b:105,samples:1,missing:0});
    assert.deepEqual(m.weekdays[3]!.stats.buckets.map(b=>b.quantity),[115,65,0]);
    const missed=m.missed[0]!;
    assert.equal(missed.minute,undefined);
    assert.equal(missed.zones.length,1);assert.equal(missed.zones[0]!.assigned,65);
    assert(renderEstimate(missed).includes("힐스테이트 65개 · 출발 잔량 배정"));
    assert(renderStatistics(m).includes("출발 잔량 배정 65개"));
    const opts={missedClose:"마감 누락 · 비교 자료 부족",zoneFinishes:zoneLabels(missed)};
    const view=buildDailyReportView(d,calculateDay(d),opts.missedClose,opts.zoneFinishes);
    assert.deepEqual(view.zones.map(z=>z.count),["115개","65개"]);
    assert.equal(view.entered,115);
    assert(buildDailyReport(d,calculateDay(d),opts).text.includes("65개 (출발 잔량 배정)"));
  }
  assert.deepEqual(d,before);
});
test("two completed visits followed by alternate route, then real data replaces allocation",()=>{
  const d=partial("2026-09-05",135,55);
  d.timeline.push({...d.timeline[6]!,zoneId:"last",id:"last-end",at:d.date+"T14:00:00+09:00",payload:{total:40,delivered:40}},
    {...d.timeline[2]!,zoneId:"planned",id:"alt-start",at:d.date+"T14:10:00+09:00"});
  d.timeline[6]!.payload={total:55,delivered:55,aTotal:0,restTotal:0};
  const result=model([d]);
  assert.deepEqual(result.current.buckets.map(b=>b.quantity),[55,40,40]);
  assert.equal(result.miju.missing,1);
  assert.equal(result.missed[0]!.zones[0]!.id,"planned");
  assert.equal(result.current.rateDays,0);
  d.timeline.push({...d.timeline[6]!,zoneId:"planned",id:"alt-end",at:d.date+"T15:00:00+09:00",payload:{total:32,delivered:32}});
  assert.deepEqual(model([d]).current.buckets.map(b=>b.quantity),[55,40,32]);
  assert.equal(model([d]).missed[0]!.zones.length,0);
  d.status="closed";
  d.timeline.push({...fixture(d.date).timeline.at(-1)!,at:d.date+"T16:00:00+09:00"});
  assert.equal(model([d]).missed.length,0);assert.equal(model([d]).current.quantity,127);
});
test("separate helpers count once, in-zone helpers do not reduce the balance",()=>{
  const d=partial("2026-09-02",175,80);
  d.timeline.push({...d.timeline[0]!,type:"helper_add",id:"paid",payload:{helperKind:"paid_received",quantity:15}},
    {...d.timeline[0]!,type:"helper_add",id:"free",payload:{helperKind:"free_received",sourceZoneId:"visit",quantity:10}});
  const s=model([d]).current;
  assert.equal(s.separate,15);assert.equal(s.quantity,175);
  assert.deepEqual(s.buckets.map(b=>b.quantity),[80,80,0]);
});
test("ambiguous, excessive, zero and corrupt quantities, or two open zones never induce false counts",()=>{
  const d=partial("2026-09-02",150,80);
  d.timeline.push({...d.timeline[2]!,zoneId:"planned",id:"alt-start",at:d.date+"T14:00:00+09:00"});
  const m=model([d]);
  assert.deepEqual(m.current.buckets.map(b=>b.quantity),[80,0,0]);
  assert.match(m.missed[0]!.allocationWarning!,/미배정 70개/);
  assert(m.missed[0]!.zones.every(z=>z.assigned===undefined));
  const over=model([partial(d.date,70,80)]);
  assert.equal(over.current.quantity,70);
  assert.deepEqual(over.current.buckets.map(b=>b.quantity),[80,0,0]);
  assert.match(over.missed[0]!.allocationWarning!,/10개/);
  assert.equal(model([partial(d.date,80,80)]).missed[0]!.zones[0]!.assigned,0);
  d.timeline.pop();
  d.timeline.push({...d.timeline[2]!,id:"dup-start",zoneId:"last"});
  assert.match(model([d]).missed[0]!.allocationWarning!,/보류/);
  d.timeline.pop();
  d.timeline[6]!.payload={delivered:-1};
  assert.equal(model([d]).current.visits.reduce((n,v)=>n+v.quantity,0),0);
  assert.equal(model([partial("2026-09-09",110,50)]).current.quantity,0);
});
console.log(`Statistics: ${checks} groups + 600 mutation combinations passed`);
