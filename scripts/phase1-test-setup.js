const mysql = require('mysql2/promise');
const fs = require('node:fs/promises');
const path = require('node:path');
(async () => {
  const name = process.env.PHASE1_TEST_DATABASE;
  if (!/^scmarketplus_phase1_test(?:_[a-z0-9]+)?$/.test(name || ''))
    throw new Error('Explicit Phase 1 test database required');
  const db = await mysql.createConnection({
    host: '127.0.0.1',
    user: process.env.PHASE1_TEST_USER || 'root',
    password: process.env.PHASE1_TEST_PASSWORD || '',
    multipleStatements: true,
  });
  try {
    const sql = (
      await fs.readFile(path.join(__dirname, '../tests/support/setupPhase1Database.sql'), 'utf8')
    ).replaceAll('scmarketplus_phase1_test', name);
    await db.query(sql);
    await db.query('USE `' + name + '`');
    const [[target]] = await db.query('SELECT DATABASE() AS name');
    if (target.name !== name) throw new Error('Database mismatch');
    for (const file of [
      '002_identity_support.sql',
      '003_recovery.sql',
      '004_member_idcards.sql',
      '005_phase1_completion.sql',
    ])
      await db.query(
        await fs.readFile(path.join(__dirname, '../database/migrations/phase1', file), 'utf8')
      );
    console.log('Synthetic test schema ready: ' + name);
  } finally {
    await db.end();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
