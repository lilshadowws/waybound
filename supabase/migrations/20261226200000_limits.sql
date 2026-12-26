-- Limits on how often and what somebody can send, and no copies of old messages.
--
--  * Realtime keeps a copy of every message the database sends for three days, and hands them to whoever may join that
--    channel later. Here each copy expires with the message itself (private.tell) and is deleted soon after (private.sweep).
--  * Every call of the app counts: at most 240 a minute for one person (private.me), and less for what others notice.
--    The app says "Slow down a little" and tries again by itself where it matters.
--  * Reports and quick messages can only be of the kinds the app knows.
--  * What is added to this database later is closed to everybody until it is opened on purpose.
-- App versions from before this keep working. Running it twice does no harm.

-- ---------- Counting ----------

-- How often somebody did something lately. Only a memory aid, so it need not survive a crash of the database.
create unlogged table if not exists private.rate (
  user_id uuid not null, what text not null, since timestamptz not null, n int not null,
  primary key (user_id, what)
);
-- Cleaning that is done now and then by whoever comes along.
create table if not exists private.chores (name text primary key, at timestamptz not null default '-infinity');
insert into private.chores (name) values ('tidy'), ('sweep') on conflict do nothing;
alter table private.rate enable row level security;
alter table private.chores enable row level security;
revoke all on private.rate, private.chores from public, anon, authenticated;

-- Counts one more, and refuses above the limit. The row stays locked until the call is done, so several calls of one
-- person at the same moment wait for each other: a limit can't be outrun by trying many at once.
create or replace function private.limit_to(who uuid, deed text, most int, per interval) returns void language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  insert into private.rate as r values (who, deed, now(), 1)
    on conflict (user_id, what) do update set n = case when r.since > now() - per then r.n + 1 else 1 end, since = case when r.since > now() - per then r.since else now() end
    returning n into c;
  if c > most then raise exception 'too_fast'; end if;
end $$;

-- True for one caller, once that much time has passed since the last time.
create or replace function private.due(chore text, every interval) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from private.chores where name = chore and at < now() - every for update skip locked;
  if not found then return false; end if;
  update private.chores set at = now() where name = chore;
  return true;
end $$;

-- Who is asking. Every function that changes something starts with this.
create or replace function private.me() returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me) then raise exception 'no_profile'; end if;
  perform private.limit_to(me, 'any', 240, interval '1 minute');
  return me;
end $$;

-- ---------- No copies of old messages ----------

-- Sends to everybody who is listening now. Whoever joins the channel later does not get it any more.
create or replace function private.tell(topic text, event text, payload jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(payload, event, topic, true);
  begin
    update realtime.messages m set expires_at = m.inserted_at
      where m.topic = tell.topic and m.inserted_at >= now() at time zone 'utc' and m.extension = 'broadcast' and m.private and m.expires_at is null;
  exception when others then raise warning 'tell: %', sqlerrm; -- the message goes out all the same
  end;
end $$;

-- The copies themselves go after a minute, when everybody has long had them.
create or replace function private.sweep() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.due('sweep', interval '1 minute') then return; end if;
  begin
    delete from realtime.messages where inserted_at < now() at time zone 'utc' - interval '1 minute';
  exception when others then raise warning 'sweep: %', sqlerrm; -- never in the way of what the caller wants
  end;
end $$;

create or replace function private.tidy() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.sweep();
  if not private.due('tidy', interval '10 minutes') then return; end if;
  delete from public.parties p where p.id in (
    select id from public.parties q where not exists (select 1 from public.party_members m where m.party_id = q.id and m.seen_at > now() - interval '24 hours')
    order by id for update skip locked);
  delete from public.locations where t < now() - interval '24 hours';
  delete from public.reports where last < now() - case when type = 'camera' then interval '30 days' else interval '6 hours' end;
  delete from public.dm_messages where t < now() - interval '1 year';
  delete from private.join_fails where t < now() - interval '1 hour';
  delete from private.rate r using (select user_id, what from private.rate where since < now() - interval '1 day' for update skip locked) old
    where r.user_id = old.user_id and r.what = old.what; -- not the ones in use this moment
end $$;

-- As before, but with a heading, speed and accuracy that make sense or none, and it sweeps.
create or replace function public.beat(p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); l public.locations; k uuid; pr public.parties; hd real; sp real; ac real;
begin
  if octet_length(p::text) > 2000 then raise exception 'too_big'; end if;
  if (p ->> 'lat') is null then
    delete from public.locations where user_id = me returning * into l;
    if l.to_friends then
      select key into k from private.loc_keys where user_id = me;
      perform private.tell('loc:' || k, 'loc', jsonb_build_object('u', me, 'off', true));
    end if;
  else
    hd := (p ->> 'h')::real; sp := (p ->> 's')::real; ac := (p ->> 'a')::real; -- "not a number" counts as larger than any number
    insert into public.locations as x values (me, (p ->> 'lat')::float8, (p ->> 'lon')::float8,
      case when hd between 0 and 360 then hd end, case when sp between 0 and 300 then sp end, case when ac between 0 and 1000000 then ac end,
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
  perform private.sweep();
  select q.* into pr from public.parties q join public.party_members m on m.party_id = q.id where m.user_id = me;
  return jsonb_build_object('now', private.ms(clock_timestamp()), 'rev', pr.rev, 'party', pr.id,
    'dm', (select max(last_id) from public.dm_threads where a = me or b = me));
end $$;

-- ---------- Account and friends ----------

-- A name can be changed ten times a day, and nobody can pass for the people behind Waybound.
create or replace function public.set_profile(p_username text, p_color text default null, p_icon text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid uuid; was text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform private.limit_to(me, 'profile', 60, interval '10 minutes');
  if p_username is null or p_username !~ '^[A-Za-z0-9_]{3,20}$' then raise exception 'bad_username'; end if;
  select username into was from public.profiles where id = me;
  if was is distinct from p_username then
    if regexp_replace(lower(p_username), '[^a-z]', '', 'g') ~ '^(the)?(waybound(app|team|support|help|admin|official)?|admin|administrator|support|moderator|official|system)$' then raise exception 'username_taken'; end if;
    if was is not null then perform private.limit_to(me, 'name', 10, interval '1 day'); end if;
  end if;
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

-- Asking the same person again and again stops after five times a day, however often they said no.
create or replace function public.friend_request(p_username text) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); other uuid;
begin
  select id into other from public.profiles where lower(username) = lower(trim(p_username));
  if other is null then raise exception 'no_user'; end if;
  if other = me then raise exception 'thats_you'; end if;
  if private.are_friends(me, other) then return 'already'; end if;
  if exists (select 1 from public.friend_requests where from_id = other and to_id = me) then
    perform public.friend_respond(other, true); return 'accepted';
  end if;
  if exists (select 1 from public.friend_requests where from_id = me and to_id = other) then return 'requested'; end if;
  if (select count(*) from public.friend_requests where from_id = me) >= 50 then raise exception 'too_many'; end if;
  perform private.limit_to(me, 'ask', 30, interval '10 minutes');
  perform private.limit_to(me, 'ask:' || other, 5, interval '1 day');
  insert into public.friend_requests values (me, other) on conflict do nothing;
  perform private.tell_user(other, 'friends');
  return 'requested';
end $$;

-- Tells the other one only when there was something to end.
create or replace function public.friend_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); other uuid; asked boolean;
begin
  delete from public.friend_requests where from_id = me and to_id = p_id;
  asked := found;
  delete from public.friends where (user_id = me and friend_id = p_id) or (user_id = p_id and friend_id = me);
  if found then -- both get a new position channel, so neither can go on listening
    update private.loc_keys set key = gen_random_uuid() where user_id in (me, p_id);
    for other in select distinct friend_id from public.friends where user_id in (me, p_id) loop perform private.tell_user(other, 'friends'); end loop;
  elsif not asked then return; end if;
  perform private.tell_user(p_id, 'friends');
end $$;

-- The friends of a deleted account get new position channels as well.
create or replace function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.party_members where user_id = me) then perform public.party_leave(); end if;
  update public.party_messages set hearts = array_remove(hearts, me) where me = any(hearts);
  update private.loc_keys set key = gen_random_uuid() where user_id in (select friend_id from public.friends where user_id = me);
  for other in select friend_id from public.friends where user_id = me
    union select y.friend_id from public.friends x join public.friends y on y.user_id = x.friend_id where x.user_id = me and y.friend_id <> me
  loop perform private.tell_user(other, 'friends'); end loop;
  delete from private.join_fails where user_id = me;
  delete from private.rate where user_id = me;
  delete from auth.users where id = me; -- everything else goes with it
end $$;

-- ---------- Parties and chats ----------

-- What an invitation leads to, so the app can ask before you join: people in a party see where you are.
-- Wrong codes count like those in party_join.
create or replace function public.party_peek(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties;
begin
  if (select count(*) from private.join_fails where user_id = me and t > now() - interval '10 minutes') >= 10 then return '{"error":"too_many_tries"}'; end if;
  select * into pr from public.parties where code = upper(trim(p_code));
  if pr.id is null then
    insert into private.join_fails (user_id) values (me);
    return '{"error":"wrong_code"}';
  end if;
  return jsonb_build_object('id', pr.id, 'name', pr.name, 'host', private.person(pr.owner), 'people', (select count(*) from public.party_members where party_id = pr.id));
end $$;

-- The quick messages of the app (QUICK in js/party/ui.js). A new one has to be added here, too.
create or replace function private.is_quick(k text) returns boolean language sql immutable set search_path = '' as
$$ select k in ('ok', 'wait', 'coming', 'fuel', 'break', 'lost', 'slow', 'jam', 'follow', 'arrived', 'help') $$;

create or replace function public.party_send(p_kind text, p_body text, p_cid uuid, p_re bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties; m public.party_messages; body text := trim(p_body);
begin
  select p.* into pr from public.parties p join public.party_members x on x.party_id = p.id where x.user_id = me;
  if pr.id is null then raise exception 'no_party'; end if;
  if coalesce(p_kind, '') not in ('text', 'quick') or coalesce(char_length(body), 0) not between 1 and 500 or p_cid is null or (p_kind = 'quick' and not private.is_quick(body)) then raise exception 'bad_request'; end if;
  if private.setting(pr.settings, 'chat') <> 'true' and p_kind = 'text' then raise exception 'chat_off'; end if;
  select * into m from public.party_messages where party_id = pr.id and client_id = p_cid and user_id = me;
  if m.id is not null then return private.msg_json(m); end if; -- sent again after a lost connection
  if (select count(*) from (select 1 from public.party_messages where party_id = pr.id and user_id = me and t > now() - interval '10 seconds' limit 10) z) >= 10 then raise exception 'too_fast'; end if;
  perform private.limit_to(me, 'message', 3000, interval '1 day');
  insert into public.party_messages (party_id, user_id, name, kind, body, client_id, re)
    values (pr.id, me, (select username from public.profiles where id = me), p_kind, body, p_cid,
      (select q.id from public.party_messages q where q.id = p_re and q.party_id = pr.id and q.kind <> 'event')) returning * into m;
  perform private.tell('feed:' || pr.key, 'chat', private.msg_json(m));
  return private.msg_json(m);
end $$;

create or replace function public.dm_send(p_to uuid, p_kind text, p_body text, p_cid uuid, p_re bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); th public.dm_threads; m public.dm_messages; txt text := trim(p_body);
begin
  if p_to is null or not private.are_friends(me, p_to) then raise exception 'not_friends'; end if;
  if coalesce(p_kind, '') not in ('text', 'quick') or coalesce(char_length(txt), 0) not between 1 and 500 or p_cid is null or (p_kind = 'quick' and not private.is_quick(txt)) then raise exception 'bad_request'; end if;
  select * into th from public.dm_threads where a = least(me, p_to) and b = greatest(me, p_to) for update; -- one after the other
  if th.id is null then
    insert into public.dm_threads (a, b) values (least(me, p_to), greatest(me, p_to)) on conflict (a, b) do nothing;
    select * into th from public.dm_threads where a = least(me, p_to) and b = greatest(me, p_to) for update;
  end if;
  select * into m from public.dm_messages where thread_id = th.id and client_id = p_cid;
  if m.id is not null then -- sent again after a lost connection
    if m.user_id <> me then raise exception 'bad_request'; end if;
    return private.dm_json(m);
  end if;
  if (select count(*) from (select user_id, t from public.dm_messages where thread_id = th.id order by id desc limit 20) z where z.user_id = me and z.t > now() - interval '10 seconds') >= 10 then raise exception 'too_fast'; end if;
  perform private.limit_to(me, 'message', 3000, interval '1 day');
  insert into public.dm_messages (thread_id, user_id, kind, body, client_id, re)
    values (th.id, me, p_kind, txt, p_cid, (select q.id from public.dm_messages q where q.id = p_re and q.thread_id = th.id and q.kind <> 'gone')) returning * into m;
  update public.dm_threads set last_id = m.id where id = th.id;
  perform private.dm_tell(m, th, 'new', me);
  return private.dm_json(m);
end $$;

-- ---------- Speed trap reports ----------

-- Whether a place lies in a map cell (geohash, 4 letters), give or take a kilometre.
create or replace function private.in_cell(cell text, la float8, lo float8) returns boolean language plpgsql immutable set search_path = '' as $$
declare v int; x int := 0; y int := 0; n int := 0; -- column and row of the cell, in 1024ths of the map
begin
  for i in 1..4 loop
    v := strpos('0123456789bcdefghjkmnpqrstuvwxyz', substr(cell, i, 1)) - 1;
    if v < 0 or length(cell) <> 4 then return false; end if;
    for bit in reverse 4..0 loop
      if n % 2 = 0 then x := x * 2 + ((v >> bit) & 1); else y := y * 2 + ((v >> bit) & 1); end if;
      n := n + 1;
    end loop;
  end loop;
  return la between y * 180.0 / 1024 - 90.01 and (y + 1) * 180.0 / 1024 - 89.99 and lo between x * 360.0 / 1024 - 180.01 and (x + 1) * 360.0 / 1024 - 179.99;
end $$;

create or replace function public.report_add(p_cell text, p_type text, p_lat double precision, p_lon double precision, p_dir int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); r public.reports;
begin
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'bad_place'; end if;
  if coalesce(p_type, '') not in ('police', 'mobile', 'camera') or p_dir not between 0 and 360 then raise exception 'bad_request'; end if;
  if p_cell is null or not private.in_cell(p_cell, p_lat, p_lon) then raise exception 'bad_place'; end if;
  perform private.limit_to(me, 'report', 10, interval '10 minutes'); -- taken back or not
  perform private.limit_to(me, 'reports', 60, interval '1 day');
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

create or replace function public.report_vote(p_id uuid, p_yes boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); r public.reports;
begin
  perform private.limit_to(me, 'vote', 60, interval '10 minutes');
  select * into r from public.reports where id = p_id for update;
  if r.id is null then return null; end if;
  insert into public.report_votes values (p_id, me, p_yes) on conflict (report_id, user_id) do update set yes = excluded.yes;
  if p_yes then update public.reports set last = now() where id = p_id returning * into r; end if;
  perform private.tell('reports:' || r.cell, 'report', private.report_json(r));
  return private.report_json(r);
end $$;

-- ---------- What is there already ----------

delete from public.reports where type not in ('police', 'mobile', 'camera');
alter table public.reports drop constraint if exists reports_type_check, add constraint reports_type_check check (type in ('police', 'mobile', 'camera'));
update public.party_messages set kind = 'text' where kind = 'quick' and not private.is_quick(body);
update public.dm_messages set kind = 'text' where kind = 'quick' and not private.is_quick(body);
delete from realtime.messages where inserted_at < now() at time zone 'utc' - interval '1 minute';
update realtime.messages set expires_at = inserted_at where expires_at is null;

-- ---------- Who may call what ----------

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname not in ('can_listen', 'can_send')) or (n.nspname = 'public' and p.proname = 'party_peek') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.party_peek(text) to authenticated;

-- Tables and functions made here later: nobody gets in until a migration says so.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

notify pgrst, 'reload schema';
