const { contract } = require('../support/phase1Contract');
contract(
  'RequestDelMember',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const token = await issue();
    assert.equal(
      (await post('RequestDelMember/index', { MemberID: id }, token)).body.status,
      'success'
    );
    const [[row]] = await pool.execute('SELECT mb_Status FROM btmember WHERE mb_Id=?', [id]);
    assert.equal(row.mb_Status, 'F');
    assert.equal((await post('CheckLogin', {}, token)).code, 401);
  }
);
