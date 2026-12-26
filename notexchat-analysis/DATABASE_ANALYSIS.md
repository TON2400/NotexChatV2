# NotexChat 2.0 — Database Analysis & Proposed Appwrite Data Model

> Source: `supabase/migrations/001` through `005`. No production Supabase database was accessed or modified.

## 1. Existing Supabase (PostgreSQL) Schema

### Tables & Columns

#### `public.profiles`
| Column | Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, FK → `auth.users(id)` ON DELETE CASCADE | Matches Auth user ID |
| `username` | `text` | NOT NULL | Unique case-insensitive via `profiles_username_lower_idx` |
| `display_name` | `text` | NOT NULL | Editable by owner |
| `role` | `text` | NOT NULL, DEFAULT `'user'`, CHECK `in ('user','admin')` | Protected by trigger |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | Updated by trigger |
| `disabled_at` | `timestamptz` | NULL | Added in `005` (not yet written by app code) |

#### `public.invite_keys`
| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `key` | `text` | NOT NULL, UNIQUE |
| `created_by` | `uuid` | FK → `profiles(id)` ON DELETE SET NULL |
| `role` | `text` | NOT NULL, DEFAULT `'user'`, CHECK `in ('user','admin')` |
| `max_uses` | `integer` | NOT NULL, CHECK `> 0` |
| `used_count` | `integer` | NOT NULL, DEFAULT `0`, CHECK `>= 0 AND <= max_uses` |
| `expires_at` | `timestamptz` | NULL |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `disabled_at` | `timestamptz` | NULL |

#### `public.conversations`
| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `type` | `text` | NOT NULL, CHECK `in ('direct','global')` |
| `direct_key` | `text` | UNIQUE, NULL for global / NOT NULL for direct |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |

Partial unique index `one_global_conversation_idx` ensures at most one `type = 'global'` row.

#### `public.conversation_members`
| Column | Type | Constraints |
| --- | --- | --- |
| `conversation_id` | `uuid` | Composite PK, FK → `conversations(id)` ON DELETE CASCADE |
| `user_id` | `uuid` | Composite PK, FK → `profiles(id)` ON DELETE CASCADE |
| `joined_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |

#### `public.messages`
| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `conversation_id` | `uuid` | NOT NULL, FK → `conversations(id)` ON DELETE CASCADE |
| `sender_id` | `uuid` | NOT NULL, FK → `profiles(id)` ON DELETE CASCADE |
| `content` | `text` | NOT NULL, CHECK `char_length between 1 and 2000` |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `expires_at` | `timestamptz` | NOT NULL, DEFAULT `now() + interval '1 year'` |

Indexes:
- `messages_conversation_created_idx (conversation_id, created_at desc)`
- `messages_conversation_created_id_idx (conversation_id, created_at desc, id desc)` (added in `005`)
- `messages_expires_idx (expires_at)`

#### `public.message_metadata` (private, no client grants)
| Column | Type | Constraints |
| --- | --- | --- |
| `message_id` | `uuid` | PK, FK → `messages(id)` ON DELETE CASCADE |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `sender_ip_hash` | `text` | NULL (HMAC-SHA256 hex) |
| `user_agent` | `text` | NULL |
| `client_type` | `text` | NULL (`'web'`) |
| `platform` | `text` | NULL (`sec-ch-ua-platform`) |

### Database Functions & Triggers (after `005`)
- `is_active_user()`, `is_admin()`, `get_current_profile()`, `is_conversation_member(conv, user)` (hardened in `005`)
- `protect_profile_role()` trigger (blocks client updates to `role` & `disabled_at`)
- `normalize_message_expiry()` trigger (forces `expires_at = created_at + 1 year`; freezes immutable columns on update in `005`)
- `consume_invite_key(p_key, p_user_id)` (legacy, still called by `/api/register`)
- `check_registration_eligibility(p_username, p_key)` (added in `005`, unused by app)
- `complete_user_registration(p_user_id, p_username, p_display_name, p_key)` (added in `005`, unused by app)
- `get_or_create_direct_conversation(p_other_user)` (advisory lock + deterministic `direct_key`)
- `delete_expired_messages()` (batched delete of 5,000 rows, scheduled via `pg_cron` at `17 3 * * *`)

### Migration History
| File | Summary |
| --- | --- |
| `001_initial_schema.sql` | Creates all 6 tables, `pgcrypto`, indexes |
| `002_rls.sql` | Enables RLS, helper functions, policies, Realtime publication (`replica identity full`) |
| `003_functions.sql` | Triggers, RPCs, `pg_cron` job |
| `004_seed_global_chat.sql` | Seeds single `global` conversation (`AdminSigma101` removed in `a51210c`) |
| `005_security_and_reliability_fixes.sql` | Deletes `AdminSigma101`, adds `disabled_at`, hardens RLS/grants/functions, drops message update/delete policies, adds tie-break index, adds atomic registration RPCs, sets `replica identity default`, batches expiration |

### Existing Query Patterns
- `GET /api/conversations`: 5 separate queries (all profiles, global conv, user memberships, direct convs, other members).
- `ChatRoom`: selects 50 messages + joined `sender:profiles(username, display_name)` ordered by `created_at DESC`.
- `ChatRoom` Realtime: 1 `profiles` query per incoming message (N+1).
- `GET /api/admin/users`: fetches all profiles + `auth.admin.listUsers({ perPage: 100 })`.
- `GET /api/admin/invites`: fetches all invite keys ordered by `created_at DESC`.

---

## 2. Migration Decisions: Supabase → Fresh Appwrite Cloud Database

No existing data will be migrated. Every structure is redesigned for **Appwrite TablesDB**.

| Existing Table | Decision | Appwrite v2 Approach |
| --- | --- | --- |
| `auth.users` | **Replaced** | Appwrite Authentication (`users` / `account`) with `users.updateStatus()` for disabling |
| `profiles` | **Redesigned** | `profiles` table (row `$id` = Appwrite Auth User `$id`); lowercase `usernameKey` column for case-insensitive uniqueness; `role` stored in DB (authoritative) + optional Auth label |
| `invite_keys` | **Redesigned** | `invite_keys` table; store **SHA-256 hash** of key (`keyHash`) + short display prefix (`keyHint`) instead of plaintext; server-only permissions |
| `conversations` | **Preserved & Simplified** | `conversations` table with `type` (`global`/`direct`), `directKey` (unique), and **`memberIds` (string array)** for simple 2-member lookups without an extra join table |
| `conversation_members` | **Combined / Removed** | Eliminated for MVP (1 global + 2-person direct chats fit cleanly into `conversations.memberIds` + row-level Appwrite permissions `Role.user(a)`, `Role.user(b)`). Re-introduce only if group chats are added later. |
| `messages` | **Redesigned** | `messages` table; denormalize `senderUsername` / `senderDisplayName`? *Trade-off:* either denormalize or join/cache in client (see below — caching/denormalizing kills the N+1 Realtime query). Store `expiresAt` indexed for scheduled cleanup. |
| `message_metadata` | **Preserved (Hardened)** | `message_metadata` table with **no client permissions** (server API key only), linked by `messageId` |

---

## 3. Proposed Appwrite TablesDB Data Model (`databaseId: "notexchat"`)

> All tables have **Row Security enabled** (`rowSecurity: true`). Default grant is **deny-all**; access is granted explicitly via table/row permissions or executed server-side via `node-appwrite` Admin Client.

### Table 1: `profiles`
- **Row ID:** Equals Appwrite Auth User `$id`.
- **Purpose:** Public directory profile + role/status mirror.

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `username` | `string` | 32 | Yes | — | Original-case username |
| `usernameLower` | `string` | 32 | Yes | — | Lowercased for case-insensitive unique index |
| `displayName` | `string` | 50 | Yes | — | User-editable display name |
| `role` | `enum` (`user`, `admin`) | — | Yes | `user` | Authoritative role (server writes only) |
| `disabledAt` | `datetime` | — | No | `null` | Mirrored with Appwrite Auth `status: false` |

- **Indexes:**
  - `idx_username_lower` (`unique`: `usernameLower`)
  - `idx_role` (`key`: `role`)
- **Permissions:**
  - Table: **none** for `users` / `any` (all reads/writes go through server route handlers OR row-level `read(Role.users())` only for non-sensitive fields if direct client reads are used). **Recommended:** Server-side reads via Next.js Route Handlers/Server Components so `role` and `disabledAt` are never exposed to arbitrary clients.

### Table 2: `invite_keys`
- **Row ID:** `ID.unique()`.
- **Purpose:** One-time or multi-use invite keys.

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `keyHash` | `string` | 64 | Yes | — | SHA-256 hex digest of the invite key |
| `keyHint` | `string` | 12 | Yes | — | Last 4–6 chars (or prefix) for admin UI display |
| `role` | `enum` (`user`, `admin`) | — | Yes | `user` | Role granted upon registration |
| `maxUses` | `integer` | — | Yes | `1` | Min `1`, max `1000` |
| `usedCount` | `integer` | — | Yes | `0` | Incremented atomically via `TablesDB` transaction |
| `createdBy` | `string` | 36 | No | `null` | Admin user `$id` |
| `expiresAt` | `datetime` | — | No | `null` | Optional expiration |
| `disabledAt` | `datetime` | — | No | `null` | Manual disable timestamp |

- **Indexes:**
  - `idx_key_hash` (`unique`: `keyHash`)
- **Permissions:** **Table: none. Rows: none.** Strictly server-side (`node-appwrite` API key only).

### Table 3: `conversations`
- **Row ID:** `"global"` for Global chat; `ID.unique()` for direct chats.
- **Purpose:** Global room and 1-to-1 direct rooms.

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `type` | `enum` (`global`, `direct`) | — | Yes | — | |
| `directKey` | `string` | 80 | No | `null` | `${min(a,b)}:${max(a,b)}` for direct; `null` for global |
| `memberIds` | `string[]` | 36 | No | `[]` | `[userA, userB]` for direct; empty for global |
| `lastMessageAt` | `datetime` | — | No | `null` | Optional optimization for sorting sidebar chats |

- **Indexes:**
  - `idx_direct_key` (`unique`: `directKey`)
  - `idx_member_ids` (`key`: `memberIds`)
- **Permissions:**
  - `global` row: `Permission.read(Role.users())` (Wait: see Auth Security Audit regarding disabled users — Appwrite Auth `status: false` blocks session creation/use immediately!).
  - `direct` rows: `Permission.read(Role.user(userA))`, `Permission.read(Role.user(userB))`. No client write/update/delete permissions; creation happens server-side only.

### Table 4: `messages`
- **Row ID:** `ID.unique()`.
- **Purpose:** Plain-text messages with 1-year retention.

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `conversationId` | `string` | 36 | Yes | — | `"global"` or direct conversation `$id` |
| `senderId` | `string` | 36 | Yes | — | Sender user `$id` |
| `senderName` | `string` | 50 | Yes | — | Snapshot of display name at send time (eliminates N+1 Realtime query; optional refresh from profile map) |
| `content` | `string` | 2000 | Yes | — | Trimmed, 1–2,000 chars |
| `expiresAt` | `datetime` | — | Yes | — | Server-set to `now + 1 year` |

- **Indexes:**
  - `idx_conv_created` (`key`: `conversationId` ASC, `$createdAt` DESC)
  - `idx_expires_at` (`key`: `expiresAt` ASC)
- **Permissions (Row-level, set by server API route on create):**
  - If `conversation.type === 'global'`: `[Permission.read(Role.users())]`
  - If `conversation.type === 'direct'`: `[Permission.read(Role.user(memberA)), Permission.read(Role.user(memberB))]`
  - **NO** `create`, `update`, or `delete` permissions for clients! All writes go strictly through `POST /api/messages` (server API key), which **guarantees** `message_metadata` logging, 1-year `expiresAt`, content validation, and membership enforcement.

### Table 5: `message_metadata`
- **Row ID:** Same as `message.$id`.
- **Purpose:** Private audit metadata for sent messages.

| Column | Type | Size | Required | Default | Notes |
| --- | --- | --- | --- | --- | --- |
| `senderIpHash` | `string` | 64 | No | `null` | HMAC-SHA256 hex using `IP_HASH_SECRET` |
| `userAgent` | `string` | 512 | No | `null` | Truncated to prevent oversized payloads |
| `clientType` | `string` | 20 | No | `web` | |
| `platform` | `string` | 64 | No | `null` | `sec-ch-ua-platform` |

- **Permissions:** **Table: none. Rows: none.** Strictly server-side.
- **Note:** Because Appwrite TablesDB does not have SQL `ON DELETE CASCADE` on unrelated tables, the scheduled expiration Appwrite Function must delete the corresponding `message_metadata` row whenever it deletes an expired `messages` row.

---

## 4. Relationships Diagram

```mermaid
erDiagram
    AUTH_USER ||--|| PROFILES : "same $id"
    PROFILES ||--o{ INVITE_KEYS : "createdBy"
    PROFILES }o--o{ CONVERSATIONS : "memberIds (direct)"
    CONVERSATIONS ||--o{ MESSAGES : "conversationId"
    PROFILES ||--o{ MESSAGES : "senderId"
    MESSAGES ||--|| MESSAGE_METADATA : "same $id"
```

---

## 5. Appwrite Official Capabilities Note
- **Verified native:** `TablesDB` tables/rows/columns/indexes, row-level `Permission.read(Role.user(...))`, `Transactions` API (atomic multi-row commits with optimistic concurrency, Free tier up to 100 ops/tx), `incrementRowColumn` atomic operator, `Query.cursorAfter($id)` cursor pagination (solves the same-ms timestamp bug natively!), `Channel.tablesdb(...).tables.messages.rows` Realtime with permission filtering, `Functions` cron schedules (daily expiration job).
- **Custom server-side:** Invite key hashing, atomic registration (Appwrite Auth user creation + transaction rollback via `users.delete()` if DB tx fails), cascading `message_metadata` deletion on expiry, `directKey` uniqueness enforcement.
