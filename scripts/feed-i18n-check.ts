/*
 * Localized toasts and PA banner (BRLAB-23). Plays bot matches and a
 * two-island session through the real GameRunner and checks, for every toast
 * and announcement the store showed:
 *   - English is unchanged: toastLines / paText return the stored English text.
 *   - The structured params are complete: rebuilt from them with the English
 *     dictionary (an unknown language code falls back to it), they give the
 *     same text the engine wrote. The PA lists sectors sorted, as the event
 *     does, so only the sector order may differ.
 * Then prints Spanish samples, including collar, grouped and final variants.
 *
 *   npx tsx scripts/feed-i18n-check.ts
 */
import { startMatch, useGame } from "../src/store/game";
import { startSession } from "../src/store/session";
import { LOCALES, translator } from "../src/i18n/core";
import es from "../src/i18n/locales/es";
import type { MatchLog } from "../src/store/log";
import { paText, toastLines, type AnnouncementView, type ToastView } from "../src/store/view";
const g = globalThis as unknown as { cancelAnimationFrame?: (h: number) => void };
g.cancelAnimationFrame ??= () => {};
(LOCALES as Record<string, unknown>).es = es;
const xx = translator("xx"), ES = translator("es"), EN = translator("en");
const norm = (x: string) => x.replace(/(Sectors? )(.+?)( becomes? forbidden)/, (_m, a, l, b) => a + l.split(/, | and /).sort().join(",") + b);
let bad = 0, nt = 0, na = 0;
const seenT = new Map<string, ToastView>(), seenA = new Map<number, AnnouncementView>();
useGame.subscribe((s) => {
  for (const t of s.toasts) seenT.set(`${t.id}:${t.title}`, t);
  if (s.announcement) seenA.set(s.announcement.id, s.announcement);
});
const samples: string[] = [];
let nl = 0;
function run(label: string, seek: () => void, logs: MatchLog[] = []) {
  seenT.clear(); seenA.clear();
  seek();
  // Program Log PA rows (BRLAB-21): every one carries its facts; EN unchanged, other languages rebuild it.
  for (const log of logs) for (const e of log.entries) {
    if (e.kind !== "announcement") continue;
    nl++;
    if (!e.pa) { bad++; console.log("log PA without facts", label, e.text); continue; }
    const a: AnnouncementView = { id: 0, atMs: e.t, speaker: e.speaker ?? "", text: e.text ?? "", source: e.source ?? "template", ...e.pa };
    if (paText(EN, a) !== a.text) { bad++; console.log("log EN PA changed", label); }
    if (norm(paText(xx, a)) !== norm(a.text)) { bad++; console.log("log PA rebuild differs", label, "\n ", a.text, "\n ", paText(xx, a)); }
    if (e.pa.end && label === "DET-1") samples.push(`Log PA final: ${paText(ES, a)}`);
  }
  for (const t of seenT.values()) {
    nt++;
    const en = toastLines(EN, t), re = toastLines(xx, t);
    if (en.title !== t.title || en.detail !== t.detail) { bad++; console.log("EN changed", t); }
    if (re.title !== t.title || re.detail !== t.detail) { bad++; console.log("rebuild differs", label, JSON.stringify(t.msg), "\n ", t.title, "|", t.detail, "\n ", re.title, "|", re.detail); }
    if (samples.length < 40 && t.msg && !samples.some((x) => x.startsWith(t.msg!.kind + (("ids" in t.msg!) && t.msg!.ids.length > 1 ? "+" : "")))) { const l = toastLines(ES, t); samples.push(`${t.msg.kind}${("ids" in t.msg) && t.msg.ids.length > 1 ? "+" : ""}: ${l.title} | ${l.detail}`); }
  }
  for (const a of seenA.values()) {
    na++;
    if (paText(EN, a) !== a.text) { bad++; console.log("EN PA changed"); }
    const re = paText(xx, a);
    if (norm(re) !== norm(a.text)) { bad++; console.log("PA rebuild differs", label, "\n ", a.text, "\n ", re, JSON.stringify({ ...a, text: undefined })); }
  }
  const last = [...seenA.values()].pop();
  if (last) samples.push(`PA final ${label}: ${paText(ES, last)}`);
  const firstA = [...seenA.values()][0];
  if (firstA && label === "DET-1") samples.push(`PA first: ${paText(ES, firstA)}`);
}
for (const seed of ["DET-1", "DET-2", "PA-3", "PA-4", "PA-5"]) {
  const r = startMatch({ seed, aiEnabled: false, model: null, effort: null, spendCapUsd: 0, estimate: null });
  run(seed, () => r.seek(16 * 60_000), [r.log]);
  r.stop();
}
const { runner, session } = startSession({ seed: "PA-S", aiEnabled: false, model: null, effort: null, models: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"], spendCapUsd: 0, estimate: null });
run("session", () => runner.seek(16 * 60_000), session ? session.runners.map((x) => x.log) : [runner.log]);
session?.stop();
console.log(samples.join("\n"));
console.log(`${nt} toasts, ${na} announcements, ${nl} Program Log PA rows, ${bad} problems`);

console.log("\n# Collar, grouped and final variants\n");
const T = (msg: ToastView["msg"], title: string, detail: string): ToastView => ({ id: 1, kind: "collar", title, detail, atMs: 0, msg });
const cases: ToastView[] = [
  T({ kind: "collarZone", ids: ["G05"], sector: "C4" }, "Collar detonated — forbidden zone C4", "GIRL No.5 Izumi Kanai"),
  T({ kind: "collarTime", ids: ["B10"] }, "Collar detonated — time limit", "BOY No.10 Ryuhei Sasagawa"),
  T({ kind: "collarZone", ids: ["G05", "B10"], sector: "C4" }, "2 students — collar detonated in forbidden zone C4", "Izumi Kanai · Ryuhei Sasagawa"),
  T({ kind: "collarTime", ids: ["G05", "B10", "B03", "G08", "B13"] }, "5 students — collars detonated at the time limit", "Izumi Kanai · Ryuhei Sasagawa · Tatsumichi Oki and 2 more"),
  T({ kind: "zoneAnnounced", sectors: ["C4"], activatesAt: 105000 }, "Forbidden zone announced", "C4 at 1:45"),
];
for (const c of cases) {
  const r = toastLines(xx, c), e = toastLines(ES, c);
  if (r.title !== c.title || r.detail !== c.detail) { bad++; console.log(`FAIL ${r.title} | ${r.detail}`); }
  console.log("ES:", e.title, "|", e.detail);
}
const base = { id: 1, atMs: 0, speaker: "Instructor Sakamochi", text: "", source: "template" as const, dead: ["G05"], sectors: [], atLabel: null, first: false, reason: null, remaining: 3 };
console.log("ES:", paText(ES, { ...base, end: { winnerId: null, reason: "collars" } }));
console.log("ES:", paText(ES, { ...base, end: { winnerId: null, reason: "all_dead" } }));
console.log("ES:", paText(ES, { ...base, sectors: ["C4"], atLabel: "9:30", reason: "endgame", end: null }));
if (paText(ES, { id: 1, atMs: 0, speaker: "x", text: "mock text kept", source: "template" }) !== "mock text kept") bad++;
console.log(bad ? `\n${bad} problem(s)` : "\nAll feed i18n checks passed.");
process.exit(bad ? 1 : 0);
