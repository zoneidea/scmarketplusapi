const { contract } = require('../support/phase1Contract');
contract(
  'MemberRegister',
  async ({ pool, post, id, username, email, password, deliveries, codec, issue, assert }) => {
    const result = await post('MemberRegister/index', {
      MemberType: '01',
      UserName: username + 'r',
      Password: password,
      Name: 'Synthetic',
      IDCard: String(Date.now()),
    });
    assert.equal(result.body.status, 'success');
    assert.equal(result.body.data.mb_Status, 'N');
    assert.equal(result.body.data.mb_Password, undefined);
  }
);
contract('MemberRegister',async({post,username,password,assert})=>{
 const response=await post('MemberRegister',{MemberType:'01',UserName:username+'f',Password:password,Name:'Person name',CompanyName:'',IDCard:String(Date.now()+1000)});
 assert.equal(response.code,200);
 assert.equal(response.body.data.mb_Name,'Person name');
 const invalid=await post('MemberRegister',{MemberType:'01',UserName:username+'x',Password:password,Name:'Person name',IDCard:'bad-card'});
 assert.equal(invalid.code,400);
});
