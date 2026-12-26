const nodemailer = require('nodemailer');
function createIdentityDelivery(env = process.env) {
  if (!env.IDENTITY_SMTP_HOST || !env.IDENTITY_MAIL_FROM)
    return async () => {
      throw new Error('Identity email delivery is not configured');
    };
  const port = Number(env.IDENTITY_SMTP_PORT || 465);
  if (![465, 587].includes(port)) throw new Error('Identity SMTP requires TLS');
  const transport = nodemailer.createTransport({
    host: env.IDENTITY_SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: true,
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 10000,
    socketTimeout: 15000,
    ...(env.IDENTITY_SMTP_USER
      ? { auth: { user: env.IDENTITY_SMTP_USER, pass: env.IDENTITY_SMTP_PASSWORD } }
      : {}),
  });
  return async (address, token, purpose = 'reset') => {
    if (typeof address !== 'string' || /[\r\n]/.test(address) || !/^\S+@\S+\.\S+$/.test(address))
      throw new Error('Invalid recipient');
    await transport.sendMail({
      from: env.IDENTITY_MAIL_FROM,
      to: address,
      subject:
        purpose === 'verify' ? 'ยืนยันอีเมล SC Market Plus' : 'ตั้งรหัสผ่าน SC Market Plus ใหม่',
      text: `รหัสยืนยัน: ${token}\nนำรหัสนี้ไปวางในแอป SC Market Plus ภายใน 15 นาที หากไม่ได้ร้องขอโปรดละเว้นอีเมลนี้`,
    });
  };
}
module.exports = { createIdentityDelivery };
