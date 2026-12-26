# Phase 1 identity API

The application mounts all twelve endpoints below at `https://api.scmarketplus.com/api`.
All use POST JSON and also accept `/index` after the existing name. Other methods return
400. The envelope remains `{status,message,data}`; `status` is `success` or `failed`.
There is no `/v2` prefix: `v2` is the Git branch. See
[deployment and credential transition](../operations/phase1-auth-transition.md).

| Endpoint | Authentication | Request | Successful data |
|---|---|---|---|
| CheckLogin | Public credential login; Bearer for resume | `{UserName,Password,Token?,uuid?,deviceName?,Controller?}` or `{}` for resume | `[memberProfile]` |
| SystemLogin | Public credential login; staff Bearer for resume | `{UserName,Password}` or `{}` for resume | `[staffProfile]` |
| CheckUserName | Public | `{UserName}` | boolean, true means available |
| MemberRegister | Public | fields below, MemberType `01`/`02` | memberProfile; status N |
| MemberNewRegister | Public | `{MemberType,UserName,Password,token?,acceptStatus?}`; optional IDCard/profile fields | memberProfile; status B |
| MemberUpdate | Member Bearer, same MemberID | `{MemberID,...profileFields}` | `[memberProfile]` |
| TokenMember | Member Bearer, same member_id | `{member_id,token}` | null |
| Logout | Matching member/staff Bearer | `{mb_Id}` or staff `{tb_id}` | null |
| RequestDelMember | Member Bearer, same MemberID | `{MemberID}` | null; soft state F |
| CreateTempPassword | Public; only verified email eligible | `{UserName}` | null, non-enumerating acknowledgement |
| ForgetPassword | Public; only verified email eligible | `{Email}` | null, same acknowledgement |
| ResetPassword | Single-use emailed proof | `{ResetToken,Password}` | null |

## Authentication

Send the plaintext password over HTTPS; do not pre-hash it. Login success returns a random
43-character opaque bearer in `X-Session-Token`, never the JSON body. Subsequent protected
requests send `Authorization: Bearer <session>`. Resume uses the same login endpoint and
Bearer with an empty object. Both headers `X-Session-Token` and `X-Request-ID` are CORS-exposed.
Responses disable caching. Session digests, not bearer values, are stored in MySQL.

TTL defaults to 86400 seconds and is configurable with `PHASE1_SESSION_TTL_SECONDS`, integer
1–86400; no sliding renewal. Members have one active Node session: a credential login while
it is active is rejected; logout/recovery/expiry permits a new login. Staff login rotates its
session. Account status and staff role/building are rechecked on each authenticated request.
Member A/B/Y are allowed; N/D/F are denied. Staff status Y and roles 4/5 are required; role
names/building come from the database. Staff cannot edit member profiles through MemberUpdate.

Credential failures retain the legacy HTTP 200 failed envelope. Invalid/revoked/expired bearer
returns 401, another account ID 403, invalid fields/proof 400, duplicate username/IDCard 409,
body too large 413, abuse 429, unavailable configuration/mail/audit 503 and unexpected failure
500. Errors do not expose SQL/stack details. Logout is idempotent for an already-revoked,
well-formed bearer and does not revoke a later session.

## Registration and profile fields

`MemberRegister` requires `MemberType`, `UserName`, `Password`, `IDCard`.
Person type 01 also requires `Name`; company type 02 requires `CompanyName`,
`IDCorporate`, `Address`, `ReceiptID`.
`Name` represents the contact for a company; CompanyName represents the company name.
MemberNewRegister preserves its original minimal registration contract; IDCard is optional
there, and when supplied is subject to the same duplicate guard.

Supported profile fields: Name, FirstName, LastName, IDCard, ImageIdCard, Tel, Line, Email,
MemberType, CompanyName, IDCorporate, Address, Soi, Road, Tumbon, Amphur, Province, Zipcode,
Country, BranchID, BranchName, ReceiptName, ReceiptID, ReceiptImage, ReceiptOffice,
ReceiptTel, ReceiptEmail, AccountName, AccountTel. UserName is fixed after registration.
Usernames are nonempty and at most 25 characters. New/reset passwords are 12–128 characters.
Existing credentials continue to verify using the legacy verifier; no new MD5 credentials
are created. MemberUpdate does not accept a password change: use verified email recovery.

IDCard must be a string containing 13 digits after removing spaces/hyphens and translating
Thai digits. It is checked against all member records, including encrypted legacy values;
Update excludes its own account. Concurrent Node member writes share a transactional guard.
A username availability check does not reserve that name. Registration checks again in the
same guarded transaction. Existing duplicate/history records are not repaired or removed.

Absent/empty update fields preserve existing values. Null/non-string supplied fields are
rejected. Images accept canonical base64 JPEG/PNG up to 5 MiB each, or the unchanged stored
image value. New filenames are server-generated; failed transactions remove only files
created by that request. Configure the image directory and HTTPS base URL before uploads.
Total JSON limit is 15 MiB for the three member-write routes, 16 KiB for the other nine.

Profiles omit password/hash, FCM token, device/UUID and email lookup hash. PII uses the existing
PHP `encv1:` representation on write and is decrypted for the authenticated profile response.
Staff profiles omit password and ID card. These are deliberate security differences from PHP,
not byte-for-byte response parity.

## Email verification and recovery

Save the email first, then send an authenticated request:

```json
{"MemberID":123,"VerifyEmail":true}
```

A token is sent to that account's stored email; the response is the normal success envelope
with null data. Repeat requests while its 15-minute challenge is active do not send another
message. Confirm using the token received out of band:

```json
{"MemberID":123,"EmailVerificationToken":"<token-from-email>"}
```

Confirmation is one-use and bound to member/current email hash. Changing the email invalidates
verification and outstanding verification/reset challenges. Historical email addresses are
not treated as verified automatically. No password or verification token is returned by API.

```json
{"Email":"synthetic@example.invalid"}
```

Send that body to ForgetPassword (or `{UserName}` to CreateTempPassword). Known/unknown and
unverified accounts receive the same acknowledgement. An eligible account receives a random
15-minute ResetToken; a repeat while active does not send another. Delivery failure preserves
its existing password and removes the undelivered challenge. The acknowledgement does not
prove delivery; delivery failures are audited. Redeem with:

```json
{"ResetToken":"<token-from-email>","Password":"<new-password-12-to-128-characters>"}
```

Redemption consumes the proof, writes a scrypt credential, invalidates the old PHP credential,
clears device/login flags, revokes the Node session and audits atomically. Reuse/expired proof
fails. No username-only reset, fixed password or API-returned temporary password is supported.

## Audit, abuse controls and tests

With the identity configuration available, each recognized request has a server UUID and an audit row, including unsupported methods,
parser failures and denials. Authenticated mutations and their encrypted before/after snapshots
share a database transaction. Passwords, hashes, tokens, authorization and raw image fields
are excluded from usable audit payloads; PII snapshots are encrypted. Request method, route,
IP and claimed channel are recorded. `X-Client-Channel: ios|android|web` is metadata, not proof.
Only configured proxy IPs/CIDRs are trusted for the forwarding chain.

Database-backed limits apply across instances: 120 identity requests per IP per 15 minutes,
and 10 credential/recovery attempts per normalized account/key per 15 minutes. Authenticated
resume is not a password attempt. Random reset proofs are 256-bit and also subject to these
limits. Use the operational retention procedure for rate buckets and restricted audit access.

```sh
PHASE1_TEST_DATABASE=scmarketplus_phase1_test npm run test:phase1:setup
PHASE1_TEST_DATABASE=scmarketplus_phase1_test npm run test:phase1
npm run check
```

All integration data is synthetic. Test guards refuse an unexpected schema. Tests use fake
mail and never call Firebase/payment gateways. Twelve named contract files cover canonical
and index routes, with additional lifecycle/concurrency/security tests. This evidence does
not replace native-device UAT or production SMTP/delivery verification.
