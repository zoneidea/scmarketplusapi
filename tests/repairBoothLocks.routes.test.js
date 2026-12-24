const {test}=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const {repairBoothLocksRouter}=require('../src/routes/repairBoothLocks.routes');
async function request(t,{authorization,body={},method='POST',run=async()=>({success:true,results:[]})}={}){
 const app=express();app.use(express.json());app.use('/api/RepairBoothLocks',repairBoothLocksRouter({run,audit:()=>{}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const response=await fetch(`http://127.0.0.1:${server.address().port}/api/RepairBoothLocks`,{method,headers:{...(authorization?{Authorization:authorization}:{}),'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 return {response,body:await response.json()};
}
test('accepts POST without Authorization or token configuration',async t=>{const r=await request(t,{authorization:undefined});assert.equal(r.response.status,200);});
test('does not authenticate using Authorization header',async t=>{const r=await request(t,{authorization:'Bearer ignored'});assert.equal(r.response.status,200);});
test('allows apply without environment configuration',async t=>{let called=false;const r=await request(t,{body:{dry_run:false},run:async body=>{called=true;assert.equal(body.dry_run,false);return {success:true,results:[]};}});assert.equal(r.response.status,200);assert.equal(called,true);});
test('allows dry run, supplies request id and no-store',async t=>{const r=await request(t);assert.equal(r.response.status,200);assert.ok(r.body.request_id);assert.equal(r.response.headers.get('cache-control'),'no-store');});
test('apply reports partial failure',async t=>{const r=await request(t,{body:{dry_run:false},run:async()=>({success:false,results:[{result:'error'}]})});assert.equal(r.response.status,207);});
test('rejects unsupported method',async t=>{const r=await request(t,{method:'GET'});assert.equal(r.response.status,405);});
test('sanitizes unexpected failures',async t=>{const r=await request(t,{run:async()=>{throw Error('private-db-password');}});assert.equal(r.response.status,500);assert.ok(!JSON.stringify(r.body).includes('private-db-password'));});
