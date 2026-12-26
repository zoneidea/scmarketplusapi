const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveActor, ownsMember } = require('../../src/middleware/auth.middleware');

const token = 'a'.repeat(43);

test('rejects missing credentials and inactive accounts', async () => {
  const db = { execute: async () => [[{ kind: 'member', id: 1 }]] };
  assert.equal(await resolveActor(db, undefined), null);
  db.execute = async sql => sql.includes('phase1_sessions')
    ? [[{ kind: 'member', id: 1 }]]
    : [[{ mb_Status: 'F' }]];
  assert.equal(await resolveActor(db, 'Bearer ' + token), null);
});

test('uses role and building from the account and forbids cross-member access', async () => {
  const db = { execute: async sql => sql.includes('phase1_sessions')
    ? [[{ kind: 'system', id: 4 }]]
    : [[{ tb_Status: 'Y', tb_levelManage: 4, bu_Id: 2, typename: 'fixture-role' }]] };
  const actor = await resolveActor(db, 'Bearer ' + token);
  assert.deepEqual(actor, { kind: 'system', id: 4, role: 'fixture-role', buildingId: 2 });
  assert.equal(ownsMember(actor, 4), false);
  assert.equal(ownsMember({ kind: 'member', id: 4 }, '4'), true);
  assert.equal(ownsMember({ kind: 'member', id: 4 }, '5'), false);
});

test('accepts approved legacy member status A', async () => {
  const db = { execute: async sql => sql.includes('phase1_sessions')
    ? [[{ kind: 'member', id: 1 }]]
    : [[{ mb_Status: 'A' }]] };
  assert.deepEqual(await resolveActor(db, 'Bearer ' + token), { kind: 'member', id: 1 });
});
