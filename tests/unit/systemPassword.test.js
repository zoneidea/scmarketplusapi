const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { verifySystemPassword } = require('../../src/services/memberPassword.service');
test('verifies PHP bcrypt and legacy formats without accepting password digest as password', async () => {
  const hash = await bcrypt.hash('synthetic-password', 4);
  assert.equal(
    await verifySystemPassword('synthetic-password', hash.replace('$2b$', '$2y$')),
    true
  );
  assert.equal(await verifySystemPassword(hash, hash), false);
  assert.equal(await verifySystemPassword('wrong', hash), false);
});
