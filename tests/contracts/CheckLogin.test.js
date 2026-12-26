const { contract } = require('../support/phase1Contract');
contract(
  'CheckLogin',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const result = await post('CheckLogin/index', { UserName: username, Password: password, Token:'synthetic-fcm-token' });
    assert.equal(result.body.status, 'success');
    assert.ok(result.token);
    assert.equal(result.body.data[0].mb_Password, undefined);
    assert.equal((await post('CheckLogin', {}, result.token)).body.data[0].mb_Email, email);
    assert.equal(
      (await post('CheckLogin', { UserName: username, Password: password })).body.status,
      'failed'
    );
    const [[stored]] = await pool.execute('SELECT loginStatus,token FROM btmember WHERE mb_Id=?', [id]);
    assert.equal(stored.loginStatus, 'Y');
    assert.equal(stored.token,'synthetic-fcm-token');
  }
);
contract('CheckLogin',async({post,username,password,assert})=>{
 const results=await Promise.all([post('CheckLogin',{UserName:username,Password:password}),post('CheckLogin',{UserName:username,Password:password})]);
 assert.equal(results.filter(x=>x.body.status==='success').length,1);
 assert.deepEqual(results.map(x=>x.code),[200,200]);
});
contract('CheckLogin',async({post,issue,assert})=>{
 const bearer=await issue();
 for(let i=0;i<11;i++)assert.equal((await post('CheckLogin',{},bearer)).code,200,'authenticated resume is not a password attempt');
},{rateLimit:true});

contract('CheckLogin',async({post,issue,pool,id,assert})=>{
 const token=await issue();const response=await post('CheckLogin',{},token);
 const [[audit]]=await pool.execute('SELECT actor_kind,actor_id FROM phase1_audit WHERE request_id=?',[response.requestId]);
 assert.equal(audit.actor_kind,'member');assert.equal(audit.actor_id,id);
});
contract('CheckLogin',async({post,assert})=>{
 const response=await post('CheckLogin',{UserName:'oversize',Password:'x'.repeat(17000)});
 assert.equal(response.code,413);
});
contract('CheckLogin',async({post,pool,id,username,password,assert})=>{
 assert.equal((await post('CheckLogin',{UserName:username,Password:'incorrect'})).body.status,'failed');
 for(const status of ['N','D','F']) {
  await pool.execute('UPDATE btmember SET mb_Status=? WHERE mb_Id=?',[status,id]);
  assert.equal((await post('CheckLogin',{UserName:username,Password:password})).body.status,'failed',status);
 }
 for(const status of ['B','Y','A']) {
  await pool.execute('UPDATE btmember SET mb_Status=? WHERE mb_Id=?',[status,id]);
  const result=await post('CheckLogin',{UserName:username,Password:password});
  assert.equal(result.body.status,'success',status);
  assert.equal((await post('Logout',{mb_Id:id},result.token)).body.status,'success');
 }
});
