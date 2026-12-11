-- Waybound: friends, live locations and parties.
-- Run this once in your Supabase project: Dashboard > SQL Editor > New query > paste > Run.
-- It is safe to run again; it only creates what is missing and replaces functions/policies.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  color text not null default '#3b82f6',
  created_at timestamptz not null default now()
);

create table if not exists public.friendships (
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

create table if not exists public.locations (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  lat double precision not null,
  lon double precision not null,
  heading real,
  speed real,
  accuracy real,
  updated_at timestamptz not null default now()
);

create table if not exists public.parties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  owner uuid not null references public.profiles (id) on delete cascade,
  name text not null default 'Party',
  dest_name text,
  dest_lat double precision,
  dest_lon double precision,
  created_at timestamptz not null default now()
);

create table if not exists public.party_members (
  party_id uuid not null references public.parties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (party_id, user_id)
);

-- One party at a time per person.
create unique index if not exists party_members_one_party on public.party_members (user_id);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies can use them without recursion)
-- ---------------------------------------------------------------------------

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from friendships
    where status = 'accepted'
      and ((requester = a and addressee = b) or (requester = b and addressee = a))
  );
$$;

create or replace function public.share_party(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from party_members m1 join party_members m2 on m1.party_id = m2.party_id
    where m1.user_id = a and m2.user_id = b
  );
$$;

create or replace function public.is_party_member(p uuid, u uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from party_members where party_id = p and user_id = u);
$$;

-- Create the profile from the username given at sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  palette text[] := array['#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#8b5cf6','#ec4899'];
begin
  insert into profiles (id, username, color)
  values (new.id, new.raw_user_meta_data ->> 'username', palette[1 + floor(random() * 8)::int]);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.username_available(name text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from profiles where username = name::citext);
$$;

-- Send a friend request by username, or accept theirs if they already asked you.
create or replace function public.add_friend(name text)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select id into them from profiles where username = name::citext;
  if them is null then raise exception 'No user called %', name; end if;
  if them = me then raise exception 'That is you'; end if;
  if exists (select 1 from friendships where requester = them and addressee = me) then
    update friendships set status = 'accepted' where requester = them and addressee = me;
    return 'accepted';
  end if;
  insert into friendships (requester, addressee) values (me, them) on conflict do nothing;
  return 'requested';
end;
$$;

create or replace function public.respond_friend(other uuid, accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if accept then
    update friendships set status = 'accepted' where requester = other and addressee = auth.uid();
  else
    delete from friendships where requester = other and addressee = auth.uid();
  end if;
end;
$$;

create or replace function public.remove_friend(other uuid)
returns void language sql security definer set search_path = public as $$
  delete from friendships
  where (requester = auth.uid() and addressee = other) or (requester = other and addressee = auth.uid());
$$;

-- Parties
create or replace function public.create_party(p_name text, p_dest_name text, p_lat double precision, p_lon double precision)
returns parties language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p parties;
begin
  if me is null then raise exception 'Not signed in'; end if;
  delete from party_members where user_id = me;
  insert into parties (owner, name, dest_name, dest_lat, dest_lon)
  values (me, coalesce(nullif(p_name, ''), 'Party'), p_dest_name, p_lat, p_lon)
  returning * into p;
  insert into party_members (party_id, user_id) values (p.id, me);
  return p;
end;
$$;

create or replace function public.join_party(p_code text)
returns parties language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p parties;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into p from parties where code = upper(trim(p_code));
  if p.id is null then raise exception 'No party with code %', p_code; end if;
  delete from party_members where user_id = me and party_id <> p.id;
  insert into party_members (party_id, user_id) values (p.id, me) on conflict do nothing;
  return p;
end;
$$;

create or replace function public.leave_party()
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  pid uuid;
begin
  select party_id into pid from party_members where user_id = me;
  delete from party_members where user_id = me;
  -- An empty party is removed.
  delete from parties where id = pid and not exists (select 1 from party_members where party_id = pid);
end;
$$;

create or replace function public.set_party_destination(p_dest_name text, p_lat double precision, p_lon double precision)
returns void language plpgsql security definer set search_path = public as $$
begin
  update parties set dest_name = p_dest_name, dest_lat = p_lat, dest_lon = p_lon
  where id = (select party_id from party_members where user_id = auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.locations enable row level security;
alter table public.parties enable row level security;
alter table public.party_members enable row level security;

drop policy if exists "profiles readable by signed-in users" on public.profiles;
create policy "profiles readable by signed-in users" on public.profiles
  for select to authenticated using (true);
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships
  for select to authenticated using (auth.uid() in (requester, addressee));

drop policy if exists "see allowed locations" on public.locations;
create policy "see allowed locations" on public.locations
  for select to authenticated using (
    user_id = auth.uid() or public.are_friends(auth.uid(), user_id) or public.share_party(auth.uid(), user_id)
  );
drop policy if exists "write own location" on public.locations;
create policy "write own location" on public.locations
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "update own location" on public.locations;
create policy "update own location" on public.locations
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own location" on public.locations;
create policy "delete own location" on public.locations
  for delete to authenticated using (user_id = auth.uid());

-- Members see their party; friends of the owner see it too, so they can join.
drop policy if exists "see parties" on public.parties;
create policy "see parties" on public.parties
  for select to authenticated using (
    public.is_party_member(id, auth.uid()) or public.are_friends(auth.uid(), owner)
  );

drop policy if exists "see party members" on public.party_members;
create policy "see party members" on public.party_members
  for select to authenticated using (
    public.is_party_member(party_id, auth.uid())
    or exists (select 1 from public.parties p where p.id = party_id and public.are_friends(auth.uid(), p.owner))
  );

-- ---------------------------------------------------------------------------
-- Realtime: push changes to the app instantly
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['locations', 'friendships', 'parties', 'party_members'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

grant execute on function public.username_available(text) to anon, authenticated;
