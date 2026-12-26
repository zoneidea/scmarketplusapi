require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');
const fs = require('node:fs/promises');
const path = require('node:path');
async function migrate(database) {
  if (!/^[a-zA-Z0-9_]+$/.test(database || '')) throw new Error('Use --database <explicit_schema>');
  const db = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database,
    multipleStatements: true,
  });
  try {
    const [[target]] = await db.query('SELECT DATABASE() AS name');
    if (target.name !== database) throw new Error('Database mismatch');
    const [engines] = await db.execute(
      "SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME IN ('btmember','tbusersystem')",
      [database]
    );
    if (engines.length !== 2 || engines.some((table) => table.ENGINE !== 'InnoDB'))
      throw new Error('Member and staff tables must already use InnoDB');
    const directory = path.join(__dirname, '../database/migrations/phase1');
    for (const file of (await fs.readdir(directory))
      .filter((file) => file.endsWith('.sql'))
      .sort()) {
      await db.query(await fs.readFile(path.join(directory, file), 'utf8'));
      console.log(database + ': ' + file + ' applied');
    }
  } finally {
    await db.end();
  }
}
if (require.main === module)
  migrate(process.argv[2] === '--database' ? process.argv[3] : null).catch(() => {
    console.error(
      'Phase 1 migration failed. Verify explicit schema, connection and InnoDB prerequisites; rerun additive migrations after correction.'
    );
    process.exitCode = 1;
  });
module.exports = { migrate };
