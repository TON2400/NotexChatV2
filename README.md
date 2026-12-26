# NotexChat 2.0

Private, invite-only text chat built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, and **Supabase** (`Auth`, `PostgreSQL + RLS`, `Realtime`).

## Supabase Setup

1. Create a Supabase project.
2. Open **SQL Editor** in your Supabase Dashboard and paste/run [`supabase/setup.sql`](./supabase/setup.sql) (idempotent — safe to re-run).
   - Creates all 6 tables (`profiles`, `invite_keys`, `conversations`, `conversation_members`, `messages`, `message_metadata`), indexes, triggers, hardened `SECURITY DEFINER` RPCs, strict RLS policies, Realtime publication, and seeds the `global` room.
   - If you use Supabase CLI instead: `supabase db push` (reads [`supabase/migrations/001_notexchat_v2.sql`](./supabase/migrations/001_notexchat_v2.sql)).
3. Optional: Enable `pg_cron` in **Database → Extensions**, then re-run `supabase/setup.sql` so daily message expiration (`03:17 UTC`) is scheduled.

## Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase credentials:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — **never** prefix with `NEXT_PUBLIC_`)
- `IP_HASH_SECRET` (server-only long random string for HMAC-SHA256 IP hashing)

## First Admin Account

Generate a one-time random admin invite key (expires in 1 hour, hashed with SHA-256 in DB):

```bash
npm run seed
```

Then open `/register` and create your admin account using that key. After that, manage users and invite keys at `/admin`.

## Commands

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```
