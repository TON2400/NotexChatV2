# NotexChat 2.0 — Rebuild Specification (Primary Implementation Spec)

> **Purpose:** Actionable blueprint for implementing NotexChat 2.0 in `C:\Users\HP\Desktop\NotexChatV2` without re-reverse-engineering NotexChat v1.
> **Phase 1 Status:** Specification only. Do not start implementation until the project owner approves this spec and resolves blocking items in `OPEN_QUESTIONS.md`.

---

## 1. Product Overview

NotexChat 2.0 is a lightweight, invite-only, text-only private chat web application preserving 100% of v1's features and visual identity while rebuilding the architecture cleanly on **Next.js App Router + TypeScript + Tailwind CSS + Appwrite Cloud**.

**Core priorities (in order):** Lightweight · Fast · Secure · Maintainable · Simple architecture · Minimal dependencies.

**Explicitly out of scope (unless owner requests later):** File/image attachments, group chats, message edit/delete UI, read receipts, typing indicators, online presence, search, reactions/replies, OAuth, password recovery, dark mode, push notifications.

---

## 2. Technology Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js (App Router, TypeScript `strict: true`, `typedRoutes: true`) |
| Styling | Tailwind CSS + CSS custom properties for v1 design tokens |
| Icons | `lucide-react` |
| Validation | `zod` |
| Backend / Auth / DB / Realtime | Appwrite Cloud (`node-appwrite` server SDK, `appwrite` browser SDK for Realtime only) |
| Scheduled Jobs | Appwrite Functions (cron schedule for 1-year message expiration) |
| Hosting | Appwrite Sites (native Node.js SSR container, output `./.next`) |

---

## 3. Environment Variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | Client & Server | Appwrite Cloud endpoint (`https://<region>.cloud.appwrite.io/v1`) |
| `NEXT_PUBLIC_APPWRITE_PROJECT_ID` | Client & Server | Appwrite project ID |
| `NEXT_PUBLIC_APPWRITE_DATABASE_ID` | Client & Server | TablesDB database ID (e.g. `notexchat`) |
| `APPWRITE_API_KEY` | **Server only** | Privileged `node-appwrite` API key (never `NEXT_PUBLIC_`) |
| `IP_HASH_SECRET` | **Server only** | Long random secret for HMAC-SHA256 IP hashing in `message_metadata` |

*(No secrets committed to git. Provide `.env.example`.)*

---

## 4. Proposed Project Structure

```text
NotexChatV2/
├── notexchat-analysis/               # Phase 1 docs (this folder)
├── functions/
│   └── expire-messages/              # Appwrite Function (cron: daily 03:17 UTC)
├── src/
│   ├── app/
│   │   ├── globals.css               # Tailwind import + :root design tokens
│   │   ├── layout.tsx                # RootLayout (next/font Inter + Noto Sans Thai, lang="th")
│   │   ├── page.tsx                  # Redirect / -> /chat or /login
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── (main)/
│   │   │   ├── layout.tsx            # Server: requirePageUser() + load sidebar conversations
│   │   │   ├── chat/page.tsx         # Empty state
│   │   │   ├── chat/[conversationId]/page.tsx  # Server: load conv + latest 50 msgs
│   │   │   ├── users/page.tsx        # Server: load directory profiles
│   │   │   └── settings/page.tsx     # Server: requirePageUser()
│   │   ├── admin/
│   │   │   ├── layout.tsx            # Server: requirePageAdmin() + MainShell
│   │   │   └── page.tsx              # Server: load initial users & invites
│   │   └── api/
│   │       ├── auth/
│   │       │   ├── login/route.ts    # POST (sets httpOnly session cookie)
│   │       │   ├── logout/route.ts   # POST (deletes session + clears cookie)
│   │       │   └── register/route.ts # POST (pre-check + atomic invite consume + profile)
│   │       ├── conversations/route.ts# POST (get or create direct conversation)
│   │       ├── messages/route.ts     # GET (cursor pagination), POST (create msg + metadata tx)
│   │       ├── profile/route.ts      # PATCH (displayName / password with oldPassword)
│   │       └── admin/
│   │           ├── invites/route.ts  # GET, POST, PATCH (toggle disabled), DELETE (optional)
│   │           └── users/route.ts    # GET, PATCH (disable/enable/role/delete; no self-action)
│   ├── components/
│   │   ├── main-shell.tsx            # Client: sidebar + topbar + mobile drawer
│   │   ├── chat-room.tsx             # Client: message list, Realtime sub, loadOlder, composer
│   │   ├── users-list.tsx            # Client: click card -> POST /api/conversations -> navigate
│   │   ├── settings-form.tsx         # Client: profile & password form
│   │   └── admin-dashboard.tsx       # Client: invite management & users table
│   ├── lib/
│   │   ├── appwrite/
│   │   │   ├── server.ts             # createSessionClient(), createAdminClient()
│   │   │   ├── client.ts             # Browser Client + Realtime helper (only for WebSocket)
│   │   │   └── config.ts             # Database & table ID constants
│   │   ├── auth/
│   │   │   ├── guards.ts             # requirePageUser/Admin, requireApiUser/Admin, verifySameOrigin
│   │   │   ├── identity.ts           # identityEmail(username)
│   │   │   └── invite.ts             # hashInviteKey(), makeInviteHint(), generateInviteKey()
│   │   ├── chat/
│   │   │   └── messages.ts           # mergeMessages() dedup + sort helper, directKey(a, b)
│   │   ├── validation/
│   │   │   └── schemas.ts            # All Zod schemas
│   │   └── http.ts                   # apiFetch<T>() safe client fetch wrapper
│   └── types/
│       └── index.ts                  # Profile, InviteKey, Conversation, Message, API types
├── next.config.ts                    # typedRoutes: true + security headers
├── tsconfig.json
└── package.json
```

---

## 5. Appwrite Service Mapping

| Feature / Need | Appwrite Service | Native vs Custom |
| --- | --- | --- |
| User auth & sessions | Appwrite Auth (`account`, `users`) | **Native** (SSR cookie pattern via `node-appwrite`) |
| Disable / enable user | `users.updateStatus(id, false/true)` + `users.deleteSessions(id)` + `profiles.disabledAt` | **Native** Auth + mirrored DB column |
| Change password | `account.updatePassword(newPassword, oldPassword)` | **Native** (verifies current password) |
| Profiles, invites, conversations, messages, metadata | Appwrite **TablesDB** (Row Security enabled) | **Native** |
| Atomic registration & message+metadata writes | Appwrite **TablesDB Transactions API** (`createTransaction` → stage → `updateTransaction`) | **Native** (+ compensating `users.delete()` if registration tx fails) |
| Live message delivery | Appwrite **Realtime** (`Channel.tablesdb(db).tables.messages.rows`) | **Native** (permission-filtered server-side) |
| Message pagination (50/page) | `Query.orderDesc("$createdAt")` + `Query.cursorAfter(oldestId)` + `Query.limit(50)` | **Native** |
| 1-year message expiration | Appwrite **Functions** (Node.js, cron `17 3 * * *`) | **Native scheduler** + custom batch-delete logic (deletes `message_metadata` + `messages`) |
| Hosting & SSR | **Appwrite Sites** | **Native** |
| Rate limiting on API routes | Custom server-side limiter (since Server SDK bypasses Appwrite Client rate limits) | **Custom** (see `OPEN_QUESTIONS.md`) |

*(Note: Appwrite Storage is not required in v2 MVP since v1 is strictly text-only.)*

---

## 6. Database Schema (Appwrite TablesDB — `notexchat`)

See `DATABASE_ANALYSIS.md` Section 3 for full column tables. Summary:

1. **`profiles`** (Row ID = Auth user `$id`): `username`, `usernameLower` (unique), `displayName`, `role` (`user`|`admin`), `disabledAt`. No client writes.
2. **`invite_keys`**: `keyHash` (SHA-256, unique), `keyHint` (last 4 chars), `role` (`user`|`admin`), `maxUses` (1–1000), `usedCount`, `createdBy`, `expiresAt`, `disabledAt`. **Server-only (zero client permissions).**
3. **`conversations`**: Row ID `"global"` for Global chat; `ID.unique()` for direct. `type` (`global`|`direct`), `directKey` (unique `${min}:${max}` for direct, null for global), `memberIds` (`string[]`, indexed), `lastMessageAt`. Row `read`: `Role.users()` for global, `Role.user(a)` + `Role.user(b)` for direct. **Server-only writes.**
4. **`messages`**: `conversationId`, `senderId`, `senderName` (snapshot at send time), `content` (1–2000 chars), `expiresAt` (`createdAt + 1 year`). Indexes: `(conversationId, $createdAt DESC)`, `(expiresAt ASC)`. Row `read`: `Role.users()` for global, `Role.user(a)` + `Role.user(b)` for direct. **Server-only writes.**
5. **`message_metadata`** (Row ID = `message.$id`): `senderIpHash` (HMAC-SHA256 hex), `userAgent` (max 512), `clientType` (`"web"`), `platform` (max 64). **Server-only (zero client permissions).**

**Global chat bootstrap:** Seed the single `conversations` row with `$id = "global"`, `type = "global"` via a one-time setup script (`scripts/seed.ts`, never containing hardcoded passwords or admin invite keys).

**First admin bootstrap:** Provide a CLI/script instruction or one-time admin invite generation script run locally by the owner with `APPWRITE_API_KEY` — **never** commit any plaintext admin invite key to the repository.

---

## 7. Authentication & Authorization Requirements

1. **All auth flows via Next.js server routes** (`POST /api/auth/login`, `/api/auth/register`, `/api/auth/logout`):
   - Session cookie: `name = "notexchat-session"`, `httpOnly: true`, `secure: process.env.NODE_ENV === "production"`, `sameSite: "lax"`, `path: "/"`.
   - Login maps `username` → `${username.toLowerCase()}@notexchat.local`.
   - Return generic error on invalid login credentials (no username enumeration).
   - Check `profiles.disabledAt` on every authenticated request via `requirePageUser` / `requireApiUser`.
2. **Atomic Registration (`POST /api/auth/register`):**
   - Validate body with Zod (`username`, `password`, `inviteKey`).
   - Pre-check `profiles.usernameLower` not taken and `invite_keys` (by SHA-256 `keyHash`) exists, is not disabled, not expired, and `usedCount < maxUses`.
   - Create Appwrite Auth user via `users.create(ID.unique(), email, undefined, password, username)`.
   - Open `TablesDB` transaction:
     - Stage `incrementRowColumn` on `invite_keys.usedCount` (+1).
     - Stage `createRow` on `profiles` (ID = Auth user `$id`, `role = invite.role`).
     - Commit transaction.
   - If transaction fails (e.g., concurrent conflict on `usedCount` or `usernameLower`), **delete** the Auth user via `users.delete(user.$id)` so no orphaned user remains and no invite use is lost.
3. **Guards (`src/lib/auth/guards.ts`):**
   - `requirePageUser()` / `requirePageAdmin()` — for Server Components; calls `redirect("/login")` / `redirect("/chat")`.
   - `requireApiUser()` / `requireApiAdmin()` — for API route handlers; returns HTTP `401` / `403` JSON `{ error }`.
   - `verifySameOrigin(request)` — enforced on **all** `POST`, `PATCH`, `DELETE` API route handlers.
4. **Admin Self-Lockout Guard:** `PATCH /api/admin/users` rejects `disable`, `delete`, or `role: "user"` when `targetUserId === currentAdmin.$id` with HTTP `400`.
5. **Realtime Client Authentication:**
   - *Important:* Because the session cookie is `httpOnly`, the browser cannot read it directly to initialize the Appwrite WebSocket SDK. Options:
     - **Option A (Recommended — native Appwrite JWT):** Expose `GET /api/auth/realtime-token` (or pass short-lived JWT from Server Component) created via `account.createJWT()` using the server session client, and call `browserClient.setJWT(jwt)`! JWTs expire in 15 minutes (Appwrite default) and can be refreshed automatically on reconnect without ever exposing the long-lived session secret to JS.
     - **Option B:** Use Appwrite client session directly on the browser (trades off `httpOnly` cookie). Prefer **Option A**.

---

## 8. API Contract

| Endpoint | Method | Auth | Request Body / Query | Success | Key Errors |
| --- | --- | --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Public | `{ username, password, inviteKey }` | `201 { ok: true }` + cookie (auto-login) | `400`, `409`, `429` |
| `/api/auth/login` | `POST` | Public | `{ username, password }` | `200 { ok: true }` + cookie | `401`, `403` (disabled), `429` |
| `/api/auth/logout` | `POST` | User | — | `200 { ok: true }` (clears cookie) | `403` (CSRF) |
| `/api/auth/realtime-token` | `GET` | User | — | `200 { jwt: string }` | `401` |
| `/api/conversations` | `POST` | User | `{ otherUserId }` | `200 { conversationId }` | `400`, `401`, `404` |
| `/api/messages` | `GET` | User (member) | `?conversationId=&cursor=` | `200 { messages, hasMore }` | `400`, `401`, `403` |
| `/api/messages` | `POST` | User (member) | `{ conversationId, content }` | `201 { message }` | `400`, `401`, `403`, `429` |
| `/api/profile` | `PATCH` | User | `{ displayName?, oldPassword?, newPassword? }` | `200 { ok: true }` | `400`, `401` |
| `/api/admin/invites` | `GET` | Admin | — | `200 { invites }` (no plaintext keys!) | `401`, `403` |
| `/api/admin/invites` | `POST` | Admin | `{ key?, role, maxUses, expiresAt? }` | `201 { invite, plaintextKey }` | `400`, `401`, `403`, `409` |
| `/api/admin/invites` | `PATCH` | Admin | `{ id, disabled }` | `200 { ok: true }` | `400`, `401`, `403`, `404` |
| `/api/admin/users` | `GET` | Admin | `?cursor=` | `200 { users, hasMore }` | `401`, `403` |
| `/api/admin/users` | `PATCH` | Admin | `{ userId, action, role? }` | `200 { ok: true }` | `400` (self-action), `401`, `403` |

---

## 9. UI/UX & Responsive Requirements

- Preserve v1 visual identity verbatim (exact color tokens, typography hierarchy, card/panel/bubble radii, 270px sidebar, 64px topbar, 760px chat column, `100dvh` mobile handling, `<= 1024px` drawer, `<= 600px` phone layout, `<= 420px` small phone). See `UI_UX_SPEC.md`.
- Implement the reliability & UX improvements listed in `UI_UX_SPEC.md` Section 6 (loading/empty states, confirmation dialogs, auto-scroll & preserve scroll position, `Escape` key for mobile drawer, clear invite status badges, auto-generate invite key button, sidebar refresh after profile edit, Realtime connection indicator).
- Load `Inter` and `Noto Sans Thai` via `next/font/google`.

---

## 10. Realtime, Deduplication & Error Handling Requirements

1. **Deduplication:** `mergeMessages(existing, incoming)` merges by `$id` and sorts ascending by `$createdAt`, then `$id`.
2. **No race conditions:** Initial 50 messages come from the Server Component. When Realtime connects/reconnects, re-fetch latest messages after the newest known ID and merge via `mergeMessages`.
3. **Rapid-submit guard:** `ChatRoom.send()` uses a synchronous `sendingRef = useRef(false)` lock.
4. **Immediate sender feedback:** Append `result.message` immediately from `POST /api/messages` response via `mergeMessages` — do not wait for Realtime echo.
5. **Safe fetches:** Every client request goes through `apiFetch<T>()` with `try / catch / finally` so loading states never freeze permanently.
6. **Pagination safety:** On `loadOlder()` error, keep `hasMore` unchanged and show an error message.

---

## 11. Security & Performance Acceptance Criteria

- [ ] No `AdminSigma101` or any hardcoded invite key/password anywhere in repo.
- [ ] All state-changing API routes verify `Origin` matches `Host`.
- [ ] Unauthenticated API calls return `401` JSON; non-admin calls to `/api/admin/*` return `403` JSON.
- [ ] Non-members cannot read/write/subscribe to another pair's direct conversation or messages.
- [ ] Client has **zero** write permissions on any Appwrite table.
- [ ] Every message write atomically records `message_metadata`.
- [ ] Disabling a user blocks Auth immediately (`updateStatus(false)` + `deleteSessions()` + `disabledAt`).
- [ ] Admin cannot delete, disable, or demote themselves.
- [ ] Concurrent registration with a 1-use invite key creates exactly 1 user and leaves `usedCount = 1`; failed registration leaves `usedCount = 0` and no orphaned Auth user.
- [ ] Password change requires and verifies `oldPassword`.
- [ ] Invite keys are stored hashed (`SHA-256`) and never returned in plaintext on `GET`.
- [ ] Scheduled Appwrite Function deletes expired messages (`expiresAt <= now`) + matching `message_metadata`.
- [ ] Zero DB queries per incoming Realtime message.
- [ ] Security headers configured in `next.config.ts`.
- [ ] `npm run typecheck`, `npm run lint`, and `npm run build` all pass cleanly.
- [ ] Core logic has minimal automated tests (validation, hashing, `mergeMessages`, `directKey`).
