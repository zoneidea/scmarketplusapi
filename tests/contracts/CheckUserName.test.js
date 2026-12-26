const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createMemberRouter } = require('../../src/routes/member.routes');

test('CheckUserName preserves PHP envelopes for empty, taken and available names', async t => {
  const app = express();
  app.use('/api', createMemberRouter({
    execute: async (sql, [name]) => {
      assert.match(sql, /WHERE mb_UserName = \?/);
      return [[{ num: name === 'สมาชิก' ? 1 : 0 }]];
    },
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const [request, expected] of [
    [{}, { status: 'failed', message: 'Please enter your UserName!', data: null }],
    [{ UserName: 'สมาชิก' }, { status: 'success', message: 'มี UserName นี้อยู่แล้ว', data: false }],
    [{ UserName: 'fixture-new' }, { status: 'success', message: 'ท่านสามารถใช้ UserName นี้ได้', data: true }],
  ]) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/CheckUserName`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  }
});

const {contract}=require('../support/phase1Contract');
contract('CheckUserName',async({post,username,assert})=>{assert.equal((await post('CheckUserName/index',{UserName:username})).body.data,false);assert.equal((await post('CheckUserName',{UserName:username+'new'})).body.data,true);});
