// Shared by scripts/history-check.ts (Node) and scripts/history-check-page.ts
// (bundled into a real browser): fixture sessions and a canonical dump of the
// lab data, so "identical lab data" is a string comparison.

import { MODELS } from "../src/config/models";
import { ROSTER } from "../src/config/roster";
import { buildSession } from "../src/archive/format";
import type { ArchiveSession } from "../src/archive/schema";
import { fixtureEvents, LAB_FIXTURE_SEED } from "../src/lab/fixture";
import { labFromEvents } from "../src/lab/selectors";

const assign = (models: string[], shift: number) => Object.fromEntries(ROSTER.map((r, i) => [r.id, models[(i + shift) % models.length]]));

export function fixtureSessions(): { one: ArchiveSession; two: ArchiveSession; stopped: ArchiveSession } {
  const ids = MODELS.map((m) => m.id);
  const full = fixtureEvents(LAB_FIXTURE_SEED);
  const two = ids.slice(0, 3);
  return {
    one: buildSession({ seed: LAB_FIXTURE_SEED, models: ids.slice(0, 2), profileVersion: null, islands: [{ assignment: assign(ids.slice(0, 2), 0), events: full }], complete: true }),
    two: buildSession({ seed: LAB_FIXTURE_SEED, models: two, profileVersion: null, islands: [0, 1].map((k) => ({ assignment: assign(two, k), events: full })), complete: true }),
    // Stop match at 4:00: no match_end, most students alive.
    stopped: buildSession({ seed: LAB_FIXTURE_SEED, models: ids.slice(0, 2), profileVersion: null, islands: [{ assignment: assign(ids.slice(0, 2), 0), events: fixtureEvents(LAB_FIXTURE_SEED, 240_000) }], complete: false }),
  };
}

/** Deterministic JSON of any value: Maps and Sets become sorted arrays, object keys sorted. */
export function canonical(x: unknown): string {
  const norm = (v: unknown): unknown => {
    if (v instanceof Map) return ["Map", [...v.entries()].map(([k, w]) => [norm(k), norm(w)]).sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0])))];
    if (v instanceof Set) return ["Set", [...v].map(norm).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))];
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])]));
    return v;
  };
  return JSON.stringify(norm(x));
}

/** Lab data of every island of a session, canonicalised. */
export const labDump = (s: ArchiveSession) => canonical(s.islands.map((i, k) => labFromEvents(i.events, `island-${k}`)));
