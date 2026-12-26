const express = require('express');
const { randomUUID, createHash } = require('node:crypto');
const { createMemberRouter } = require('./member.routes');
const { createPhase1LoginRouter } = require('./phase1Login.routes');
const { createMemberIdentityRouter } = require('./memberIdentity.routes');
const { createRecoveryRouter } = require('./recovery.routes');
const { createPiiCrypto } = require('../services/piiCrypto.service');
const { writeAudit, auditContext } = require('../services/eventLog.service');
const { createIdentityDelivery } = require('../services/identityMail.service');
const names = [
  'CheckLogin',
  'SystemLogin',
  'CheckUserName',
  'MemberRegister',
  'MemberNewRegister',
  'MemberUpdate',
  'TokenMember',
  'Logout',
  'RequestDelMember',
  'CreateTempPassword',
  'ResetPassword',
  'ForgetPassword',
];
async function limit(pool, key, max) {
  const hash = createHash('sha256').update(key).digest();
  await pool.execute(
    'INSERT INTO phase1_rate_limits(bucket_hash,window_start,attempts) VALUES(?,UTC_TIMESTAMP(),1) ON DUPLICATE KEY UPDATE attempts=IF(window_start<=UTC_TIMESTAMP()-INTERVAL 15 MINUTE,1,attempts+1),window_start=IF(window_start<=UTC_TIMESTAMP()-INTERVAL 15 MINUTE,UTC_TIMESTAMP(),window_start)',
    [hash]
  );
  const [[row]] = await pool.execute(
    'SELECT attempts FROM phase1_rate_limits WHERE bucket_hash=?',
    [hash]
  );
  return row.attempts <= max;
}
function createPhase1Router(pool, options = {}) {
  const router = express.Router();
  let handlers;
  router.use((req, res, next) => {
    const match = /^\/([^/]+)(?:\/index)?\/?$/.exec(req.path);
    if (!match || !names.includes(match[1])) return next('router');
    const action = match[1],
      requestId = randomUUID();
    req.requestId = requestId;
    req.url = '/' + action;
    res.set({ 'X-Request-ID': requestId, 'Cache-Control': 'no-store' });
    let codec;
    try {
      codec = options.codec || createPiiCrypto();
    } catch {
      return res
        .status(503)
        .json({ status: 'failed', message: 'Identity service unavailable', data: null });
    }
    const channel = ['ios', 'android', 'web'].includes(req.get('x-client-channel'))
      ? req.get('x-client-channel')
      : 'unknown';
    const context = {
      requestId,
      action,
      method: req.method,
      route: '/api/' + action,
      channel,
      sourceIp: req.ip,
      codec,
    };
    auditContext.run(context, () => {
      const json = res.json.bind(res);
      res.json = (body) => {
        const outcome =
          res.statusCode >= 500
            ? 'failed'
            : res.statusCode >= 400 || body?.status === 'failed'
            ? 'denied'
            : 'applied';
        Promise.resolve(
          context.recorded ? undefined : writeAudit(pool, { requestId, action, outcome })
        )
          .then(() => json(body))
          .catch(() => {
            res.status(503);
            json({ status: 'failed', message: 'Audit service unavailable', data: null });
          });
        return res;
      };
      if (req.method !== 'POST')
        return res
          .status(400)
          .json({ status: 'failed', message: 'Unsupported method', data: null });
      Promise.resolve(options.rateLimit === false ? true : limit(pool, 'ip:' + req.ip, 120))
        .then((allowed) =>
          allowed
            ? next()
            : res.status(429).json({ status: 'failed', message: 'Too many requests', data: null })
        )
        .catch(() =>
          res
            .status(503)
            .json({ status: 'failed', message: 'Identity service unavailable', data: null })
        );
    });
  });
  const parseMember = express.json({limit:'15mb'});
  const parseIdentity = express.json({limit:'16kb'});
  router.use((req,res,next) => (['/MemberRegister','/MemberNewRegister','/MemberUpdate'].includes(req.path) ? parseMember : parseIdentity)(req,res,next));
  router.use(async (req, res, next) => {
    try {
      if (
        options.rateLimit !== false &&
        !(req.get('authorization') && ['CheckLogin','SystemLogin'].includes(req.url.slice(1))) &&
        [
          'CheckLogin',
          'SystemLogin',
          'CreateTempPassword',
          'ForgetPassword',
          'ResetPassword',
        ].includes(req.url.slice(1))
      ) {
        const input = req.body?.UserName || req.body?.Email || req.ip;
        if (!(await limit(pool, req.url + ':' + String(input).trim().toLowerCase(), 10)))
          return res
            .status(429)
            .json({ status: 'failed', message: 'Too many requests', data: null });
      }
      if (!handlers) {
        const codec = options.codec || createPiiCrypto(),
          deliver = options.deliver || createIdentityDelivery();
        handlers = [
          createMemberRouter(pool, {
            ...options,
            codec,
            deliverVerification:
              options.deliverVerification ||
              ((address, token) => deliver(address, token, 'verify')),
          }),
          createPhase1LoginRouter(pool, {
            ttlSeconds: Number(process.env.PHASE1_SESSION_TTL_SECONDS || 86400),
            ...options,
            codec,
          }),
          createMemberIdentityRouter(pool, { codec }),
          createRecoveryRouter(pool, { deliver, decryptEmail: codec.decryptValue, codec }),
        ];
      }
      next();
    } catch {
      res
        .status(503)
        .json({ status: 'failed', message: 'Identity service unavailable', data: null });
    }
  });
  router.use((req, res, next) => {
    let index = 0;
    function run(error) {
      if (error) return next(error);
      const handler = handlers[index++];
      return handler ? handler(req, res, run) : next();
    }
    run();
  });
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res
      .status(error.status === 413 ? 413 : error instanceof SyntaxError ? 400 : 500)
      .json({ status: 'failed', message: 'Invalid request', data: null });
  });
  return router;
}
module.exports = { createPhase1Router, names };
