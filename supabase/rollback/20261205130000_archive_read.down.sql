-- Rollback of supabase/migrations/20261205130000_archive_read.sql (BRLAB-15).
-- Outside supabase/migrations on purpose: the CLI never runs it. Apply by hand,
-- on the thebattleroyale project only, if the read-side migration must be undone:
--   npx supabase@latest db query --remote=<thebattleroyale ref> --file supabase/rollback/20261205130000_archive_read.down.sql
-- Restores archive_insert_session() exactly as in 20261205000000_archive.sql
-- (same signature, so the live upload route keeps working), then drops the
-- index and the eight columns. Dropping the columns discards the stored
-- summaries' read-side copies (engine/profile version, main finding, cost,
-- durations, winners, quality share, replay_verified); the logs and the
-- `metrics` summary stay. Idempotent.

begin;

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

drop index if exists public.archive_sessions_versions_idx;

alter table public.archive_sessions drop column if exists engine_version;
alter table public.archive_sessions drop column if exists profile_version;
alter table public.archive_sessions drop column if exists main_finding;
alter table public.archive_sessions drop column if exists cost_usd;
alter table public.archive_sessions drop column if exists duration_ms;
alter table public.archive_sessions drop column if exists winners;
alter table public.archive_sessions drop column if exists quality_share;
alter table public.archive_sessions drop column if exists replay_verified;

commit;
