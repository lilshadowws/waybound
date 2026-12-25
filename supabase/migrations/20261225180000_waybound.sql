-- Waybound: accounts, friends, parties, chat and speed trap reports on one shared Supabase project.
--
-- How access works
--  * No table can be read or written directly. The app calls the functions in "public" below; each one works
--    out who is asking from their sign-in (auth.uid()) and hands out only what that person may see.
--  * Live messages go through private Realtime channels. The policies at the end decide who may listen:
--      user:<user id>    only that user                 "something of yours changed"
--      loc:<key>         that person's friends          their position
--      room:<key>        members, who may also send     positions, voice call set-up
--      feed:<key>        members, only the database sends   party changes, chat: so these can't be forged
--      reports:<cell>    everyone signed in             speed trap reports in one map cell
--  * Realtime keeps an open channel open even after someone loses access. So whenever somebody leaves, is
--    removed or is unfriended, the channel gets a new random key, and only those still allowed are told it.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------- Tables ----------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  color text not null default '#3b82f6' check (color ~ '^#[0-9a-f]{6}$'),
  icon text not null default 'arrow' check (icon ~ '^[a-z]{2,12}$'),
  created_at timestamptz not null default now()
);
create unique index profiles_username on public.profiles (lower(username));

create table public.friend_requests (
  from_id uuid not null references public.profiles on delete cascade,
  to_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id), check (from_id <> to_id)
);
create index friend_requests_to on public.friend_requests (to_id);

create table public.friends ( -- both directions are stored
  user_id uuid not null references public.profiles on delete cascade,
  friend_id uuid not null references public.profiles on delete cascade,
  primary key (user_id, friend_id), check (user_id <> friend_id)
);
create index friends_other on public.friends (friend_id);

create table public.locations ( -- the last known position, one row per person who shares it
  user_id uuid primary key references public.profiles on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  heading real, speed real, accuracy real,
  to_friends boolean not null, to_party boolean not null,
  t timestamptz not null default now()
);
create index locations_t on public.locations (t);

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  key uuid not null default gen_random_uuid(),    -- names the realtime channels; replaced when somebody goes
  name text not null check (char_length(name) between 1 and 40),
  owner uuid not null references public.profiles on delete cascade,
  settings jsonb not null default '{}',
  plan jsonb not null default '{}',               -- { dest, stops: [], meet, route }
  rev bigint not null default 1,
  created_at timestamptz not null default now()
);
create index parties_owner on public.parties (owner);

create table public.party_members (
  user_id uuid primary key references public.profiles on delete cascade, -- one party at a time
  party_id uuid not null references public.parties on delete cascade,
  role text not null default 'member' check (role in ('host', 'mod', 'member')),
  color text not null,
  muted boolean not null default false,
  trip jsonb,                                     -- their own progress: { st, eta, left, to }
  joined_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz not null default now()
);
create index party_members_party on public.party_members (party_id);

create table public.party_bans (
  party_id uuid not null references public.parties on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  primary key (party_id, user_id)
);
create index party_bans_user on public.party_bans (user_id);

create table public.party_messages (
  id bigint generated always as identity primary key,
  party_id uuid not null references public.parties on delete cascade,
  user_id uuid references public.profiles on delete set null,
  name text not null,
  kind text not null check (kind in ('text', 'quick', 'event')),
  body text not null check (char_length(body) between 1 and 500),
  client_id uuid not null,                        -- made by the sender, so a resend is not stored twice
  t timestamptz not null default now(),
  unique (party_id, client_id)
);
create index party_messages_user on public.party_messages (user_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  cell text not null check (cell ~ '^[0-9b-hjkmnp-z]{4}$'),
  type text not null check (type ~ '^[a-z_]{2,20}$'),
  lat double precision not null, lon double precision not null, dir smallint,
  by_id uuid references public.profiles on delete set null,
  t timestamptz not null default now(),
  last timestamptz not null default now()         -- last time somebody saw it
);
create index reports_cell on public.reports (cell);
create index reports_by on public.reports (by_id);

create table public.report_votes (
  report_id uuid not null references public.reports on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  yes boolean not null,
  primary key (report_id, user_id)
);
create index report_votes_user on public.report_votes (user_id);

create table private.loc_keys (                   -- names each person's position channel for friends
  user_id uuid primary key references public.profiles on delete cascade,
  key uuid not null default gen_random_uuid()
);
create table private.join_fails (user_id uuid not null, t timestamptz not null default now()); -- wrong party codes
create index join_fails_user on private.join_fails (user_id, t);

do $$ declare t text; begin
  foreach t in array array['public.profiles', 'public.friend_requests', 'public.friends', 'public.locations', 'public.parties',
    'public.party_members', 'public.party_bans', 'public.party_messages', 'public.reports', 'public.report_votes',
    'private.loc_keys', 'private.join_fails'] loop
    execute format('alter table %s enable row level security', t);  -- no policies: nobody gets in directly
    execute format('revoke all on %s from anon, authenticated', t);
  end loop;
end $$;

-- ---------- Helpers (not callable from the app) ----------

create function private.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'no_profile'; end if;
  return me;
end $$;

create function private.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as
$$ select (extract(epoch from t) * 1000)::bigint $$;

create function private.tell(topic text, event text, payload jsonb default '{}') returns void language sql security definer set search_path = '' as
$$ select realtime.send(payload, event, topic, true) $$;

create function private.tell_user(who uuid, what text) returns void language sql security definer set search_path = '' as
$$ select private.tell('user:' || who, 'changed', jsonb_build_object('what', what)) $$;

create function private.person(who uuid) returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('id', id, 'username', username, 'color', color, 'icon', icon) from public.profiles where id = who $$;

create function private.are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.friends where user_id = a and friend_id = b) $$;

create function private.loc_json(l public.locations) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('u', l.user_id, 'lat', l.lat, 'lon', l.lon, 'h', l.heading, 's', l.speed, 'a', l.accuracy, 't', private.ms(l.t)) $$;

-- A setting of a party, with its default.
create function private.setting(s jsonb, k text) returns text language sql immutable set search_path = '' as
$$ select coalesce(s ->> k, case k when 'plan' then 'all' when 'invite' then 'all' when 'friends' then 'true' when 'locked' then 'false' when 'chat' then 'true' when 'voice' then 'true' when 'max' then '12' end) $$;

-- Everything a member needs to know about their party, so joining late or coming back gets the whole state.
create function private.party_json(pid uuid, who uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'key', p.key, 'name', p.name, 'owner', p.owner, 'settings', p.settings, 'plan', p.plan, 'rev', p.rev,
    'created', private.ms(p.created_at), 'role', me.role,
    'code', case when me.role <> 'member' or private.setting(p.settings, 'invite') = 'all' then p.code end,
    'members', (
      select jsonb_agg(private.person(m.user_id) || jsonb_build_object('color', m.color, 'role', m.role, 'muted', m.muted, 'trip', m.trip,
        'joined', private.ms(m.joined_at), 'seen', private.ms(m.seen_at),
        'loc', (select private.loc_json(l) from public.locations l where l.user_id = m.user_id and l.to_party)) order by m.joined_at)
      from public.party_members m where m.party_id = p.id))
  from public.parties p join public.party_members me on me.party_id = p.id and me.user_id = who
  where p.id = pid
$$;

-- Locks the caller's party so that simultaneous changes queue up; checks what they may do.
create function private.lock_party(who uuid, need text default 'member', out p public.parties, out m public.party_members)
language plpgsql security definer set search_path = '' as $$
begin
  select * into m from public.party_members where user_id = who;
  if m.party_id is null then raise exception 'no_party'; end if;
  select * into p from public.parties where id = m.party_id for update;
  select * into m from public.party_members where user_id = who; -- again: it may have changed while waiting
  if p.id is null or m.party_id is distinct from p.id then raise exception 'no_party'; end if;
  if (need = 'host' and m.role <> 'host') or (need = 'mod' and m.role = 'member')
    or (need = 'plan' and m.role = 'member' and private.setting(p.settings, 'plan') <> 'all') then raise exception 'not_allowed'; end if;
end $$;

-- Announce a change. new_key: somebody went, so the channels move to a name they don't know.
create function private.party_changed(pid uuid, new_key boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare old uuid; r bigint;
begin
  select key into old from public.parties where id = pid;
  update public.parties set rev = rev + 1, key = case when new_key then gen_random_uuid() else key end where id = pid returning rev into r;
  perform private.tell('feed:' || old, 'changed', jsonb_build_object('rev', r));
end $$;

create function private.party_event(pid uuid, who uuid, body text) returns void language plpgsql security definer set search_path = '' as $$
declare msg public.party_messages; k uuid;
begin
  insert into public.party_messages (party_id, user_id, name, kind, body, client_id)
    values (pid, who, (select username from public.profiles where id = who), 'event', body, gen_random_uuid()) returning * into msg;
  select key into k from public.parties where id = pid;
  perform private.tell('feed:' || k, 'chat', private.msg_json(msg));
end $$;

create function private.msg_json(m public.party_messages) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('id', m.id, 'u', m.user_id, 'name', m.name, 'kind', m.kind, 'body', m.body, 'cid', m.client_id, 't', private.ms(m.t)) $$;

-- Takes somebody out of their party; the host's role passes on, and an empty party ends.
create function private.drop_member(pid uuid, who uuid) returns void language plpgsql security definer set search_path = '' as $$
declare was text; heir uuid;
begin
  delete from public.party_members where party_id = pid and user_id = who returning role into was;
  if was is null then return; end if;
  if was = 'host' then
    select user_id into heir from public.party_members where party_id = pid
      order by (seen_at > now() - interval '2 minutes') desc, (role = 'mod') desc, joined_at limit 1;
    if heir is null then delete from public.parties where id = pid; return; end if;
    update public.party_members set role = 'host' where user_id = heir;
    update public.parties set owner = heir where id = pid;
  end if;
end $$;

create function private.new_code() returns text language plpgsql volatile security definer set search_path = '' as $$
declare abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; raw bytea;
begin
  loop
    raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); -- bytes 6 and 8 hold fixed bits and are not used
    c := '';
    for i in 0..5 loop c := c || substr(abc, get_byte(raw, i) % 32 + 1, 1); end loop;
    exit when not exists (select 1 from public.parties where code = c);
  end loop;
  return c;
end $$;

create function private.free_color(pid uuid, want text) returns text language sql stable security definer set search_path = '' as $$
  select c from unnest(array[want, '#ef4444', '#3b82f6', '#22c55e', '#f97316', '#a855f7', '#14b8a6', '#eab308', '#ec4899', '#6366f1', '#84cc16', '#06b6d4', '#be123c', '#78716c', '#0f766e', '#7c2d12', '#1d4ed8']) with ordinality as x(c, n)
  order by exists (select 1 from public.party_members m where m.party_id = pid and m.color = c), n limit 1
$$;

-- What nobody needs any more: parties without a sign of life for a day, old positions, expired reports.
create function private.tidy() returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.parties p where p.id in (
    select id from public.parties q where not exists (select 1 from public.party_members m where m.party_id = q.id and m.seen_at > now() - interval '24 hours')
    order by id for update skip locked);
  delete from public.locations where t < now() - interval '24 hours';
  delete from public.reports where last < now() - case when type = 'camera' then interval '30 days' else interval '6 hours' end;
  delete from private.join_fails where t < now() - interval '1 hour';
end $$;

-- Who may listen to, and who may send on, a realtime channel.
create function private.can_listen(topic text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare kind text := split_part(topic, ':', 1); k text := split_part(topic, ':', 2); me uuid := auth.uid();
begin
  if me is null then return false; end if;
  return case kind
    when 'user' then k = me::text
    when 'room' then exists (select 1 from public.party_members m join public.parties p on p.id = m.party_id where m.user_id = me and p.key::text = k)
    when 'feed' then exists (select 1 from public.party_members m join public.parties p on p.id = m.party_id where m.user_id = me and p.key::text = k)
    when 'loc' then exists (select 1 from private.loc_keys l join public.friends f on f.friend_id = l.user_id where f.user_id = me and l.key::text = k)
    when 'reports' then k ~ '^[0-9b-hjkmnp-z]{4}$'
    else false end;
end $$;
create function private.can_send(topic text) returns boolean language sql stable security definer set search_path = '' as
$$ select split_part(topic, ':', 1) = 'room' and private.can_listen(topic) $$;

-- ---------- Account ----------

create function public.set_profile(p_username text, p_color text default null, p_icon text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_username !~ '^[A-Za-z0-9_]{3,20}$' then raise exception 'bad_username'; end if;
  begin
    insert into public.profiles (id, username, color, icon) values (me, p_username,
      coalesce(p_color, (array['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'])[1 + floor(random() * 8)::int]), coalesce(p_icon, 'arrow'))
    on conflict (id) do update set username = excluded.username, color = coalesce(p_color, public.profiles.color), icon = coalesce(p_icon, public.profiles.icon);
  exception when unique_violation then raise exception 'username_taken'; end;
  insert into private.loc_keys (user_id) values (me) on conflict do nothing;
  select party_id into pid from public.party_members where user_id = me;
  if pid is not null then
    if p_color is not null and not exists (select 1 from public.party_members where party_id = pid and color = p_color and user_id <> me) then
      update public.party_members set color = p_color where user_id = me;
    end if;
    perform private.party_changed(pid);
  end if;
  return private.person(me);
end $$;

-- Everything the app shows after signing in, in one call.
create function public.my_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'now', private.ms(clock_timestamp()),
    'profile', private.person(me),
    'friends', coalesce((select jsonb_agg(private.person(f.friend_id) || jsonb_build_object(
        'key', (select key from private.loc_keys k where k.user_id = f.friend_id),
        'loc', (select private.loc_json(l) from public.locations l where l.user_id = f.friend_id and l.to_friends)))
      from public.friends f where f.user_id = me), '[]'),
    'incoming', coalesce((select jsonb_agg(private.person(from_id) order by created_at) from public.friend_requests where to_id = me), '[]'),
    'outgoing', coalesce((select jsonb_agg(private.person(to_id) order by created_at) from public.friend_requests where from_id = me), '[]'),
    'party', (select private.party_json(party_id, me) from public.party_members where user_id = me),
    'friendParties', coalesce((select jsonb_agg(distinct jsonb_build_object('id', p.id, 'name', p.name, 'dest', p.plan -> 'dest' ->> 'name', 'host', private.person(p.owner)))
      from public.friends f join public.party_members m on m.user_id = f.friend_id join public.parties p on p.id = m.party_id
      where f.user_id = me and private.setting(p.settings, 'friends') = 'true' and private.setting(p.settings, 'locked') <> 'true'
        and not exists (select 1 from public.party_members x where x.party_id = p.id and x.user_id = me)
        and not exists (select 1 from public.party_bans b where b.party_id = p.id and b.user_id = me)), '[]'));
end $$;

create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid uuid; other uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.party_members where user_id = me) then perform public.party_leave(); end if;
  for other in select friend_id from public.friends where user_id = me loop perform private.tell_user(other, 'friends'); end loop;
  delete from auth.users where id = me; -- everything else goes with it
end $$;

-- ---------- Friends ----------

create function public.friend_request(p_username text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); other uuid;
begin
  select id into other from public.profiles where lower(username) = lower(trim(p_username));
  if other is null then raise exception 'no_user'; end if;
  if other = me then raise exception 'thats_you'; end if;
  if private.are_friends(me, other) then return 'already'; end if;
  if exists (select 1 from public.friend_requests where from_id = other and to_id = me) then
    perform public.friend_respond(other, true); return 'accepted';
  end if;
  if (select count(*) from public.friend_requests where from_id = me) >= 50 then raise exception 'too_many'; end if;
  insert into public.friend_requests values (me, other) on conflict do nothing;
  perform private.tell_user(other, 'friends');
  return 'requested';
end $$;

create function public.friend_respond(p_id uuid, p_accept boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me();
begin
  delete from public.friend_requests where from_id = p_id and to_id = me;
  if not found then return; end if;
  if p_accept then
    delete from public.friend_requests where from_id = me and to_id = p_id;
    insert into public.friends values (me, p_id), (p_id, me) on conflict do nothing;
  end if;
  perform private.tell_user(p_id, 'friends');
end $$;

-- Ends a friendship, or takes back a request.
create function public.friend_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); other uuid;
begin
  delete from public.friend_requests where from_id = me and to_id = p_id;
  delete from public.friends where (user_id = me and friend_id = p_id) or (user_id = p_id and friend_id = me);
  if found then -- both get a new position channel, so neither can go on listening
    update private.loc_keys set key = gen_random_uuid() where user_id in (me, p_id);
    for other in select distinct friend_id from public.friends where user_id in (me, p_id) loop perform private.tell_user(other, 'friends'); end loop;
  end if;
  perform private.tell_user(p_id, 'friends');
end $$;

-- ---------- Position and sign of life ----------

-- Called every 15 to 60 seconds. p: { lat, lon, h, s, a, friends, party, trip }; without lat: only "I am here".
-- The answer carries the party's revision, so a client that missed a message notices.
create function public.beat(p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); l public.locations; k uuid; pr public.parties;
begin
  if octet_length(p::text) > 2000 then raise exception 'too_big'; end if;
  if (p ->> 'lat') is null then
    delete from public.locations where user_id = me returning * into l;
    if l.to_friends then
      select key into k from private.loc_keys where user_id = me;
      perform private.tell('loc:' || k, 'loc', jsonb_build_object('u', me, 'off', true));
    end if;
  else
    insert into public.locations as x values (me, (p ->> 'lat')::float8, (p ->> 'lon')::float8, (p ->> 'h')::real, (p ->> 's')::real, (p ->> 'a')::real,
      coalesce((p ->> 'friends')::boolean, false), coalesce((p ->> 'party')::boolean, false), now())
    on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, heading = excluded.heading, speed = excluded.speed, accuracy = excluded.accuracy,
      to_friends = excluded.to_friends, to_party = excluded.to_party, t = excluded.t
    returning * into l;
    select key into k from private.loc_keys where user_id = me;
    if exists (select 1 from public.friends where user_id = me) then
      perform private.tell('loc:' || k, 'loc', case when l.to_friends then private.loc_json(l) else jsonb_build_object('u', me, 'off', true) end);
    end if;
  end if;
  update public.party_members set seen_at = now(), trip = case when p ? 'trip' then nullif(p -> 'trip', 'null') else trip end where user_id = me;
  select q.* into pr from public.parties q join public.party_members m on m.party_id = q.id where m.user_id = me;
  return jsonb_build_object('now', private.ms(clock_timestamp()), 'rev', pr.rev, 'party', pr.id);
end $$;

-- ---------- Parties ----------

create function public.my_party() returns jsonb language sql stable security definer set search_path = '' as
$$ select private.party_json(party_id, user_id) from public.party_members where user_id = auth.uid() $$;

create function public.party_create(p_name text, p_dest jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pid uuid; col text;
begin
  perform private.tidy();
  if exists (select 1 from public.party_members where user_id = me) then perform public.party_leave(); end if;
  select color into col from public.profiles where id = me;
  insert into public.parties (code, name, owner, plan) values (private.new_code(), left(trim(p_name), 40), me,
    case when p_dest is null then '{}' else jsonb_build_object('dest', private.place(p_dest, me)) end) returning id into pid;
  insert into public.party_members (user_id, party_id, role, color) values (me, pid, 'host', col);
  return private.party_json(pid, me);
end $$;

-- A place as sent by the app, reduced to what belongs in one.
create function private.place(p jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare la float8 := (p ->> 'lat')::float8; lo float8 := (p ->> 'lon')::float8;
begin
  if la is null or lo is null or la not between -90 and 90 or lo not between -180 and 180 then raise exception 'bad_place'; end if;
  return jsonb_build_object('id', gen_random_uuid(), 'name', left(coalesce(p ->> 'name', ''), 120), 'lat', la, 'lon', lo, 'by', who);
end $$;

-- Join by code, or a friend's party by its id. Problems come back as { error } so that wrong codes can be counted.
create function public.party_join(p_code text default null, p_party uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties; mine uuid;
begin
  if p_code is not null then
    if (select count(*) from private.join_fails where user_id = me and t > now() - interval '10 minutes') >= 10 then return '{"error":"too_many_tries"}'; end if;
    select * into pr from public.parties where code = upper(trim(p_code)) for update;
  else
    select * into pr from public.parties where id = p_party and private.setting(settings, 'friends') = 'true'
      and exists (select 1 from public.party_members m join public.friends f on f.friend_id = m.user_id where m.party_id = p_party and f.user_id = me) for update;
  end if;
  if pr.id is null then
    insert into private.join_fails (user_id) values (me);
    return '{"error":"wrong_code"}';
  end if;
  select party_id into mine from public.party_members where user_id = me;
  if mine = pr.id then return private.party_json(pr.id, me); end if; -- already in: the same answer, nothing changes
  if exists (select 1 from public.party_bans where party_id = pr.id and user_id = me) then return '{"error":"removed"}'; end if;
  if private.setting(pr.settings, 'locked') = 'true' then return '{"error":"locked"}'; end if;
  if (select count(*) from public.party_members where party_id = pr.id) >= private.setting(pr.settings, 'max')::int then return '{"error":"full"}'; end if;
  if mine is not null then perform public.party_leave(); end if;
  insert into public.party_members (user_id, party_id, color) values (me, pr.id, private.free_color(pr.id, (select color from public.profiles where id = me)));
  perform private.party_changed(pr.id);
  perform private.party_event(pr.id, me, 'joined');
  return private.party_json(pr.id, me);
end $$;

create function public.party_leave() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record; now_host uuid;
begin
  select * into x from private.lock_party(me);
  perform private.drop_member((x.p).id, me);
  if exists (select 1 from public.parties where id = (x.p).id) then
    perform private.party_event((x.p).id, me, 'left');
    select owner into now_host from public.parties where id = (x.p).id;
    if now_host <> (x.p).owner then perform private.party_event((x.p).id, now_host, 'host'); end if;
    perform private.party_changed((x.p).id, true);
  end if;
end $$;

create function public.party_end() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record;
begin
  select * into x from private.lock_party(me, 'host');
  perform private.tell('feed:' || (x.p).key, 'ended');
  delete from public.parties where id = (x.p).id;
end $$;

-- Host and co-hosts. p_op: kick (can't come back), role (host only), mute, host (hand over; host only)
create function public.party_member(p_id uuid, p_op text, p_value text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record; t public.party_members;
begin
  select * into x from private.lock_party(me, case when p_op in ('role', 'host') then 'host' else 'mod' end);
  select * into t from public.party_members where user_id = p_id and party_id = (x.p).id;
  if t.user_id is null then raise exception 'not_member'; end if;
  if p_id = me or t.role = 'host' or (t.role = 'mod' and (x.m).role <> 'host') then raise exception 'not_allowed'; end if;
  if p_op = 'kick' then
    insert into public.party_bans values ((x.p).id, p_id) on conflict do nothing;
    perform private.drop_member((x.p).id, p_id);
    perform private.party_event((x.p).id, p_id, 'removed');
    perform private.party_changed((x.p).id, true);
    perform private.tell_user(p_id, 'kicked');
  elsif p_op = 'role' and p_value in ('mod', 'member') then
    update public.party_members set role = p_value where user_id = p_id;
    perform private.party_changed((x.p).id);
  elsif p_op = 'mute' then
    update public.party_members set muted = p_value::boolean where user_id = p_id;
    perform private.party_changed((x.p).id);
  elsif p_op = 'host' then
    update public.party_members set role = 'mod' where user_id = me;
    update public.party_members set role = 'host' where user_id = p_id;
    update public.parties set owner = p_id where id = (x.p).id;
    perform private.party_event((x.p).id, p_id, 'host');
    perform private.party_changed((x.p).id);
  else raise exception 'bad_request'; end if;
  return private.party_json((x.p).id, me);
end $$;

-- When the host has not been heard of for 2 minutes, any member can take over.
create function public.party_claim_host() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record;
begin
  select * into x from private.lock_party(me);
  if (x.p).owner <> me then
    if exists (select 1 from public.party_members where user_id = (x.p).owner and seen_at > now() - interval '2 minutes') then raise exception 'host_is_here'; end if;
    update public.party_members set role = 'member' where user_id = (x.p).owner;
    update public.party_members set role = 'host' where user_id = me;
    update public.parties set owner = me where id = (x.p).id;
    perform private.party_event((x.p).id, me, 'host');
    perform private.party_changed((x.p).id);
  end if;
  return private.party_json((x.p).id, me);
end $$;

-- Name, settings and a new invite code. p: { name, settings: { plan, invite, friends, locked, chat, voice, max, look, theme }, code: true }
create function public.party_settings(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record; s jsonb;
begin
  select * into x from private.lock_party(me, 'host');
  if octet_length(p::text) > 2000 then raise exception 'too_big'; end if;
  s := coalesce(p -> 'settings', '{}');
  if exists (select 1 from jsonb_object_keys(s) k where k not in ('plan', 'invite', 'friends', 'locked', 'chat', 'voice', 'max', 'look', 'theme'))
    or coalesce(s ->> 'plan', 'all') not in ('all', 'host') or coalesce(s ->> 'invite', 'all') not in ('all', 'host')
    or coalesce(s ->> 'max', '12') !~ '^\d{1,2}$' or coalesce(s ->> 'max', '12')::int not between 2 and 20
    or exists (select 1 from jsonb_each(s) e where e.key in ('friends', 'locked', 'chat', 'voice') and jsonb_typeof(e.value) <> 'boolean')
    or coalesce(s ->> 'look', 'x') !~ '^[a-z0-9-]{1,24}$' or coalesce(s ->> 'theme', 'auto') not in ('auto', 'day', 'night')
  then raise exception 'bad_request'; end if;
  update public.parties set name = coalesce(nullif(left(trim(p ->> 'name'), 40), ''), name), settings = jsonb_strip_nulls(settings || s),
    code = case when (p ->> 'code')::boolean then private.new_code() else code end where id = (x.p).id;
  perform private.party_changed((x.p).id);
  return private.party_json((x.p).id, me);
end $$;

-- The shared plan. p_op: dest, dest_clear, stop_add, stop_remove, stops_order, meet, meet_clear, route, route_clear
create function public.party_plan(p_op text, p_data jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); x record; np jsonb; stops jsonb;
begin
  select * into x from private.lock_party(me, 'plan');
  if octet_length(p_data::text) > 60000 then raise exception 'too_big'; end if;
  np := (x.p).plan; stops := coalesce(np -> 'stops', '[]');
  if p_op = 'dest' then np := (np - 'route' - 'meet') || jsonb_build_object('dest', private.place(p_data, me));
  elsif p_op = 'dest_clear' then np := '{}';
  elsif p_op = 'stop_add' then
    if jsonb_array_length(stops) >= 10 then raise exception 'too_many'; end if;
    np := (np - 'route') || jsonb_build_object('stops', stops || jsonb_build_array(private.place(p_data, me)));
  elsif p_op = 'stop_remove' then
    np := (np - 'route') || jsonb_build_object('stops', coalesce((select jsonb_agg(s order by n) from jsonb_array_elements(stops) with ordinality as e(s, n) where s ->> 'id' <> p_data ->> 'id'), '[]'));
  elsif p_op = 'stops_order' then -- ids in the new order; a stop somebody added meanwhile goes last
    np := (np - 'route') || jsonb_build_object('stops', coalesce((select jsonb_agg(s order by i nulls last, n) from (
      select s, n, (select o from jsonb_array_elements_text(p_data -> 'ids') with ordinality as y(id, o) where id = s ->> 'id' limit 1) as i
      from jsonb_array_elements(stops) with ordinality as e(s, n)) z), '[]'));
  elsif p_op = 'meet' then np := np || jsonb_build_object('meet', private.place(p_data, me));
  elsif p_op = 'meet_clear' then np := np - 'meet';
  elsif p_op = 'route' then
    if jsonb_typeof(p_data -> 'line') is distinct from 'string' or coalesce(p_data ->> 'mode', '') not in ('car', 'bike', 'foot') then raise exception 'bad_request'; end if;
    np := np || jsonb_build_object('route', jsonb_build_object('line', p_data ->> 'line', 'mode', p_data ->> 'mode', 'by', me, 'id', gen_random_uuid(),
      'distance', (p_data ->> 'distance')::float8, 'duration', (p_data ->> 'duration')::float8));
  elsif p_op = 'route_clear' then np := np - 'route';
  else raise exception 'bad_request'; end if;
  update public.parties set plan = np where id = (x.p).id;
  perform private.party_changed((x.p).id);
  return private.party_json((x.p).id, me);
end $$;

-- ---------- Chat ----------

create function public.party_send(p_kind text, p_body text, p_cid uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties; m public.party_messages; body text := trim(p_body);
begin
  select p.* into pr from public.parties p join public.party_members x on x.party_id = p.id where x.user_id = me;
  if pr.id is null then raise exception 'no_party'; end if;
  if p_kind not in ('text', 'quick') or char_length(body) not between 1 and 500 then raise exception 'bad_request'; end if;
  if private.setting(pr.settings, 'chat') <> 'true' and p_kind = 'text' then raise exception 'chat_off'; end if;
  select * into m from public.party_messages where party_id = pr.id and client_id = p_cid and user_id = me;
  if m.id is not null then return private.msg_json(m); end if; -- sent again after a lost connection
  if (select count(*) from (select 1 from public.party_messages where party_id = pr.id and user_id = me and t > now() - interval '10 seconds' limit 10) z) >= 10 then raise exception 'too_fast'; end if;
  insert into public.party_messages (party_id, user_id, name, kind, body, client_id)
    values (pr.id, me, (select username from public.profiles where id = me), p_kind, body, p_cid) returning * into m;
  perform private.tell('feed:' || pr.key, 'chat', private.msg_json(m));
  return private.msg_json(m);
end $$;

create function public.party_history(p_after bigint default 0) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.msg_json(z::public.party_messages) order by z.id), '[]') from (
    select m.* from public.party_messages m join public.party_members x on x.party_id = m.party_id
    where x.user_id = auth.uid() and m.id > p_after order by m.id desc limit 100) z
$$;

-- ---------- Speed trap reports ----------

create function private.report_json(r public.reports) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'cell', r.cell, 'type', r.type, 'lat', r.lat, 'lon', r.lon, 'dir', r.dir, 't', private.ms(r.t), 'last', private.ms(r.last),
    'yes', (select count(*) from public.report_votes v where v.report_id = r.id and v.yes), 'no', (select count(*) from public.report_votes v where v.report_id = r.id and not v.yes))
$$;

create function public.reports_in(p_cells text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.report_json(r) || case when r.by_id = auth.uid() then '{"mine":true}'::jsonb else '{}' end), '[]')
  from (select * from public.reports where cell = any(p_cells[1:12]) order by last desc limit 500) r where auth.uid() is not null
$$;

create function public.report_add(p_cell text, p_type text, p_lat double precision, p_lon double precision, p_dir int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); r public.reports;
begin
  if p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'bad_place'; end if;
  if (select count(*) from public.reports where by_id = me and t > now() - interval '10 minutes') >= 10 then raise exception 'too_fast'; end if;
  perform private.tidy();
  -- Somebody reported the same thing here already: that counts as seeing it again.
  select * into r from public.reports where cell = p_cell and type = p_type
    and abs(lat - p_lat) < 0.0014 and abs(lon - p_lon) * cos(radians(p_lat)) < 0.0014 order by last desc limit 1 for update;
  if r.id is null then
    insert into public.reports (cell, type, lat, lon, dir, by_id) values (p_cell, p_type, p_lat, p_lon, p_dir, me) returning * into r;
  elsif r.by_id is distinct from me then
    return public.report_vote(r.id, true);
  else update public.reports set last = now() where id = r.id returning * into r; end if;
  perform private.tell('reports:' || r.cell, 'report', private.report_json(r));
  return private.report_json(r) || '{"mine":true}';
end $$;

create function public.report_vote(p_id uuid, p_yes boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); r public.reports;
begin
  select * into r from public.reports where id = p_id for update;
  if r.id is null then return null; end if;
  insert into public.report_votes values (p_id, me, p_yes) on conflict (report_id, user_id) do update set yes = excluded.yes;
  if p_yes then update public.reports set last = now() where id = p_id returning * into r; end if;
  perform private.tell('reports:' || r.cell, 'report', private.report_json(r));
  return private.report_json(r);
end $$;

create function public.report_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); c text;
begin
  delete from public.reports where id = p_id and by_id = me returning cell into c;
  if c is not null then perform private.tell('reports:' || c, 'gone', jsonb_build_object('id', p_id)); end if;
end $$;

-- Called once a day by .github/workflows/keepalive.yml: a free project pauses after a week without use.
-- It also clears out what is too old, so that happens even when nobody uses the app.
create function public.ping() returns text language sql security definer set search_path = '' as $$ select private.tidy(); select 'ok' $$;

-- ---------- Who may call what ----------

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname as ns, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' or (n.nspname = 'public' and p.proname in ('set_profile', 'my_state', 'delete_account', 'friend_request', 'friend_respond', 'friend_remove', 'beat',
      'my_party', 'party_create', 'party_join', 'party_leave', 'party_end', 'party_member', 'party_claim_host', 'party_settings', 'party_plan', 'party_send', 'party_history',
      'reports_in', 'report_add', 'report_vote', 'report_remove', 'ping')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.ns = 'public' or f.name in ('can_listen', 'can_send') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.ping() to anon;

create policy "waybound listen" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and private.can_listen((select realtime.topic())));
create policy "waybound send" on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and private.can_send((select realtime.topic())));
