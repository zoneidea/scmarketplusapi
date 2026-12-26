async function verifyTestDatabase(connection, schema = process.env.PHASE1_TEST_DATABASE) {
  if (!/^scmarketplus_phase1_test(?:_[a-z0-9]+)?$/.test(schema || '')) {
    throw new Error('An explicit Phase 1 test schema is required');
  }

  const [[row]] = await connection.query('SELECT DATABASE() AS schema_name');
  if (row?.schema_name !== schema) throw new Error('Connected schema does not match the Phase 1 test schema');
  return schema;
}

module.exports = { verifyTestDatabase };
