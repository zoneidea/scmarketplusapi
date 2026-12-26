const { contract } = require('../support/phase1Contract');
contract(
  'TokenMember',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const token = await issue();
    assert.equal(
      (await post('TokenMember/index', { member_id: id, token: 'synthetic-fcm' }, token)).body
        .status,
      'success'
    );
    assert.equal(
      (await post('TokenMember', { member_id: id + 1, token: 'synthetic-fcm' }, token)).code,
      403
    );
  }
);
