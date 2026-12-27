import type { DayRecord } from "../domain/types";
import { validateTimeAxis } from "../domain/timeAxisValidation";

export interface CloseSample {
  date: string;
  expected: number;
  minute: number; // KST minutes from the work date, including next-day finishes
}
export interface CloseEstimate {
  date: string;
  expected: number;
  samples: CloseSample[];
  average?: number;
  minute?: number;
  incomplete: boolean;
  review: boolean;
  warning?: string;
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
  if (!departures.length) return;
  if (departures.length!==1) warnings.push("중복 출발");
  const depart = departures[0];
  const data = depart.payload as Record<string,unknown> | undefined;
  const expected = data?.total;
  if (typeof expected!=="number" || !Number.isSafeInteger(expected) || expected<1 || expected>1200) return;
  if (data?.helperDay===true) warnings.push("도우미 표시");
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

// Past work is shown independently of confirmed days, including after a v40 backup restore.
export function estimateClose(day:DayRecord, actual:ReadonlyMap<string,CloseSample>):CloseEstimate|undefined {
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
  const result:CloseEstimate={date:day.date,expected:span.expected,samples,incomplete,review,warning:span.warning};
  if (!samples.length) return result;
  const average=mean(samples);
  // Never move the finish before a recorded event. A shift starting later than
  // every comparable finish provides no usable end-time estimate.
  if (span.base+average*MINUTE<=span.start) return {...result,samples:[]};
  const minute=Math.max(average,Math.ceil((span.last-span.base)/MINUTE));
  return {...result,average,minute};
}

export function validActualFinish(day: DayRecord, at: string, now: number) {
  const span=workSpan(day);
  const end=Date.parse(at);
  return !!span && end>=span.last && end<=now && end<=span.start+1440*MINUTE;
}
