const express = require('express');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { resolveActor, ownsMember } = require('../middleware/auth.middleware');
const { assertUniqueIdCard } = require('../services/memberIdCard.service');
const { hashPassword } = require('../services/memberPassword.service');
const {
  fields,
  piiFields,
  lookupHash,
  publicProfile,
} = require('../services/memberProfile.service');
const { saveMemberImage } = require('../services/memberImage.service');
const { writeAudit, auditRolledBack } = require('../services/eventLog.service');
const error = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const digest = (value) => createHash('sha256').update(value).digest();
function createMemberWriteRouter(pool, { codec, deliverVerification, imageStorage }) {
  const router = express.Router();
  for (const action of ['MemberRegister', 'MemberNewRegister', 'MemberUpdate'])
    router.post('/' + action, express.json({ limit: '15mb' }), async (req, res) => {
      const body = req.body || {},
        updating = action === 'MemberUpdate',
        requestId = req.requestId || randomUUID(),
        files = [];
      let connection,
        actor,
        before,
        after,
        committed = false,
        verificationDelivery;
      try {
        if (
          !updating &&
          (!['01', '02'].includes(body.MemberType) ||
            typeof body.UserName !== 'string' ||
            !body.UserName.trim() ||
            body.UserName.trim().length > 25 ||
            typeof body.Password !== 'string' ||
            body.Password.length < 12 ||
            body.Password.length > 128)
        )
          throw error('ข้อมูลสมัครสมาชิกไม่ถูกต้อง');
        const passwordHash = !updating ? await hashPassword(body.Password) : null;
        connection = await pool.getConnection();
        await connection.beginTransaction();
        // One shared guard serializes all Node member writes, including username and ID-card checks.
        await connection.query(
          'SELECT lock_id FROM phase1_member_write_lock WHERE lock_id=1 FOR UPDATE'
        );
        if (updating) {
          actor = await resolveActor(connection, req.get('authorization'), true);
          if (!actor) throw error('Unauthorized', 401);
          if (!ownsMember(actor, body.MemberID)) throw error('Forbidden', 403);
          const [[row]] = await connection.execute(
            'SELECT * FROM btmember WHERE mb_Id=? FOR UPDATE',
            [actor.id]
          );
          before = row;
        }
        if (updating && (body.VerifyEmail === true || body.EmailVerificationToken !== undefined)) {
          if (body.Email !== undefined) throw error('บันทึกอีเมลก่อนขอยืนยัน');
          if (!before.mb_Email_hash || !before.mb_Email) throw error('กรุณาบันทึกอีเมลก่อน');
          if (body.VerifyEmail === true) {
            if (typeof deliverVerification !== 'function')
              throw error('Email delivery unavailable', 503);
            const [[existing]] = await connection.execute(
              'SELECT expires_at>UTC_TIMESTAMP() AS active FROM phase1_email_challenges WHERE member_id=? FOR UPDATE', [actor.id]
            );
            if (!existing?.active) {
              const token = randomBytes(32).toString('base64url');
              await connection.execute(
                'INSERT INTO phase1_email_challenges(member_id,email_hash,token_hash,expires_at) VALUES(?,UNHEX(?),?,UTC_TIMESTAMP()+INTERVAL 15 MINUTE) ON DUPLICATE KEY UPDATE token_hash=VALUES(token_hash),email_hash=VALUES(email_hash),expires_at=VALUES(expires_at)',
                [actor.id, before.mb_Email_hash, digest(token)]
              );
              verificationDelivery = {address: codec.decryptValue(before.mb_Email), token};
            }
          } else {
            if (
              typeof body.EmailVerificationToken !== 'string' ||
              !/^[A-Za-z0-9_-]{43}$/.test(body.EmailVerificationToken)
            )
              throw error('รหัสยืนยันไม่ถูกต้อง');
            const [[challenge]] = await connection.execute(
              'SELECT member_id FROM phase1_email_challenges WHERE member_id=? AND token_hash=? AND email_hash=UNHEX(?) AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
              [actor.id, digest(body.EmailVerificationToken), before.mb_Email_hash]
            );
            if (!challenge) throw error('รหัสยืนยันไม่ถูกต้องหรือหมดอายุ');
            await connection.execute(
              'INSERT INTO phase1_verified_emails(member_id,email_hash,verified_at) VALUES(?,UNHEX(?),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE email_hash=VALUES(email_hash),verified_at=VALUES(verified_at)',
              [actor.id, before.mb_Email_hash]
            );
            await connection.execute('DELETE FROM phase1_email_challenges WHERE member_id=?', [
              actor.id,
            ]);
          }
          await writeAudit(connection, { requestId, action, actor, outcome: 'applied' });
          await connection.commit();
          committed = true;
          connection.release();
          connection = null;
          if (verificationDelivery) {
            try { await deliverVerification(verificationDelivery.address, verificationDelivery.token); }
            catch {
              await pool.execute('DELETE FROM phase1_email_challenges WHERE member_id=? AND token_hash=?', [actor.id, digest(verificationDelivery.token)]);
              await writeAudit(pool, {requestId, action, actor, outcome: 'failed'});
              return res.status(503).json({status:'failed', message:'ระบบส่งอีเมลไม่พร้อมใช้งาน กรุณาลองใหม่', data:null});
            }
          }
          return res.json({ status: 'success', message: 'บันทึกสำเร็จ!', data: null });
        }
        if (!updating) {
          const [[taken]] = await connection.execute(
            'SELECT mb_Id FROM btmember WHERE mb_UserName=? LIMIT 1',
            [body.UserName.trim()]
          );
          if (taken) throw error('มี UserName นี้อยู่แล้ว', 409);
        }
        const data = {};
        for (const [field, column] of Object.entries(fields)) {
          if (!Object.hasOwn(body, field)) continue;
          if (field === 'CompanyName' && (body.MemberType || before?.mb_Type) === '01') continue;
          if (
            typeof body[field] !== 'string' ||
            body[field].length >
              (field.includes('Image')
                ? 10 * 1024 * 1024
                : ['Name', 'FirstName', 'LastName', 'CompanyName', 'BranchName'].includes(field)
                ? 150
                : field === 'BranchID'
                ? 20
                : 4096)
          )
            throw error('ข้อมูล ' + field + ' ไม่ถูกต้อง');
          const value = body[field].trim();
          if (updating && !value) continue;
          data[column] = value;
        }
        const type = data.mb_Type || before?.mb_Type;
        if (type && !['01', '02'].includes(type)) throw error('MemberType ไม่ถูกต้อง');
        if (type === '02' && body.Name?.trim()) {
          data.mb_ContactName = body.Name.trim();
          data.mb_Fristname = body.Name.trim();
          if (!body.CompanyName) delete data.mb_Name;
        }
        if (action === 'MemberRegister' && (!data.mb_Name || !data.mb_IDCard))
          throw error('กรุณากรอกชื่อและเลขบัตรประชาชน');
        if (
          action === 'MemberRegister' &&
          type === '02' &&
          (!data.mb_IDCorporate || !data.mb_Address || !data.mb_receipt_ID)
        )
          throw error('ข้อมูลนิติบุคคลไม่ครบถ้วน');
        if (data.mb_Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.mb_Email))
          throw error('อีเมลไม่ถูกต้อง');
        if (data.mb_IDCard)
          data.mb_IDCard = await assertUniqueIdCard(connection, codec, data.mb_IDCard, actor?.id);
        for (const key of ['mb_ImageIDCard', 'mb_receipt_Image'])
          if (data[key]) {
            const image = await saveMemberImage(
              data[key],
              before && codec.decryptValue(before[key]),
              imageStorage
            );
            data[key] = image.url;
            if (image.cleanup) files.push(image.cleanup);
          }
        if (Object.hasOwn(data, 'mb_Email')) data.mb_Email_hash = lookupHash(data.mb_Email);
        for (const key of Object.keys(data))
          if (piiFields.has(key)) {
            if (data[key].startsWith('encv1:')) throw error('Invalid encoded input');
            data[key] = codec.encryptValue(data[key]);
          }
        if (updating) {
          if (body.Password) throw error('กรุณาเปลี่ยนรหัสผ่านผ่านอีเมลที่ยืนยันแล้ว');
          if (Object.keys(data).length)
            await connection.query('UPDATE btmember SET ? WHERE mb_Id=?', [data, actor.id]);
          if (data.mb_Email_hash && data.mb_Email_hash !== before.mb_Email_hash) {
            for (const table of [
              'phase1_verified_emails',
              'phase1_reset_challenges',
              'phase1_email_challenges',
            ])
              await connection.execute('DELETE FROM ' + table + ' WHERE member_id=?', [actor.id]);
          }
        } else {
          Object.assign(data, {
            mb_UserName: body.UserName.trim(),
            mb_Password: '!node-managed!',
            mb_Status: action === 'MemberRegister' ? 'N' : 'B',
            mb_Time: new Date(),
            loginStatus: 'N',
            acceptStatus: ['Y', true, 1, '1'].includes(body.acceptStatus) ? 1 : 0,
          });
          if (typeof body.token === 'string' && body.token.length <= 255) data.token = body.token;
          const [insert] = await connection.query('INSERT INTO btmember SET ?', [data]);
          actor = { kind: 'member', id: insert.insertId };
          await connection.execute(
            'INSERT INTO phase1_credentials(member_id,password_hash) VALUES(?,?)',
            [actor.id, passwordHash]
          );
        }
        const [[stored]] = await connection.execute('SELECT * FROM btmember WHERE mb_Id=?', [
          actor.id,
        ]);
        after = stored;
        const profile = publicProfile(stored, codec);
        await writeAudit(connection, {
          requestId,
          action,
          actor,
          outcome: 'applied',
          before,
          after,
          codec,
        });
        await connection.commit();
        committed = true;
        return res.json({
          status: 'success',
          message: 'บันทึกสำเร็จ!',
          data: updating ? [profile] : profile,
        });
      } catch (cause) {
        if (connection && !committed) { await connection.rollback().catch(() => {}); auditRolledBack(); }
        if (connection) { connection.release(); connection = null; }
        if (!committed) await Promise.allSettled(files.map((cleanup) => cleanup()));
        const code = cause.statusCode || 500;
        try {
          await writeAudit(pool, {
            requestId,
            action,
            actor,
            outcome: code < 500 ? 'denied' : 'failed',
          });
        } catch {}
        return res
          .status(code)
          .json({
            status: 'failed',
            message: code < 500 ? cause.message : 'Internal server error',
            data: null,
          });
      } finally {
        connection?.release();
      }
    });
  return router;
}
module.exports = { createMemberWriteRouter };
