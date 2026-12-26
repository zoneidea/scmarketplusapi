const { contract } = require('../support/phase1Contract');
contract(
  'ForgetPassword',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    await pool.execute('INSERT INTO phase1_verified_emails VALUES(?,UNHEX(?),UTC_TIMESTAMP())', [
      id,
      require('node:crypto').createHash('sha256').update(email).digest('hex'),
    ]);
    const first = await post('ForgetPassword/index', { Email: email.toUpperCase() });
    assert.equal(deliveries.length, 1);
    const absent = await post('ForgetPassword', { Email: 'missing@example.invalid' });
    assert.deepEqual(first.body, absent.body);
  }
);
