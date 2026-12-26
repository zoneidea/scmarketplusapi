const { readSession } = require('../services/session.service');

async function resolveActor(connection, authorization, lock = false) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization || '');
  if (!match) return null;

  const session = await readSession(connection, match[1], lock);
  if (!session) return null;

  if (session.kind === 'member') {
    const [[member]] = await connection.execute(
      'SELECT mb_Status FROM btmember WHERE mb_Id = ?' + (lock ? ' FOR UPDATE' : ''), [session.id],
    );
    if (!member || !['A', 'B', 'Y'].includes(member.mb_Status)) return null;
    return session;
  }

  if (session.kind !== 'system') return null;
  const [[account]] = await connection.execute(
    `SELECT u.tb_Status, u.tb_levelManage, u.bu_Id, t.system_type_name AS typename
     FROM tbusersystem u JOIN tbusersystem_type t ON t.system_type_id = u.tb_levelManage
     WHERE u.tb_id = ?`, [session.id],
  );
  if (!account || account.tb_Status !== 'Y' || ![4, 5].includes(Number(account.tb_levelManage))) return null;
  return { ...session, role: account.typename, buildingId: account.bu_Id };
}

function ownsMember(actor, memberId) {
  return actor?.kind === 'member' && String(actor.id) === String(memberId);
}

module.exports = { resolveActor, ownsMember };
