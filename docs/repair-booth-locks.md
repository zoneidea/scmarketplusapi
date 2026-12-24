# RepairBoothLocks

POST `/api/RepairBoothLocks` (also `/api/RepairBoothLocks/index`).
This independent maintenance endpoint does not implement the API migration plan.

## Configuration and authorization

Set a dedicated `BOOTH_REPAIR_API_TOKEN` of at least 32 characters through server secret configuration.
Send `Authorization: Bearer <BOOTH_REPAIR_API_TOKEN>`. Do not put the secret in a URL or commit it.
Uses the default MySQL/Firebase configuration; no request can select a database/project.

Dry-run is the default. Before applying, pause **all** booking, admin booking, payment callback and
expiry writers (queue callback delivery safely), then set `BOOTH_REPAIR_WRITERS_PAUSED=true`.
Reset that flag before resuming writers. The flag is an operator assertion; it does not pause anything.
Without it, `dry_run:false` returns 409. MySQL and Firestore cannot commit atomically; the existing
writers do not share a transaction/lease with this endpoint. Rechecking SQL inside the Firestore
transaction reduces stale updates but does not make concurrent cross-database repairs atomic.
Do not apply while any such writer is still running.

## Request

```json
{
  "dates": ["21/08/2025", "26 สิงหาคม 2568"],
  "booth_names": ["FT01", "FT02"],
  "dry_run": true
}
```

Set `dry_run:false` to apply after reviewing the dry-run results and pausing writers.
Every date/name combination is considered. Dates: 1–31 input strings; names: 1–100;
maximum 1000 normalized combinations or matched Firestore documents. Duplicate inputs are collapsed.

Dates accept year-first YYYY-MM-DD (also / or .), day-first DD/MM/YYYY (also - or .),
Thai/English full or abbreviated month names, Thai digits and Buddhist years. Numeric day-first
inputs such as 08/09/2025 mean **8 September**. Four-digit years are required; impossible dates,
relative expressions, unknown formats and timestamps are rejected (400), never guessed.
Output dates use YYYY-MM-DD Gregorian years 1900–2199. Arbitrary ambiguous date text cannot safely
be interpreted without a defined convention.

Names normalize Unicode NFKC, Thai digits, whitespace and case, and match the actual `bb_Name`.
Thai names stay Thai; English names stay English. No speculative translation/transliteration or
removal of meaningful words/numbers (e.g. `บูธ16` is not assumed to equal `16`). Results return
canonical database names. Unknown names are reported, not created or guessed.

## Selection and safety rules

1. Start from `btbooking_detail.bd_booking_date`, join `btbooking` and `btbooth`, then match names.
2. Group history by exact `bd_booth_id + date`. If **any** row has status 2, 3 or 5, skip that document.
   Filtering only `status != 3` would incorrectly let an old expired row unlock an active booking.
3. Without an active booking, use `<bb_Id>_<YYYY-MM-DD>` in collection `boothLocks`.
4. Read the Firestore document in a transaction, recheck SQL status on every transaction attempt,
   then update only `confirmed:false, status:"expired"`. Missing SQL evidence is skipped.
5. Missing Firestore documents are reported and never created. MySQL rows are never changed.

If different booth IDs share the requested name and have bookings on the requested date, **all**
those IDs are considered independently. The request is intentionally date/name scoped, not market
scoped. Inspect dry-run if that is broader than intended. A booth with no booking details for the
requested date is unmatched; this endpoint does not scan all booths to invent candidate IDs.

## Response

```json
{
  "request_id": "server-generated-uuid",
  "success": true,
  "dry_run": false,
  "dates": ["2025-08-21"],
  "results": [{"doc_id":"15095_2025-08-21","booth_id":15095,"date":"2025-08-21","booth_name":"FT01","result":"expired"}],
  "unmatched": []
}
```

Per-document result: `active_booking`, `would_expire`, `expired`, `document_missing`, or `error`.
200: completed (including skips/unmatched); 207: some documents failed (`success:false`, inspect results).
400: invalid input/limits; 401: bearer invalid; 405: unsupported method; 409: writers not confirmed paused;
503: secret not configured; 500: unexpected failure (details are not sent to clients).
An error does not roll back documents already repaired; rerunning is idempotent subject to new SQL checks.

Structured start/completion/failure logs use a request ID, a dedicated operator principal and per-document
outcomes, without tokens or member data. Operators must retain these logs using existing infrastructure.
Deploying the `v2` commit and setting the environment values is required before the public URL is usable;
pushing code does not by itself deploy this endpoint.
