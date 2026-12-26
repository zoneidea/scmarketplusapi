function normalizeIdCard(value) {
  if (typeof value !== 'string') throw Object.assign(new Error('IDCard must be a string'), {statusCode:400});
  const normalized = value.replace(/[๐-๙]/g, digit => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(digit)))
    .replace(/[\s-]/g, '');
  if (!/^\d{13}$/.test(normalized)) throw Object.assign(new Error('IDCard must contain 13 digits'), {statusCode:400});
  return normalized;
}

// The caller holds the same connection and transaction through its subsequent member write.
async function assertUniqueIdCard(connection, codec, value, memberId = null) {
  const idCard = normalizeIdCard(value);
  await connection.query('SELECT lock_id FROM phase1_member_write_lock WHERE lock_id = 1 FOR UPDATE');
  const [rows] = await connection.query('SELECT mb_Id, mb_IDCard FROM btmember');
  for (const row of rows) {
    if (String(row.mb_Id) === String(memberId)) continue;
    const existing = codec.decryptValue(row.mb_IDCard);
    if (existing == null || existing === '') continue;
    const comparable = String(existing).replace(/[๐-๙]/g, digit => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(digit))).replace(/[\s-]/g, '');
    if (comparable === idCard) {
      const error = new Error('หมายเลขบัตรประชาชนนี้มีอยู่ในระบบแล้ว');
      error.statusCode = 409;
      throw error;
    }
  }
  return idCard;
}

module.exports = { normalizeIdCard, assertUniqueIdCard };
