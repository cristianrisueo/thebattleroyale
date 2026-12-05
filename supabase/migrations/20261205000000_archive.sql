-- Global archive: finished sessions (one or two islands) and the per-IP
-- submission log used for rate limiting. Safe to run more than once.
--
-- Access model: RLS is on and anon/authenticated have no grants and no
-- policies, so the public keys can neither read nor write. Every write goes
-- through POST /api/archive with the service role (secret) key, which calls
-- archive_insert_session().

create table if not exists public.archive_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  schema_version smallint not null,
  seed text not null,
  models text[] not null,
  island_count smallint not null check (island_count in (1, 2)),
  -- { models, profileVersion }
  config jsonb not null,
  -- one { studentId: modelId } object per island
  assignment jsonb not null,
  -- one full event log (array of events) per island
  events jsonb not null,
  -- recomputed on the server from the log (archive uploads task); null until then
  metrics jsonb,
  metrics_version smallint,
  -- sha256 of the normalized session: makes retries idempotent
  content_hash text not null unique,
  size_bytes integer not null
);

create index if not exists archive_sessions_created_at_idx on public.archive_sessions (created_at desc);
create index if not exists archive_sessions_models_idx on public.archive_sessions using gin (models);

-- Salted hash of the uploader IP, never the IP itself. Rows older than three
-- days are deleted (pg_cron job below, and on every insert).
create table if not exists public.archive_submissions (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists archive_submissions_ip_idx on public.archive_submissions (ip_hash, created_at desc);

alter table public.archive_sessions enable row level security;
alter table public.archive_submissions enable row level security;
revoke all on table public.archive_sessions from anon, authenticated;
revoke all on table public.archive_submissions from anon, authenticated;
grant all on table public.archive_sessions to service_role;
grant all on table public.archive_submissions to service_role;
-- Projects created with revoked default privileges need this for the identity column.
grant usage, select on sequence public.archive_submissions_id_seq to service_role;

-- Atomic rate check and insert. Returns the session id, whether it was newly
-- created (false for a duplicate upload) and whether the IP hit its limit.
create or replace function public.archive_insert_session(
  p_ip_hash text,
  p_row jsonb,
  p_per_hour integer,
  p_per_day integer
)
returns table (session_id uuid, created boolean, rate_limited boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_hour integer;
  v_day integer;
begin
  delete from public.archive_submissions where archive_submissions.created_at < now() - interval '3 days';

  select s.id into v_id from public.archive_sessions s where s.content_hash = p_row->>'content_hash';
  if v_id is not null then
    return query select v_id, false, false;
    return;
  end if;

  -- Serialize concurrent uploads from the same IP so the count is exact.
  perform pg_advisory_xact_lock(hashtext(p_ip_hash));
  select count(*) filter (where sub.created_at > now() - interval '1 hour'), count(*)
    into v_hour, v_day
    from public.archive_submissions sub
    where sub.ip_hash = p_ip_hash and sub.created_at > now() - interval '1 day';
  if v_hour >= p_per_hour or v_day >= p_per_day then
    return query select null::uuid, false, true;
    return;
  end if;

  insert into public.archive_sessions (schema_version, seed, models, island_count, config, assignment, events, content_hash, size_bytes)
  values (
    (p_row->>'schema_version')::smallint,
    p_row->>'seed',
    array(select jsonb_array_elements_text(p_row->'models')),
    (p_row->>'island_count')::smallint,
    p_row->'config',
    p_row->'assignment',
    p_row->'events',
    p_row->>'content_hash',
    (p_row->>'size_bytes')::integer
  )
  on conflict (content_hash) do nothing
  returning id into v_id;

  if v_id is null then
    select s.id into v_id from public.archive_sessions s where s.content_hash = p_row->>'content_hash';
    return query select v_id, false, false;
    return;
  end if;

  insert into public.archive_submissions (ip_hash) values (p_ip_hash);
  return query select v_id, true, false;
end;
$$;

revoke all on function public.archive_insert_session(text, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.archive_insert_session(text, jsonb, integer, integer) to service_role;

-- Hourly purge of IP hashes older than three days, even with no new uploads.
create extension if not exists pg_cron;
select cron.schedule(
  'archive-purge-ip-hashes',
  '17 * * * *',
  $$delete from public.archive_submissions where created_at < now() - interval '3 days'$$
);
