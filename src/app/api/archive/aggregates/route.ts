// GET /api/archive/aggregates: per-model totals across the whole archive and
// "A versus B" once two models shared at least three sessions
// (src/archive/aggregate.ts). One metrics version and one profile version at a
// time, never mixed: ?metricsVersion=&profileVersion= (default: the current
// ones). Replay-verified sessions only. Public: no key needed.

import { aggregateArchive } from "@/archive/aggregate";
import { PROFILE_VERSION } from "@/config/profiles";
import { METRICS_VERSION } from "@/lab/metrics";
import { aggregateRows, archiveEnv } from "../server";

const version = (v: string | null, fallback: number) => (v === null ? fallback : /^\d{1,4}$/.test(v) ? Number(v) : NaN);

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const metricsVersion = version(url.searchParams.get("metricsVersion"), METRICS_VERSION);
  const profileVersion = version(url.searchParams.get("profileVersion"), PROFILE_VERSION);
  if (Number.isNaN(metricsVersion) || Number.isNaN(profileVersion)) return Response.json({ error: "bad_version" }, { status: 400 });
  const env = archiveEnv();
  if (!env) return Response.json({ error: "archive_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const rows = await aggregateRows(env, metricsVersion, profileVersion);
  if (!rows) return Response.json({ error: "archive_error" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  return Response.json(aggregateArchive(rows, metricsVersion, profileVersion), {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600" },
  });
}
