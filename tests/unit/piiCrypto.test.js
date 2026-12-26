const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { createPiiCrypto } = require('../../src/services/piiCrypto.service');
const { resolve } = require('node:path');

const key = 'synthetic-phase-1-test-key';
const codec = createPiiCrypto(key);
const php = process.env.PHASE1_PHP_BIN || '/Applications/XAMPP/xamppfiles/bin/php';
const source = process.env.PHASE1_PHP_PII_FILE ||
  resolve(__dirname, '../../../../phpworkspace/scmarketplus/application/libraries/PiiCrypto.php');

test('PHP and Node can read each other’s encrypted Thai and Unicode data', () => {
  const value = 'ตัวอย่าง 🧪';
  const output = execFileSync(php, ['-r',
    'require $argv[1]; $pii = new PiiCrypto(); echo json_encode([$pii->encryptValue($argv[2]), $pii->decryptValue($argv[3])]);',
    source, value, codec.encryptValue(value)],
  { env: { ...process.env, SCMARKETPLUS_PII_KEY: key }, encoding: 'utf8' });
  const [encrypted, decrypted] = JSON.parse(output);
  assert.equal(codec.decryptValue(encrypted), value);
  assert.equal(decrypted, value);
});

test('preserves legacy data and rejects missing keys or invalid encrypted values', () => {
  assert.equal(codec.decryptValue('legacy'), 'legacy');
  assert.equal(codec.encryptValue(null), null);
  assert.equal(codec.encryptValue(' '), '');
  assert.throws(() => createPiiCrypto(''));
  assert.throws(() => codec.decryptValue('encv1:invalid'));
  assert.throws(() => createPiiCrypto('wrong-key').decryptValue(codec.encryptValue('fixture')));
});
