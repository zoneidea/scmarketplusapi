# Phase 1 identity foundation

The Phase 1 integration database is `scmarketplus_phase1_test`. Initialize it locally using
`tests/support/setupPhase1Database.sql`, then run
`database/migrations/phase1/002_identity_support.sql` against that schema explicitly.
The integration test verifies the connected schema before opening a transaction.
It uses synthetic actor IDs and rolls back its writes.

```sh
PHASE1_TEST_DATABASE=scmarketplus_phase1_test node --test tests/integration/phase1-auth.test.js
node --test tests/contracts/CheckUserName.test.js tests/unit/authScope.test.js
```

`createMemberRouter` implements the PHP CheckUserName envelope. It accepts JSON with
`UserName` and returns HTTP 200 with `status`, `message` and `data`.
For known input, `data` is a boolean indicating whether the username is available.
The contract test exercises the route over HTTP with synthetic fixtures.
The router is available for tests. Production routing awaits the identity rollout.

Session tokens are random and addressed in SQL by their SHA-256 digests. There is one
session per account, so issuance replaces the previous token. The caller supplies a
lifetime of at most 24 hours. Authorization resolves account status and staff scope
from the database on each request. Audit inserts store a request ID, action, actor and
outcome. Callers pass the same connection as their business transaction so a rollback
also rolls back successful action audit records.

The isolated member identity router exposes POST `/TokenMember`, `/Logout`, and
`/RequestDelMember`. Mount it during Phase 1 integration. These operations accept
a member session and check `member_id`, `mb_Id`, or `MemberID`, respectively,
against the authenticated account. Responses use the legacy status/message/data
envelope. Authorization failures use HTTP 401 or 403. TokenMember omits the FCM
token from its response, and logout and account closure clear the stored FCM token.
Logout revokes the active session, and account closure marks the account as F.

Run the HTTP and database contract with the isolated schema:

```sh
PHASE1_TEST_DATABASE=scmarketplus_phase1_test node --test tests/contracts/memberIdentity.test.js
```
