const { test } = require('node:test');
const assert = require('node:assert/strict');
let api;
try { api = require('../src/services/repairBoothLocks.service'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
const repair = (body, deps) => api.repair(body, { findExisting: async ids => new Set(ids), ...deps });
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
  const result=await repair({dates:['21/08/2025'],booth_names:['ft01','ft02'],dry_run:false},{query:async(sql, params)=>rows.map(r=>r.booking_status===3?{...r,booking_status:status}:r).filter(r=>params.length!==2 || r.booth_id===params[0]),expire:async(id,check)=>{assert.equal(await check(),false);writes.push(id);return 'expired';}});
  assert.deepEqual(writes,status===3?['15095_2025-08-21']:['15095_2025-08-21','15096_2025-08-21']);
  assert.equal(result.results.find(r=>r.booth_id===15096).result,status===3?'active_booking':'expired');
 }
});
test('dry run and unmatched names never write Firestore',async()=>{
 assert.ok(api);
 const result=await repair({dates:['2025-08-21'],booth_names:['FT01','missing']},{query:async()=>rows,expire:async()=>assert.fail('no writes')});
 assert.equal(result.results[0].result,'would_expire');
 assert.equal(result.unmatched.length,1);
});
test('rechecks active status inside Firestore transaction and reports late booking',async()=>{
 assert.ok(api);let calls=0;
 const result=await repair({dates:['2025-08-21'],booth_names:['FT01'],dry_run:false},{query:async()=>++calls<=3?rows:[{...rows[0],booking_status:3}],expire:async(id,check)=>await check()?'active_booking':'expired'});
 assert.equal(result.results[0].result,'active_booking');
});
test('returns per-document failure without claiming entire repair succeeded',async()=>{
 assert.ok(api);
 const result=await repair({dates:['2025-08-21'],booth_names:['FT01'],dry_run:false},{query:async()=>rows,expire:async()=>{throw Error('secret database details');}});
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
test('protects only confirmed booth IDs per date, including master booths on other dates',async()=>{
 const dates=['2025-08-21','2025-08-22'];
 const history=[
  {booth_id:1,booking_date:dates[0],booth_name:'FT01',booking_status:4},
  {booth_id:2,booking_date:dates[0],booth_name:'FT01',booking_status:3},
  {booth_id:3,booking_date:dates[0],booth_name:'FT02',booking_status:2},
  {booth_id:4,booking_date:dates[1],booth_name:'FT01',booking_status:5},
 ];
 const calls=[];
 const result=await repair({dates,booth_names:['FT01','FT02','FT03']},{query:async(sql)=>{calls.push(sql);return sql.includes('AND b.booking_status_id = 3')?history.filter(r=>r.booking_status===3):history;}});
 assert.match(calls[0],/AND b\.booking_status_id = 3/);
 assert.equal(result.results.find(r=>r.booth_id===1).result,'would_expire');
 assert.equal(result.results.find(r=>r.booth_id===3).result,'would_expire');
 assert.equal(result.results.find(r=>r.booth_id===4).result,'would_expire');
 assert.equal(result.unmatched.length,2);
 assert.equal(result.results.find(r=>r.booth_id===3 && r.date===dates[1]).result,'would_expire');
});
test('repairs known master booths with no booking history, but not unknown names',async()=>{
 const written=[];
 const result=await repair({dates:['2025-08-21','2025-08-22'],booth_names:['FT03','unknown'],dry_run:false},{
  query:async sql=>sql.includes('FROM btbooth')?[{booth_id:99,booth_name:' FT๐๓ '}]:[],
  expire:async(id,check)=>{assert.equal(await check(),false);written.push(id);return 'expired';}
 });
 assert.deepEqual(written,['99_2025-08-21','99_2025-08-22']);
 assert.equal(result.unmatched.length,2);
 assert.ok(result.unmatched.every(r=>r.booth_name==='UNKNOWN'));
});
test('dry-run counts only exact Firestore document IDs, not all same-name master IDs',async()=>{
 const master=Array.from({length:1500},(_,i)=>({booth_id:i+1,booth_name:'A1'}));
 const result=await repair({dates:['2027-01-04'],booth_names:['A1']},{
  query:async sql=>sql.includes('FROM btbooth')?master:[],
  findExisting:async ids=>{assert.equal(ids.length,1500);return new Set(['42_2027-01-04']);},
  expire:async()=>assert.fail('dry-run must not write'),
 });
 assert.deepEqual(result.results.map(r=>[r.doc_id,r.result]),[['42_2027-01-04','would_expire']]);
 assert.equal(result.summary.candidate_count,1500);
 assert.equal(result.summary.firestore_matched_count,1);
 assert.equal(result.summary.document_missing_count,1499);
});
test('apply never touches absent Firebase documents or blocks a different ID sharing the name',async()=>{
 const written=[];
 const result=await repair({dates:['2027-01-04'],booth_names:['A1'],dry_run:false},{
  query:async(sql,params)=>sql.includes('FROM btbooth')?[{booth_id:1,booth_name:'A1'},{booth_id:2,booth_name:'A1'},{booth_id:3,booth_name:'A1'}]:sql.includes('WHERE bd.bd_booth_id = ?')?(params[0]===1?[{booking_status:3}]:[]):[{booth_id:1,booking_date:'2027-01-04',booth_name:'A1',booking_status:3}],
  findExisting:async()=>new Set(['1_2027-01-04','2_2027-01-04']),
  expire:async(id,check)=>{assert.equal(await check(),false);written.push(id);return 'expired';},
 });
 assert.deepEqual(written,['2_2027-01-04']);
 assert.equal(result.results.find(r=>r.booth_id===1).result,'active_booking');
 assert.equal(result.results.length,2);
});
test('Firestore discovery failure fails closed before applying anything',async()=>{
 await assert.rejects(()=>repair({dates:['2027-01-04'],booth_names:['A1'],dry_run:false},{query:async()=>[{booth_id:1,booth_name:'A1'}],findExisting:async()=>{throw Error('read failure');},expire:async()=>assert.fail('no writes')}));
});
test('Firestore discovery batches exact IDs and ignores nonexistent documents',async()=>{
 const calls=[];const ids=Array.from({length:205},(_,i)=>`${i}_2027-01-04`);
 const db={collection(name){assert.equal(name,'boothLocks');return {doc:id=>({id})};},async getAll(...refs){calls.push(refs.map(r=>r.id));return refs.map(ref=>({id:ref.id,exists:ref.id==='42_2027-01-04'}));}};
 assert.deepEqual([...await api.findExistingDocuments(ids,db)],['42_2027-01-04']);
 assert.deepEqual(calls.map(c=>c.length),[100,100,5]);
 assert.deepEqual(calls.flat(),ids);
 assert.equal((await api.findExistingDocuments([],db)).size,0);
 assert.equal(calls.length,3);
});
test('no matching Firestore document produces no eligible result or update',async()=>{
 const r=await repair({dates:['2027-01-04'],booth_names:['A1'],dry_run:false},{query:async sql=>sql.includes('FROM btbooth')?[{booth_id:1,booth_name:'A1'}]:[],findExisting:async()=>new Set(),expire:async()=>assert.fail('no writes')});
 assert.equal(r.results.length,0);assert.equal(r.summary.would_expire_count,0);assert.equal(r.summary.document_missing_count,1);
});
