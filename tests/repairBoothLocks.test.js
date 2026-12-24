const { test } = require('node:test');
const assert = require('node:assert/strict');
let api;
try { api = require('../src/services/repairBoothLocks.service'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
test('normalizes Gregorian, Buddhist, Thai digits and Thai/English month dates', () => {
  assert.ok(api, 'repair service is implemented');
  for (const input of ['2025-08-21', '21/08/2025', '๒๑-๐๘-๒๕๖๘', '21 สิงหาคม 2568', 'August 21, 2025', '21 Aug 2025']) assert.equal(api.normalizeDate(input), '2025-08-21');
});
test('rejects impossible dates instead of silently rolling over', () => {
  assert.ok(api);
  for (const input of ['31/02/2025', '2025-13-01', 'tomorrow', '', '01/02/25']) assert.throws(() => api.normalizeDate(input));
});
test('normalizes names without deleting meaningful Thai name components', () => {
  assert.ok(api);
  assert.equal(api.normalizeName('  ft๐๑  '), 'FT01');
  assert.equal(api.normalizeName('บูธ ๑๖'), 'บูธ16');
  assert.notEqual(api.normalizeName('บูธ 16'), api.normalizeName('16'));
});
test('validates and deduplicates whole request before querying or writing', async () => {
  assert.ok(api);
  assert.deepEqual(api.normalizeRequest({dates:['21/08/2025','2025-08-21'],booth_names:['ft01',' FT๐๑ ']}), {dates:['2025-08-21'],boothNames:['FT01'],dryRun:true});
  for (const input of [{}, {dates:['2025-08-21'],booth_names:[]}, {dates:['31/02/2025'],booth_names:['1']}, {dates:['2025-08-21'],booth_names:['1'],dry_run:'false'}]) assert.throws(() => api.normalizeRequest(input));
});
const rows = [
 {booth_id:15095,booking_date:'2025-08-21',booth_name:' FT01 ',booking_status:4},
 {booth_id:15096,booking_date:'2025-08-21',booth_name:'FT02',booking_status:4},
 {booth_id:15096,booking_date:'2025-08-21',booth_name:'FT02',booking_status:3},
];
test('starts from booking dates, deduplicates histories and skips only status 3 and expires statuses 2 and 5', async () => {
 assert.ok(api);
 for (const status of [2,3,5]) {
  const writes=[];
  const result=await api.repair({dates:['21/08/2025'],booth_names:['ft01','ft02'],dry_run:false},{query:async(sql, params)=>rows.map(r=>r.booking_status===3?{...r,booking_status:status}:r).filter(r=>params.length!==2 || r.booth_id===params[0]),expire:async(id,check)=>{assert.equal(await check(),false);writes.push(id);return 'expired';}});
  assert.deepEqual(writes,status===3?['15095_2025-08-21']:['15095_2025-08-21','15096_2025-08-21']);
  assert.equal(result.results.find(r=>r.booth_id===15096).result,status===3?'active_booking':'expired');
 }
});
test('dry run and unmatched names never write Firestore',async()=>{
 assert.ok(api);
 const result=await api.repair({dates:['2025-08-21'],booth_names:['FT01','missing']},{query:async()=>rows,expire:async()=>assert.fail('no writes')});
 assert.equal(result.results[0].result,'would_expire');
 assert.equal(result.unmatched.length,1);
});
test('rechecks active status inside Firestore transaction and reports late booking',async()=>{
 assert.ok(api);let calls=0;
 const result=await api.repair({dates:['2025-08-21'],booth_names:['FT01'],dry_run:false},{query:async()=>++calls<=3?rows:[{...rows[0],booking_status:3}],expire:async(id,check)=>await check()?'active_booking':'expired'});
 assert.equal(result.results[0].result,'active_booking');
});
test('returns per-document failure without claiming entire repair succeeded',async()=>{
 assert.ok(api);
 const result=await api.repair({dates:['2025-08-21'],booth_names:['FT01'],dry_run:false},{query:async()=>rows,expire:async()=>{throw Error('secret database details');}});
 assert.equal(result.success,false);assert.equal(result.results[0].result,'error');assert.ok(!JSON.stringify(result).includes('secret'));
});
test('Firestore adapter updates only existing document with exact expired fields',async()=>{
 const updates=[];
 const ref={};
 const db={collection(name){assert.equal(name,'boothLocks');return {doc(id){assert.equal(id,'15095_2025-08-21');return ref;}};},runTransaction(fn){return fn({get:async()=>({exists:true}),update:(r,data)=>{assert.equal(r,ref);updates.push(data);}});}};
 assert.equal(await api.expireDocument('15095_2025-08-21',async()=>false,db),'expired');
 assert.deepEqual(updates,[{confirmed:false,status:'expired'}]);
 assert.equal(await api.expireDocument('15095_2025-08-21',async()=>true,db),'active_booking');
 assert.equal(updates.length,1);
 db.runTransaction=fn=>fn({get:async()=>({exists:false}),update:()=>assert.fail('do not create')});
 assert.equal(await api.expireDocument('15095_2025-08-21',async()=>false,db),'document_missing');
});
test('compares requested names to status-3 names per day, includes master booths on other dates',async()=>{
 const dates=['2025-08-21','2025-08-22'];
 const history=[
  {booth_id:1,booking_date:dates[0],booth_name:'FT01',booking_status:4},
  {booth_id:2,booking_date:dates[0],booth_name:'FT01',booking_status:3},
  {booth_id:3,booking_date:dates[0],booth_name:'FT02',booking_status:2},
  {booth_id:4,booking_date:dates[1],booth_name:'FT01',booking_status:5},
 ];
 const calls=[];
 const result=await api.repair({dates,booth_names:['FT01','FT02','FT03']},{query:async(sql)=>{calls.push(sql);return sql.includes('AND b.booking_status_id = 3')?history.filter(r=>r.booking_status===3):history;}});
 assert.match(calls[0],/AND b\.booking_status_id = 3/);
 assert.equal(result.results.find(r=>r.booth_id===1).result,'active_booking');
 assert.equal(result.results.find(r=>r.booth_id===3).result,'would_expire');
 assert.equal(result.results.find(r=>r.booth_id===4).result,'would_expire');
 assert.equal(result.unmatched.length,2);
 assert.equal(result.results.find(r=>r.booth_id===3 && r.date===dates[1]).result,'would_expire');
});
test('repairs known master booths with no booking history, but not unknown names',async()=>{
 const written=[];
 const result=await api.repair({dates:['2025-08-21','2025-08-22'],booth_names:['FT03','unknown'],dry_run:false},{
  query:async sql=>sql.includes('FROM btbooth')?[{booth_id:99,booth_name:' FT๐๓ '}]:[],
  expire:async(id,check)=>{assert.equal(await check(),false);written.push(id);return 'expired';}
 });
 assert.deepEqual(written,['99_2025-08-21','99_2025-08-22']);
 assert.equal(result.unmatched.length,2);
 assert.ok(result.unmatched.every(r=>r.booth_name==='UNKNOWN'));
});
