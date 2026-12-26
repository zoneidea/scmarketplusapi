const express = require('express');
const { createHash, timingSafeEqual, randomUUID } = require('node:crypto');
const { issueSession } = require('../services/session.service');
const { resolveActor } = require('../middleware/auth.middleware');
const { verifyPassword } = require('../services/memberPassword.service');
const { writeAudit } = require('../services/eventLog.service');

const failed = { status: 'failed', message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', data: null };
const publicProfile = row => ({
  mb_Id: row.mb_Id, mb_UserName: row.mb_UserName, mb_Status: row.mb_Status,
  mb_Name: row.mb_Name, mb_Type: row.mb_Type, typename: 'User',
});

function createPhase1LoginRouter(pool, { ttlSeconds }) {
  const router = express.Router();
  router.post('/CheckLogin', express.json({ limit: '16kb' }), async (req, res) => {
    let connection;
    const requestId = randomUUID();
    try {
      res.set('Cache-Control', 'no-store');
      const authorization = req.get('authorization');
      if (authorization) {
        const actor = await resolveActor(pool, authorization);
        if (actor?.kind !== 'member') return res.status(401).json(failed);
        const [[member]] = await pool.execute('SELECT * FROM btmember WHERE mb_Id = ?', [actor.id]);
        return res.json({ status: 'success', message: '', data: [publicProfile(member)] });
      }

      const { UserName: username, Password: password } = req.body || {};
      if (typeof username !== 'string' || !username.trim() || username.length > 255 ||
          typeof password !== 'string' || !password || password.length > 128) return res.json(failed);

      connection = await pool.getConnection();
      await connection.beginTransaction();
      const [members] = await connection.execute(
        'SELECT * FROM btmember WHERE mb_UserName = ? LIMIT 2', [username.trim()],
      );
      const member = members.length === 1 ? members[0] : null;
      const actor = member ? { kind: 'member', id: member.mb_Id } : null;
      let verified = false;
      if (member && ['A', 'B', 'Y'].includes(member.mb_Status)) {
        // Serialize issuance with logout and password resets on the session row.
        const [[session]] = await connection.execute(
          "SELECT expires_at > UTC_TIMESTAMP() AS active FROM phase1_sessions WHERE actor_kind = 'member' AND actor_id = ? FOR UPDATE",
          [actor.id],
        );
        const [[locked]] = await connection.execute('SELECT * FROM btmember WHERE mb_Id = ? FOR UPDATE', [actor.id]);
        const [[credential]] = await connection.execute(
          'SELECT password_hash FROM phase1_credentials WHERE member_id = ?', [actor.id],
        );
        if (!session?.active && locked && ['A', 'B', 'Y'].includes(locked.mb_Status)) {
          if (credential) verified = await verifyPassword(password, credential.password_hash);
          else if (/^[a-f0-9]{32}$/i.test(locked.mb_Password || '')) {
            verified = timingSafeEqual(Buffer.from(locked.mb_Password, 'hex'), createHash('md5').update(password).digest());
          }
        }
      }

      if (!verified) {
        await writeAudit(connection, { requestId, action: 'CheckLogin', outcome: 'denied' });
        await connection.commit();
        return res.json(failed);
      }
      const token = await issueSession(connection, actor, ttlSeconds);
      await writeAudit(connection, { requestId, action: 'CheckLogin', actor, outcome: 'applied' });
      await connection.commit();
      return res.set('X-Session-Token', token).json({ status: 'success', message: '', data: [publicProfile(member)] });
    } catch {
      if (connection) await connection.rollback().catch(() => {});
      return res.status(500).json({ status: 'failed', message: 'Internal server error', data: null });
    } finally {
      connection?.release();
    }
  });
  return router;
}

module.exports = { createPhase1LoginRouter };
