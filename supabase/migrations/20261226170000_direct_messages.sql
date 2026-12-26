-- Direct messages between two friends.
--
--  * One row in dm_threads per pair of people. It knows how far each of them has read, so unread counts are the same on
--    all your devices. Every function checks that the two are friends (still): nobody can write to a stranger, and
--    ending the friendship hides the conversation for both. It is there again if they become friends again.
--  * Live messages go to both people's own channel (user:<id>), where only the database can send. No new channels.
--  * Messages are deleted after a year, or with the account of either of the two.
-- Only adds to what is there: app versions from before this keep working.

create table public.dm_threads (
  id bigint generated always as identity primary key,
  a uuid not null references public.profiles on delete cascade,  -- the smaller id of the two
  b uuid not null references public.profiles on delete cascade,
  a_read bigint not null default 0, b_read bigint not null default 0,  -- the last message each has seen
  last_id bigint not null default 0,                             -- the newest message
  unique (a, b), check (a < b)
);
create index dm_threads_b on public.dm_threads (b);

create table public.dm_messages (
  id bigint generated always as identity primary key,
  thread_id bigint not null references public.dm_threads on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('text', 'quick', 'gone')),  -- gone: taken back by its sender, the text is deleted
  body text not null check (char_length(body) between 1 and 500),
  client_id uuid not null,                                       -- made by the sender, so a resend is not stored twice
  re bigint,                                                     -- the message this one answers
  hearts uuid[] not null default '{}',
  t timestamptz not null default now(),
  unique (thread_id, client_id)
);
create index dm_messages_thread on public.dm_messages (thread_id, id desc);
create index dm_messages_user on public.dm_messages (user_id);
create index dm_messages_t on public.dm_messages using brin (t);

alter table public.dm_threads enable row level security;         -- no policies: nobody gets in directly
alter table public.dm_messages enable row level security;
revoke all on public.dm_threads, public.dm_messages from anon, authenticated;

-- ---------- Helpers (not callable from the app) ----------

create function private.dm_json(m public.dm_messages) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('id', m.id, 'u', m.user_id, 'kind', m.kind, 'body', m.body, 'cid', m.client_id, 't', private.ms(m.t), 'hearts', to_jsonb(m.hearts),
  're', case when m.re is not null then (select jsonb_build_object('id', q.id, 'u', q.user_id, 'kind', q.kind, 'body', left(q.body, 120))
    from public.dm_messages q where q.id = m.re and q.thread_id = m.thread_id) end) $$;

-- All conversations of somebody with their friends: the newest message, what is unread, how far both have read.
create function private.dms_json(who uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('with', x.other, 'last', private.dm_json(m), 'read', x.mine, 'seen', x.theirs,
    'unread', (select count(*) from (select 1 from public.dm_messages n where n.thread_id = x.id and n.id > x.mine and n.user_id <> who and n.kind <> 'gone' limit 100) z))), '[]')
  from (select id, last_id, case when a = who then b else a end as other, case when a = who then a_read else b_read end as mine, case when a = who then b_read else a_read end as theirs
    from public.dm_threads where a = who or b = who) x
  join public.friends f on f.user_id = who and f.friend_id = x.other
  join public.dm_messages m on m.id = x.last_id
$$;

-- Tells both of them about a new or changed message, on all their devices. what: new, heart or gone. prev: the one
-- before a new message, so a client that missed that notices.
create function private.dm_tell(m public.dm_messages, th public.dm_threads, what text, who uuid) returns void language plpgsql security definer set search_path = '' as $$
declare j jsonb := jsonb_build_object('m', private.dm_json(m), 'what', what, 'by', who, 'prev', th.last_id);
begin
  perform private.tell('user:' || th.a, 'dm', j || jsonb_build_object('with', th.b));
  perform private.tell('user:' || th.b, 'dm', j || jsonb_build_object('with', th.a));
end $$;

-- ---------- What the app calls ----------

create function public.dm_send(p_to uuid, p_kind text, p_body text, p_cid uuid, p_re bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); th public.dm_threads; m public.dm_messages; txt text := trim(p_body);
begin
  if p_to is null or not private.are_friends(me, p_to) then raise exception 'not_friends'; end if;
  if coalesce(p_kind, '') not in ('text', 'quick') or coalesce(char_length(txt), 0) not between 1 and 500 or p_cid is null then raise exception 'bad_request'; end if;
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
  insert into public.dm_messages (thread_id, user_id, kind, body, client_id, re)
    values (th.id, me, p_kind, txt, p_cid, (select q.id from public.dm_messages q where q.id = p_re and q.thread_id = th.id and q.kind <> 'gone')) returning * into m;
  update public.dm_threads set last_id = m.id where id = th.id;
  perform private.dm_tell(m, th, 'new', me);
  return private.dm_json(m);
end $$;

-- 50 messages, the newest ones or those before p_before.
create function public.dm_history(p_with uuid, p_before bigint default null) returns jsonb language sql stable security definer set search_path = '' as $$
  with th as (select * from public.dm_threads where a = least(auth.uid(), p_with) and b = greatest(auth.uid(), p_with) and private.are_friends(auth.uid(), p_with)),
    z as (select m.* from public.dm_messages m join th on th.id = m.thread_id where m.id < coalesce(p_before, 9223372036854775807) order by m.id desc limit 50)
  select jsonb_build_object('list', coalesce((select jsonb_agg(private.dm_json(z::public.dm_messages) order by z.id) from z), '[]'),
    'more', exists (select 1 from public.dm_messages m join th on th.id = m.thread_id where m.id < (select min(id) from z)),
    'read', (select case when a = auth.uid() then a_read else b_read end from th), 'seen', (select case when a = auth.uid() then b_read else a_read end from th))
$$;

-- You have seen everything up to this message.
create function public.dm_read(p_with uuid, p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); r bigint;
begin
  if not private.are_friends(me, p_with) then return; end if;
  update public.dm_threads set a_read = case when a = me then least(p_id, last_id) else a_read end, b_read = case when b = me then least(p_id, last_id) else b_read end
    where a = least(me, p_with) and b = greatest(me, p_with) and case when a = me then a_read else b_read end < least(p_id, last_id)
    returning case when a = me then a_read else b_read end into r;
  if r is null then return; end if;
  perform private.tell('user:' || p_with, 'dm_read', jsonb_build_object('with', me, 'u', me, 'r', r));
  perform private.tell('user:' || me, 'dm_read', jsonb_build_object('with', p_with, 'u', me, 'r', r));
end $$;

create function public.dm_heart(p_id bigint, p_on boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); th public.dm_threads; m public.dm_messages;
begin
  select t.* into th from public.dm_threads t join public.dm_messages x on x.thread_id = t.id where x.id = p_id and me in (t.a, t.b) and private.are_friends(t.a, t.b);
  if th.id is null then return null; end if;
  update public.dm_messages set hearts = case when p_on then hearts || me else array_remove(hearts, me) end
    where id = p_id and kind <> 'gone' and (me = any(hearts)) is distinct from p_on returning * into m;
  if m.id is not null then perform private.dm_tell(m, th, 'heart', me); end if;
  return (select to_jsonb(hearts) from public.dm_messages where id = p_id);
end $$;

-- Takes back a message of your own, for both. The text is deleted; a note that there was one stays.
create function public.dm_unsend(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); m public.dm_messages;
begin
  update public.dm_messages set kind = 'gone', body = '-', hearts = '{}', re = null where id = p_id and user_id = me and kind <> 'gone' returning * into m;
  if m.id is not null then perform private.dm_tell(m, t, 'gone', me) from public.dm_threads t where t.id = m.thread_id; end if;
end $$;

create function public.dm_typing(p_to uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me();
begin
  if private.are_friends(me, p_to) then perform private.tell('user:' || p_to, 'dm_typing', jsonb_build_object('u', me, 'on', coalesce(p_on, false))); end if;
end $$;

-- ---------- Changes to what was there ----------

-- With the conversations.
create or replace function public.my_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'now', private.ms(clock_timestamp()),
    'profile', private.person(me),
    'dms', private.dms_json(me),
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

-- Also says which direct message is the newest, so a client that missed one notices.
create or replace function public.beat(p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = '' as $$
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
  return jsonb_build_object('now', private.ms(clock_timestamp()), 'rev', pr.rev, 'party', pr.id,
    'dm', (select max(last_id) from public.dm_threads where a = me or b = me));
end $$;

-- Direct messages go after a year.
create or replace function private.tidy() returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.parties p where p.id in (
    select id from public.parties q where not exists (select 1 from public.party_members m where m.party_id = q.id and m.seen_at > now() - interval '24 hours')
    order by id for update skip locked);
  delete from public.locations where t < now() - interval '24 hours';
  delete from public.reports where last < now() - case when type = 'camera' then interval '30 days' else interval '6 hours' end;
  delete from public.dm_messages where t < now() - interval '1 year';
  delete from private.join_fails where t < now() - interval '1 hour';
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname as ns from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('dm_json', 'dms_json', 'dm_tell')) or (n.nspname = 'public' and p.proname in ('dm_send', 'dm_history', 'dm_read', 'dm_heart', 'dm_unsend', 'dm_typing')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.ns = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
