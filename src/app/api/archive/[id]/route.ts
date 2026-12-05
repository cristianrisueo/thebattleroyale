// GET /api/archive/<id>: one archived session, ready for replay. `session` is
// exactly what startReplay() (src/store/session.ts) takes; `engineVersion`
// says which engine recorded it, so the UI can warn before replaying a session
// from another engine. Public: no key needed.

import { archiveEnv, getSession, UUID } from "../server";

export async function GET(_request: Request, ctx: RouteContext<"/api/archive/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const env = archiveEnv();
  if (!env) return Response.json({ error: "archive_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const entry = await getSession(env, id);
  if (entry === "error") return Response.json({ error: "archive_error" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  if (!entry) return Response.json({ error: "not_found" }, { status: 404 });
  // An archived session never changes.
  return Response.json(entry, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
}
