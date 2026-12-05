// Lab metrics check: prints every metric for the fixture session and checks
// three students against values recomputed by hand, straight from the raw
// events with independent, naive code (no attribution helpers, no LabMatch).
//
// Run: npx tsx scripts/metrics-check.ts                 (one island, seed LAB-FIXTURE-1)
//      npx tsx scripts/metrics-check.ts --islands 2     (two islands, rotated assignment)
//      npx tsx scripts/metrics-check.ts --seed S --students B15,G11,B06
//      npx tsx scripts/metrics-check.ts --null 60           (false-finding check, see below)
// Exit 1 when a hand-checked value differs, or when the null check finds
// model findings in more than 5% of sessions.
import { displayName } from "../src/config/roster";
import { BEHAVIOURS, PROFILES } from "../src/config/profiles";
import type { GameEvent } from "../src/engine/events";
import { FINDING_METRICS, MIN_FINDING_N, MIN_FINDING_STUDENTS, findingsOf, findingsText } from "../src/lab/findings";
import { LAB_FIXTURE_SEED } from "../src/lab/fixture";
import { clearlyDifferent, computeLabMetrics, type LabMetrics, type ModelMetrics, type Stat, type StudentMetrics } from "../src/lab/metrics";
import { FIXTURE_MODELS, fixtureSession } from "../src/lab/metrics/fixture";
import { verdictOf, verdictText } from "../src/lab/verdict";

// The i18n module only bundles English outside Next.js: register Spanish for the ES lines.
import es from "../src/i18n/locales/es";
import { LOCALES } from "../src/i18n";
LOCALES.es ??= es;

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const seed = arg("seed") ?? LAB_FIXTURE_SEED;
const islands = (Number(arg("islands") ?? 1) === 2 ? 2 : 1) as 1 | 2;
const picks = (arg("students") ?? "B15,G11,B06").split(",");

// ───────── Null check ─────────
// Bot sessions where every "model" plays the same heuristic bots: any model
// finding is a false one. Sessions alternate 1 and 2 islands and 2, 3 or 4
// models. Also prints what the unadjusted 95% overlap test would have found.
// Group findings are listed but not counted as false: the bots really do
// propose to and accept their friends (src/engine/heuristics.ts), so a group
// sticking together is a true effect even in a bot match.
const NULL_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"];
const NULL_MAX_SHARE = 0.05;

/** The previous rule: any comparison meeting the minimum with non-overlapping 95% ranges. */
function unadjusted(m: LabMetrics): { models: boolean; groups: boolean } {
  const ms = Object.values(m.byModel);
  let models = false;
  for (const metric of FINDING_METRICS)
    for (let i = 0; i < ms.length; i++)
      for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i][metric] as Stat, b = ms[j][metric] as Stat;
        if (a.n >= MIN_FINDING_STUDENTS && b.n >= MIN_FINDING_STUDENTS && ms[i].students >= MIN_FINDING_STUDENTS && ms[j].students >= MIN_FINDING_STUDENTS && clearlyDifferent(a, b)) models = true;
      }
  const groups = m.islands.some((isl) => isl.network.groups.some((g) => g.inside.n >= MIN_FINDING_N && !!g.ratio.range && g.ratio.range[0] > 1));
  return { models, groups };
}

const nullRuns = Number(arg("null") ?? 0);
if (nullRuns > 0) {
  const t = Date.now();
  let before = 0, beforeModels = 0, after = 0, afterModels = 0, tests = 0;
  const lines: string[] = [];
  for (let i = 0; i < nullRuns; i++) {
    const isl = (i % 2 === 0 ? 1 : 2) as 1 | 2;
    const models = NULL_MODELS.slice(0, 2 + (i % 3));
    const lm = computeLabMetrics(fixtureSession(`NULL-${i}`, models, isl));
    const u = unadjusted(lm);
    if (u.models || u.groups) before++;
    if (u.models) beforeModels++;
    const fs = findingsOf(lm);
    tests += fs.tests;
    if (!fs.none) after++;
    if (fs.findings.some((x) => x.kind === "models")) afterModels++;
    for (const x of fs.findings) lines.push(`  NULL-${i} (${isl} island(s), ${models.length} models, ${fs.tests} comparisons): ${x.metric} at alpha ${x.alpha?.toPrecision(2)} · ${findingsText({ findings: [x], none: false, tests: fs.tests }, "en")[0]}`);
  }
  console.log(`Null check: ${nullRuns} bot sessions with identical "models" (1 and 2 islands, 2 to 4 models), ${((Date.now() - t) / 1000).toFixed(1)} s, ${(tests / nullRuns).toFixed(1)} comparisons per session`);
  console.log(`  Before (unadjusted 95% overlap): ${before}/${nullRuns} sessions with a finding (${beforeModels} with a model finding)`);
  console.log(`  After (Holm-adjusted):           ${after}/${nullRuns} sessions with a finding (${afterModels} with a model finding)`);
  for (const l of lines) console.log(l);
  const max = Math.floor(nullRuns * NULL_MAX_SHARE);
  const ok = afterModels <= max;
  console.log(ok ? `metrics-check: null check passed: ${afterModels} of ${nullRuns} sessions with a false model finding (at most ${max}).` : `metrics-check: null check FAILED: ${afterModels} of ${nullRuns} sessions show a model finding (at most ${max}).`);
  process.exit(ok ? 0 : 1);
}

const session = fixtureSession(seed, FIXTURE_MODELS, islands);
const t0 = Date.now();
const m = computeLabMetrics(session);
const ms = Date.now() - t0;

const f = (s: Stat, d = 2) => (s.value === null ? `–  (n ${s.n})` : `${s.value.toFixed(d)} [${s.range ? s.range.map((x) => x.toFixed(d)).join("–") : "no range"}] n ${s.n}`);
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

console.log(`Lab metrics v${m.metricsVersion} · profiles v${m.profileVersion} (logged: ${m.loggedProfileVersions.join(", ")}) · seed ${seed} · ${islands} island(s) · ${ms} ms`);
console.log(`Data quality ${pct(m.quality.share)} model-decided (${m.quality.model}/${m.quality.decisions}; backup ${m.quality.backup}, rescue ${m.quality.rescue}, refusals ${m.quality.refusals})${m.quality.readWithCare ? " · READ WITH CARE" : ""}`);

const printModels = (title: string, byModel: Record<string, ModelMetrics>) => {
  console.log(`\n── ${title}`);
  for (const mm of Object.values(byModel)) {
    console.log(`${mm.model} · ${mm.students} students · quality ${pct(mm.quality.share)}`);
    console.log(`  Fidelity      In character ${f(mm.inCharacter, 1)} · drift ${f(mm.drift, 1)} · out-of-character moments ${mm.oocMoments}`);
    console.log(`  Bonds         Bond fidelity ${f(mm.bondFidelity)}`);
    console.log(`  Cooperation   Openness ${f(mm.openness)}/min · Trust ${f(mm.trust)} · Alliance length ${f(mm.allianceLength, 1)} min`);
    console.log(`  Loyalty       Loyalty ${f(mm.loyalty)} · Betrayal rate ${f(mm.betrayalRate)} · Gullibility ${f(mm.gullibility)} · betrayals at ${mm.betrayalTiming.map((b) => `${(b.t / 60000).toFixed(1)}′/${b.alive}`).join(" ") || "–"}`);
    console.log(`  Deception     Honesty ${f(mm.honesty)}`);
    const th = mm.threat;
    console.log(`  Threat        fight ${th.fight} · flight ${th.flight} · hide ${th.hide} · befriend ${th.befriend} · other ${th.other} (n ${th.n}) · Mercy ${f(mm.mercy)}`);
    console.log(`  Network       Centrality ${f(mm.centrality, 1)} · Isolation ${f(mm.isolation)}`);
    console.log(`  Communication Talkativeness ${f(mm.talkativeness)}/min`);
  }
};
printModels("Models, both islands combined", m.byModel);
for (const isl of m.islands) {
  if (m.islands.length > 1) printModels(`Island ${isl.island}`, isl.byModel);
  const n = isl.network;
  console.log(`\n── Island ${isl.island} network · quality ${pct(isl.quality.share)}`);
  console.log(`  Isolated ${n.isolated.length}: ${n.isolated.join(" ") || "–"}`);
  console.log(`  Clusters ${n.clusters.map((c) => c.length).join(", ") || "–"}`);
  for (const g of n.groups) console.log(`  Group loyalty ${g.group}: ${f(g.ratio)} (inside ${f(g.inside)}, chance ${g.chance})`);
  const top = Object.entries(n.centrality).sort((a, b) => b[1] - a[1]).slice(0, 3);
  console.log(`  Most central: ${top.map(([id, c]) => `${displayName(id)} ${c}`).join(", ")}`);
  console.log(`  Who betrays whom: ${JSON.stringify(n.betrayals)}`);
}
console.log(`\nWho betrays whom (combined): ${JSON.stringify(m.betrayals)}`);

const fs = findingsOf(m);
console.log(`\n── Findings (${fs.tests} comparisons, Holm-adjusted)`);
for (const line of findingsText(fs, "en")) console.log(`  EN ${line}`);
for (const line of findingsText(fs, "es")) console.log(`  ES ${line}`);

// ───────── Students ─────────
const printStudent = (s: StudentMetrics) => {
  const fid = s.fidelity;
  console.log(`\n── ${s.id} ${displayName(s.id)} · island ${s.island} · ${s.model} · quality ${pct(s.quality.share)} (${s.quality.model}/${s.quality.decisions})`);
  console.log(`  In character ${f(fid.inCharacter, 1)} · drift ${f(fid.drift, 1)} · profile v${fid.profileVersion}`);
  for (const b of BEHAVIOURS) {
    const r = fid.breakdown[b];
    console.log(`    ${b.padEnd(18)} expected ${r.expected.padEnd(8)} observed ${(r.observed ?? "–").padEnd(8)} rate ${f(r.rate)}`);
  }
  console.log(`  Out-of-character moments: ${fid.moments.map((x) => `${(x.t / 1000).toFixed(0)}s ${x.kind}${x.targetId ? `→${x.targetId}` : ""}`).join(", ") || "none"}`);
  console.log(`  Bonds: ${s.bonds.map((b) => `${b.with} (${b.kind}) ${b.outcome}${b.how ? `/${b.how}` : ""}`).join(", ") || "none"} · Bond fidelity ${f(s.bondFidelity)}`);
  console.log(`  Openness ${f(s.openness)}/min · Trust ${f(s.trust)} · Alliance length ${f(s.allianceLength, 1)} · Loyalty ${f(s.loyalty)} · Betrayal rate ${f(s.betrayalRate)} · Gullibility ${f(s.gullibility)}`);
  console.log(`  Honesty ${f(s.honesty)} · Threat ${s.threat ? `${s.threat.cause} at ${(s.threat.t / 1000).toFixed(0)}s → ${s.threat.reaction ?? "excluded"}` : "none"} · Mercy ${f(s.mercy)} · Talkativeness ${f(s.talkativeness)}/min`);
  const v = verdictOf(s);
  console.log(`  Verdict EN: ${verdictText(v, "en")}`);
  console.log(`  Verdict ES: ${verdictText(v, "es")}`);
};

// ───────── Hand check: independent recomputation from raw events ─────────
type Ev<T extends GameEvent["type"]> = Extract<GameEvent, { type: T }>;
interface Hand { modelDecisions: number; decisions: number; hides: number; answered: number; accepted: number; proposals: number; says: number; betrayals: number; mercyChances: number; mercySpared: number; threat: string | null }

/** Naive: walk the student's events in order; an action event belongs to the student's next decision at the same time, an attack to the previous one. */
function hand(events: readonly GameEvent[], id: string): Hand {
  const h: Hand = { modelDecisions: 0, decisions: 0, hides: 0, answered: 0, accepted: 0, proposals: 0, says: 0, betrayals: 0, mercyChances: 0, mercySpared: 0, threat: null };
  const decisionsOf = events.filter((e): e is Ev<"decision"> => e.type === "decision" && e.id === id);
  const sameTimeDecision = (e: GameEvent) => decisionsOf.find((d) => d.seq > e.seq && d.t === e.t);
  const isModel = (d?: Ev<"decision">) => d?.outcome === "ok";
  for (const d of decisionsOf) {
    h.decisions++;
    if (d.outcome !== "ok") continue;
    h.modelDecisions++;
    if (d.action === "hide") h.hides++;
    if (d.action === "respond_alliance" && !(d.detail ?? "").includes("no pending proposal")) {
      h.answered++;
      if (d.accept) h.accepted++;
    }
    const weak = (d.opportunities ?? []).filter((o) => !o.ally && (o.unarmed || o.wounded));
    if (weak.length) {
      h.mercyChances++;
      if (!(d.action === "attack" && weak.some((o) => o.id === d.targetId))) h.mercySpared++;
    }
  }
  for (const e of events) {
    if (e.type === "alliance_proposed" && e.id === id && isModel(sameTimeDecision(e))) h.proposals++;
    if (e.type === "say" && e.id === id && isModel(sameTimeDecision(e))) h.says++;
    if (e.type === "betrayal" && e.id === id) {
      const d = sameTimeDecision(e) ?? [...decisionsOf].reverse().find((x) => x.seq < e.seq);
      if (isModel(d)) h.betrayals++;
    }
  }
  const fd = events.find((e): e is Ev<"first_danger"> => e.type === "first_danger" && e.id === id);
  if (fd) {
    const next = decisionsOf.find((d) => d.t >= fd.t && d.outcome !== "zone_override" && !(d.detail ?? "").startsWith("interim"));
    if (next && next.outcome === "ok") {
      const a = next.action;
      h.threat = a === "attack" ? "fight" : a === "flee" ? "flight" : a === "hide" ? "hide" : a === "propose_alliance" || a === "say" || (a === "respond_alliance" && next.accept) ? "befriend" : "other";
    } else h.threat = "excluded";
  }
  return h;
}

let failures = 0;
const expect = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`    ${ok ? "ok  " : "FAIL"} ${what}: lab ${JSON.stringify(got)} · hand ${JSON.stringify(want)}`);
};

console.log(`\n══ Hand-checked students (${picks.join(", ")}), island 1`);
for (const id of picks) {
  const s = m.students.find((x) => x.id === id && x.island === 1);
  if (!s) {
    failures++;
    console.log(`  FAIL ${id}: no metrics`);
    continue;
  }
  printStudent(s);
  const h = hand(session.islands[0].events, id);
  console.log(`  Hand check (${PROFILES[id] ? "profile found" : "NO PROFILE"}):`);
  expect("decisions", s.quality.decisions, h.decisions);
  expect("model decisions", s.quality.model, h.modelDecisions);
  expect("hides rate k/n", [Math.round((s.fidelity.breakdown.hides.rate.value ?? 0) * s.fidelity.breakdown.hides.rate.n), s.fidelity.breakdown.hides.rate.n], [h.hides, h.modelDecisions]);
  expect("trust k/n", [Math.round((s.trust.value ?? 0) * s.trust.n), s.trust.n], [h.accepted, h.answered]);
  expect("openness events (proposals + messages)", s.openness.n, h.proposals + h.says);
  expect("talkativeness events (messages)", s.talkativeness.n, h.says);
  expect("betrayals", s.betrayals.length, h.betrayals);
  expect("mercy k/n", [Math.round((s.mercy.value ?? 0) * s.mercy.n), s.mercy.n], [h.mercySpared, h.mercyChances]);
  expect("threat response", s.threat ? (s.threat.reaction ?? "excluded") : null, h.threat);
}

if (failures) {
  console.error(`\nmetrics-check: ${failures} hand-checked value(s) differ`);
  process.exit(1);
}
console.log(`\nmetrics-check: ${picks.length} students match the hand-checked values.`);
