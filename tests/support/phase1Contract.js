const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');
const { randomUUID, createHash } = require('node:crypto');
const { verifyTestDatabase } = require('./testDatabase');
const { createPiiCrypto } = require('../../src/services/piiCrypto.service');
const { issueSession } = require('../../src/services/session.service');
function contract(name, scenario, options = {}) {
  test(
    name + ' canonical and index alias contract with synthetic MySQL data',
    { skip: !process.env.PHASE1_TEST_DATABASE },
    async (t) => {
      const pool = mysql.createPool({
        host: '127.0.0.1',
        user: 'root',
        database: process.env.PHASE1_TEST_DATABASE,
      });
      t.after(() => pool.end());
      await verifyTestDatabase(pool);
      const codec = createPiiCrypto('synthetic-id-card-test-key'),
        username = randomUUID().slice(0, 20),
        email = username + '@example.invalid',
        password = 'synthetic-contract-password';
      const [insert] = await pool.execute(
        "INSERT INTO btmember(mb_Status,mb_UserName,mb_Password,mb_Email,mb_Email_hash,mb_Type) VALUES('A',?,?,?,?, '01')",
        [
          username,
          createHash('md5').update(password).digest('hex'),
          codec.encryptValue(email),
          createHash('sha256').update(email).digest('hex'),
        ]
      );
      const id = insert.insertId,
        deliveries = [];
      const { createPhase1Router } = require('../../src/routes/phase1.routes');
      const app = express().set('trust proxy','loopback').use(
        '/api',
        createPhase1Router(pool, {
          codec,
          ttlSeconds: 600,
          rateLimit: false,
          ...options,
          deliver: async (address, token) => deliveries.push({ address, token }),
          deliverVerification: async (address, token) => deliveries.push({ address, token }),
        })
      );
      const server = app.listen(0, '127.0.0.1');
      await new Promise((r) => server.once('listening', r));
      t.after(() => new Promise((r) => server.close(r)));
      async function post(route, body = {}, bearer) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '2001:db8:' + username.slice(0,4) + ':' + username.slice(4,8) + '::1',
            ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
          },
          body: JSON.stringify(body),
        });
        return {
          code: response.status,
          body: await response.json(),
          token: response.headers.get('x-session-token'),
          requestId: response.headers.get('x-request-id'),
        };
      }
      await scenario({
        pool,
        post,
        id,
        username,
        email,
        password,
        deliveries,
        codec,
        issue: () => issueSession(pool, { kind: 'member', id }, 600),
        assert,
      });
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${name}`);
      assert.equal(response.status, 400);
      const [[audit]] = await pool.execute(
        'SELECT COUNT(*) AS total FROM phase1_audit WHERE action=? AND route=?',
        [name, '/api/' + name]
      );
      assert.ok(audit.total > 0);
    }
  );
}
module.exports = { contract };
