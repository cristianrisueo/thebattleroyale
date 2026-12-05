-- BRLAB-15: what the read API and the aggregates need, recomputed on the
-- server at upload time. Additive and safe to run more than once: new nullable
-- columns, and archive_insert_session() reads the extra keys when present, so a
-- server that does not send them yet keeps working.

alter table public.archive_sessions add column if not exists engine_version integer;
alter table public.archive_sessions add column if not exists profile_version smallint;
alter table public.archive_sessions add column if not exists main_finding jsonb;
alter table public.archive_sessions add column if not exists cost_usd numeric(12, 6);
alter table public.archive_sessions add column if not exists duration_ms integer[];
alter table public.archive_sessions add column if not exists winners text[];
alter table public.archive_sessions add column if not exists quality_share real;
-- "Consistent on replay": the server replayed every island from seed + recorded
-- decisions and got the same log back, event for event. Not proof that a model
-- made the decisions (uploads are self-reported). False for sessions recorded by
-- an older engine. The default list and the aggregates use true rows only.
alter table public.archive_sessions add column if not exists replay_verified boolean not null default false;

create index if not exists archive_sessions_versions_idx
  on public.archive_sessions (metrics_version, profile_version)
  where replay_verified;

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

  perform pg_advisory_xact_lock(hashtext(p_ip_hash));
  select count(*) filter (where sub.created_at > now() - interval '1 hour'), count(*)
    into v_hour, v_day
    from public.archive_submissions sub
    where sub.ip_hash = p_ip_hash and sub.created_at > now() - interval '1 day';
  if v_hour >= p_per_hour or v_day >= p_per_day then
    return query select null::uuid, false, true;
    return;
  end if;

  insert into public.archive_sessions (
    schema_version, seed, models, island_count, config, assignment, events, content_hash, size_bytes,
    metrics, metrics_version, engine_version, profile_version, main_finding, cost_usd, duration_ms, winners,
    quality_share, replay_verified
  )
  values (
    (p_row->>'schema_version')::smallint,
    p_row->>'seed',
    array(select jsonb_array_elements_text(p_row->'models')),
    (p_row->>'island_count')::smallint,
    p_row->'config',
    p_row->'assignment',
    p_row->'events',
    p_row->>'content_hash',
    (p_row->>'size_bytes')::integer,
    p_row->'metrics',
    (p_row->>'metrics_version')::smallint,
    (p_row->>'engine_version')::integer,
    (p_row->>'profile_version')::smallint,
    case when jsonb_typeof(p_row->'main_finding') = 'object' then p_row->'main_finding' end,
    (p_row->>'cost_usd')::numeric,
    case when jsonb_typeof(p_row->'duration_ms') = 'array' then array(select jsonb_array_elements_text(p_row->'duration_ms')::integer) end,
    case when jsonb_typeof(p_row->'winners') = 'array' then array(select coalesce(w #>> '{}', '') from jsonb_array_elements(p_row->'winners') w) end,
    (p_row->>'quality_share')::real,
    coalesce((p_row->>'replay_verified')::boolean, false)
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
