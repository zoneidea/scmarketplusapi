const { contract } = require('../support/phase1Contract');
contract(
  'ResetPassword',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    await pool.execute('INSERT INTO phase1_verified_emails VALUES(?,UNHEX(?),UTC_TIMESTAMP())', [
      id,
      require('node:crypto').createHash('sha256').update(email).digest('hex'),
    ]);
    await post('ForgetPassword', { Email: email });
    const token = await issue();
    assert.equal(
      (
        await post('ResetPassword/index', {
          ResetToken: deliveries[0].token,
          Password: 'synthetic-replaced-password',
        })
      ).body.status,
      'success'
    );
    assert.equal(
      (
        await post('ResetPassword', {
          ResetToken: deliveries[0].token,
          Password: 'synthetic-replaced-password',
        })
      ).code,
      400
    );
    assert.equal((await post('CheckLogin', {}, token)).code, 401);
    const [[stored]] = await pool.execute(
      'SELECT mb_Password,loginStatus FROM btmember WHERE mb_Id=?',
      [id]
    );
    assert.equal(stored.mb_Password, '!node-managed!');
    assert.equal(stored.loginStatus, 'N');
    const [[audit]]=await pool.execute("SELECT before_encrypted,after_encrypted FROM phase1_audit WHERE actor_id=? AND action='ResetPassword' AND outcome='applied' ORDER BY event_id DESC LIMIT 1",[id]);
    assert.match(audit.before_encrypted || '',/^encv1:/);
    const details=codec.decryptValue(audit.after_encrypted);
    assert.equal(JSON.parse(details).credential_updated,true);
    assert.equal(details.includes('synthetic-replaced-password'),false);
  }
);
