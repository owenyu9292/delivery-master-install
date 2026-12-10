import assert from 'node:assert/strict';

export async function runAutomaticHandlingChecks({ev,send,seed,fixture,read,click,input,tab,until,pause,shot,checks,clock,choose}) {
  const handling = day => day.timeline.filter(e => e.payload?.kind === 'handling_time');
  const pending = (kind='hils') => {
    const day=fixture();
    day.timeline=day.timeline.filter(e=>['depart_jinjeop','arrive_cheongnyangni'].includes(e.type));
    day.zones=[{id:'visit-first',name:'힐스테이트',kind,order:1}];
    return day;
  };
  const ready=()=>until('!!document.querySelector(".quantity-input")');
  await seed(pending());await clock(10,0);
  const before=await read();
  await ev('window.__handlingSave=window.__deliverySafety.runtime.store.saveDay.bind(window.__deliverySafety.runtime.store);window.__deliverySafety.runtime.store.saveDay=async()=>{throw Error("automatic handling disk failure")}');
  await click('[data-action="zone-start"][data-start-mode="delivery"]');
  assert.deepEqual(await read(),before,'failed start must not save either the start or automatic incident');
  await ev('window.__deliverySafety.runtime.store.saveDay=window.__handlingSave');
  await ev('(()=>{const b=document.querySelector("[data-action=zone-start][data-start-mode=delivery]");b.click();b.click()})()');await ready();
  const started=await read();
  assert.equal(handling(started).length,1);assert.equal(handling(started)[0].payload.minutes,30);
  assert.equal(started.timeline.filter(e=>e.type==='zone_start').length,1);
  assert.equal(handling(started)[0].payload.automaticHandling,true);
  assert.match(await ev('document.querySelector(".handling-status").textContent'),/30분 자동 적용/);
  await until('!document.querySelector(".toast")');
  await ev('document.querySelector(".handling-control").scrollIntoView({block:"center"})');
  await shot('25-automatic-handling-411');
  const id=handling(started)[0].id;
  await send('Page.reload',{ignoreCache:true});await ready();
  for(let i=0;i<5;i++)await ev('window.dispatchEvent(new Event("focus"));document.dispatchEvent(new Event("visibilitychange"))');
  await pause();assert.deepEqual(await read(),started);
  await click('[data-action="cancel-handling"]');await send('Page.reload',{ignoreCache:true});await ready();
  assert.equal(handling(await read())[0].payload.minutes,0);
  await click('[data-action="open-route-editor"][data-zone="visit-first"]');await choose('alt','대체배송');
  await click('[data-action="open-route-editor"][data-zone="visit-first"]');await choose('hils');
  assert.equal(handling(await read())[0].payload.minutes,0,'explicit cancellation must survive identity round trip');
  await input('#handling-minutes','45');await click('[data-action="save-handling"]');
  assert.equal(handling(await read())[0].payload.minutes,45);assert.equal(handling(await read())[0].id,id);
  checks.push('automatic handling30: atomic start failure/retry/double tap; reload+5 resume callbacks unchanged; manual cancel0 and edit45 preserved across identity changes');

  await seed(pending());await clock(10,0);
  await click('[data-action="zone-start"][data-start-mode="sorting"]');
  assert.equal(handling(await read())[0].payload.minutes,30);
  await clock(10,20);await click('[data-action="sorting-end"]');await ready();
  await clock(12,0);await input('#hils-count','100');await click('[data-action="zone-end"]');
  await tab('report');
  const report=await ev('document.querySelector(".report-document").textContent');
  assert(report.includes('1시간 10분'),'120 total - 20 sorting - 30 handling = 70 delivery');
  assert.equal(handling(await read()).length,1);
  const finished=await read();await send('Page.reload',{ignoreCache:true});await pause(400);
  assert.deepEqual(await read(),finished,'completed history must not change on restart');
  checks.push('sorting20 and separate automatic handling30 both counted once: delivery70 from elapsed120; report and stored completion survive restart');

  await seed(pending('alt'));await clock(10,0);
  await click('[data-action="zone-start"][data-start-mode="delivery"]');await ready();
  assert.equal(handling(await read()).length,0,'hils display name must not override explicit alternate kind');
  await click('[data-action="open-route-editor"][data-zone="visit-first"]');await choose('hils');
  assert.equal(handling(await read())[0].payload.minutes,30);
  const autoId=handling(await read())[0].id;
  for(const kind of ['miju','alt','hils','alt','hils']) {
    await click('[data-action="open-route-editor"][data-zone="visit-first"]');await choose(kind,kind==='alt'?'대체배송':undefined);
    const events=handling(await read());assert.equal(events.length,1);assert.equal(events[0].id,autoId);
    assert.equal(events[0].payload.minutes,kind==='hils'?30:0);
  }
  checks.push('alt named hils has no default; active alt->hils->miju->alt->hils automatically toggles only untouched default with stable event ID');

  const legacy=fixture(false,'legacy-alt');
  legacy.zones=[{id:'legacy-alt',name:'대체배송',kind:'alt',order:1,startEventId:'start'}];
  legacy.timeline=legacy.timeline.filter(e=>['depart_jinjeop','arrive_cheongnyangni','zone_start'].includes(e.type));
  await seed(legacy);
  const legacyStored=await read();
  await click('[data-action="open-route-editor"][data-zone="legacy-alt"]');await choose('hils');
  await click('[data-action="open-route-editor"][data-zone="legacy-alt"]');await choose('alt','대체배송');
  assert(await ev('!!document.querySelector("[data-action=cancel-empty-extra-zone]")'),'automatic default alone must not block cancelling an empty visit');
  await ev('window.__handlingConfirm=window.confirm;window.confirm=()=>true');
  await click('[data-action="cancel-empty-extra-zone"]');
  await ev('window.confirm=window.__handlingConfirm');
  const cancelled=await read();
  assert.equal(cancelled.zones.length,0);assert.equal(handling(cancelled).length,0);
  assert.deepEqual(cancelled.timeline,legacyStored.timeline.filter(e=>!e.zoneId));
  await seed(legacy);
  await click('[data-action="open-route-editor"][data-zone="legacy-alt"]');await choose('hils');
  await input('#handling-minutes','15');await click('[data-action="save-handling"]');
  assert.equal(await ev('!!document.querySelector("[data-action=cancel-empty-extra-zone]")'),false,'manual work must still prevent destructive visit cancellation');
  checks.push('empty legacy visit alt->hils->alt remains cancellable with automatic default only; manual handling15 still protects actual work');

  const later=fixture(true,'first-alt');later.status='active';later.timeline=later.timeline.filter(e=>e.type!=='day_close');
  later.timeline.find(e=>e.type==='depart_jinjeop').payload.total=200;
  later.zones[0].kind='alt';later.zones[0].name='대체배송';
  later.zones.push({id:'second-hils',name:'힐스테이트',kind:'hils',order:2});
  await seed(later);await clock(12,0);await click('[data-action="zone-start"][data-zone="second-hils"][data-start-mode="delivery"]');await ready();
  assert.equal(handling(await read())[0].zoneId,'second-hils');
  await clock(13,0);await input('#hils-count','200');await click('[data-action="zone-end"]');
  const final=await read();assert.deepEqual(final.timeline.filter(e=>e.type==='zone_end').map(e=>e.payload.delivered),[100,100]);
  assert.equal(handling(final).length,1);
  await tab('report');assert((await ev('document.querySelector(".report-document").textContent')).includes('30분'));
  checks.push('second hils after alternate uses cumulative200 minus prior100 =100, independent handling30 and no quantity changes');
  await seed(fixture());
}
