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
maximum 1000 normalized combinations, 10000 candidate booth/date keys and 1000 existing Firestore
documents. The document limit is checked AFTER Firestore existence filtering, not against every
same-name master ID. Duplicate inputs are collapsed.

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

1. Query status-3 bookings for the requested dates. Identify confirmed bookings by exact
   `bd_booth_id + booking_date`, never by name alone: the same name may belong to different markets.
2. Query booking history and the booth master to resolve requested normalized names to candidate IDs,
   including booths with no booking history. Names absent from both lookups remain unmatched.
3. Build exact `<bb_Id>_<YYYY-MM-DD>` keys and read `boothLocks` using batched `getAll` (100 refs per
   batch). Both dry-run AND apply first retain only keys whose Firestore documents actually exist.
   Missing documents contribute only to a summary count, not thousands of eligible result rows.
4. For each existing document, skip if its exact booth ID/date has status 3. Otherwise dry-run reports
   `would_expire`; it does not write. Status 2/5 and no daily history remain eligible as requested.
5. Apply reads the same exact document in a Firestore transaction, rechecks SQL status for that exact
   booth/date on retries, then updates only `confirmed:false, status:"expired"`. If the document
   disappeared after discovery, return `document_missing`; never create a replacement.

The results array contains only documents found in Firestore at discovery, with canonical MySQL
names. Different IDs with the same name are checked independently, so status 3 on one ID does not
block another ID. Candidate lookup may include other markets, but only existing exact Firestore
keys survive. No market scope is inferred. Discovery read failure aborts before ANY apply writes.

`summary` separates `candidate_count`, `firestore_matched_count`, `document_missing_count`,
`active_booking_count`, `would_expire_count`, `expired_count`, and `error_count`.
`document_missing_count` counts absent keys at initial discovery; a document deleted later appears
as `document_missing` in results. `unmatched` means no MySQL booth-name candidate, not a missing
Firestore document. Existing documents can legitimately still exceed the number of input names;
the API does not invent a one-name/one-ID rule or arbitrarily choose a market.

## Response

```json
{
  "request_id": "server-generated-uuid",
  "success": true,
  "dry_run": false,
  "dates": ["2025-08-21"],
  "results": [{"doc_id":"15095_2025-08-21","booth_id":15095,"date":"2025-08-21","booth_name":"FT01","result":"expired"}],
  "unmatched": [],
  "summary": {"candidate_count":140,"firestore_matched_count":1,"document_missing_count":139,"active_booking_count":0,"would_expire_count":0,"expired_count":1,"error_count":0}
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
