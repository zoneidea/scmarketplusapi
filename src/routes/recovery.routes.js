const express = require('express');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { hashPassword } = require('../services/memberPassword.service');
const { writeAudit, auditRolledBack } = require('../services/eventLog.service');

const digest = value => createHash('sha256').update(value).digest();
const accepted = { status: 'success', message: 'หากบัญชีมีอีเมลที่ยืนยันแล้ว ระบบจะส่งวิธีตั้งรหัสผ่านใหม่ให้', data: null };
const invalid = { status: 'failed', message: 'ข้อมูลกู้รหัสผ่านไม่ถูกต้องหรือหมดอายุ', data: null };

function createRecoveryRouter(pool, { deliver, decryptEmail, codec }) {
  const router = express.Router();
  const parse = express.json({ limit: '16kb' });
  for (const [route, field, column] of [
    ['CreateTempPassword', 'UserName', 'm.mb_UserName'],
    ['ForgetPassword', 'Email', 'm.mb_Email_hash'],
  ]) {
    router.post('/' + route, parse, async (req, res) => {
      const input = req.body?.[field];
      if (typeof input !== 'string' || !input.trim() || input.length > 254) return res.json(accepted);
      try {
        const lookup = field === 'Email' ? digest(input.trim().toLowerCase()).toString('hex') : input.trim();
        const [[account]] = await pool.execute(
          `SELECT m.mb_Id, m.mb_Email FROM btmember m JOIN phase1_verified_emails v ON v.member_id = m.mb_Id
           AND v.email_hash = UNHEX(m.mb_Email_hash)
           WHERE ${column} = ? AND m.mb_Status IN ('A','B','Y') LIMIT 1`, [lookup],
        );
        if (account && typeof deliver === 'function') {
          const token = randomBytes(32).toString('base64url');
          const hash = digest(token);
          const [insert] = await pool.execute(
            'INSERT IGNORE INTO phase1_reset_challenges (member_id, token_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 15 MINUTE)',
            [account.mb_Id, hash],
          );
          let issued = insert.affectedRows === 1;
          if (!issued) {
            const [update] = await pool.execute(
              'UPDATE phase1_reset_challenges SET token_hash = ?, expires_at = UTC_TIMESTAMP() + INTERVAL 15 MINUTE WHERE member_id = ? AND expires_at <= UTC_TIMESTAMP()',
              [hash, account.mb_Id],
            );
            issued = update.affectedRows === 1;
          }
          if (issued) {
            try {
              await deliver(decryptEmail(account.mb_Email), token);
            } catch {
              await writeAudit(pool, {requestId:req.requestId||randomUUID(), action:route, actor:{kind:'member',id:account.mb_Id}, outcome:'failed'});
              await pool.execute('DELETE FROM phase1_reset_challenges WHERE token_hash = ?', [hash]);
            }
          }
        }
      } catch {
        return res.status(503).json({ status: 'failed', message: 'ระบบกู้รหัสผ่านไม่พร้อมใช้งาน', data: null });
      }
      return res.json(accepted);
    });
  }
  router.post('/ResetPassword', parse, async (req, res) => {
    const { ResetToken: token, Password: password } = req.body || {};
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return res.status(400).json(invalid);
    }

    let connection;
    try {
      const hash = digest(token);
      const [candidates] = await pool.execute(
        'SELECT member_id FROM phase1_reset_challenges WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()', [hash],
      );
      if (!candidates.length) return res.status(400).json(invalid);
      const passwordHash = await hashPassword(password);
      connection = await pool.getConnection();
      await connection.beginTransaction();
      await connection.query('SELECT lock_id FROM phase1_member_write_lock WHERE lock_id=1 FOR UPDATE');
      const [[challenge]] = await connection.execute(
        'SELECT member_id FROM phase1_reset_challenges WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE', [hash],
      );
      if (!challenge) {
        await connection.rollback();
        return res.status(400).json(invalid);
      }
      const id = challenge.member_id;
      await connection.execute("DELETE FROM phase1_sessions WHERE actor_kind = 'member' AND actor_id = ?", [id]);
      const [[account]] = await connection.execute(
        `SELECT m.* FROM btmember m JOIN phase1_verified_emails v ON v.member_id = m.mb_Id
         AND v.email_hash = UNHEX(m.mb_Email_hash)
         WHERE m.mb_Id = ? AND m.mb_Status IN ('A','B','Y') FOR UPDATE`, [id],
      );
      if (!account) {
        await connection.rollback();
        return res.status(400).json(invalid);
      }
      await connection.execute('DELETE FROM phase1_reset_challenges WHERE member_id = ?', [id]);
      await connection.execute(
        'INSERT INTO phase1_credentials (member_id, password_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)',
        [id, passwordHash],
      );
      await connection.execute("UPDATE btmember SET mb_Password='!node-managed!', loginStatus='N', UUID=NULL, devicename=NULL, token=NULL WHERE mb_Id=?",[id]);
      await writeAudit(connection, { requestId: randomUUID(), action: 'ResetPassword', actor: { kind: 'member', id }, outcome: 'applied', ...(codec ? {codec, before:account, after:{loginStatus:'N',credential_updated:true,sessions_revoked:true}} : {}) });
      await connection.commit();
      return res.json({ status: 'success', message: '', data: null });
    } catch {
      if (connection) { await connection.rollback().catch(() => {}); auditRolledBack(); }
      return res.status(500).json({ status: 'failed', message: 'Internal server error', data: null });
    } finally {
      connection?.release();
    }
  });
  return router;
}

module.exports = { createRecoveryRouter };
