// The landing motif: three music-box notes over a soft low piano note, quiet,
// under 3 s, played once on the landing's first gesture. Loaded with a dynamic
// import so the landing's initial JS does not grow. Works on any
// BaseAudioContext (offline measurement in src/audio/offline.ts).

import { Mixer, mtof } from "./core";
import { musicBoxNote, pianoNote, type SfxOpts } from "./sfx";

/** Everything audible ends by then (checked by scripts/audio-check.ts). */
export const LANDING_MOTIF_SECONDS = 3;

export function landingMotif(m: Mixer, o: SfxOpts = {}) {
  const at = o.at ?? m.now();
  const v = 1.5 * (o.vol ?? 1);
  const out = m.gain(v);
  out.connect(m.bus.music);
  const send = m.gain(0.3);
  out.connect(send).connect(m.bus.verb);
  pianoNote(m, out, at, mtof(50), 0.07, 2.0);
  [[74, 0.05], [77, 0.5], [80, 0.95]].forEach(([n, d], i) => musicBoxNote(m, out, at + d, mtof(n), 0.1, i === 2 ? -14 : 0));
  // Close the dry path well before the limit so the room tail is gone by LANDING_MOTIF_SECONDS.
  out.gain.setValueAtTime(v, at + 2.0);
  out.gain.linearRampToValueAtTime(0.0001, at + 2.5);
}
