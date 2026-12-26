const {test}=require('node:test');const assert=require('node:assert/strict');const express=require('express');
const {createMemberWriteRouter}=require('../../src/routes/memberWrite.routes');
test('releases rolled-back member connection before acquiring an audit connection',async(t)=>{
 const events=[];
 const connection={beginTransaction:async()=>{},query:async()=>[[]],rollback:async()=>events.push('rollback'),release:()=>events.push('release')};
 const pool={getConnection:async()=>connection,execute:async()=>{events.push('audit');return [{}];}};
 const server=express().use(createMemberWriteRouter(pool,{codec:{}})).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
 const response=await fetch(`http://127.0.0.1:${server.address().port}/MemberUpdate`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 assert.equal(response.status,401);
 assert.ok(events.indexOf('release')<events.indexOf('audit'),JSON.stringify(events));
});
