const { contract } = require('../support/phase1Contract');
contract(
  'MemberUpdate',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const token = await issue();
    assert.equal(
      (await post('MemberUpdate/index', { MemberID: id, Name: 'Changed' }, token)).body.data[0]
        .mb_Name,
      'Changed'
    );
    assert.equal((await post('MemberUpdate', { MemberID: id + 1, Name: 'IDOR' }, token)).code, 403);
    assert.equal(
      (await post('MemberUpdate', { MemberID: id, VerifyEmail: true }, token)).body.status,
      'success'
    );
    assert.equal(deliveries.length, 1);
    assert.equal(
      (
        await post(
          'MemberUpdate',
          { MemberID: id, EmailVerificationToken: deliveries[0].token },
          token
        )
      ).body.status,
      'success'
    );
    assert.equal(
      (
        await post(
          'MemberUpdate',
          { MemberID: id, EmailVerificationToken: deliveries[0].token },
          token
        )
      ).code,
      400
    );
    const [[log]] = await pool.execute(
      'SELECT after_encrypted FROM phase1_audit WHERE actor_id=? AND after_encrypted IS NOT NULL ORDER BY event_id DESC LIMIT 1',
      [id]
    );
    assert.match(log.after_encrypted, /^encv1:/);
    assert.equal(JSON.parse(codec.decryptValue(log.after_encrypted)).mb_Name, 'Changed');
  }
);
contract('MemberUpdate',async({post,id,issue,deliveries,assert})=>{
 const token=await issue();
 assert.equal((await post('MemberUpdate',{MemberID:id,VerifyEmail:true},token)).code,200);
 assert.equal((await post('MemberUpdate',{MemberID:id,VerifyEmail:true},token)).code,200);
 assert.equal(deliveries.length,1,'do not send a new token that does not match the stored challenge');
});
