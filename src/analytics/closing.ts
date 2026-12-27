import type { DayRecord } from "../domain/types";
import { validateTimeAxis } from "../domain/timeAxisValidation";
import { getZoneKind } from "../domain/zoneIdentity";

export interface CloseSample {
  date: string;
  expected: number;
  minute: number; // KST minutes from the work date, including next-day finishes
}
export interface CloseEstimate {
  zones: ZoneEstimate[];
  allocationWarning?: string;
  date: string;
  expected: number;
  samples: CloseSample[];
  average?: number;
  minute?: number;
  incomplete: boolean;
  review: boolean;
  warning?: string;
}

export interface ZoneEstimate {
  id:string;
  name:string;
  // A display-only remainder, never a saved zone_end or a time sample.
  assigned?:number;
  fromDelivery:boolean;
  samples:{date:string; minutes:number}[];
  average?:number;
  minute?:number;
}

const MINUTE = 60000;
const midnight = (date: string) => Date.parse(date+"T00:00:00+09:00");
const weekday = (date: string) => new Date(date+"T00:00:00Z").getUTCDay();
const mean = (samples: CloseSample[]) => Math.round(samples.reduce((n,s)=>n+s.minute,0)/samples.length);

function workSpan(day: DayRecord, forEstimate = false) {
  // Ordinary inline edits (including a zone rename) set needsReview on v40.
  // Check the actual departure and timestamps rather than discarding edited days.
  const warnings:string[]=[];
  if (!["none","complete","needsReview"].includes(day.meta.recoveryStatus)) warnings.push("복원 기록");
  const departures = day.timeline.filter(e=>e.type==="depart_jinjeop");
  if (departures.length!==1) return;
  const depart = departures[0];
  const data = depart.payload as Record<string,unknown> | undefined;
  const expected = data?.total;
  if (typeof expected!=="number" || !Number.isSafeInteger(expected) || expected<1 || expected>1200) return;
  if (data?.helperDay===true) return;
  const recordedStart = Date.parse(depart.at);
  const base = midnight(day.date);
  if (!Number.isFinite(recordedStart-base)) return;
  const wrongDate=recordedStart<base || recordedStart>=base+1440*MINUTE;
  if (wrongDate) warnings.push("출발 날짜");
  const start=wrongDate ? base : recordedStart;
  let last = start;
  for (const event of day.timeline) {
    if (event.type==="manual_adjust" || event.type==="day_close") continue;
    const time=Date.parse(event.at);
    if (!Number.isFinite(time) || time<start || time>start+1440*MINUTE) {
      warnings.push("근무 범위 밖 시각");
      continue;
    }
    last=Math.max(last,time);
  }
  if (!forEstimate && warnings.length) return;
  return {expected,base,start,last,warning:[...new Set(warnings)].join(" · ")};
}

// A manual finish may be usable even when zone efficiency is undefined.
export function closeSample(day:DayRecord):CloseSample|undefined {
  const span=workSpan(day);
  const close=day.timeline.find(e=>e.type==="day_close");
  if (!span || !close || day.status!=="closed" || close.source==="recovery") return;
  const end=Date.parse(close.at);
  if (!Number.isFinite(end) || end<span.last || end>span.start+1440*MINUTE) return;
  return {date:day.date,expected:span.expected,minute:Math.floor((end-span.base)/MINUTE)};
}

export function groupCloseTimes(samples:CloseSample[]) {
  const groups=new Map<number,CloseSample[]>();
  for (const sample of samples) {
    const key=weekday(sample.date)*10000 + Math.ceil(sample.expected/50)*50;
    const items=groups.get(key) ?? [];
    items.push(sample);
    groups.set(key,items);
  }
  return [...groups].sort(([a],[b])=>a-b).map(([key,items])=>({
    weekday:"일월화수목금토"[weekday(items[0].date)], upper:key%10000,
    average:mean(items), samples:items
  }));
}

// The fixed districts keep their identity across renames. Custom routes must
// match by name too, since multiple unrelated routes share the same kind.
function zoneKey(zone:DayRecord["zones"][number]){
  const kind=getZoneKind(zone);
  return kind==="miju" || kind==="hils" ? kind : kind+":"+zone.name.trim().normalize("NFC");
}

function estimateZones(day:DayRecord, span:NonNullable<ReturnType<typeof workSpan>>,
  actual:ReadonlyMap<string,CloseSample>, records:ReadonlyMap<string,DayRecord>) {
  const result:ZoneEstimate[]=[];
  for (const zone of day.zones) {
    const events=day.timeline.filter(e=>e.zoneId===zone.id);
    if(events.some(e=>e.type==="zone_end"))continue;
    const starts=events.filter(e=>e.type==="zone_start");
    if(starts.length!==1)continue;
    const deliveries=events.filter(e=>e.type==="delivery_start");
    const zoneStart=Date.parse(starts[0]!.at);
    const delivery=deliveries.length===1 ? Date.parse(deliveries[0]!.at) : NaN;
    const fromDelivery=delivery>=zoneStart && delivery<=span.last && delivery>=span.start;
    const anchor=fromDelivery?delivery:zoneStart;
    const item:ZoneEstimate={id:zone.id,name:zone.name,fromDelivery,samples:[]};
    result.push(item);
    if(!(anchor>=span.start && anchor<=span.last) || !zone.name.trim())continue;
    const next=Math.min(span.start+1440*MINUTE,...day.timeline
      .filter(e=>e.type==="zone_start" && e.zoneId!==zone.id)
      .map(e=>Date.parse(e.at)).filter(t=>t>zoneStart));
    const last=Math.max(anchor,...events.map(e=>Date.parse(e.at)).filter(t=>t>=anchor && t<=span.last));
    if(last>=next)continue;
    // Prefer the latest month of matching weekdays, then similar workloads.
    const candidates=[...actual.values()].filter(s=>s.date<day.date && span.base-midnight(s.date)<=365*1440*MINUTE);
    const rank=(s:CloseSample)=>weekday(s.date)!==weekday(day.date)?2:span.base-midnight(s.date)<=28*1440*MINUTE?0:1;
    candidates.sort((a,b)=>rank(a)-rank(b) || Math.abs(a.expected-span.expected)-Math.abs(b.expected-span.expected) || b.date.localeCompare(a.date));
    for(const sample of candidates){
      const record=records.get(sample.date)!;
      const matches=record.zones.filter(z=>zoneKey(z)===zoneKey(zone));
      if(matches.length!==1)continue;
      const visit=record.timeline.filter(e=>e.zoneId===matches[0]!.id);
      const start=visit.find(e=>e.type===(fromDelivery?"delivery_start":"zone_start"));
      const end=visit.find(e=>e.type==="zone_end");
      if(!start || !end || [start,end].some(e=>e.source==="recovery" ||
        (e.payload as Record<string,unknown>|undefined)?.autoCorrected===true ||
        (e.payload as Record<string,unknown>|undefined)?.autoCleanup===true))continue;
      const minutes=(Date.parse(end.at)-Date.parse(start.at))/MINUTE;
      if(minutes<1 || minutes>1440 || !Number.isFinite(minutes))continue;
      item.samples.push({date:sample.date,minutes:Math.round(minutes)});
      if(item.samples.length===4)break;
    }
    if(!item.samples.length)continue;
    item.average=Math.round(item.samples.reduce((sum,s)=>sum+s.minutes,0)/item.samples.length);
    const end=Math.min(Math.max(last,anchor+item.average*MINUTE),next);
    const minute=Math.min(Math.round((end-span.base)/MINUTE),Math.floor((next-span.base)/MINUTE));
    if(span.base+minute*MINUTE>anchor && minute>=Math.floor((last-span.base)/MINUTE))item.minute=minute;
  }
  return result;
}

export function estimateClose(day:DayRecord, actual:ReadonlyMap<string,CloseSample>,records:ReadonlyMap<string,DayRecord>):CloseEstimate|undefined {
  if (day.status!=="active" || day.timeline.some(e=>e.type==="day_close")) return;
  const span=workSpan(day,true);
  if (!span) return;
  const recent:CloseSample[]=[], older:CloseSample[]=[];
  // 52 prior occurrences cover all matching weekdays in the preceding year.
  for (let week=1;week<=52;week++) {
    const key=new Date(Date.parse(day.date+"T00:00:00Z")-week*7*86400000).toISOString().slice(0,10);
    const sample=actual.get(key);
    if (sample) (week<=4 ? recent : older).push(sample);
    if (recent.length===4) break;
  }
  const distance=(s:CloseSample)=>Math.abs(s.expected-span.expected);
  older.sort((a,b)=>distance(a)-distance(b)||b.date.localeCompare(a.date));
  const samples=recent.concat(older.slice(0,4-recent.length));
  const incomplete=!day.timeline.some(e=>e.type==="zone_end") || day.timeline.some(e=>
    e.type==="zone_start" && !day.timeline.some(z=>z.type==="zone_end" && z.zoneId===e.zoneId));
  const review=!!span.warning || validateTimeAxis(day).length>0;
  const zones=estimateZones(day,span,actual,records);
  const result:CloseEstimate={date:day.date,expected:span.expected,samples,incomplete,review,warning:span.warning,zones};
  const average=samples.length ? mean(samples) : undefined;
  if(average!==undefined && span.base+average*MINUTE>span.start)result.average=average;
  else result.samples=[];
  const latestZone=Math.max(0,...zones.map(z=>z.minute??0));
  if(result.average!==undefined || (latestZone>0 && zones.every(z=>z.minute!==undefined))){
    result.minute=Math.max(result.average??0,latestZone,Math.ceil((span.last-span.base)/MINUTE));
  }
  return result;
}

export function validActualFinish(day: DayRecord, at: string, now: number) {
  const span=workSpan(day);
  const end=Date.parse(at);
  return !!span && end>=span.last && end<=now && end<=span.start+1440*MINUTE;
}
