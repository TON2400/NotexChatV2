# NotexChat 2.0 — Performance Audit

> Static analysis of query patterns, network calls, rendering, and bundle footprint in [`TON2400/NotexChat`](https://github.com/TON2400/NotexChat) (`a51210c`). **No runtime benchmarks or Lighthouse measurements were run** (per Phase 1 read-only rules; no numbers are invented).

## 1. Identified Bottlenecks & Optimization Opportunities

| # | Area | Severity | Location | Issue | v2 Optimization |
| --- | --- | --- | --- | --- | --- |
| P-01 | Middleware overhead | High | `middleware.ts:20` | Calls `supabase.auth.getUser()` on **every** non-static request (including `/login`, `/register`, and `/api/*`). Each API call already validates the user again inside `requireUser()` → **double Auth round-trip per API call**. | Remove network Auth calls from middleware (or check cookie presence only). Validate session once per request inside Server Components / API routes. |
| P-02 | Redundant sidebar fetches | High | `src/components/main-shell.tsx:19-23` | `useEffect(..., [pathname])` refetches `GET /api/conversations` on **every** route change (switching chats, opening `/settings`, `/users`, `/admin`), and that endpoint returns **all users + global + all direct convs** every time. | Fetch sidebar conversations once in the Server Component layout (`(main)/layout.tsx`) and pass as initial props. Only refetch when a new direct conversation is created. |
| P-03 | N+1 query on Realtime messages | High | `src/components/chat-room.tsx:24` | Every incoming Realtime message triggers an individual `SELECT username, display_name FROM profiles WHERE id = row.sender_id` round-trip. In an active Global chat, N concurrent listeners × M messages = N×M extra DB queries. | Denormalize `senderName` onto the `messages` row (snapshot at send time) and/or maintain a client-side `Map<userId, profile>` cache. Zero DB queries per Realtime event. |
| P-04 | Multi-query bootstrap in `GET /api/conversations` | Medium | `src/app/api/conversations/route.ts:6-18` | Executes 5 sequential/parallel DB queries (all profiles, global conv, user memberships, direct convs, other members) just to list conversations. | With Appwrite `conversations.memberIds` array (`Query.contains('memberIds', userId)`), direct conversations load in **1 query** instead of 3. Separate `/api/users` from `/api/conversations`. |
| P-05 | 100-user cap in Admin list | Medium | `src/app/api/admin/users/route.ts:10` | `auth.admin.listUsers({ perPage: 100 })` only fetches page 1. | Store `disabledAt` directly on `profiles` so admin listing needs **1 paginated table query** without joining Auth user lists. |
| P-06 | Pagination skip & lack of virtualization | Medium | `src/components/chat-room.tsx:30` | Timestamp-only cursor `.lt("created_at", ...)` can skip same-ms messages. Also prepends messages indefinitely into DOM. | Use Appwrite `Query.cursorAfter(oldestId)` on `$createdAt DESC` for deterministic cursor pagination. Keep initial load at 50 messages; no need for a heavy virtualization library unless conversations grow to thousands of rendered messages. |
| P-07 | Duplicate `profiles` fetch on chat open | Low | `src/components/chat-room.tsx:14` | `ChatRoom` calls `GET /api/conversations` (which returns **every user in the app**) just to look up the title of the current conversation. | Pass conversation metadata from the Server Component `chat/[conversationId]/page.tsx` directly as props to `ChatRoom`. |
| P-08 | `WAL` bloat on expiration *(fixed in `005`)* | Low | `supabase/migrations/002_rls.sql:101` | `replica identity full` logged full deleted rows on nightly cron deletes. Fixed to `default` in `005`. | N/A in Appwrite TablesDB (uses scheduled Appwrite Function batch deletes). |
| P-09 | Client-side JS footprint | Low | All pages/components | `MainShell`, `ChatRoom`, `UsersList`, `SettingsForm`, `AdminDashboard` are all Client Components doing client-side fetches on mount (waterfalls). | Use **Server Components by default**: fetch initial conversations, messages (first 50), users list, and admin data on the server. Hydrate only interactive islands (composer + Realtime, forms, mobile drawer). |

---

## 2. Appwrite Cloud Free/Pro Limits to Design For

From official Appwrite Cloud documentation:

| Resource | Free Plan | Pro Plan | Design Implication |
| --- | --- | --- | --- |
| Realtime concurrent connections | 250 | 500 | One shared WebSocket per browser tab (Appwrite SDK default). Unsubscribe cleanly on unmount. |
| Realtime messages / month | 2M | 6M | Subscribe strictly to the active conversation channel (`Channel.tablesdb(...).tables.messages.rows` filtered by `conversationId` via Realtime queries) instead of all messages. |
| Realtime max message size | 256 KB | 3 MB | Text messages are max 2,000 chars (~2–6 KB UTF-8), safely well within limits. |
| Transactions max ops | 100 / tx | 1,000 / tx | Registration (2 ops) and message+metadata (2 ops) are tiny. |
| Functions timeout | up to 900s (15m) | up to 900s | Scheduled expiry function deletes in batches (e.g., 100–500 rows/run) to stay well within limits. |

---

## 3. Target Performance Guidelines for v2
- **0** redundant middleware Auth round-trips.
- **0** extra DB queries per incoming Realtime message.
- **1** query for initial 50 messages (fetched server-side in Server Component — no loading spinner waterfall).
- **1** shared WebSocket connection per open tab, cleanly unsubscribed on conversation switch/unmount.
- Minimal dependencies: no state-management library (Redux/Zustand), no query library (React Query), no UI component library (MUI/Chakra/Shadcn bloat) needed for a 5-component chat app.
