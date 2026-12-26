const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const express = require('express');
const mysql = require('mysql2/promise');
const { verifyTestDatabase } = require('../support/testDatabase');
const { createPhase1LoginRouter } = require('../../src/routes/phase1Login.routes');
const { createRecoveryRouter } = require('../../src/routes/recovery.routes');
const { verifyPassword } = require('../../src/services/memberPassword.service');
const { issueSession, readSession } = require('../../src/services/session.service');

test('recovery requires verified email, conceals account existence and redeems once', {
  skip: !process.env.PHASE1_TEST_DATABASE,
}, async t => {
  const pool = mysql.createPool({ host: '127.0.0.1', user: process.env.PHASE1_TEST_USER || 'root',
    password: process.env.PHASE1_TEST_PASSWORD, database: process.env.PHASE1_TEST_DATABASE });
  t.after(() => pool.end());
  await verifyTestDatabase(pool);
  const username = randomUUID().slice(0,20);
  const email = username + '@example.invalid';
  const hash = createHash('sha256').update(email).digest('hex');
  const [member] = await pool.execute(
    "INSERT INTO btmember (mb_Status,mb_UserName,mb_Email,mb_Email_hash) VALUES ('A',?,?,?)",
    [username, email, hash],
  );
  const id = member.insertId;
  const deliveries = [];
  const app = express().use('/api', createRecoveryRouter(pool, {
    deliver: async (address, token) => deliveries.push({ address, token }), decryptEmail: value => value,
  }));
  app.use('/api', createPhase1LoginRouter(pool, { ttlSeconds: 600 }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function post(route, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return [response.status, await response.json()];
  }

  const unverified = await post('CreateTempPassword', { UserName: username });
  assert.equal(deliveries.length, 0);
  await pool.execute('INSERT INTO phase1_verified_emails VALUES (?, UNHEX(?), UTC_TIMESTAMP())', [id, hash]);
  const verified = await post('ForgetPassword', { Email: email.toUpperCase() });
  assert.deepEqual(verified, unverified);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].address, email);
  assert.deepEqual(await post('CreateTempPassword', { UserName: username }), unverified);
  assert.equal(deliveries.length, 1);
  const session = await issueSession(pool, { kind: 'member', id }, 600);
  const password = 'synthetic-reset-password';
  const results = await Promise.all([1, 2].map(() => post('ResetPassword', { ResetToken: deliveries[0].token, Password: password })));
  assert.deepEqual(results.map(([status]) => status).sort(), [200, 400]);
  assert.equal(await readSession(pool, session), null);
  const [[credential]] = await pool.execute('SELECT password_hash FROM phase1_credentials WHERE member_id = ?', [id]);
  assert.equal(await verifyPassword(password, credential.password_hash), true);
  const login = await fetch(`http://127.0.0.1:${server.address().port}/api/CheckLogin`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ UserName: username, Password: password }),
  });
  assert.equal((await login.json()).status, 'success');
  assert.ok(login.headers.get('x-session-token'));
  const [[audit]] = await pool.execute("SELECT COUNT(*) AS total FROM phase1_audit WHERE actor_id = ? AND action = 'ResetPassword'", [id]);
  assert.equal(audit.total, 1);
});
