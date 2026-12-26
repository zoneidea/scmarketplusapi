const { contract } = require('../support/phase1Contract');
contract(
  'CreateTempPassword',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const first = await post('CreateTempPassword/index', { UserName: username });
    assert.equal(deliveries.length, 0);
    await pool.execute('INSERT INTO phase1_verified_emails VALUES(?,UNHEX(?),UTC_TIMESTAMP())', [
      id,
      require('node:crypto').createHash('sha256').update(email).digest('hex'),
    ]);
    const result = await post('CreateTempPassword', { UserName: username });
    assert.deepEqual(result.body, first.body);
    assert.equal(deliveries.length, 1);
  }
);
