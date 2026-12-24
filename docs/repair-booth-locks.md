# RepairBoothLocks

POST `/api/RepairBoothLocks` (also `/api/RepairBoothLocks/index`).
This independent maintenance endpoint does not implement the API migration plan.

## Configuration

No Bearer authentication or token configuration is required for this endpoint.
Requests are anonymous; any caller able to reach the endpoint can submit dry runs and
apply repairs. Audit records identify the actor as anonymous, not a verified operator.
Uses the default MySQL/Firebase configuration; no request can select a database/project.

Dry-run is the default. Set `dry_run:false` to apply; no pause flag or extra endpoint-specific
environment configuration is required. MySQL and Firestore cannot commit atomically. The SQL
recheck inside the Firestore transaction cannot guarantee protection against simultaneous booking
or payment writes to MySQL. This temporary endpoint must not be treated as a concurrency-safe
replacement for the planned booking workflow.

## Request

```json
{
  "dates": ["21/08/2025", "26 สิงหาคม 2568"],
  "booth_names": ["FT01", "FT02"],
  "dry_run": true
}
```

Set `dry_run:false` to apply after reviewing the dry-run results.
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

1. Query booking names in status **3** for the requested dates first, joined through
   `btbooking_detail` and `btbooth`. Compare normalized requested names against that set per date.
2. Query booking history for those dates and look up matching names in `btbooth` to obtain exact IDs,
   including booths with no daily booking history. Consider every matched master booth on each requested date.
   A name present in the status-3 set for that day is skipped, including other historical booth IDs
   with the same normalized name. Only names absent from that day's status-3 set are eligible.
   Statuses 2 and 5 do not block repair. Booths without daily history are eligible; names absent from the master/history lookup remain unmatched.
3. Group eligible candidate rows by `bd_booth_id + date`, and use
   `<bb_Id>_<YYYY-MM-DD>` in collection `boothLocks`; duplicate history does not duplicate writes.
4. Read the Firestore document in a transaction, recheck SQL status for the exact booth/date and
   the day's confirmed-name set on every transaction attempt, then update only
   `confirmed:false, status:"expired"`. Empty SQL booking history does not block expiration.
5. Missing Firestore documents are reported and never created. MySQL rows are never changed.

If different booth IDs share the requested name, **all matching IDs in btbooth** are considered for
every requested date, even without booking history. A status-3 name on that date blocks every
candidate sharing that normalized name. No market scope is inferred. This can include IDs from
different markets or historical floor plans; inspect dry-run results before applying. The existing
1000-document limit remains; narrow the request if exceeded. Unknown names remain unmatched.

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
400: invalid input/limits; 405: unsupported method;
500: unexpected failure (details are not sent to clients).
An error does not roll back documents already repaired; rerunning is idempotent subject to new SQL checks.

Structured start/completion/failure logs use a request ID, an anonymous actor and per-document
outcomes, without tokens or member data. Operators must retain these logs using existing infrastructure.
Deploying the `v2` commit is required before the public URL is usable;
pushing code does not by itself deploy this endpoint.
