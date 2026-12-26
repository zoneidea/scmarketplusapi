const { contract } = require('../support/phase1Contract');
contract(
  'MemberNewRegister',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const result = await post('MemberNewRegister/index', {
      MemberType: '01',
      UserName: username + 'n',
      Password: password,
      token: 'fixture',
      acceptStatus: 1,
    });
    assert.equal(result.body.status, 'success');
    assert.equal(result.body.data.mb_Status, 'B');
  }
);
contract('MemberNewRegister',async({post,username,password,pool,assert})=>{
 const responses=await Promise.all(Array.from({length:100},()=>post('MemberNewRegister',{MemberType:'01',UserName:username+'c',Password:password,acceptStatus:true})));
 assert.equal(responses.filter(r=>r.code===200).length,1);
 assert.equal(responses.filter(r=>r.code===409).length,99);
 const [[row]]=await pool.execute('SELECT COUNT(*) AS total FROM btmember WHERE mb_UserName=?',[username+'c']);
 assert.equal(row.total,1);
});
