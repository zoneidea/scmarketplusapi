const { contract } = require('../support/phase1Contract');
contract(
  'Logout',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const token = await issue();
    assert.equal((await post('Logout/index', { mb_Id: id }, token)).body.status, 'success');
    assert.equal((await post('CheckLogin', {}, token)).code, 401);
    const fresh = await issue();
    await post('Logout', { mb_Id: id }, token);
    assert.equal((await post('CheckLogin', {}, fresh)).body.status, 'success');
  }
);
