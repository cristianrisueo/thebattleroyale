// Ask the lab: the conversational analyst (LAB-SPEC). Public surface for the
// Ask bar (src/ui/lab/AskBar.tsx) and scripts/analyst-check.ts.

import { fetchArchiveAggregates, fetchArchiveList } from "@/archive/api";
import type { ArchiveSource } from "./tools";

export * from "./types";
export { askLab, AnalystError, redactKeys, type AskOptions } from "./loop";
export { advancedModels, choiceFor, DEPTH_EFFORT, DEPTH_LADDER, estimateQuestionUsd, providersWithKeys } from "./depth";
export { checkCitations, segmentsOf, RefRegistry, type Ref, type MomentRef, type MetricRef, type ArchiveRef, type Segment } from "./refs";
export { METRIC_INFO, metricKind, resolveStudent, runTool, toolsFor, type AnalystData, type ArchiveSource, type MetricKey } from "./tools";
export { chatModelFor, chatModelForModel } from "./clients";
export { failingModel, pendingModel, scriptedModel, scriptFor, type ScriptId } from "./fake";

/** The public archive through its read API (aggregates are replay-verified sessions only). */
export const publicArchive: ArchiveSource = {
  aggregates: () => fetchArchiveAggregates(),
  list: () => fetchArchiveList({ limit: 8 }),
};
