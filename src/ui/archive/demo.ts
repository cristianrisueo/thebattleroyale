// Demo archive data for /playground and the screenshot scripts: real sessions
// run through the archive's own summary and aggregation (src/archive/aggregate.ts),
// shaped like the public API's responses. Never used by the live pages.

import { aggregateArchive, summarizeSession, type ArchiveAggregates } from "@/archive/aggregate";
import type { ArchiveEntry, ArchiveList, ArchiveListItem } from "@/archive/api";
import type { ArchiveSession } from "@/archive/schema";
import { PROFILE_VERSION } from "@/config/profiles";
import { METRICS_VERSION } from "@/lab/metrics";

export interface DemoInput {
  id: string;
  session: ArchiveSession;
  createdAt: string;
  /** False: a self-reported session the archive could not replay. */
  replayVerified: boolean;
}

export interface DemoArchive {
  list: ArchiveList;
  agg: ArchiveAggregates;
  entries: Record<string, ArchiveEntry>;
}

export function demoArchive(inputs: readonly DemoInput[]): DemoArchive {
  const rows = inputs.map((x) => ({ x, sum: summarizeSession(x.session) }));
  const items: ArchiveListItem[] = rows
    .map(({ x, sum }) => ({
      id: x.id,
      createdAt: x.createdAt,
      seed: x.session.seed,
      models: [...x.session.config.models],
      islandCount: x.session.islands.length,
      costUsd: sum.costUsd,
      mainFinding: sum.mainFinding,
      qualityShare: sum.quality.share,
      durationsMs: sum.durationsMs,
      winners: sum.winners,
      engineVersion: x.session.engineVersion ?? null,
      metricsVersion: sum.metricsVersion,
      profileVersion: sum.profileVersion,
      replayVerified: x.replayVerified,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // Headline comparisons: replay-verified sessions only, as the API does.
  const agg = aggregateArchive(
    rows.filter((r) => r.x.replayVerified).map((r) => r.sum),
    METRICS_VERSION,
    PROFILE_VERSION,
  );
  const entries = Object.fromEntries(
    rows.map(({ x, sum }) => [
      x.id,
      {
        id: x.id,
        createdAt: x.createdAt,
        engineVersion: x.session.engineVersion ?? null,
        metricsVersion: sum.metricsVersion,
        profileVersion: sum.profileVersion,
        replayVerified: x.replayVerified,
        quality: sum.quality,
        mainFinding: sum.mainFinding,
        costUsd: sum.costUsd,
        session: x.session,
      } satisfies ArchiveEntry,
    ]),
  );
  return { list: { items, next: null }, agg, entries };
}
