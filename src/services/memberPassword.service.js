const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const derive = promisify(scrypt);

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

async function verifyPassword(password, stored) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored || '')) return false;
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(
    await derive(password, Buffer.from(salt, 'hex'), 64),
    Buffer.from(hash, 'hex')
  );
}

async function verifySystemPassword(password, stored) {
  if (typeof stored !== 'string' || !stored) return false;
  const normalize = (value) => value.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  password = normalize(password);
  stored = normalize(stored);
  if (/^\$2[aby]\$/.test(stored))
    return require('bcryptjs').compare(password, stored.replace(/^\$2y\$/, '$2b$'));
  if (/^\$argon2/.test(stored)) return false; // Unsupported legacy format fails closed; reset in the staff administration system.
  const { createHash } = require('node:crypto');
  if (/^[a-f0-9]{32}$/i.test(stored))
    return timingSafeEqual(Buffer.from(stored, 'hex'), createHash('md5').update(password).digest());
  const a = Buffer.from(stored),
    b = Buffer.from(password);
  return a.length === b.length && timingSafeEqual(a, b);
}
module.exports = { hashPassword, verifyPassword, verifySystemPassword };
