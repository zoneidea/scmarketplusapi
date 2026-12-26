const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyTestDatabase } = require('../support/testDatabase');

test('validates configured and connected schemas before fixture writes', async () => {
  const connection = schema => ({
    query: async sql => {
      assert.equal(sql, 'SELECT DATABASE() AS schema_name');
      return [[{ schema_name: schema }]];
    },
  });
  await assert.rejects(verifyTestDatabase(connection('scmarketplus'), 'scmarketplus'));
  await assert.rejects(verifyTestDatabase(connection('scmarketplus'), 'scmarketplus_phase1_test'));
  await assert.rejects(verifyTestDatabase(connection(null), 'scmarketplus_phase1_test'));
  assert.equal(await verifyTestDatabase(connection('scmarketplus_phase1_test'), 'scmarketplus_phase1_test'), 'scmarketplus_phase1_test');
});
