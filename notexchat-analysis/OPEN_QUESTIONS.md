# NotexChat 2.0 — Open Questions & Decisions Required

Items that cannot be safely assumed from the source code and require project owner confirmation before Phase 2 implementation begins.

## 1. Product & UX Decisions

| # | Question | Context | Options |
| --- | --- | --- | --- |
| Q-01 | **UI language standardization:** Should NotexChat 2.0 keep the mixed Thai/English style from v1, go 100% Thai, or 100% English? | v1 uses Thai for most labels/errors (`เข้าสู่ระบบ`, `ผู้ใช้งาน`, `ตั้งค่า`) and English for `Username`, `Password`, `Global chat`, `Admin dashboard`, `Role`, `Status`, `Key`. | (a) Preserve v1 mixed wording (b) Full Thai (c) Full English |
| Q-02 | **Invite key plaintext visibility:** Confirm storing only SHA-256 `keyHash` + `keyHint` (shown once on creation)? | Safer against DB leaks, but admins cannot re-copy an old key after closing the creation modal. | (a) Hashed, show once *(recommended)* (b) Plaintext (like v1) |
| Q-03 | **Message display name behavior:** Should old messages show the sender's display name *at the time they were sent* (snapshot), or always reflect their *current* display name? | Denormalizing `senderName` eliminates N+1 Realtime queries. Refreshing on profile update is extra work. | (a) Snapshot at send time *(recommended, simplest)* (b) Always current name (join/cache map) |
| Q-04 | **Display expired/deleted message policy:** Confirm exact 1-year retention with daily cron deletion (same as v1)? | No user-facing message delete/edit exists in v1 or `005`. | (a) 1 year, daily cleanup *(same as v1)* (b) Different retention period |
| Q-05 | **Keep `message_metadata` audit logging?** | v1 records HMAC-SHA256 IP hash, User-Agent, `client_type`, `platform` for every sent message (write-only, no admin viewer UI yet). | (a) Keep write-only (same as v1) (b) Add admin viewer UI (c) Remove |
| Q-06 | **Password change requirement:** Confirm requiring current password (`oldPassword`) when changing password in `/settings`? | Appwrite's `account.updatePassword(new, old)` supports this natively and prevents unattended-session lockout. | (a) Require current password *(recommended)* (b) Match v1 (no current password) |

## 2. Technical & Infrastructure Decisions

| # | Question | Context |
| --- | --- | --- |
| Q-07 | **Appwrite Cloud region & plan:** Which Appwrite Cloud region and plan (Free vs Pro) will be used? | Affects endpoint URL, Realtime connection limit (250 vs 500), monthly messages (2M vs 6M), and transaction op limit (100 vs 1,000). |
| Q-08 | **Custom domain & trusted IP header on Appwrite Sites:** What domain will be deployed, and which request header does Appwrite Sites set/overwrite for the client's real IP? | Needed for accurate HMAC IP hashing (avoiding spoofable `x-forwarded-for`) and CSRF `Origin` validation. |
| Q-09 | **Server-side rate limiting backend:** Because Appwrite Cloud rate limits apply only to Client SDKs (not Server API-key calls), what level of rate limiting is desired for `/api/auth/*` and `/api/messages`? | Options: (a) Simple in-memory sliding window per instance *(zero deps, best-effort on multi-instance)*, (b) Appwrite TablesDB rate-limit table *(persistent, adds 1 DB read/write per request)*, (c) External Redis/Upstash *(adds dependency)*. |
| Q-10 | **Realtime auth strategy (`httpOnly` cookie vs short-lived JWT):** Confirm Option A (`httpOnly` session cookie + `GET /api/auth/realtime-token` returning a 15-min Appwrite JWT via `account.createJWT()`)? | Keeps session secret out of JS while letting the browser connect to Appwrite Realtime. |
| Q-11 | **Appwrite `invite_keys` delete action:** Should `/admin` also allow permanently deleting an invite key, or only disabling/enabling it like v1? | v1 only has disable/enable toggle. |
| Q-12 | **GitHub repo initialization:** Should Phase 2 initialize git inside `C:\Users\HP\Desktop\NotexChatV2` with remote `https://github.com/TON2400/NotexChatV2.git`? | Currently the directory is not a git repo (per Phase 1 rules, we did not initialize it). |

## 3. Unverified Items From Phase 1 (Cannot Be Verified Without Live Access)
- Whether `AdminSigma101` was ever redeemed in the **old** production Supabase database (owner should verify independently in Supabase if that project is still live).
- Whether `pg_cron` was active in the **old** Supabase project.
- Browser-based visual rendering of v1 (`UI_UX_SPEC.md` was verified from source code only; no dev server was started).
- Runtime performance / Lighthouse scores (no benchmarks were executed).
