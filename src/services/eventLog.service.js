async function writeAudit(connection, { requestId, action, actor, outcome }) {
  await connection.execute(
    'INSERT INTO phase1_audit (request_id, action, actor_kind, actor_id, outcome) VALUES (?, ?, ?, ?, ?)',
    [requestId, action, actor?.kind || 'anonymous', actor?.id ?? null, outcome],
  );
}

module.exports = { writeAudit };
