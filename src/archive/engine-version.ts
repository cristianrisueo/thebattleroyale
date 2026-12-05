// The engine version recorded with every session (session file and archive
// row), so a replay can warn when the session came from another engine.
//
// SEAM: the engine's ENGINE_VERSION constant (BRLAB-13 follow-up) is not on
// main yet. Until it lands this is null ("unknown"), and the archive treats a
// null version as the current engine. When it lands, replace this with:
//   export { ENGINE_VERSION as RECORDING_ENGINE_VERSION } from "@/engine/…";
export const RECORDING_ENGINE_VERSION: number | null = null;
