-- The parts of Supabase's own database start-up that the test services need (after supabase/docker/volumes/db).
\set pgpass `echo "$POSTGRES_PASSWORD"`
alter user authenticator with password :'pgpass';
alter user supabase_auth_admin with password :'pgpass';
create schema if not exists _realtime;
alter schema _realtime owner to supabase_admin;
