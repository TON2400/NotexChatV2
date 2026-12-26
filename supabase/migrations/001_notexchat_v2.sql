-- ============================================================================
-- NotexChat 2.0 — Complete Supabase Setup Script (Idempotent)
-- Paste into Supabase Dashboard → SQL Editor → Run.
-- Also safe to use as supabase/migrations/001_notexchat_v2.sql via CLI.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. TABLES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

create table if not exists public.invite_keys (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  key_hint text not null,
  created_by uuid references public.profiles(id) on delete set null,
  role text not null default 'user' check (role in ('user', 'admin')),
  max_uses integer not null check (max_uses > 0 and max_uses <= 1000),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= max_uses),
  expires_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('direct', 'global')),
  direct_key text unique,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (type = 'global' and direct_key is null)
    or (type = 'direct' and direct_key is not null)
  )
);

create unique index if not exists one_global_conversation_idx
  on public.conversations (type) where type = 'global';

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '1 year')
);

create index if not exists messages_conversation_created_id_idx
  on public.messages (conversation_id, created_at desc, id desc);
create index if not exists messages_expires_idx
  on public.messages (expires_at);

create table if not exists public.message_metadata (
  message_id uuid primary key references public.messages(id) on delete cascade,
  sender_ip_hash text,
  user_agent text,
  client_type text default 'web',
  platform text,
  created_at timestamptz not null default now()
);

-- 2. HELPER FUNCTIONS (SECURITY DEFINER, strict search_path)
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and disabled_at is null
  );
$$;

revoke all on function public.is_active_user() from public, anon;
grant execute on function public.is_active_user() to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and disabled_at is null
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.get_current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select p from public.profiles p
  where p.id = (select auth.uid()) and p.disabled_at is null;
$$;

revoke all on function public.get_current_profile() from public, anon;
grant execute on function public.get_current_profile() to authenticated;

create or replace function public.is_conversation_member(target_conversation uuid, target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = target_conversation
      and user_id = target_user
      and target_user = (select auth.uid())
      and (select public.is_active_user())
  );
$$;

revoke all on function public.is_conversation_member(uuid, uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;

-- 3. TRIGGERS
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.role is distinct from new.role or old.disabled_at is distinct from new.disabled_at)
     and coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'role and status changes are restricted';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.protect_profile_role() from public, anon, authenticated;

drop trigger if exists protect_profile_role_trigger on public.profiles;
create trigger protect_profile_role_trigger
  before update on public.profiles
  for each row execute function public.protect_profile_role();

create or replace function public.normalize_message_expiry()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.conversation_id := old.conversation_id;
    new.sender_id := old.sender_id;
    new.created_at := old.created_at;
    new.expires_at := old.expires_at;
    return new;
  end if;
  new.created_at := coalesce(new.created_at, now());
  new.expires_at := new.created_at + interval '1 year';
  return new;
end;
$$;

revoke all on function public.normalize_message_expiry() from public, anon, authenticated;

drop trigger if exists normalize_message_expiry_trigger on public.messages;
create trigger normalize_message_expiry_trigger
  before insert or update on public.messages
  for each row execute function public.normalize_message_expiry();

-- 4. ATOMIC RPCs (Registration, Direct Chat, Message+Metadata, Expiration)
create or replace function public.check_registration_eligibility(
  p_username text,
  p_key_hash text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.invite_keys;
begin
  if exists (select 1 from public.profiles where lower(username) = lower(trim(p_username))) then
    raise exception 'username already taken';
  end if;

  select * into invite from public.invite_keys where key_hash = p_key_hash;
  if not found then raise exception 'invalid invite key'; end if;
  if invite.disabled_at is not null then raise exception 'invite key disabled'; end if;
  if invite.expires_at is not null and invite.expires_at <= now() then raise exception 'invite key expired'; end if;
  if invite.used_count >= invite.max_uses then raise exception 'invite key already used'; end if;
end;
$$;

revoke all on function public.check_registration_eligibility(text, text) from public, anon, authenticated;
grant execute on function public.check_registration_eligibility(text, text) to service_role;

create or replace function public.complete_user_registration(
  p_user_id uuid,
  p_username text,
  p_display_name text,
  p_key_hash text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.invite_keys;
  created_profile public.profiles;
begin
  if exists (select 1 from public.profiles where lower(username) = lower(trim(p_username))) then
    raise exception 'username already taken';
  end if;

  select * into invite from public.invite_keys
  where key_hash = p_key_hash
  for update;

  if not found then raise exception 'invalid invite key'; end if;
  if invite.disabled_at is not null then raise exception 'invite key disabled'; end if;
  if invite.expires_at is not null and invite.expires_at <= now() then raise exception 'invite key expired'; end if;
  if invite.used_count >= invite.max_uses then raise exception 'invite key already used'; end if;

  update public.invite_keys
  set used_count = used_count + 1
  where id = invite.id;

  insert into public.profiles (id, username, display_name, role)
  values (p_user_id, trim(p_username), trim(p_display_name), invite.role)
  returning * into created_profile;

  return created_profile;
end;
$$;

revoke all on function public.complete_user_registration(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_user_registration(uuid, text, text, text) to service_role;

create or replace function public.get_or_create_direct_conversation(p_other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := (select auth.uid());
  pair_key text;
  conv_id uuid;
begin
  if current_user_id is null or not (select public.is_active_user()) then
    raise exception 'unauthorized';
  end if;
  if p_other_user is null or p_other_user = current_user_id then
    raise exception 'invalid recipient';
  end if;
  if not exists (select 1 from public.profiles where id = p_other_user and disabled_at is null) then
    raise exception 'user not found';
  end if;

  pair_key := least(current_user_id::text, p_other_user::text)
    || ':' || greatest(current_user_id::text, p_other_user::text);
  perform pg_advisory_xact_lock(hashtext(pair_key));

  select id into conv_id from public.conversations where direct_key = pair_key;
  if conv_id is null then
    insert into public.conversations(type, direct_key)
    values ('direct', pair_key)
    returning id into conv_id;

    insert into public.conversation_members(conversation_id, user_id)
    values (conv_id, current_user_id), (conv_id, p_other_user);
  end if;
  return conv_id;
end;
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public, anon;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

create or replace function public.create_message_with_metadata(
  p_conversation_id uuid,
  p_sender_id uuid,
  p_sender_name text,
  p_content text,
  p_sender_ip_hash text,
  p_user_agent text,
  p_client_type text,
  p_platform text
)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  conv public.conversations;
  inserted public.messages;
begin
  if not exists (
    select 1 from public.profiles where id = p_sender_id and disabled_at is null
  ) then
    raise exception 'unauthorized';
  end if;

  select * into conv from public.conversations where id = p_conversation_id;
  if not found then raise exception 'conversation not found'; end if;

  if conv.type <> 'global' and not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = p_sender_id
  ) then
    raise exception 'forbidden';
  end if;

  insert into public.messages (conversation_id, sender_id, sender_name, content)
  values (p_conversation_id, p_sender_id, p_sender_name, p_content)
  returning * into inserted;

  insert into public.message_metadata (
    message_id, sender_ip_hash, user_agent, client_type, platform
  )
  values (
    inserted.id,
    p_sender_ip_hash,
    left(p_user_agent, 512),
    coalesce(p_client_type, 'web'),
    left(p_platform, 64)
  );

  update public.conversations
  set last_message_at = inserted.created_at
  where id = p_conversation_id;

  return inserted;
end;
$$;

revoke all on function public.create_message_with_metadata(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_message_with_metadata(uuid, uuid, text, text, text, text, text, text)
  to service_role;

create or replace function public.delete_expired_messages()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  with expired as (
    select id from public.messages
    where expires_at <= now()
    limit 5000
  )
  delete from public.messages m
  using expired e
  where m.id = e.id;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.delete_expired_messages() from public, anon, authenticated;
grant execute on function public.delete_expired_messages() to service_role;

-- 5. ROW LEVEL SECURITY & LEAST-PRIVILEGE GRANTS
alter table public.profiles enable row level security;
alter table public.invite_keys enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_metadata enable row level security;

drop policy if exists profiles_select_authenticated on public.profiles;
create policy profiles_select_authenticated on public.profiles
  for select to authenticated
  using ((select public.is_active_user()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and disabled_at is null)
  with check (id = (select auth.uid()) and disabled_at is null);

drop policy if exists conversations_member_select on public.conversations;
create policy conversations_member_select on public.conversations
  for select to authenticated
  using (
    (select public.is_active_user()) and (
      type = 'global'
      or (select public.is_conversation_member(id, (select auth.uid())))
    )
  );

drop policy if exists conversation_members_visible_select on public.conversation_members;
create policy conversation_members_visible_select on public.conversation_members
  for select to authenticated
  using (
    (select public.is_active_user()) and (
      user_id = (select auth.uid())
      or (select public.is_conversation_member(conversation_id, (select auth.uid())))
      or exists (
        select 1 from public.conversations c
        where c.id = conversation_id and c.type = 'global'
      )
    )
  );

drop policy if exists messages_visible_select on public.messages;
create policy messages_visible_select on public.messages
  for select to authenticated
  using (
    (select public.is_active_user())
    and expires_at > now()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (
        c.type = 'global'
        or (select public.is_conversation_member(c.id, (select auth.uid())))
      )
    )
  );

-- Explicit least-privilege table grants (no direct client writes on messages/invites/metadata)
revoke all on public.profiles from anon, authenticated;
grant select (id, username, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

revoke all on public.invite_keys from anon, authenticated;
revoke all on public.message_metadata from anon, authenticated;

revoke all on public.conversations from anon, authenticated;
grant select on public.conversations to authenticated;

revoke all on public.conversation_members from anon, authenticated;
grant select on public.conversation_members to authenticated;

revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

-- 6. REALTIME (messages table only, default replica identity)
alter table public.messages replica identity default;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
exception when undefined_object then
  null;
end $$;

-- 7. SEED GLOBAL CONVERSATION (no hardcoded admin invite key!)
insert into public.conversations (type)
values ('global')
on conflict (type) where type = 'global' do nothing;

-- 8. SCHEDULE DAILY EXPIRATION (03:17 UTC) IF pg_cron IS ENABLED
do $block$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $sql$
      select case
        when exists (select 1 from cron.job where jobname = 'notex-expire-messages')
          then null
        else cron.schedule('notex-expire-messages', '17 3 * * *', 'select public.delete_expired_messages()')
      end
    $sql$;
  end if;
exception when duplicate_object then
  null;
end $block$;
