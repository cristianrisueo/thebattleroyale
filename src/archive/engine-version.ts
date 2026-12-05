// The engine version recorded with every session (session file and archive
// row, outside the event stream), so a replay can warn when the session came
// from another engine. Source of truth: src/engine/version.ts.
export { ENGINE_VERSION as RECORDING_ENGINE_VERSION } from "@/engine/version";
