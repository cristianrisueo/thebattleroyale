// Offline audio measurement: renders the 60 s match arc in a real browser
// (OfflineAudioContext, via /playground) and reports peak, RMS, DC offset,
// NaNs and whether the tail decays after every source stops (no feedback).
// Then renders the landing motif alone: quiet (peak ≤ −12 dBFS), audible for
// at most LANDING_MOTIF_SECONDS (3 s, last sample above −60 dBFS), no NaN, no DC.
// Writes WAVs to shots/audio/ for listening.
// Usage: npx tsx scripts/audio-check.ts [--base http://localhost:3100]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "http://localhost:3100";
mkdirSync("shots/audio", { recursive: true });

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(`${base}/playground`, { waitUntil: "networkidle" });
  await p.waitForFunction(() => !!(window as unknown as { __brAudio?: unknown }).__brAudio, null, { timeout: 30_000 });
  let ok = true;
  for (const ending of ["winner", "none"] as const) {
    const res = await p.evaluate(async (end) => {
      const A = (window as unknown as { __brAudio: { renderArc: (s: number, e: string) => Promise<{ report: unknown; buffer: AudioBuffer }>; toWav: (b: AudioBuffer) => Uint8Array } }).__brAudio;
      const { report, buffer } = await A.renderArc(60, end);
      const wav = A.toWav(buffer);
      let bin = "";
      for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode(...wav.subarray(i, i + 0x8000));
      return { report, wav: btoa(bin) };
    }, ending);
    writeFileSync(`shots/audio/arc-${ending}.wav`, Buffer.from(res.wav, "base64"));
    const r = res.report as { peakDb: number; rmsDb: number; maxShortRmsDb: number; dcOffset: [number, number]; nans: number; tailRmsDb: number; tailDecays: boolean };
    const pass = r.peakDb <= -0.3 && r.nans === 0 && Math.abs(r.dcOffset[0]) < 1e-3 && Math.abs(r.dcOffset[1]) < 1e-3 && r.tailDecays && r.rmsDb > -40 && r.rmsDb < -12;
    ok &&= pass;
    console.log(
      `${ending.padEnd(7)} peak ${r.peakDb.toFixed(2)} dBFS · RMS ${r.rmsDb.toFixed(1)} dBFS · max400ms ${r.maxShortRmsDb.toFixed(1)} · DC ${r.dcOffset.map((d) => d.toExponential(1)).join("/")} · NaN ${r.nans} · tail ${r.tailRmsDb.toFixed(1)} dB ${r.tailDecays ? "decays" : "FEEDBACK"} → ${pass ? "PASS" : "FAIL"}`,
    );
  }
  const motif = await p.evaluate(async () => {
    const A = (window as unknown as { __brAudio: { renderLandingMotif: () => Promise<{ report: unknown; buffer: AudioBuffer }>; toWav: (b: AudioBuffer) => Uint8Array } }).__brAudio;
    const { report, buffer } = await A.renderLandingMotif();
    const wav = A.toWav(buffer);
    let bin = "";
    for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode(...wav.subarray(i, i + 0x8000));
    return { report, wav: btoa(bin) };
  });
  writeFileSync("shots/audio/landing-motif.wav", Buffer.from(motif.wav, "base64"));
  const mr = motif.report as { peakDb: number; rmsDb: number; audibleSeconds: number; dcOffset: [number, number]; nans: number; tailDecays: boolean };
  const mpass = mr.peakDb <= -12 && mr.audibleSeconds <= 3 && mr.nans === 0 && Math.abs(mr.dcOffset[0]) < 1e-3 && Math.abs(mr.dcOffset[1]) < 1e-3 && mr.tailDecays;
  ok &&= mpass;
  console.log(
    `motif   peak ${mr.peakDb.toFixed(2)} dBFS · RMS ${mr.rmsDb.toFixed(1)} dBFS · audible ${mr.audibleSeconds.toFixed(2)} s · DC ${mr.dcOffset.map((d) => d.toExponential(1)).join("/")} · NaN ${mr.nans} · ${mr.tailDecays ? "decays" : "FEEDBACK"} → ${mpass ? "PASS" : "FAIL"}`,
  );
  await b.close();
  process.exit(ok ? 0 : 1);
})();
