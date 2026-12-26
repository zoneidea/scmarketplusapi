const { randomBytes, createHash } = require('node:crypto');

const digest = token => createHash('sha256').update(token).digest();
const validToken = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

async function issueSession(connection, actor, ttlSeconds) {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 86400) {
    throw new Error('Invalid session lifetime');
  }
  const token = randomBytes(32).toString('base64url');
  await connection.execute(
    'INSERT INTO phase1_sessions (token_hash, actor_kind, actor_id, expires_at) VALUES (?, ?, ?, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP())) ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash), expires_at = VALUES(expires_at)',
    [digest(token), actor.kind, actor.id, ttlSeconds],
  );
  return token;
}

async function readSession(connection, token, lock = false) {
  if (!validToken(token)) return null;
  const [[actor]] = await connection.execute(
    'SELECT actor_kind AS kind, actor_id AS id FROM phase1_sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()' + (lock ? ' FOR UPDATE' : ''),
    [digest(token)],
  );
  return actor || null;
}

async function revokeSession(connection, token) {
  if (!validToken(token)) return false;
  const [result] = await connection.execute(
    'DELETE FROM phase1_sessions WHERE token_hash = ?', [digest(token)],
  );
  return result.affectedRows === 1;
}

module.exports = { issueSession, readSession, revokeSession };
