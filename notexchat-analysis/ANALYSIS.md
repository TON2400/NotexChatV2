# NotexChat 2.0 — Repository & System Analysis

> **Phase 1 Status:** Read-only analysis of [`https://github.com/TON2400/NotexChat`](https://github.com/TON2400/NotexChat) at commit `a51210c` (branch HEAD). No source code was modified, no production DB was contacted, and no Next.js project has been initialized in `NotexChatV2`.

## 1. Executive Summary

NotexChat v1 is a lightweight, invite-only, text-only private chat web application with a Thai-language UI (`lang="th"`). It supports one shared **Global chat**, 1-to-1 **Direct chats**, user **Settings** (display name & password), and an **Admin Dashboard** (invite key management & user management).

**Key architectural observation:** The repository is in a **half-remediated state**. Commit `a51210c` added `supabase/migrations/005_security_and_reliability_fixes.sql` (which removed the hardcoded `AdminSigma101` bootstrap key, added `profiles.disabled_at`, hardened RLS and `SECURITY DEFINER` functions, and added atomic registration RPCs), **but the Next.js application layer (`src/app/api/*`, `src/lib/auth/server.ts`, `src/components/*`) was never updated to use those changes.**

---

## 2. Project Structure (Verified)

```text
NotexChat/
├── .env.example
├── .gitignore
├── DEPLOYMENT.md
├── README.md
├── NotexChat_Security_Reliability_Audit_Prompt.md
├── NotexChat_Security_Reliability_Audit_Report.md
├── eslint.config.mjs
├── middleware.ts                         # Supabase SSR session refresh on all non-static routes
├── next.config.ts                        # typedRoutes: true
├── package.json
├── package-lock.json
├── tsconfig.json                         # strict: true, target: ES2017, @/* -> ./src/*
├── src/
│   ├── app/
│   │   ├── globals.css                   # Single monolithic stylesheet (97 lines, no Tailwind)
│   │   ├── layout.tsx                    # RootLayout (lang="th", metadata, viewport)
│   │   ├── page.tsx                      # Redirects / -> /chat or /login
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── (main)/
│   │   │   ├── layout.tsx                # requireUser() + MainShell
│   │   │   ├── chat/page.tsx             # Empty state
│   │   │   ├── chat/[conversationId]/page.tsx
│   │   │   ├── settings/page.tsx
│   │   │   └── users/page.tsx
│   │   ├── admin/
│   │   │   ├── layout.tsx                # requireUser() + MainShell (NOTE: not requireAdmin)
│   │   │   └── page.tsx                  # requireAdmin() + AdminDashboard
│   │   └── api/
│   │       ├── admin/invites/route.ts    # GET, POST, PATCH
│   │       ├── admin/users/route.ts      # GET, PATCH
│   │       ├── auth/logout/route.ts      # POST
│   │       ├── conversations/route.ts    # GET, POST
│   │       ├── messages/route.ts         # POST
│   │       ├── profile/route.ts          # PATCH
│   │       └── register/route.ts         # POST
│   ├── components/
│   │   ├── admin-dashboard.tsx           # Client Component
│   │   ├── chat-room.tsx                 # Client Component
│   │   ├── main-shell.tsx                # Client Component
│   │   ├── settings-form.tsx             # Client Component
│   │   └── users-list.tsx                # Client Component
│   ├── lib/
│   │   ├── auth/
│   │   │   ├── identity.ts               # identityEmail(username) -> username@notexchat.local
│   │   │   └── server.ts                 # getCurrentProfile, requireUser, requireAdmin
│   │   ├── supabase/
│   │   │   ├── client.ts                 # createBrowserClient
│   │   │   └── server.ts                 # createClient (SSR), createServiceClient (admin)
│   │   └── validation/
│   │       └── schemas.ts                # Zod v4 schemas
│   └── types/
│       ├── chat.ts                       # MessageWithSender, ConversationSummary
│       └── database.ts                   # Hand-written Supabase Database types
└── supabase/migrations/
    ├── 001_initial_schema.sql
    ├── 002_rls.sql
    ├── 003_functions.sql
    ├── 004_seed_global_chat.sql
    └── 005_security_and_reliability_fixes.sql
```

Total tracked source files: ~40 (excluding lockfile/audit docs). Total application pages: **9 routes** (1 redirect root, 2 auth, 4 main, 1 admin, plus 1 dynamic `[conversationId]`). Total API route handlers: **7**. Total UI components: **5**.

---

## 3. Technology Stack & Dependencies (`package.json`)

| Package | Version | Role | Notes |
| --- | --- | --- | --- |
| `next` | `^15.5.0` | App Router framework | `typedRoutes: true` in `next.config.ts` |
| `react` / `react-dom` | `^19.1.0` | UI library | React 19 |
| `typescript` | `^5.7.0` | Type checking (`devDep`) | `strict: true` |
| `@supabase/ssr` | `^0.7.0` | Cookie-based SSR Auth | To be replaced by `node-appwrite` SSR sessions |
| `@supabase/supabase-js` | `^2.57.0` | DB, Auth, Realtime client | To be replaced by `appwrite` + `node-appwrite` |
| `lucide-react` | `^0.468.0` | Icons (6 icons used) | Lightweight; keep or inline SVGs |
| `zod` | `^4.0.0` | Input validation | Keep; used minimally in v1, expand in v2 |
| `eslint` / `eslint-config-next` | `^9.0.0` / `^15.5.0` | Linting (`devDep`) | Flat config with `FlatCompat` |

**Unused dependencies:** None. Every dependency in `package.json` is actively imported.

**Styling:** Plain global CSS (`src/app/globals.css`, 97 lines). Tailwind CSS is **not** installed in v1, but is requested for v2.

---

## 4. Environment Variables (`.env.example`)

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client & Server | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Privileged DB/Auth operations |
| `IP_HASH_SECRET` | Server only | HMAC-SHA256 secret for hashing sender IPs in `message_metadata` |

No real secrets or `.env.local` files exist in the repository.

---

## 5. Scripts & Build Configuration

| Script | Command |
| --- | --- |
| `dev` | `next dev` |
| `build` | `next build` |
| `start` | `next start` |
| `lint` | `eslint .` |
| `typecheck` | `tsc --noEmit` |

Deployment target in v1: **Vercel Hobby** (`DEPLOYMENT.md`). v2 target: **Appwrite Sites** (native Node.js SSR container, output `./.next`).

---

## 6. Current System Architecture

```mermaid
flowchart LR
    Browser["Browser (React 19)"]
    MW["middleware.ts\n(Supabase getUser)"]
    SSR["Next.js Server Components\n& Route Handlers"]
    SBAuth["Supabase Auth\n(JWT + Cookies)"]
    SBDB["PostgreSQL + RLS\n+ SECURITY DEFINER RPCs"]
    SBRT["Supabase Realtime\n(postgres_changes)"]

    Browser --> MW --> SSR
    Browser -- "Direct SELECT / loadOlder" --> SBDB
    Browser -- "WebSocket INSERT events" --> SBRT
    SSR -- "Session client" --> SBDB
    SSR -- "Service role client\n(register, admin, metadata)" --> SBDB
    SSR --> SBAuth
    Browser -- "signInWithPassword" --> SBAuth
```

### Architectural Pattern Findings
1. **Hybrid direct-client + API-route writes:** Reads of messages (`ChatRoom`) and login (`LoginPage`) go directly from the browser to Supabase; writes of messages (`POST /api/messages`), registration (`POST /api/register`), profile updates (`PATCH /api/profile`), and admin actions go through Next.js API routes.
2. **Global middleware overhead:** `middleware.ts` calls `supabase.auth.getUser()` on every non-static request (including `/login`, `/register`, and every `/api/*` call), which triggers a network round-trip to Supabase Auth on every navigation and API request.
3. **Thai-language UI / English brand:** Visible UI copy and error messages are Thai; brand name (`Notex chat`), section headers (`Chats`, `Global chat`, `Admin dashboard`), and table column labels (`Username`, `Role`, `Uses`, `Status`, `Key`) mix English and Thai.
4. **No automated tests:** There is no test runner, unit test, or E2E test file in the repository.
5. **No file attachments, read receipts, typing indicators, search, message edit/delete UI, or password reset flow exist in v1.**

---

## 7. Major Findings Summary

| Area | Key Observation |
| --- | --- |
| **Security (Critical/High)** | Prior audit fixed `AdminSigma101` & RLS in `005`, **but** `/api/register` still runs non-atomically, `/api/admin/users` never sets `profiles.disabled_at`, API routes use `redirect()` instead of `401`/`403`, `/api/admin/users` allows admin self-lockout, and direct DB `INSERT` bypasses `message_metadata`. |
| **Reliability** | `ChatRoom` has rapid-Enter duplicate send, initial load vs Realtime overwrite race, sender UI depending solely on Realtime, no `try/catch/finally` on client fetches, and timestamp-only pagination that skips same-ms messages. |
| **Performance** | `middleware.ts` hits Auth on every request; `MainShell` refetches `/api/conversations` on every route change; `ChatRoom` performs an N+1 profile lookup on every Realtime message event; `GET /api/admin/users` caps Auth lookup at 100 users. |
| **Technical Debt** | Most components/pages are written as minified single-line JSX, making diffs and maintenance hard; inconsistent error handling; `005` DB changes out of sync with app code. |

---

## 8. Git History Context (Verified)

```text
a51210c feat(db): remediate AdminSigma101, harden RLS/SECURITY DEFINER, and add atomic registration RPC
d61cf5b docs(audit): add Phase 1 security and reliability audit prompt and report
80ee486 Make layout responsive on mobile and tablet
d5afd5c Improve responsive chat navigation
4bc6dc8 Build Notex chat MVP with Supabase security
```

All 5 commits are linear on the default branch.
