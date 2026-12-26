const { AsyncLocalStorage } = require('node:async_hooks');
const auditContext = new AsyncLocalStorage();
const hidden = /password|token|secret|authorization|uuid|device|email_hash/i;
function snapshot(value) {
  if (!value) return null;
  return JSON.stringify(
    Object.fromEntries(Object.entries(value).filter(([key]) => !hidden.test(key)))
  );
}
async function writeAudit(connection, { requestId, action, actor, outcome, before, after, codec }) {
  const context = auditContext.getStore();
  codec = codec || context?.codec;
  if (context) {
    requestId = context.requestId;
    action = context.action || action;
  }
  const details = before || after;
  if (details && !codec) throw new Error('Audit encryption unavailable');
  await connection.execute(
    'INSERT INTO phase1_audit (request_id,action,actor_kind,actor_id,outcome,before_encrypted,after_encrypted,method,route,channel,source_ip) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [
      requestId,
      action,
      actor?.kind || 'anonymous',
      actor?.id ?? null,
      outcome,
      before ? codec.encryptValue(snapshot(before)) : null,
      after ? codec.encryptValue(snapshot(after)) : null,
      context?.method || null,
      context?.route || null,
      context?.channel || null,
      context?.sourceIp || null,
    ]
  );
  if (context) context.recorded = true;
}
function auditRolledBack() {
  const context = auditContext.getStore();
  if (context) context.recorded = false;
}
module.exports = { writeAudit, auditContext, auditRolledBack };
