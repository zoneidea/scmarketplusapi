const express = require('express');
const { createHash, timingSafeEqual, randomUUID } = require('node:crypto');
const { issueSession } = require('../services/session.service');
const { resolveActor } = require('../middleware/auth.middleware');
const { verifyPassword } = require('../services/memberPassword.service');
const { writeAudit, auditRolledBack } = require('../services/eventLog.service');

const failed = { status: 'failed', message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', data: null };
const {publicProfile}=require('../services/memberProfile.service');
const {verifySystemPassword}=require('../services/memberPassword.service');

function createPhase1LoginRouter(pool, { ttlSeconds, codec }) {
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
        await writeAudit(pool,{requestId:req.requestId||requestId,action:'CheckLogin',actor,outcome:'applied'});
        return res.json({ status: 'success', message: '', data: [publicProfile(member,codec)] });
      }

      const { UserName: username, Password: password } = req.body || {};
      if (typeof username !== 'string' || !username.trim() || username.length > 255 ||
          typeof password !== 'string' || !password || password.length > 128) return res.json(failed);

      connection = await pool.getConnection();
      await connection.beginTransaction();
      // Match member-write lock order before taking an absent-session gap lock.
      await connection.query('SELECT lock_id FROM phase1_member_write_lock WHERE lock_id=1 FOR UPDATE');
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
      await connection.execute("UPDATE btmember SET loginStatus='Y', UUID=?, devicename=?, token=? WHERE mb_Id=?", [typeof req.body.uuid==='string'?req.body.uuid.slice(0,255):null,typeof req.body.deviceName==='string'?req.body.deviceName.slice(0,255):null,typeof req.body.Token==='string' && req.body.Token.trim() && req.body.Token.length<=255 ? req.body.Token : null,actor.id]);
      await writeAudit(connection, { requestId, action: 'CheckLogin', actor, outcome: 'applied' });
      await connection.commit();
      return res.set('X-Session-Token', token).json({ status: 'success', message: '', data: [publicProfile(member,codec)] });
    } catch {
      if (connection) { await connection.rollback().catch(() => {}); auditRolledBack(); }
      return res.status(500).json({ status: 'failed', message: 'Internal server error', data: null });
    } finally {
      connection?.release();
    }
  });
  router.post('/SystemLogin', express.json({limit:'16kb'}), async(req,res)=>{
    let connection;const requestId=req.requestId||randomUUID();
    try {
      res.set('Cache-Control','no-store');
      if(req.get('authorization')){
        const actor=await resolveActor(pool,req.get('authorization'));
        if(actor?.kind!=='system')return res.status(401).json(failed);
        const [[row]]=await pool.execute('SELECT u.tb_id,u.tb_User,u.tb_Name,u.tb_Sername,u.tb_levelManage,u.bu_Id,u.tb_Status,t.system_type_name,t.system_type_id AS typeid,t.system_type_name AS typename FROM tbusersystem u JOIN tbusersystem_type t ON t.system_type_id=u.tb_levelManage WHERE u.tb_id=?',[actor.id]);
        await writeAudit(pool,{requestId,action:'SystemLogin',actor,outcome:'applied'});
        return res.json({status:'success',message:'',data:[row]});
      }
      const {UserName:username,Password:password}=req.body||{};
      if(typeof username!=='string'||!username.trim()||username.length>255||typeof password!=='string'||!password||password.length>128)return res.json(failed);
      connection=await pool.getConnection();await connection.beginTransaction();
      const [rows]=await connection.execute('SELECT u.*,t.system_type_name,t.system_type_id AS typeid,t.system_type_name AS typename FROM tbusersystem u JOIN tbusersystem_type t ON t.system_type_id=u.tb_levelManage WHERE u.tb_User=? LIMIT 2 FOR UPDATE',[username.trim()]);
      const row=rows.length===1?rows[0]:null;
      if(!row||row.tb_Status!=='Y'||![4,5].includes(Number(row.tb_levelManage))||!await verifySystemPassword(password,row.tb_Password)){
        await writeAudit(connection,{requestId,action:'SystemLogin',outcome:'denied'});await connection.commit();return res.json(failed);
      }
      const actor={kind:'system',id:row.tb_id};const token=await issueSession(connection,actor,ttlSeconds);
      await writeAudit(connection,{requestId,action:'SystemLogin',actor,outcome:'applied'});await connection.commit();
      delete row.tb_Password;delete row.tb_IdCard;
      return res.set('X-Session-Token',token).json({status:'success',message:'',data:[row]});
    }catch{if(connection){await connection.rollback().catch(()=>{});auditRolledBack();}return res.status(500).json({status:'failed',message:'Internal server error',data:null});}finally{connection?.release();}
  });
  return router;
}

module.exports = { createPhase1LoginRouter };
