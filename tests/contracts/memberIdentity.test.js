const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');
const { verifyTestDatabase } = require('../support/testDatabase');
const { issueSession } = require('../../src/services/session.service');
const { createMemberIdentityRouter } = require('../../src/routes/memberIdentity.routes');

test('member identity routes enforce ownership and record mutations in MariaDB', {
  skip: !process.env.PHASE1_TEST_DATABASE,
}, async t => {
  const pool = mysql.createPool({ host: '127.0.0.1', user: process.env.PHASE1_TEST_USER || 'root',
    password: process.env.PHASE1_TEST_PASSWORD, database: process.env.PHASE1_TEST_DATABASE });
  t.after(() => pool.end());
  await verifyTestDatabase(pool);
  await pool.query(`CREATE TABLE IF NOT EXISTS btmember (
    mb_Id INT PRIMARY KEY AUTO_INCREMENT, mb_Status CHAR(1) NOT NULL,
    UUID VARCHAR(255), devicename VARCHAR(255), loginStatus CHAR(1), token VARCHAR(255)
  ) ENGINE=InnoDB`);
  const [member] = await pool.execute("INSERT INTO btmember (mb_Status, loginStatus) VALUES ('A', 'Y')");
  const id = member.insertId;
  let bearer = await issueSession(pool, { kind: 'member', id }, 600);
  const app = express().use('/api', createMemberIdentityRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function post(route, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + bearer },
      body: JSON.stringify(body),
    });
    return [response.status, await response.json()];
  }
  assert.equal((await post('TokenMember', { member_id: id + 1, token: 'fixture' }))[0], 403);
  assert.deepEqual(await post('TokenMember', { member_id: id, token: 'fixture' }),
    [200, { status: 'success', message: 'บันทึกสำเร็จ!', data: null }]);
  assert.deepEqual(await post('Logout', { mb_Id: id }), [200, { status: 'success', message: '', data: null }]);
  assert.equal((await post('TokenMember', { member_id: id, token: 'fixture' }))[0], 401);
  bearer = await issueSession(pool, { kind: 'member', id }, 600);
  assert.deepEqual(await post('RequestDelMember', { MemberID: id }),
    [200, { status: 'success', message: 'ลบบัญชีสำเร็จ!', data: null }]);
  const [[row]] = await pool.execute('SELECT mb_Status, token FROM btmember WHERE mb_Id = ?', [id]);
  assert.deepEqual(row, { mb_Status: 'F', token: null });
  const [events] = await pool.execute('SELECT action, outcome FROM phase1_audit WHERE actor_id = ? ORDER BY event_id', [id]);
  assert.deepEqual(events.map(x => [x.action, x.outcome]), [
    ['TokenMember', 'denied'], ['TokenMember', 'applied'], ['Logout', 'applied'], ['RequestDelMember', 'applied'],
  ]);
});
