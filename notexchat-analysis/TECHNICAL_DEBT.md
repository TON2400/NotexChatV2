# NotexChat 2.0 — Technical Debt

Verified debt in [`TON2400/NotexChat`](https://github.com/TON2400/NotexChat) (`a51210c`), prioritized by maintenance impact.

## 1. Debt Inventory

| # | Category | Location | Description | Simpler v2 Alternative |
| --- | --- | --- | --- | --- |
| TD-01 | **DB / App drift** | `005_security_and_reliability_fixes.sql` vs `src/app/api/*` | Migration `005` introduced `profiles.disabled_at`, `check_registration_eligibility`, `complete_user_registration`, and `messages_conversation_created_id_idx`, **none** of which are called by the app layer. | Fresh Appwrite schema designed together with the v2 app layer in Phase 2 (single source of truth). |
| TD-02 | **Minified / single-line JSX & CSS** | `login/page.tsx`, `register/page.tsx`, `admin-dashboard.tsx`, `settings-form.tsx`, `users-list.tsx`, `chat-room.tsx`, `globals.css` | Entire components and CSS rules are compressed onto single lines (e.g., `admin-dashboard.tsx` is 15 lines total, with line 14 being 2,000+ chars). Makes diffs, code review, and debugging painful. | Standard multi-line Prettier/ESLint formatting + Tailwind utility classes (with CSS variables for theme tokens). |
| TD-03 | **Inconsistent error handling** | All 5 client components + auth pages | No `try/catch/finally` around `fetch()` or `response.json()`; `loading`/`sending` buttons freeze on network failure; `AdminDashboard.load()` silently ignores non-OK responses; `ChatRoom.loadOlder()` hides pagination button on error. | One small shared `apiFetch<T>()` helper (typed wrapper around `fetch` that parses JSON safely and returns/throws a normalized error message) + `try/finally` in every handler. |
| TD-04 | **Overloaded `/api/conversations` endpoint** | `src/app/api/conversations/route.ts` | Single `GET` endpoint returns `{ me, users, global, conversations }` and is called by 3 different components (`MainShell`, `UsersList`, `ChatRoom`) for completely different subsets of data. | Fetch initial data inside Server Components (`layout.tsx`, `users/page.tsx`, `chat/[conversationId]/page.tsx`). Keep API routes strictly for mutations (and paginated `GET /api/messages` if needed). |
| TD-05 | **Weak typing / unsafe casts** | `src/components/chat-room.tsx:19,24,30`, `src/lib/auth/server.ts:10,16` | Uses `as unknown as MessageWithSender[]`, `as Profile | null`, `as typeof result & ...` because hand-written `Database` types don't match Supabase join responses. | Define clean TypeScript interfaces matching Appwrite row shapes and validate external inputs with Zod. |
| TD-06 | **Mixed UI language** | All pages & components | Thai labels (`ผู้ใช้งาน`, `ตั้งค่า`, `เข้าสู่ระบบ`) mixed inconsistently with English (`Username`, `Password`, `Global chat`, `Admin dashboard`, `Conversation not found`, `active`/`disabled`, `Invite key`). | Standardize copy intentionally (see `OPEN_QUESTIONS.md`). |
| TD-07 | **Duplicate / unused RPCs** | `003_functions.sql` & `005_*.sql` | `consume_invite_key` remains alongside `complete_user_registration`. | Clean slate in Appwrite — one registration service function. |
| TD-08 | **No automated tests** | Entire repository | Zero unit tests, integration tests, or E2E tests. | Add minimal focused tests for critical logic (invite key validation/hashing, message validation, cursor pagination merge/dedup, direct key generation, auth guards). |
| TD-09 | **No Prettier / formatting script** | `package.json` | Only `lint` and `typecheck` scripts exist; no formatter config. | Rely on `eslint` + `editorconfig` or minimal formatting rules. |
| TD-10 | **`admin/layout.tsx` checks `requireUser()`, not `requireAdmin()`** | `src/app/admin/layout.tsx:7` | Mild duplication/inconsistency: layout checks user, page checks admin. | Put `requirePageAdmin()` in `admin/layout.tsx` so any future `/admin/*` sub-page is protected by default. |
| TD-11 | **Inline styles scattered in components** | `admin-dashboard.tsx`, `chat-room.tsx`, `main-shell.tsx`, `settings-form.tsx` | One-off `style={{ marginTop: 12 }}` / `style={{ gridColumn: "1 / -1" }}` mixed with `globals.css`. | Replace with Tailwind classes consistently. |

---

## 2. Dependency Review

**Current dependencies in v1:** `next`, `react`, `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `lucide-react`, `zod`.

- **No unused dependencies** exist in v1.
- **For v2, replace** `@supabase/ssr` + `@supabase/supabase-js` with `node-appwrite` (server) + `appwrite` (client Realtime only).
- **Add** `tailwindcss` (requested for v2).
- **Keep** `lucide-react` and `zod` (already small and valuable).
- **Do NOT add:** Redux/Zustand, TanStack Query, Prisma/Drizzle, Axios, Moment/Day.js (`Intl.DateTimeFormat` is built-in), heavy component libraries (MUI/Ant/etc.).

---

## 3. Code Quality Shortcuts to Avoid Reproducing in v2
- Calling `redirect()` inside API route handlers (returns HTML `307`).
- Using React state alone as a double-submit lock for chat composer (use a `useRef` lock).
- Overwriting live Realtime state when initial fetch resolves (use a deduplicating merge helper by `$id`).
- Ignoring `error` fields on secondary writes (`message_metadata`).
- Writing unformatted single-line components.
