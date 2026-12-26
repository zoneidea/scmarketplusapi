const { createHash } = require('node:crypto');
const piiFields = new Set([
  'mb_IDCard',
  'mb_IDCorporate',
  'mb_Address',
  'mb_Soi',
  'mb_Road',
  'mb_Tumbon',
  'mb_Amphur',
  'mb_Province',
  'mb_Zipcode',
  'mb_Country',
  'mb_Tel',
  'mb_Fax',
  'mb_Email',
  'mb_Website',
  'mb_Lineid',
  'mb_Facebook',
  'mb_ContactName',
  'mb_receipt_Name',
  'mb_receipt_ID',
  'mb_receipt_Image',
  'mb_receipt_Office',
  'mb_receipt_Tel',
  'mb_receipt_Email',
  'mb_acc_Name',
  'mb_acc_Tel',
  'mb_ImageIDCard',
]);
const fields = {
  Name: 'mb_Name',
  FirstName: 'mb_Fristname',
  LastName: 'mb_Lastname',
  IDCard: 'mb_IDCard',
  ImageIdCard: 'mb_ImageIDCard',
  Tel: 'mb_Tel',
  Line: 'mb_Lineid',
  Email: 'mb_Email',
  MemberType: 'mb_Type',
  CompanyName: 'mb_Name',
  IDCorporate: 'mb_IDCorporate',
  Address: 'mb_Address',
  Soi: 'mb_Soi',
  Road: 'mb_Road',
  Tumbon: 'mb_Tumbon',
  Amphur: 'mb_Amphur',
  Province: 'mb_Province',
  Zipcode: 'mb_Zipcode',
  Country: 'mb_Country',
  BranchID: 'mb_BranchID',
  BranchName: 'mb_BranchName',
  ReceiptName: 'mb_receipt_Name',
  ReceiptID: 'mb_receipt_ID',
  ReceiptImage: 'mb_receipt_Image',
  ReceiptOffice: 'mb_receipt_Office',
  ReceiptTel: 'mb_receipt_Tel',
  ReceiptEmail: 'mb_receipt_Email',
  AccountName: 'mb_acc_Name',
  AccountTel: 'mb_acc_Tel',
};
const lookupHash = (value) =>
  value?.trim() ? createHash('sha256').update(value.trim().toLowerCase()).digest('hex') : null;
function publicProfile(row, codec) {
  const result = {};
  for (const [key, value] of Object.entries(row || {})) {
    if (['mb_Password', 'token', 'UUID', 'devicename', 'mb_Email_hash'].includes(key)) continue;
    result[key] = piiFields.has(key) && codec ? codec.decryptValue(value) : value;
  }
  result.typename = 'User';
  result['ประเภทสมาชิก'] = row?.mb_Type === '01' ? 'บุคคลธรรมดา' : 'นิติบุคคล';
  return result;
}
module.exports = { piiFields, fields, lookupHash, publicProfile };
