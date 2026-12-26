# NotexChat 2.0 — Authentication & Security Audit

> Defensive security audit of [`TON2400/NotexChat`](https://github.com/TON2400/NotexChat) (`a51210c`). No secrets were exposed, no destructive tests were performed, and no live production services were accessed.

## 1. Authentication System Analysis (v1)

- **Registration:** `POST /api/register` validates `{ username, password, inviteKey }` with Zod, maps username → `${username.toLowerCase()}@notexchat.local`, creates `auth.users` with `email_confirm: true`, consumes invite key via `consume_invite_key` RPC, then inserts into `profiles`.
- **Login:** Browser calls `supabase.auth.signInWithPassword()` directly. Sets HTTP cookies via `@supabase/ssr`.
- **Session management:** `middleware.ts` refreshes session via `supabase.auth.getUser()` on every non-static request.
- **Logout:** `POST /api/auth/logout` calls `supabase.auth.signOut()`.
- **User roles:** `'user' | 'admin'` stored in `public.profiles.role` (protected by `protect_profile_role` trigger).
- **User disabling:** Admin sets `ban_duration: "876000h"` in `auth.users`. Migration `005` added `profiles.disabled_at`, **but** `/api/admin/users` never writes to it!
- **Password recovery / OAuth / MFA:** Not implemented.
- **Username-as-synthetic-email quirk:** Because Supabase Auth requires email, NotexChat appends `@notexchat.local`. Appwrite Authentication also uses email/password natively (`account.createEmailPasswordSession`), so this exact synthetic email pattern can be reused cleanly in v2 (or hidden behind server route handlers).

---

## 2. Security Findings (Current Code at `a51210c`)

### Findings Summary

| Severity | Count | Status |
| --- | --- | --- |
| **Critical** | 0 active in code (2 mitigated in `005`, live DB unverified) | `AdminSigma101` & `messages_own_update` remediated in `005` |
| **High** | 5 | Active in current `src/` code |
| **Medium** | 5 | Active in current `src/` code |
| **Low** | 3 | Active in current `src/` code |
| **Informational** | 2 | Architectural notes |

---

### High Severity Findings

#### H-01 — Non-atomic registration & missing pre-check in `/api/register` *(Confirmed)*
- **Location:** `src/app/api/register/route.ts` lines 12–34.
- **Evidence:** Creates `auth.users` (line 12) *before* checking invite key (line 21). `consume_invite_key` commits `used_count + 1` before `profiles.insert` (line 28). Migration `005` added `check_registration_eligibility` & `complete_user_registration`, **but `route.ts` was never updated to call them.**
- **Impact:** Attackers without a valid key can spam `auth.users` creation/deletion; a failed `profiles.insert` permanently burns a single-use invite key.
- **Remediation (v2):** Validate username availability & invite key *before* calling `users.create()`. Perform `invite_keys.usedCount` increment + `profiles` creation inside an Appwrite TablesDB **Transaction**. Delete the Auth user if the transaction fails.

#### H-02 — Admin disabling does not update `profiles.disabled_at` *(Confirmed)*
- **Location:** `src/app/api/admin/users/route.ts` lines 23–25.
- **Evidence:** Calls `service.auth.admin.updateUserById(body.userId, { ban_duration: ... })` without updating `profiles.disabled_at`.
- **Impact:** Existing JWTs held by a disabled user continue to pass migration `005`'s `is_active_user()` RLS check until JWT expiration, allowing continued DB reads and Realtime listening.
- **Remediation (v2):** Use Appwrite `users.updateStatus(userId, false)` (blocks Auth immediately) **and** set `profiles.disabledAt` (and revoke active sessions with `users.deleteSessions(userId)`).

#### H-03 — Admin self-lockout (delete, disable, demote self) *(Confirmed)*
- **Location:** `src/app/api/admin/users/route.ts` lines 15–31; `src/components/admin-dashboard.tsx` line 14.
- **Evidence:** No check preventing `body.userId === currentAdmin.id`.
- **Impact:** An admin can permanently delete, disable, or demote themselves, locking out administration.
- **Remediation (v2):** Reject self-delete/self-disable/self-demote server-side with `400`, and disable those buttons in the UI for the active admin.

#### H-04 — Protected API routes return HTML `307` redirects instead of `401`/`403` JSON *(Confirmed)*
- **Location:** `src/lib/auth/server.ts` lines 13–23; used by all protected `src/app/api/**/route.ts`.
- **Evidence:** `requireUser()` and `requireAdmin()` invoke Next.js `redirect("/login")` / `redirect("/chat")`.
- **Impact:** Unauthenticated/unauthorized API clients receive `307` HTML redirects instead of standard `401`/`403` JSON, breaking client `response.json()` parsing and API contracts.
- **Remediation (v2):** Separate `requirePageUser()`/`requirePageAdmin()` (redirect) from `requireApiUser()`/`requireApiAdmin()` (return `401`/`403` JSON).

#### H-05 — Direct database `INSERT` bypasses `/api/messages` audit metadata logging *(Confirmed)*
- **Location:** `supabase/migrations/005_security_and_reliability_fixes.sql` line 211; `src/app/api/messages/route.ts` lines 12–24.
- **Evidence:** `authenticated` has `insert (conversation_id, sender_id, content)` directly on `public.messages`. Additionally, `POST /api/messages` does not check the error returned from `service.from("message_metadata").insert(...)`.
- **Impact:** A user can insert messages directly from browser DevTools without recording `sender_ip_hash`/`user_agent`.
- **Remediation (v2):** Give **zero** client write permissions on Appwrite `messages`. All inserts go strictly through `POST /api/messages` (server API key), writing `messages` + `message_metadata` inside a TablesDB Transaction.

---

### Medium Severity Findings

#### M-01 — No Same-Origin CSRF check on cookie-authenticated mutations *(Confirmed)*
- **Location:** All `POST`/`PATCH` routes in `src/app/api/**`.
- **Evidence:** No `Origin` vs `Host` verification. Relies solely on browser cookie `SameSite` defaults.
- **Remediation (v2):** Set `sameSite: "lax"` (or `"strict"`), `httpOnly: true`, `secure: true` on session cookies **and** verify `Origin` header matches `Host` on all state-changing API routes.

#### M-02 — No rate limiting / spam protection on auth or message endpoints *(Confirmed)*
- **Location:** `src/app/api/register/route.ts`, `src/app/api/messages/route.ts`, `src/app/api/conversations/route.ts`.
- **Evidence:** Server routes use service-role/admin keys and have no app-level rate limiting. Note: Appwrite rate limits apply to **Client SDKs only**, NOT Server SDK calls with an API key!
- **Remediation (v2):** Implement lightweight server-side rate limiting on `/api/register`, `/api/login` (if proxied through API route), and `/api/messages` (per-IP / per-user sliding window). Note Appwrite's limitation in `OPEN_QUESTIONS.md` if serverless memory is ephemeral.

#### M-03 — Plaintext invite keys stored in DB & returned in admin GET *(Confirmed)*
- **Location:** `src/app/api/admin/invites/route.ts` line 8; `supabase/migrations/001_initial_schema.sql` line 16.
- **Evidence:** `invite_keys.key` is stored and returned as plaintext.
- **Impact:** DB read exposure or admin screenshot leaks active unused invite keys.
- **Remediation (v2):** Store `keyHash` (SHA-256) + `keyHint` (last 4 chars). Show the plaintext key **once** upon creation.

#### M-04 — Unvalidated `expiresAt` and `key` in `/api/admin/invites` & `otherUserId` in `/api/conversations` *(Confirmed)*
- **Location:** `src/app/api/admin/invites/route.ts` lines 15–22; `src/app/api/conversations/route.ts` line 34.
- **Evidence:** `invites` uses manual `if` checks instead of Zod and passes raw `body.expiresAt` to Postgres. `conversations` checks `!body?.otherUserId` without UUID/ID format validation.
- **Remediation (v2):** Validate **every** API request body with Zod schemas.

#### M-05 — No current-password verification on password change *(Confirmed)*
- **Location:** `src/app/api/profile/route.ts` lines 14–19.
- **Evidence:** Calls `supabase.auth.updateUser({ password })` directly without requiring the user's current password.
- **Impact:** A hijacked or unattended browser session can silently lock out the real user by changing the password.
- **Remediation (v2):** Use Appwrite `account.updatePassword(newPassword, oldPassword)` which natively enforces current password verification!

---

### Low Severity Findings

#### L-01 — Potential `user_agent` / header unbounded storage in `message_metadata` *(Confirmed)*
- **Location:** `src/app/api/messages/route.ts` lines 21–23.
- **Evidence:** Stores raw `user-agent` and `sec-ch-ua-platform` headers without length truncation.
- **Remediation (v2):** Truncate `userAgent` to 512 chars and `platform` to 64 chars (also enforced by Appwrite column sizes).

#### L-02 — Spoofable `x-forwarded-for` IP header *(Potential Risk)*
- **Location:** `src/app/api/messages/route.ts` line 15.
- **Evidence:** Takes the leftmost IP of `x-forwarded-for` unconditionally. Behind non-stripping proxies this can be spoofed by clients.
- **Remediation (v2):** Confirm which IP header Appwrite Sites sets/overwrites, and prefer the platform-verified header.

#### L-03 — No security headers configured in `next.config.ts` *(Confirmed)*
- **Location:** `next.config.ts`.
- **Evidence:** Missing `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, CSP.
- **Remediation (v2):** Add baseline security headers in `next.config.ts`.

---

### Informational / Previously Remediated

#### I-01 — Remediated in `005`: `AdminSigma101` & `messages_own_update`
- Verified in `supabase/migrations/004_seed_global_chat.sql` and `005_security_and_reliability_fixes.sql`: `AdminSigma101` is removed from source code and deleted in `005`; `messages_own_update` and `messages_own_delete` are dropped in `005`; `is_conversation_member` is restricted to `target_user = auth.uid()` in `005`. **Live DB state remains unverified.** (Not applicable to v2 since v2 starts with a fresh Appwrite DB.)

#### I-02 — XSS Protection
- All message rendering in `ChatRoom` uses React JSX text interpolation (`{message.content}`), with no `dangerouslySetInnerHTML`. React escapes HTML by default. **Confirmed safe in v1; maintain in v2.**

---

## 3. Appwrite Authentication & Security Mapping

| Concern | Appwrite Cloud Implementation |
| --- | --- |
| Password hashing & sessions | Native Appwrite Auth (`account.createEmailPasswordSession`) stored in `httpOnly`, `secure`, `sameSite: "lax"` cookie via `node-appwrite` SSR pattern |
| Disabled users | `users.updateStatus(userId, false)` + `users.deleteSessions(userId)` + `profiles.disabledAt` |
| Password change | `account.updatePassword(newPassword, oldPassword)` (native old-password verification) |
| Privileged operations | `createAdminClient()` with server-only `APPWRITE_API_KEY` (never prefixed `NEXT_PUBLIC_`) |
| Role enforcement | Check `profiles.role === 'admin'` on server inside `requireApiAdmin()` / `requirePageAdmin()` |
| Conversation / message isolation | Row-level `Permission.read(Role.user(id))` on direct conversations & their messages; `Role.users()` on global; zero client write permissions |
| Realtime authorization | Appwrite Realtime automatically enforces row-level `read` permissions before delivering events |
| Atomic invite redemption | `TablesDB` Transactions API (`createTransaction` → stage `invite_keys` increment & `profiles` create → `updateTransaction` commit) + compensating `users.delete()` if tx fails |
| Rate limiting | Client SDK requests hit Appwrite Cloud limits natively; Server API-key requests bypass them → add custom rate limit checks on sensitive Next.js API routes |
| Security headers | Configured in `next.config.ts` |
