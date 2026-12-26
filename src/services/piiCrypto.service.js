const crypto = require('node:crypto');

const prefix = 'encv1:';
const phpTrim = value => String(value).replace(/^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g, '');

function createPiiCrypto(secret = process.env.SCMARKETPLUS_PII_KEY) {
  if (!secret || secret === '0') throw new Error('SCMARKETPLUS_PII_KEY is required');
  const key = crypto.createHash('sha256').update(secret).digest();
  const sign = (iv, ciphertext) => crypto.createHmac('sha256', key).update(iv).update(ciphertext).digest();

  function encryptValue(value) {
    if (value == null) return null;
    const text = phpTrim(value);
    if (!text || text.startsWith(prefix)) return text;
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return prefix + Buffer.concat([iv, sign(iv, ciphertext), ciphertext]).toString('base64');
  }

  function decryptValue(value) {
    if (typeof value !== 'string' || !value.startsWith(prefix)) return value;
    const encoded = value.slice(prefix.length);
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.toString('base64') !== encoded || bytes.length < 64 || bytes.length % 16 !== 0) {
      throw new Error('Invalid encrypted PII');
    }
    const iv = bytes.subarray(0, 16);
    const ciphertext = bytes.subarray(48);
    if (!crypto.timingSafeEqual(bytes.subarray(16, 48), sign(iv, ciphertext))) {
      throw new Error('Invalid encrypted PII');
    }
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }

  return { encryptValue, decryptValue };
}

module.exports = { createPiiCrypto };
