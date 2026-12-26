# NotexChat 2.0 — UI/UX Specification

> **Verification note:** Analysis is based strictly on **source code inspection** (`src/app/globals.css`, all `page.tsx`/`layout.tsx`, and all 5 components). **Browser-based visual verification was not performed** (no running dev server or live environment was launched).

## 1. Visual Identity & Design Tokens (`src/app/globals.css`)

### Color Palette
| Token | Value | Usage |
| --- | --- | --- |
| `--ink` | `#172033` | Primary text |
| `--muted` | `#6b7488` | Secondary text, timestamps, labels |
| `--line` | `#e8ebf1` | Borders, dividers |
| `--paper` | `#fff` | Cards, sidebar, topbar, incoming bubbles, composer |
| `--wash` | `#f6f7fb` | Page background |
| `--accent` | `#3157d5` | Brand mark, primary buttons, active nav, own message bubbles |
| `--accent-soft` | `#edf1ff` | Active conversation background |
| `--danger` | `#c94158` | Error text, disabled status, delete button text |

Additional hardcoded colors in `globals.css`:
- Auth gradient: `linear-gradient(135deg, #f8f9fd 0%, #eef2ff 100%)`
- Input border: `#dfe3ec`; focus ring: `#3157d51a` (3px spread)
- Success state: text `#18704b`, bg `#eaf8f1`, border `#c3efd9`
- Error state: bg `#fff1f3`, border `#ffd7dd`
- Danger button bg: `#fff0f2`
- Secondary button bg: `#eef1f7`
- Avatar circle bg: `#dfe6ff`, text `#3157d5`
- Own message author: `#dfe6ff`; own message time: `#8790a5`
- Mobile backdrop: `#17203366`

### Typography
- Font stack: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (note: Inter is NOT loaded via `next/font`, so browsers fall back to system UI unless Inter is installed locally).
- Language: Thai (`<html lang="th">`).
- Sizes: Brand mark `14px/800`; Auth `h1` `26px`; List/Empty `h2` `24px`; Topbar `h1` `18px`; Chat header `h2` `17px`; Panel `h3` `16px`; Body/Messages `14px` (`13px` on `<= 600px`); Field labels `13px/700`; Section label `11px/800` uppercase; Author `11px/800`; Timestamp `10px`; Hint `11px`.

### Spacing, Radius & Shadows
- Cards (`.auth-card`): padding `34px`, radius `18px`, shadow `0 18px 60px #26345c18`.
- Panels (`.panel`, `.user-card`): padding `16px`, radius `12px`, `1px solid var(--line)`.
- Buttons & inputs: radius `10px`, padding `11px 12px` (inputs) / `11px 15px` (buttons).
- Message bubbles: incoming `14px 14px 14px 4px`, own `14px 14px 4px 14px`, padding `10px 13px`, shadow `0 2px 8px #18213a08`.
- Composer textarea: radius `12px`, min-height `44px`, max-height `120px`, resizable vertically.
- Avatars: `34px × 34px` circle (`border-radius: 50%`).
- Status pill: `border-radius: 999px`, padding `4px 7px`.
- Shell dimensions: Sidebar `270px` fixed on desktop (`min(320px, 84vw)` drawer on mobile); Topbar `64px` (`58px` at `<= 420px`); Content wrap `max-width: 960px`; Chat column centered with `760px` max width (`padding: ... max(16px, calc((100% - 760px)/2))`).

### Icons (`lucide-react`)
| Icon | Where Used | Size |
| --- | --- | --- |
| `MessageSquare` | `/chat` empty state | `38` (`#3157d5`) |
| `Menu` | Mobile topbar hamburger button | `19` |
| `X` | Mobile sidebar close button | `18` |
| `Users` | Sidebar nav link (`/users`) | `16` |
| `Settings` | Sidebar nav link (`/settings`) | `16` |
| `Shield` | Sidebar nav link (`/admin`) | `16` |
| `UserRound` | User card avatar on `/users` | `16` |

---

## 2. Page Inventory (9 Routes)

| Route | Layout | Auth | Components | Purpose |
| --- | --- | --- | --- | --- |
| `/` | RootLayout | Public | Server redirect | Redirects to `/chat` or `/login` |
| `/login` | RootLayout | Public | Inline client page | Sign-in card (`auth-page` + `auth-card`) |
| `/register` | RootLayout | Public | Inline client page | Invite-only registration card |
| `/chat` | `(main)/layout` | User | Inline empty state | Prompt to pick Global chat or a user |
| `/chat/[conversationId]` | `(main)/layout` | User | `ChatRoom` | Live conversation view + composer |
| `/users` | `(main)/layout` | User | `UsersList` | Responsive grid of users to start DM |
| `/settings` | `(main)/layout` | User | `SettingsForm` | 2-column profile & password settings |
| `/admin` | `admin/layout` | Admin | `AdminDashboard` | Invite key form/table + full-width users table |

*(Note: `admin/layout.tsx` checks `requireUser()` while `admin/page.tsx` checks `requireAdmin()`. They share `MainShell`.)*

---

## 3. Component Hierarchy

```text
RootLayout (html lang="th")
├── /login (LoginPage)
├── /register (RegisterPage)
└── MainShell (Client: sidebar, topbar, mobile drawer)
    ├── /chat (EmptyState)
    ├── /chat/[conversationId] (ChatRoom)
    ├── /users (UsersList)
    ├── /settings (SettingsForm)
    └── /admin (AdminDashboard)
```

---

## 4. Layout & Responsive Breakpoints

| Breakpoint | Behavior |
| --- | --- |
| `> 1024px` (Desktop) | 2-column grid `270px minmax(0, 1fr)`; sidebar always visible; 2-column `.settings-grid` & `.admin-grid`; messages `max-width: 80%`. |
| `<= 1024px` (Tablet/Mobile) | Single-column layout; sidebar becomes fixed slide-out drawer (`translateX(-105%)` → `0`) with backdrop overlay; hamburger button shown; `.settings-grid` & `.admin-grid` stack to 1 column; messages `max-width: min(92%, 720px)`. |
| `<= 600px` (Phone) | `.user-grid` single column; `.message` `max-width: 96%`; message body `13px`; **timestamps hidden** (`display: none`); compose hint truncated with ellipsis. |
| `<= 420px` (Small Phone) | Auth card padding `26px 20px`; topbar height `58px`; chat layout uses `calc(100dvh - 58px)`. |

Uses `100dvh` fallbacks and `env(safe-area-inset-top/bottom)` for mobile notches/home bars.

---

## 5. Interactive, Loading, Error & Empty States

| Screen / Component | Loading State | Error State | Empty State |
| --- | --- | --- | --- |
| Login / Register | Button disabled + Thai label | `.form-error` banner inside card | N/A |
| `MainShell` sidebar | None (renders empty list until fetch completes) | Silent failure | Only shows static links until loaded |
| `ChatRoom` | Centered `"กำลังโหลด..."` text | `.form-error` (replaces list if empty, or below composer if messages exist) | Empty `.message-list` (no placeholder text) |
| `UsersList` | None | `.form-error` above grid | Empty grid (no placeholder text) |
| `SettingsForm` | Button disabled + `"กำลังบันทึก..."` | `.form-error` / `.form-success` | N/A |
| `AdminDashboard` | None | `.form-error` / `.form-success` on invite creation & user actions only | Empty table bodies |

---

## 6. Recommended UX Improvements (Separate from Existing Behavior)

These are **recommendations for v2**, not existing v1 features:
1. **Load fonts properly** via `next/font/google` (`Inter` and optionally `Noto Sans Thai`) so typography is consistent across OSes.
2. **Skeleton / loading states** for sidebar conversations, `/users`, and `/admin` tables.
3. **Empty states** for an empty conversation (`"ยังไม่มีข้อความ"`), empty user directory, and empty invite table.
4. **Confirmation dialogs** before deleting a user or disabling an admin account.
5. **Auto-scroll to bottom** on initial chat load and when the user sends a message (or is already near the bottom); preserve scroll position when loading older messages.
6. **Accessible mobile drawer** (`Escape` key to close, focus management, `aria-expanded` on menu button).
7. **Clear invite status badges**: distinguish `active`, `disabled`, `expired`, and `exhausted` instead of showing `"disabled"` for all three non-active states.
8. **Auto-generate invite key button** (using CSPRNG) in `/admin` so admins don't invent weak keys manually.
9. **Refresh sidebar profile** immediately after saving a display name in `/settings`.
10. **Optimistic/immediate message feedback** with pending/error retry state and Realtime connection indicator.
11. **Show message timestamp subtly on mobile** (e.g. inside bubble footer) instead of hiding it completely at `<= 600px`.
12. **Password confirmation field** on `/register` and `/settings` (and require current password to change password in `/settings`).
13. **Disable self-action buttons** in `/admin` for the currently logged-in admin row.
