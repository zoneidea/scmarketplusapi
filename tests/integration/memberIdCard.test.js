const { test } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { verifyTestDatabase } = require('../support/testDatabase');
const { createPiiCrypto } = require('../../src/services/piiCrypto.service');
const { assertUniqueIdCard } = require('../../src/services/memberIdCard.service');

test('concurrent member writes reject duplicate encrypted IDs and allow the owner', {
  skip: !process.env.PHASE1_TEST_DATABASE,
}, async () => {
  const pool = mysql.createPool({ host: '127.0.0.1', user: 'root', database: process.env.PHASE1_TEST_DATABASE });
  const codec = createPiiCrypto('synthetic-id-card-test-key');
  try {
    await verifyTestDatabase(pool);
    await pool.query('ALTER TABLE btmember ADD COLUMN IF NOT EXISTS mb_IDCard TEXT');
    const card = '9' + String(Date.now()).slice(-12);
    async function insert() {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const normalized = await assertUniqueIdCard(connection, codec, card);
        const [row] = await connection.execute(
          "INSERT INTO btmember (mb_Status, mb_IDCard) VALUES ('B', ?)", [codec.encryptValue(normalized)],
        );
        await connection.commit();
        return row.insertId;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally { connection.release(); }
    }
    const results = await Promise.allSettled([insert(), insert()]);
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    assert.equal(results.find(row => row.status === 'rejected').reason.statusCode, 409);
    const id = results.find(row => row.status === 'fulfilled').value;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      assert.equal(await assertUniqueIdCard(connection, codec, card, id), card);
      await connection.rollback();
    } finally { connection.release(); }
  } finally { await pool.end(); }
});
