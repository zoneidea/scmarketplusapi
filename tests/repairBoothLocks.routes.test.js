const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const {repairBoothLocksRouter}=require('../src/routes/repairBoothLocks.routes');
const token='test-only-'.repeat(5);
async function request(t,{env={BOOTH_REPAIR_API_TOKEN:token},authorization=`Bearer ${token}`,body={},method='POST',run=async()=>({success:true,results:[]})}={}){
 const app=express();app.use(express.json());app.use('/api/RepairBoothLocks',repairBoothLocksRouter({env,run,audit:()=>{}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const response=await fetch(`http://127.0.0.1:${server.address().port}/api/RepairBoothLocks`,{method,headers:{Authorization:authorization,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 return {response,body:await response.json()};
}
test('fails closed if token configuration absent',async t=>{const r=await request(t,{env:{},run:()=>assert.fail()});assert.equal(r.response.status,503);});
test('rejects wrong bearer before query/write',async t=>{const r=await request(t,{authorization:'Bearer invalid',run:()=>assert.fail()});assert.equal(r.response.status,401);});
test('apply forbidden unless writers are confirmed paused',async t=>{const r=await request(t,{body:{dry_run:false},run:()=>assert.fail()});assert.equal(r.response.status,409);});
test('allows dry run, supplies request id and no-store',async t=>{const r=await request(t);assert.equal(r.response.status,200);assert.ok(r.body.request_id);assert.equal(r.response.headers.get('cache-control'),'no-store');});
test('allows explicitly configured apply and reports partial failure',async t=>{const r=await request(t,{env:{BOOTH_REPAIR_API_TOKEN:token,BOOTH_REPAIR_WRITERS_PAUSED:'true'},body:{dry_run:false},run:async()=>({success:false,results:[{result:'error'}]})});assert.equal(r.response.status,207);});
test('rejects unsupported method',async t=>{const r=await request(t,{method:'GET'});assert.equal(r.response.status,405);});
test('sanitizes unexpected failures',async t=>{const r=await request(t,{run:async()=>{throw Error('private-db-password');}});assert.equal(r.response.status,500);assert.ok(!JSON.stringify(r.body).includes('private-db-password'));});
