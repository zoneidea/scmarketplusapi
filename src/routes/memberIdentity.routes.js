const express = require('express');
const { randomUUID } = require('node:crypto');
const { resolveActor, ownsMember } = require('../middleware/auth.middleware');
const { revokeSession } = require('../services/session.service');
const { writeAudit, auditRolledBack } = require('../services/eventLog.service');

const operations = {
  TokenMember: {
    id: 'member_id', message: 'บันทึกสำเร็จ!',
    sql: 'UPDATE btmember SET token = ? WHERE mb_Id = ?',
  },
  Logout: {
    id: 'mb_Id', message: '',
    sql: "UPDATE btmember SET UUID = NULL, devicename = NULL, loginStatus = 'N', token = NULL WHERE mb_Id = ?",
  },
  RequestDelMember: {
    id: 'MemberID', message: 'ลบบัญชีสำเร็จ!',
    sql: "UPDATE btmember SET UUID = NULL, devicename = NULL, loginStatus = NULL, token = NULL, mb_Status = 'F' WHERE mb_Id = ?",
  },
};

const failure = (res, code, message) => res.status(code).json({ status: 'failed', message, data: null });

function createMemberIdentityRouter(pool, { codec } = {}) {
  const router = express.Router();
  for (const [action, operation] of Object.entries(operations)) {
    router.post('/' + action, express.json({ limit: '16kb' }), async (req, res) => {
      const requestId = randomUUID();
      let connection;
      try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        const authorization = req.get('authorization');
        const actor = await resolveActor(connection, authorization, true);
        const token = req.body?.token;
        const staffLogout = action === 'Logout' && actor?.kind === 'system' && String(actor.id) === String(req.body?.tb_id);
        const allowed = staffLogout || ownsMember(actor, req.body?.[operation.id]);
        const validToken = action !== 'TokenMember' ||
          (typeof token === 'string' && token.trim() && token.length <= 255);

        if (!allowed || !validToken) {
          await writeAudit(connection, { requestId, action, actor, outcome: 'denied' });
          await connection.commit();
          if (!actor && action === 'Logout' && /^Bearer [A-Za-z0-9_-]{43}$/.test(authorization || '')) return res.json({ status: 'success', message: '', data: null });
          if (!actor) return failure(res, 401, 'Unauthorized');
          if (!allowed) return failure(res, 403, 'Forbidden');
          return failure(res, 400, 'Invalid token');
        }

        const [[before]] = codec && !staffLogout ? await connection.execute('SELECT * FROM btmember WHERE mb_Id = ?', [actor.id]) : [[null]];
        const params = action === 'TokenMember' ? [token, actor.id] : [actor.id];
        if (!staffLogout) await connection.execute(operation.sql, params);
        const [[after]] = codec && !staffLogout ? await connection.execute('SELECT * FROM btmember WHERE mb_Id = ?', [actor.id]) : [[null]];
        if (action !== 'TokenMember') await revokeSession(connection, authorization.slice(7));
        await writeAudit(connection, { requestId, action, actor, outcome: 'applied', before, after, codec });
        await connection.commit();
        return res.json({ status: 'success', message: operation.message, data: null });
      } catch {
        if (connection) { await connection.rollback().catch(() => {}); auditRolledBack(); }
        return failure(res, 500, 'Internal server error');
      } finally {
        connection?.release();
      }
    });
  }
  return router;
}

module.exports = { createMemberIdentityRouter };
