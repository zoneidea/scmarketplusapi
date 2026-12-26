const express = require('express');
const { randomUUID } = require('node:crypto');
const { resolveActor, ownsMember } = require('../middleware/auth.middleware');
const { revokeSession } = require('../services/session.service');
const { writeAudit } = require('../services/eventLog.service');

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

function createMemberIdentityRouter(pool) {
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
        const allowed = ownsMember(actor, req.body?.[operation.id]);
        const validToken = action !== 'TokenMember' ||
          (typeof token === 'string' && token.trim() && token.length <= 255);

        if (!allowed || !validToken) {
          await writeAudit(connection, { requestId, action, actor, outcome: 'denied' });
          await connection.commit();
          if (!actor) return failure(res, 401, 'Unauthorized');
          if (!allowed) return failure(res, 403, 'Forbidden');
          return failure(res, 400, 'Invalid token');
        }

        const params = action === 'TokenMember' ? [token, actor.id] : [actor.id];
        await connection.execute(operation.sql, params);
        if (action !== 'TokenMember') await revokeSession(connection, authorization.slice(7));
        await writeAudit(connection, { requestId, action, actor, outcome: 'applied' });
        await connection.commit();
        return res.json({ status: 'success', message: operation.message, data: null });
      } catch {
        if (connection) await connection.rollback().catch(() => {});
        return failure(res, 500, 'Internal server error');
      } finally {
        connection?.release();
      }
    });
  }
  return router;
}

module.exports = { createMemberIdentityRouter };
