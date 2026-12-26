const {test}=require('node:test');const assert=require('node:assert/strict');
const {trustedProxies}=require('../../src/config/trustedProxy');
test('proxy trust defaults closed and accepts only explicit IP/CIDR entries',()=>{
 assert.equal(trustedProxies(),false);
 assert.deepEqual(trustedProxies('127.0.0.1/32, ::1/128'),['127.0.0.1/32','::1/128']);
 for(const input of ['true','*','0.0.0.0/0','::/0','example.com','127.0.0.1/33'])assert.throws(()=>trustedProxies(input));
});
