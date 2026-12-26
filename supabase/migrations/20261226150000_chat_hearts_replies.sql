-- Hearts on messages, and messages that answer another one. Only adds to what is there: app versions from before
-- this keep working, because party_send with three arguments stays.

alter table public.party_messages
  add column re bigint,                              -- the message this one answers (same party)
  add column hearts uuid[] not null default '{}';    -- who likes it

-- The answered message travels along in short, so it can be shown even where it is not loaded any more.
create or replace function private.msg_json(m public.party_messages) returns jsonb language sql stable set search_path = '' as
$$ select jsonb_build_object('id', m.id, 'u', m.user_id, 'name', m.name, 'kind', m.kind, 'body', m.body, 'cid', m.client_id, 't', private.ms(m.t), 'hearts', to_jsonb(m.hearts),
  're', case when m.re is not null then (select jsonb_build_object('id', q.id, 'u', q.user_id, 'name', q.name, 'kind', q.kind, 'body', left(q.body, 120))
    from public.party_messages q where q.id = m.re and q.party_id = m.party_id) end) $$;

create function public.party_send(p_kind text, p_body text, p_cid uuid, p_re bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties; m public.party_messages; body text := trim(p_body);
begin
  select p.* into pr from public.parties p join public.party_members x on x.party_id = p.id where x.user_id = me;
  if pr.id is null then raise exception 'no_party'; end if;
  if p_kind not in ('text', 'quick') or char_length(body) not between 1 and 500 then raise exception 'bad_request'; end if;
  if private.setting(pr.settings, 'chat') <> 'true' and p_kind = 'text' then raise exception 'chat_off'; end if;
  select * into m from public.party_messages where party_id = pr.id and client_id = p_cid and user_id = me;
  if m.id is not null then return private.msg_json(m); end if; -- sent again after a lost connection
  if (select count(*) from (select 1 from public.party_messages where party_id = pr.id and user_id = me and t > now() - interval '10 seconds' limit 10) z) >= 10 then raise exception 'too_fast'; end if;
  insert into public.party_messages (party_id, user_id, name, kind, body, client_id, re)
    values (pr.id, me, (select username from public.profiles where id = me), p_kind, body, p_cid,
      (select q.id from public.party_messages q where q.id = p_re and q.party_id = pr.id and q.kind <> 'event')) returning * into m;
  perform private.tell('feed:' || pr.key, 'chat', private.msg_json(m));
  return private.msg_json(m);
end $$;

create or replace function public.party_send(p_kind text, p_body text, p_cid uuid) returns jsonb language sql security definer set search_path = '' as
$$ select public.party_send(p_kind, p_body, p_cid, null::bigint) $$;

-- Likes a message of your party, or takes that back. The others get the whole list, so a lost one does no harm.
create function public.party_heart(p_id bigint, p_on boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := private.me(); pr public.parties; m public.party_messages;
begin
  select p.* into pr from public.parties p join public.party_members x on x.party_id = p.id where x.user_id = me;
  if pr.id is null then raise exception 'no_party'; end if;
  update public.party_messages set hearts = case when p_on then hearts || me else array_remove(hearts, me) end
    where id = p_id and party_id = pr.id and kind <> 'event' and (me = any(hearts)) is distinct from p_on returning * into m;
  if m.id is not null then perform private.tell('feed:' || pr.key, 'heart', jsonb_build_object('id', m.id, 'u', me, 'hearts', to_jsonb(m.hearts))); end if;
  return (select to_jsonb(hearts) from public.party_messages where id = p_id and party_id = pr.id);
end $$;

create or replace function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); pid uuid; other uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.party_members where user_id = me) then perform public.party_leave(); end if;
  update public.party_messages set hearts = array_remove(hearts, me) where me = any(hearts);
  for other in select friend_id from public.friends where user_id = me loop perform private.tell_user(other, 'friends'); end loop;
  delete from auth.users where id = me; -- everything else goes with it
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('party_send', 'party_heart') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
