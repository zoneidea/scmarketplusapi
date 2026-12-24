const express = require('express');
const crypto = require('node:crypto');
const { repair } = require('../services/repairBoothLocks.service');
function repairBoothLocksRouter({ run = repair, env = process.env, audit = record => console.info(JSON.stringify(record)) } = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const token = env.BOOTH_REPAIR_API_TOKEN;
    if (!token || token.length < 32) return res.status(503).json({ success: false, message: 'Booth repair API is not configured' });
    const actual = crypto.createHash('sha256').update(req.get('authorization') || '').digest();
    const expected = crypto.createHash('sha256').update(`Bearer ${token}`).digest();
    if (!crypto.timingSafeEqual(actual, expected)) return res.status(401).json({ success: false, message: 'Unauthorized' });
    next();
  });
  router.post(['/', '/index'], async (req, res) => {
    const requestId = crypto.randomUUID();
    try {
      // SQL and Firestore cannot commit atomically. Existing booking writers do not share a lock.
      // Apply is permitted only during an operator-confirmed pause of all booking/payment writers.
      if (req.body?.dry_run === false && env.BOOTH_REPAIR_WRITERS_PAUSED !== 'true') return res.status(409).json({ success: false, message: 'Pause booking/payment writers and configure BOOTH_REPAIR_WRITERS_PAUSED=true before applying repairs' });
      audit({ event: 'booth_repair_started', request_id: requestId, actor: 'booth-repair-operator', dry_run: req.body?.dry_run !== false });
      const result = await run(req.body);
      audit({ event: 'booth_repair_completed', request_id: requestId, ...result });
      return res.status(result.success ? 200 : 207).json({ request_id: requestId, ...result });
    } catch (error) {
      audit({ event: 'booth_repair_failed', request_id: requestId });
      return res.status(error.statusCode === 400 ? 400 : 500).json({ success: false, request_id: requestId, message: error.statusCode === 400 ? error.message : 'Booth repair failed' });
    }
  });
  router.all(['/', '/index'], (req, res) => res.status(405).set('Allow', 'POST').json({ success: false, message: 'Method not allowed' }));
  return router;
}
module.exports = { repairBoothLocksRouter };
