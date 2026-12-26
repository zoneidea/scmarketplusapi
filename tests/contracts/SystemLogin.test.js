const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mysql = require('mysql2/promise');
const { randomUUID, createHash } = require('node:crypto');
const { verifyTestDatabase } = require('../support/testDatabase');
const { createPhase1LoginRouter } = require('../../src/routes/phase1Login.routes');
test(
  'SystemLogin checks staff status, role and preserves database typename/building without secrets',
  { skip: !process.env.PHASE1_TEST_DATABASE },
  async (t) => {
    const pool = mysql.createPool({
      host: '127.0.0.1',
      user: 'root',
      database: process.env.PHASE1_TEST_DATABASE,
    });
    t.after(() => pool.end());
    await verifyTestDatabase(pool);
    await pool.execute(
      "INSERT IGNORE INTO tbusersystem_type(system_type_id,system_type_name,system_type_status) VALUES(4,'Audit',1),(5,'Admin',1)"
    );
    const username = randomUUID().slice(0, 18),
      password = 'synthetic-staff-password';
    const [insert] = await pool.execute(
      "INSERT INTO tbusersystem(tb_User,tb_Password,tb_IdCard,tb_Name,tb_Sername,tb_levelManage,tb_Status,bu_Id) VALUES(?,?,'','Synthetic','Staff',4,'Y',7)",
      [username, createHash('md5').update(password).digest('hex')]
    );
    const {createPhase1Router}=require('../../src/routes/phase1.routes');
    const {createPiiCrypto}=require('../../src/services/piiCrypto.service');
    const app = express().use('/api', createPhase1Router(pool, { ttlSeconds: 600, codec:createPiiCrypto('synthetic-id-card-test-key'),rateLimit:false }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => new Promise((r) => server.close(r)));
    async function post(body, token) {
      return fetch(`http://127.0.0.1:${server.address().port}/api/SystemLogin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(body),
      });
    }
    const response = await post({ UserName: username, Password: password });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /json/);
    const body = await response.json();
    assert.equal(body.status, 'success');
    assert.equal(body.data[0].typename, 'Audit');
    assert.equal(body.data[0].bu_Id, 7);
    assert.equal(body.data[0].tb_Password, undefined);
    const token = response.headers.get('x-session-token');
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await (await post({}, token)).json()).status, 'success');
    const alias=await fetch(`http://127.0.0.1:${server.address().port}/api/SystemLogin/index`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'});assert.equal((await alias.json()).status,'success');
    await pool.execute("UPDATE tbusersystem SET tb_Status='N' WHERE tb_id=?",[insert.insertId]);
    assert.equal((await post({},token)).status,401);
    assert.equal((await (await post({UserName:username,Password:password})).json()).status,'failed');
    await pool.execute("UPDATE tbusersystem SET tb_Status='Y',tb_levelManage=5 WHERE tb_id=?",[insert.insertId]);
    assert.equal((await (await post({UserName:username,Password:'incorrect'})).json()).status,'failed');
    const admin=await post({UserName:username,Password:password});
    const adminBody=await admin.json();
    assert.equal(adminBody.data[0].typename,'Admin');assert.equal(adminBody.data[0].bu_Id,7);
    const adminToken=admin.headers.get('x-session-token');
    const logout=await fetch(`http://127.0.0.1:${server.address().port}/api/Logout`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken},body:JSON.stringify({tb_id:insert.insertId})});
    assert.equal((await logout.json()).status,'success');
    assert.equal((await post({},adminToken)).status,401);
    await pool.execute('UPDATE tbusersystem SET tb_levelManage=1 WHERE tb_id=?', [insert.insertId]);
    assert.equal((await post({}, token)).status, 401);
  }
);
