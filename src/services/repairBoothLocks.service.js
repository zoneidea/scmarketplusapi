const active = new Set([3]);
const badRequest = message => Object.assign(new Error(message), { statusCode: 400 });
const digits = value => value.replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c)));
const normalizeName = value => digits(value.normalize('NFKC')).replace(/\s+/gu, '').toUpperCase();
const monthNames = [
 ['มกราคม','มค','january','jan'],['กุมภาพันธ์','กพ','february','feb'],['มีนาคม','มีค','march','mar'],
 ['เมษายน','เมย','april','apr'],['พฤษภาคม','พค','may'],['มิถุนายน','มิย','june','jun'],
 ['กรกฎาคม','กค','july','jul'],['สิงหาคม','สค','august','aug'],['กันยายน','กย','september','sep','sept'],
 ['ตุลาคม','ตค','october','oct'],['พฤศจิกายน','พย','november','nov'],['ธันวาคม','ธค','december','dec'],
];
function normalizeDate(input) {
  if (typeof input !== 'string' || input.length > 100) throw badRequest('Each date must be a date string');
  let s = digits(input.normalize('NFKC')).trim().toLowerCase().replace(/พ\.?\s*ศ\.?|ค\.?\s*ศ\.?/gu, '').trim();
  let y, m, d;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) [, y, m, d] = match;
  else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [, d, m, y] = match;
  else {
    const parts = s.replace(/[.,]/g, '').split(/\s+/u).filter(Boolean);
    const index = parts.findIndex(p => monthNames.some(names => names.includes(p)));
    if (parts.length !== 3 || ![0, 1].includes(index)) throw badRequest(`Unrecognized date: ${input}`);
    m = monthNames.findIndex(names => names.includes(parts[index])) + 1;
    [d, y] = index === 0 ? [parts[1], parts[2]] : [parts[0], parts[2]];
    if (!/^\d{1,2}$/.test(d) || !/^\d{4}$/.test(y)) throw badRequest(`Invalid date: ${input}`);
  }
  y = Number(y); m = Number(m); d = Number(d);
  if (y >= 2400) y -= 543;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2199 || check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) throw badRequest(`Invalid date: ${input}`);
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function normalizeRequest(body) {
  if (!body || !Array.isArray(body.dates) || !body.dates.length || body.dates.length > 31 || !Array.isArray(body.booth_names) || !body.booth_names.length || body.booth_names.length > 100) throw badRequest('Provide dates (1–31) and booth_names (1–100) arrays');
  if (body.dry_run !== undefined && typeof body.dry_run !== 'boolean') throw badRequest('dry_run must be boolean');
  const dates = [...new Set(body.dates.map(normalizeDate))];
  const boothNames = [...new Set(body.booth_names.map(name => {
    if (typeof name !== 'string' || !name.trim() || name.length > 100) throw badRequest('Each booth name must be a non-empty string up to 100 characters');
    return normalizeName(name);
  }))];
  if (dates.length * boothNames.length > 1000) throw badRequest('At most 1000 date/name combinations per request');
  return { dates, boothNames, dryRun: body.dry_run !== false };
}
async function repair(body, dependencies = {}) {
  const { dates, boothNames, dryRun } = normalizeRequest(body);
  const query = dependencies.query || require('../config/mysql').query;
  const expire = dependencies.expire || expireDocument;
  const findExisting = dependencies.findExisting || findExistingDocuments;
  const bookingSelect = `SELECT bd.bd_booth_id AS booth_id,
    DATE_FORMAT(bd.bd_booking_date, '%Y-%m-%d') AS booking_date,
    bb.bb_Name AS booth_name, b.booking_status_id AS booking_status
    FROM btbooking_detail bd
    INNER JOIN btbooking b ON b.booking_id = bd.bd_booking_id
    INNER JOIN btbooth bb ON bb.bb_Id = bd.bd_booth_id
    WHERE bd.bd_booking_date IN (${dates.map(() => '?').join(',')})`;
  const confirmed = await query(`${bookingSelect} AND b.booking_status_id = 3`, dates);
  const confirmedIds = new Set(confirmed.filter(row => active.has(Number(row.booking_status)))
    .map(row => `${row.booth_id}_${row.booking_date}`));
  const rows = await query(bookingSelect, dates);
  const groups = new Map();
  for (const row of rows) {
    if (typeof row.booth_name !== 'string' || !boothNames.includes(normalizeName(row.booth_name))) continue;
    const key = `${row.booth_id}_${row.booking_date}`;
    if (!groups.has(key)) groups.set(key, { row, blocked: confirmedIds.has(key) });
    // All historical rows must be considered, not just records whose status is != 3.
    if (active.has(Number(row.booking_status))) groups.get(key).blocked = true;
  }
  // Master lookup supplies IDs even when no booking detail exists on the requested day.
  const booths = await query('SELECT bb_Id AS booth_id, bb_Name AS booth_name FROM btbooth', []);
  for (const booth of booths) {
    if (typeof booth.booth_name !== 'string' || !boothNames.includes(normalizeName(booth.booth_name))) continue;
    for (const date of dates) {
      const key = `${booth.booth_id}_${date}`;
      if (!groups.has(key)) groups.set(key, {
        row: { ...booth, booking_date: date },
        blocked: confirmedIds.has(key),
      });
    }
  }
  if (groups.size > 10000) throw badRequest('More than 10000 candidate booth/date keys; narrow the request');
  const existingIds = await findExisting([...groups.keys()]);
  const matched = [...groups].filter(([docId]) => existingIds.has(docId));
  if (matched.length > 1000) throw badRequest('More than 1000 existing Firestore documents; narrow the request');
  const results = [];
  for (const [docId, { row, blocked }] of matched) {
    const result = { doc_id: docId, booth_id: row.booth_id, date: row.booking_date, booth_name: row.booth_name.trim() };
    if (blocked) result.result = 'active_booking';
    else if (dryRun) result.result = 'would_expire';
    else {
      try {
        result.result = await expire(docId, async () => {
          const latest = await query(`SELECT b.booking_status_id AS booking_status
            FROM btbooking_detail bd INNER JOIN btbooking b ON b.booking_id = bd.bd_booking_id
            WHERE bd.bd_booth_id = ? AND bd.bd_booking_date = ?`, [row.booth_id, row.booking_date]);
          // No daily booking history is eligible; only a confirmed booking blocks repair.
          return latest.some(r => active.has(Number(r.booking_status)));
        });
      } catch { result.result = 'error'; }
    }
    results.push(result);
  }
  const unmatched = [];
  for (const date of dates) for (const name of boothNames) {
    if (![...groups.values()].some(({row}) => row.booking_date === date && normalizeName(row.booth_name) === name)) unmatched.push({ date, booth_name: name });
  }
  const summary = {
    candidate_count: groups.size,
    firestore_matched_count: matched.length,
    document_missing_count: groups.size - matched.length,
    active_booking_count: results.filter(r => r.result === 'active_booking').length,
    would_expire_count: results.filter(r => r.result === 'would_expire').length,
    expired_count: results.filter(r => r.result === 'expired').length,
    error_count: results.filter(r => r.result === 'error').length,
  };
  return { summary, success: !results.some(r => r.result === 'error'), dry_run: dryRun, dates, results, unmatched };
}
async function findExistingDocuments(docIds, db) {
  const existing = new Set();
  if (!docIds.length) return existing;
  db = db || require('../config/firebase').firestore();
  const collection = db.collection('boothLocks');
  for (let offset = 0; offset < docIds.length; offset += 100) {
    const refs = docIds.slice(offset, offset + 100).map(id => collection.doc(id));
    const snapshots = await db.getAll(...refs);
    for (const snapshot of snapshots) if (snapshot.exists) existing.add(snapshot.id);
  }
  return existing;
}
async function expireDocument(docId, hasActiveBooking, db = require('../config/firebase').firestore()) {
  const ref = db.collection('boothLocks').doc(docId);
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) return 'document_missing';
    if (await hasActiveBooking()) return 'active_booking';
    tx.update(ref, { confirmed: false, status: 'expired' });
    return 'expired';
  });
}
module.exports = { normalizeDate, normalizeName, normalizeRequest, repair, expireDocument, findExistingDocuments };
