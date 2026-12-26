# NotexChat 2.0 — Feature Inventory

Every feature verified from the source repository [`TON2400/NotexChat`](https://github.com/TON2400/NotexChat) (`a51210c`). No unimplemented or speculative features have been invented.

## Summary Table

| # | Feature | Permissions | Status |
| --- | --- | --- | --- |
| 1 | Invite-Key Registration | Public (valid invite key required) | Partially implemented (app code ignores atomic RPC in `005`) |
| 2 | Username + Password Login | Public | Fully implemented |
| 3 | Logout | Authenticated | Fully implemented |
| 4 | Root Redirect (`/`) | Public / Authenticated | Fully implemented |
| 5 | Sidebar Navigation & Conversation List | Authenticated (active) | Fully implemented |
| 6 | Global Chat | Authenticated (active) | Fully implemented (reliability bugs) |
| 7 | User Directory | Authenticated (active) | Fully implemented |
| 8 | Start / Reuse 1-to-1 Direct Chat | Authenticated (active) | Fully implemented |
| 9 | Send Text Message + Audit Metadata | Authenticated (active, member) | Partially implemented (metadata bypassable via direct DB insert; duplicate-send bug) |
| 10 | Realtime Message Delivery | Authenticated (active, member) | Partially implemented (race condition, N+1 sender lookup, no reconnect catch-up) |
| 11 | Message History Pagination (50/page) | Authenticated (active, member) | Partially implemented (same-ms tie bug, hides button on error) |
| 12 | Automatic 1-Year Message Expiration | System (cron / RLS) | Unverified (depends on `pg_cron` in live DB) |
| 13 | Update Display Name | Authenticated (active, own profile) | Fully implemented (no UI refresh of sidebar profile) |
| 14 | Change Password | Authenticated (active, own account) | Fully implemented (no current password check) |
| 15 | Admin: Create Invite Key | Admin (active) | Fully implemented (weak validation on `expiresAt`/`key`) |
| 16 | Admin: List & Toggle Invite Keys | Admin (active) | Fully implemented (no delete action) |
| 17 | Admin: List Users | Admin (active) | Partially implemented (`perPage: 100` cap, ignores `profiles.disabled_at`) |
| 18 | Admin: Disable / Enable User | Admin (active) | Partially implemented (doesn't update `profiles.disabled_at`, allows self-disable) |
| 19 | Admin: Change User Role | Admin (active) | Partially implemented (allows self-demotion) |
| 20 | Admin: Delete User | Admin (active) | Partially implemented (allows self-deletion, no confirmation dialog) |
| 21 | Responsive Mobile Drawer Navigation | Authenticated | Fully implemented |

**Total features identified: 21** (no file uploads, read receipts, typing indicators, search, notifications, message editing/deletion UI, OAuth, or password recovery exist in v1).

---

## Detailed Feature Specifications

### 1. Invite-Key Registration
- **Purpose:** Onboard users strictly via admin-issued invite keys with role assignment (`user` or `admin`).
- **Workflow:** User visits `/register` → enters `username` (3–32 chars, `[a-zA-Z0-9._-]+`), `password` (8–128 chars), and `inviteKey` → `POST /api/register` → client signs in immediately via `signInWithPassword` → redirects to `/chat`.
- **Identity mapping:** `src/lib/auth/identity.ts` maps `username` to synthetic email `${username.toLowerCase()}@notexchat.local`.
- **Components / API / DB:** `src/app/(auth)/register/page.tsx`, `src/app/api/register/route.ts`, `src/lib/validation/schemas.ts`, tables `invite_keys`, `profiles`, `auth.users`, RPCs `consume_invite_key` (used), `check_registration_eligibility` & `complete_user_registration` (unused in app code).
- **Known limitations:** Creates `auth.users` before validating invite key; burns `used_count` if `profiles` insert fails; no `try/catch` in client submit handler; no password confirmation field; no rate limiting.

### 2. Username + Password Login
- **Purpose:** Authenticate existing users with username & password.
- **Workflow:** User visits `/login` → enters username & password → browser calls `supabase.auth.signInWithPassword({ email: identityEmail(username.trim()), password })` → redirects to `/chat` via `router.replace("/chat")`.
- **Components / API / DB:** `src/app/(auth)/login/page.tsx`, `src/lib/supabase/client.ts`, `src/lib/auth/identity.ts`, Supabase Auth.
- **Known limitations:** No `try/catch` on login submit; no `router.refresh()` after login; generic error `"ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง"` (good for preventing enumeration); no rate limiting in app code.

### 3. Logout
- **Purpose:** End the current user session and clear cookies.
- **Workflow:** Click `"ออกจากระบบ"` in sidebar → `POST /api/auth/logout` → `supabase.auth.signOut()` → `router.replace("/login")` + `router.refresh()`.
- **Components / API:** `src/components/main-shell.tsx`, `src/app/api/auth/logout/route.ts`.
- **Known limitations:** No CSRF `Origin` check; no error handling if logout request fails.

### 4. Root Redirect (`/`)
- **Purpose:** Route authenticated users to `/chat` and unauthenticated users to `/login`.
- **Workflow:** Server Component calls `getCurrentProfile()`, redirects based on `user`.
- **File:** `src/app/page.tsx` (`dynamic = "force-dynamic"`).
- **Known limitation:** Checks `user` rather than `user && profile`, so a disabled user (with `profile === null` under migration `005`) redirects to `/chat`, which then redirects back to `/login`.

### 5. Sidebar Navigation & Conversation List
- **Purpose:** Show brand link, `Global chat`, user's direct conversations, profile summary, and links to `/users`, `/settings`, `/admin` (if admin), and logout.
- **Workflow:** `MainShell` fetches `GET /api/conversations` on mount and on **every `pathname` change** to populate `globalId` and `conversations`.
- **Components / API / DB:** `src/components/main-shell.tsx`, `src/app/api/conversations/route.ts`, tables `profiles`, `conversations`, `conversation_members`.
- **Known limitations:** Refetches all users + all conversations on every navigation even when unchanged; no unread indicator or last-message preview; no error state if fetch fails.

### 6. Global Chat
- **Purpose:** Shared chat room accessible to all active authenticated users.
- **Workflow:** Click `Global chat` in sidebar (`/chat/<globalId>`) → `ChatRoom` loads conversation metadata + latest 50 messages → subscribes to Realtime inserts.
- **DB:** `conversations` row with `type = 'global'` (unique partial index enforces at most one). Seeded by `004_seed_global_chat.sql`.

### 7. User Directory (`/users`)
- **Purpose:** Browse all active users (excluding self) to start a direct chat.
- **Workflow:** Client fetches `GET /api/conversations`, filters out `me.id`, displays cards in responsive grid.
- **Components / API / DB:** `src/app/(main)/users/page.tsx`, `src/components/users-list.tsx`, `src/app/api/conversations/route.ts`, table `profiles`.
- **Known limitations:** No search/filter box; no loading indicator; no empty state if no other users exist; calls `/api/conversations` (which returns conversations too) just to list users.

### 8. Start / Reuse 1-to-1 Direct Chat
- **Purpose:** Open an existing direct chat or atomically create one for a pair of users (no duplicates).
- **Workflow:** Click a user card on `/users` → `POST /api/conversations` with `{ otherUserId }` → calls RPC `get_or_create_direct_conversation` (computes deterministic `direct_key = least:greatest` with advisory lock) → redirects to `/chat/<conversationId>`.
- **Known limitations:** Server does not validate `otherUserId` as UUID before calling RPC; RPC errors all map to generic 400.

### 9. Send Text Message + Audit Metadata
- **Purpose:** Send a plain-text message (1–2,000 chars) and record private server-side audit metadata (HMAC-SHA256 IP hash, User-Agent, `client_type = 'web'`, `sec-ch-ua-platform`).
- **Workflow:** User types in composer → `Enter` submits (`Shift+Enter` inserts newline) → `POST /api/messages` → Zod validates → inserts into `messages` with session client → inserts into `message_metadata` with service client → returns `{ message }`.
- **Known limitations:**
  - Direct PostgREST `INSERT` into `messages` bypasses `/api/messages` and skips `message_metadata`.
  - `message_metadata` insert error is silently ignored.
  - `ChatRoom.send()` uses React state `sending` instead of a ref lock (rapid Enter creates duplicates) and ignores returned `result.message` (relies on Realtime echo).
  - No explicit rate limiting on sending messages.

### 10. Realtime Message Delivery
- **Purpose:** Append new messages immediately in open conversation rooms.
- **Workflow:** `ChatRoom` subscribes to `postgres_changes` (`INSERT` on `public.messages` filtered by `conversation_id=eq.${conversationId}`). On event, queries `profiles` for sender's `username, display_name`, then deduplicates by `id` before appending.
- **Known limitations:** Initial load overwrites Realtime messages that arrive mid-fetch; N+1 `profiles` query per incoming message; no reconnection catch-up fetch; no connection status indicator.

### 11. Message History Pagination
- **Purpose:** Load older messages in batches of 50.
- **Workflow:** Click `"โหลดข้อความเก่า"` button at top of scroll container → queries `messages` with `.lt("created_at", oldest.created_at).order("created_at", { ascending: false }).limit(50)` → reverses and prepends.
- **Known limitations:** Drops messages sharing identical `created_at` at page boundary; doesn't check `error` before calling `setHasMore(false)`; doesn't preserve scroll position when prepending; no loading spinner while fetching older messages.

### 12. Automatic 1-Year Message Expiration
- **Purpose:** Retain messages for exactly 1 year (`expires_at = created_at + 1 year`) and delete expired rows automatically (never by browser).
- **DB:** Trigger `normalize_message_expiry_trigger`, function `delete_expired_messages()` (batched at 5,000 rows in `005`), scheduled via `pg_cron` at `17 3 * * *` (03:17 UTC daily). Migration `005` also filters `expires_at > now()` in `messages_visible_select`.
- **Known limitation:** Live `pg_cron` status is unverified from source code alone.

### 13–14. Settings: Update Display Name & Password (`/settings`)
- **Purpose:** Let authenticated users change their `display_name` (1–50 chars) and/or password (8–128 chars). `username` is read-only.
- **Workflow:** Submit form → `PATCH /api/profile` with `{ displayName, password? }` → updates `profiles.display_name` and/or `auth.updateUser({ password })`.
- **Known limitations:** Doesn't call `router.refresh()` so sidebar keeps showing old display name until navigation/reload; doesn't require current password before changing password; no `try/catch` in client submit.

### 15–16. Admin: Invite Key Management (`/admin`)
- **Purpose:** Create invite keys (`key`, `role`, `maxUses` 1–1000, optional `expiresAt`), list all keys with usage and status (`active`/`disabled`), and toggle `disabled_at`.
- **API:** `GET/POST/PATCH /api/admin/invites` (uses service client).
- **Known limitations:** Key is user-typed (no random generator button); raw key is stored and displayed in plaintext; no `expiresAt` schema validation; no delete key action; no confirmation dialog; `disabled` UI badge combines manual disable, exhausted uses, and expired date, while the toggle button only flips `disabled_at` (confusing UX for expired/exhausted keys).

### 17–20. Admin: User Management (`/admin`)
- **Purpose:** List all users with username, display name, role, status (`active`/`disabled`/`unknown`), created date; toggle disable/enable, toggle role (`user`/`admin`), or delete user.
- **API:** `GET/PATCH /api/admin/users` (uses service client).
- **Known limitations:**
  - `listUsers({ perPage: 100 })` truncates status for users past 100.
  - Disable/enable only updates `auth.users.ban_duration`, never `profiles.disabled_at`.
  - No self-lockout guard (admin can delete, disable, or demote themselves).
  - Delete button has no confirmation dialog.
  - `AdminDashboard` ignores API error responses on initial `load()` and `disableInvite()`.

### 21. Responsive Mobile Drawer Navigation
- **Purpose:** Collapse the 270px sidebar into a slide-out drawer with backdrop on viewports `<= 1024px`.
- **Components:** `src/components/main-shell.tsx`, `src/app/globals.css`.
- **Known limitations:** No focus trap or `Escape` key handler when drawer is open.

---

## Features Explicitly Absent in v1 (Do Not Invent)
- Message editing or deletion (UI was never built; `005` dropped DB policies too)
- File/image attachments
- Read receipts / unread message counts
- Typing indicators / online presence
- Message search
- Emoji picker / reactions / replies / threads
- Group chats (only 1 global + 1-to-1 direct chats)
- Password reset / forgot password / email verification
- OAuth / social login
- Push notifications
- Dark mode toggle
- Profile avatars (initial-letter circles only)
- Audit log viewer UI (`message_metadata` is write-only in v1)
