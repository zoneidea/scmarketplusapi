const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');
const { randomUUID } = require('node:crypto');
const { verifyTestDatabase } = require('../support/testDatabase');
const { createMemberRouter } = require('../../src/routes/member.routes');
const { createPiiCrypto } = require('../../src/services/piiCrypto.service');
const { issueSession } = require('../../src/services/session.service');
test(
  'register and update enforce duplicate ID cards under concurrent requests',
  { skip: !process.env.PHASE1_TEST_DATABASE },
  async (t) => {
    const pool = mysql.createPool({
      host: '127.0.0.1',
      user: process.env.PHASE1_TEST_USER || 'root',
      password: process.env.PHASE1_TEST_PASSWORD,
      database: process.env.PHASE1_TEST_DATABASE,
    });
    t.after(() => pool.end());
    await verifyTestDatabase(pool);
    const app = express().use(
      '/api',
      createMemberRouter(pool, { codec: createPiiCrypto('synthetic-id-card-test-key') })
    );
    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => new Promise((r) => server.close(r)));
    async function post(route, body, bearer) {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        },
        body: JSON.stringify(body),
      });
      assert.match(
        r.headers.get('content-type') || '',
        /application\/json/,
        'API route must return JSON'
      );
      return [r.status, await r.json()];
    }
    const seed = randomUUID().slice(0, 20),
      idcard = String(Date.now()).slice(-13);
    const requests = [0, 1].map((n) =>
      post('MemberNewRegister', {
        MemberType: '01',
        UserName: seed + n,
        Password: 'synthetic-strong-password',
        IDCard: idcard,
        acceptStatus: 'Y',
      })
    );
    const results = await Promise.all(requests);
    assert.deepEqual(results.map((x) => x[0]).sort(), [200, 409]);
    const winner = results.find((x) => x[0] === 200)[1];
    assert.equal(winner.status, 'success');
    assert.equal(winner.data.mb_Status, 'B');
    assert.equal(winner.data.mb_Password, undefined);
    const [[member]] = await pool.execute('SELECT mb_Id FROM btmember WHERE mb_UserName=?', [
      winner.data.mb_UserName,
    ]);
    const bearer = await issueSession(pool, { kind: 'member', id: member.mb_Id }, 600);
    assert.equal(
      (
        await post(
          'MemberUpdate',
          { MemberID: member.mb_Id, Name: 'Synthetic Updated', IDCard: idcard },
          bearer
        )
      )[0],
      200
    );
    assert.equal(
      (await post('MemberUpdate', { MemberID: member.mb_Id + 1, Name: 'Forbidden' }, bearer))[0],
      403
    );
    const registered = await post('MemberRegister', {
      MemberType: '01',
      UserName: seed + 'full',
      Password: 'synthetic-strong-password',
      Name: 'Synthetic',
      IDCard: String(BigInt(idcard) + 10n),
      Email: seed + '@example.invalid',
    });
    assert.equal(registered[0], 200);
    assert.equal(registered[1].data.mb_Status, 'N');
  }
);
