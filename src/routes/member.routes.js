const express = require('express');

function createMemberRouter(connection, options = {}) {
  const router = express.Router();
  router.post('/CheckUserName', express.json({ limit: '16kb' }), async (req, res) => {
    const name = req.body?.UserName;
    if (typeof name !== 'string' || !name.trim() || name.length > 255) {
      return res.json({ status: 'failed', message: 'Please enter your UserName!', data: null });
    }

    try {
      const [[row]] = await connection.execute(
        'SELECT COUNT(*) AS num FROM btmember WHERE mb_UserName = ?', [name],
      );
      const available = Number(row.num) === 0;
      return res.json({
        status: 'success',
        message: available ? 'ท่านสามารถใช้ UserName นี้ได้' : 'มี UserName นี้อยู่แล้ว',
        data: available,
      });
    } catch {
      return res.json({ status: 'failed', message: 'ตรวจสอบไม่สำเร็จ!', data: null });
    }
  });
  if (options.codec) router.use(require('./memberWrite.routes').createMemberWriteRouter(connection, options));
  return router;
}

module.exports = { createMemberRouter };
