# Phase 1 deployment and rollback

The Node implementation is on branch v2; this change does not deploy production or publish
mobile binaries. The original Node checkout/deleted files and app main workspace are preserved.
App identity requests alone move to the Node host; booking/payment/picture URLs stay unchanged.

## Configuration and schema

Provision the existing compatible database, back it up using the existing operations procedure,
and set MYSQL_HOST/PORT/USER/PASSWORD/DATABASE. Supply SCMARKETPLUS_PII_KEY through secret
configuration using the same value as PHP; do not copy it into source or logs. Missing PII
configuration fails identity requests closed. Both existing identity tables must use InnoDB.
The runtime DB user needs DML on identity/support/audit tables, not DDL permissions.

Set PHASE1_SESSION_TTL_SECONDS (default 86400, max 86400). Configure IDENTITY_SMTP_HOST,
IDENTITY_SMTP_PORT (465 or 587), IDENTITY_MAIL_FROM and optional IDENTITY_SMTP_USER/IDENTITY_SMTP_PASSWORD.
The adapter enforces TLS, certificate verification and bounded timeouts. Real SMTP has not
been exercised by the automated suite. Enroll a synthetic UAT mailbox and verify delivery
before cutover; do not mark historical addresses as verified without ownership proof.

Configure MEMBER_IMAGE_DIRECTORY and MEMBER_IMAGE_BASE_URL for the existing approved HTTPS
media service. Files use generated names/private permissions. Ensure only the intended
service can read/serve them; no new public static server or production directory is created
by this change. Test upload and rollback cleanup with the actual media setup before cutover.

Behind a reverse proxy set TRUSTED_PROXY_CIDRS to the actual last-hop proxy addresses only,
for example `127.0.0.1/32,::1/128` for a same-machine nginx. Default is no trusted proxy.
Never set a trust-all forwarding policy. The edge must overwrite incoming forwarding headers.
Verify recorded source IPs and rate limits with two distinct clients before release.

Run the additive, idempotent migration against an explicit verified schema, using the
migration account rather than the runtime account:

```sh
npm run phase1:migrate -- --database <explicit-target-schema>
```

The runner verifies the connected schema and InnoDB prerequisites before applying 002–005.
It adds support tables/columns and the member guard row; no old member rows are modified or
old duplicate identities resolved. DDL auto-commits in MariaDB: on failure correct the reported
prerequisite/permissions then rerun; do not drop tables or reverse successful DDL blindly.
The isolated test setup uses only an explicit scmarketplus_phase1_test[_suffix] name.

## Cutover order and credential compatibility

1. Apply schema/configuration and run synthetic UAT with mail, proxy and media.
2. Build and validate the app with native Keychain/Keystore integration on Android and iOS;
   distribute the compatible app before switching identity traffic.
3. Move all twelve identity endpoints as a group. Block or route the old PHP identity writers
   to the authenticated implementation; other phases remain on PHP. Do not leave an anonymous
   PHP profile/password writer as an alternate path to the same records.
4. Validate login/resume/profile, verified recovery, stale logout, role/building and error/audit
   behavior. Monitor 401/409/429/5xx, SQL waits and SMTP failures without credential payloads.

New member passwords and reset passwords are scrypt hashes in phase1_credentials; the old
mb_Password becomes a non-credential sentinel. PHP cannot authenticate these accounts using
its original MD5-only login. Existing MD5 member and legacy staff passwords are verification
inputs only; new MD5 credentials are never created. Unsupported staff Argon2 formats fail
closed and require reset through the staff administration system. App sends raw passwords
only via HTTPS, stores bearer in OS secure storage, and never resumes with a stored hash.

The uniqueness guard covers Node member writers. Concurrent legacy PHP writes would bypass
it, so the identity-group cutover is a correctness prerequisite. A single transactional guard
also gives member login/update/reset a consistent lock order. It serializes these operations;
measure identity latency under representative load before opening production traffic.

## Audit, maintenance and rollback

phase1_audit is the dedicated Phase 1 audit sink. Successful identity changes and snapshots
are atomic; denied/error request metadata is persisted separately. No pool session variables
are used, so there is no inherited actor context to clear on pooled SQL connections.
Restrict audit reads/changes with database grants and existing retention/backup policy.
Snapshots exclude credentials and are encrypted with the PII codec. They are not a public API.

Rate-limit bucket rows older than one day can be removed by an existing off-peak maintenance
runner in bounded batches (`DELETE FROM phase1_rate_limits WHERE window_start <
UTC_TIMESTAMP()-INTERVAL 1 DAY LIMIT 1000`). Do not truncate audit/history tables.

Rollback should route identity to the previous compatible Node release and compatible app.
Do not roll back to anonymous PHP writers or restore old MD5 values after modern credentials
have been issued. Preserve all additive tables and audit records. Revoke affected sessions
with an authorized targeted incident procedure if necessary; never log token values.

Automated tests verify synthetic DB flows and additive migration reruns. Production cutover,
real email delivery, native binary build and Android/iOS device UAT are separate release gates
and have not been claimed as completed by source/contract tests.
