// Engine version for replay (BRLAB-13). A replay re-simulates a recorded session
// from its seed plus its recorded decisions (src/engine/replay.ts), so it is
// exact only on an engine that plays the same way as the one that recorded it.
//
// Rule: bump ENGINE_VERSION in any change that would make an older recorded log
// diverge on replay. That covers changes to movement, vision, combat, collars,
// zones, heuristics, timing, RNG draws, the order of events, or event content.
// Purely additive changes that old logs replay through unchanged (new optional
// fields set only in new situations, docs, UI) do not need a bump.
//
// It is never written into match_start or any event, so the bot log hashes are
// unchanged. The archive stores it with each session, outside the event stream
// (platform, BRLAB-15).
export const ENGINE_VERSION = 1;
