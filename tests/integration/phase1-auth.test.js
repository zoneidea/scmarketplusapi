const { test } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { verifyTestDatabase } = require('../support/testDatabase');
const { issueSession, readSession, revokeSession } = require('../../src/services/session.service');
const { writeAudit } = require('../../src/services/eventLog.service');
const { randomUUID } = require('node:crypto');

test('persists only session digests, revokes rotated sessions and rolls back audit with its transaction', {
  skip: !process.env.PHASE1_TEST_DATABASE,
}, async () => {
  const connection = await mysql.createConnection({
    host: '127.0.0.1', user: process.env.PHASE1_TEST_USER || 'root',
    password: process.env.PHASE1_TEST_PASSWORD,
    database: process.env.PHASE1_TEST_DATABASE,
  });
  try {
    await verifyTestDatabase(connection);
    const actor = { kind: 'member', id: 123 };
    const requestId = randomUUID();
    await connection.beginTransaction();
    const first = await issueSession(connection, actor, 3600);
    assert.deepEqual(await readSession(connection, first), actor);
    const second = await issueSession(connection, actor, 3600);
    assert.equal(await readSession(connection, first), null);
    assert.equal(await revokeSession(connection, first), false);
    assert.deepEqual(await readSession(connection, second), actor);
    const [[stored]] = await connection.query('SELECT HEX(token_hash) AS value FROM phase1_sessions WHERE actor_id = 123');
    assert.notEqual(stored.value, second);
    await writeAudit(connection, { requestId, action: 'CheckLogin', actor, outcome: 'applied' });
    await connection.rollback();
    assert.equal(await readSession(connection, second), null);
    const [[audit]] = await connection.execute('SELECT COUNT(*) AS total FROM phase1_audit WHERE request_id = ?', [requestId]);
    assert.equal(audit.total, 0);
  } finally {
    await connection.end();
  }
});
