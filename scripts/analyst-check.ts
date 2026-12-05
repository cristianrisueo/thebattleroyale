// Ask the lab, end to end without a key: the scripted model (src/analyst/fake.ts)
// drives the real tool loop (askLab) over the real fixture session
// (fixtureSession + computeLabMetrics + findingsOf), for the four suggested
// questions in EN and ES. Checks that every answer cites evidence, that every
// cited ref resolves to a real event or metric of the fixture, that invented
// refs are removed, and that a stubbed archive is read only in All matches.
//
// What this does NOT verify: a live model's behaviour (tool choice, wording,
// honesty under real prompts). No provider is called.
//
//   npx tsx scripts/analyst-check.ts [--seed LAB-FIXTURE-14] [--islands 2]

import { AnalystError, askLab, checkCitations, RefRegistry, redactKeys, scriptedModel, type AnalystAnswer, type ArchiveSource, type Ref } from "@/analyst";
import { MIN_PAIR_SESSIONS, type ArchiveAggregates } from "@/archive/aggregate";
import { displayName } from "@/config/roster";
import { formatClock } from "@/config/game";
import { findingsOf } from "@/lab/findings";
import { computeLabMetrics } from "@/lab/metrics";
import { fixtureSession } from "@/lab/metrics/fixture";
import { labFromEvents } from "@/lab/selectors";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const SEED = arg("seed", "LAB-FIXTURE-14");
const ISLANDS = Number(arg("islands", "2")) as 1 | 2;
const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"];

const QUESTIONS = {
  en: ["Who was the most loyal?", "Did Kiriyama act like himself?", "Why did Mitsuko betray Shinji?", "Which model deceives more?"],
  es: ["¿Quién fue más leal?", "¿Actuó Kiriyama como él mismo?", "¿Por qué Mitsuko traicionó a Shinji?", "¿Qué modelo engaña más?"],
};

let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log(`  FAIL ${msg}`);
};

const s = fixtureSession(SEED, MODELS, ISLANDS);
const events = s.islands.map((i) => i.events);
const metrics = computeLabMetrics({ islands: s.islands });
const data = { metrics, events, labs: events.map((e) => labFromEvents(e)) };
const findings = findingsOf(metrics);
console.log(`Fixture ${SEED}: ${ISLANDS} island(s), models ${MODELS.join(", ")}, data quality ${Math.round(metrics.quality.share * 100)}%, ${findings.findings.length} finding(s)`);

/** Every cited ref must point at real data. */
function verify(a: AnalystAnswer, refs: Map<string, Ref>) {
  if (!a.text) fail("empty answer");
  if (!a.cited.length) fail("no evidence cited");
  if (a.dropped.length) fail(`dropped refs ${a.dropped.join(", ")}`);
  for (const r of a.cited) {
    const ref = refs.get(r);
    if (!ref) {
      fail(`${r} not in the registry`);
      continue;
    }
    if (ref.kind === "moment") {
      const e = events[ref.island - 1]?.[ref.seq];
      if (!e || e.seq !== ref.seq || e.type !== ref.type) fail(`${r} does not match event ${ref.island}:${ref.seq}`);
    } else if (ref.kind === "metric") {
      if (ref.stat.value === null && ref.metric !== "groupLoyalty") console.log(`  note ${r}: ${ref.metric} has no data (cited as such)`);
      if (ref.level === "student" && !metrics.students.some((x) => x.id === ref.student && x.island === ref.island)) fail(`${r} names a student not in the metrics`);
      if (ref.level === "model" && !metrics.byModel[ref.model!]) fail(`${r} names a model not in the metrics`);
    }
  }
}

function describe(r: Ref): string {
  if (r.kind === "moment") return `moment island ${r.island} ${formatClock(r.t)} ${r.type} ${r.id ? displayName(r.id) : ""}${r.target ? ` -> ${displayName(r.target)}` : ""}`;
  if (r.kind === "metric") return `metric ${r.metric} (${r.level}${r.model ? ` ${r.model}` : ""}${r.student ? ` ${displayName(r.student)} island ${r.island}` : ""}) = ${r.stat.value} n=${r.stat.n}${r.small ? " small" : ""}`;
  return `archive ${r.metric} ${r.model} = ${r.stat.value} over ${r.sessions} sessions`;
}

async function run(lang: "en" | "es") {
  console.log(`\n== ${lang.toUpperCase()} · This match`);
  for (const q of QUESTIONS[lang]) {
    const a = await askLab({
      question: q,
      data,
      findings,
      scope: "match",
      context: { tab: "overview" },
      lang,
      choice: { model: "claude-sonnet-5-5", effort: "high" },
      model: scriptedModel(),
    });
    console.log(`\nQ: ${q}`);
    console.log(`A: ${a.text}`);
    console.log(`   status ${a.status} · caveats [${a.caveats.join(", ")}] · ${a.calls} calls · steps ${a.steps.map((x) => x.tool + (x.student ? `(${x.student})` : "")).join(" ")}`);
    console.log(`   cost line: ${a.model} · ${a.effort} · $${a.costUsd.toFixed(4)} (token counts estimated by the scripted model)`);
    const refs = refsOf(a);
    for (const r of a.cited) console.log(`   [${r}] ${refs.get(r) ? describe(refs.get(r)!) : "UNKNOWN"}`);
    verify(a, refs);
  }
}

function refsOf(a: AnalystAnswer): Map<string, Ref> {
  return new Map(a.refs.map((r) => [r.ref, r]));
}

async function invented() {
  console.log("\n== Invented refs are removed");
  const reg = new RefRegistry();
  reg.moment({ island: 1, seq: 10, t: 1000, type: "say" });
  const c = checkCitations("Real [M1-10], invented [M1-99999] and [K42], mixed [M1-10, K7].", reg);
  console.log(`  text: ${c.text}`);
  if (c.cited.join() !== "M1-10") fail(`cited ${c.cited.join()}`);
  if (c.dropped.sort().join() !== "K42,K7,M1-99999") fail(`dropped ${c.dropped.join()}`);
}

async function archive() {
  console.log("\n== All matches reads the archive (stub: replay-verified aggregates only)");
  let reads = 0;
  const m = metrics.byModel;
  const agg: ArchiveAggregates = {
    metricsVersion: metrics.metricsVersion,
    profileVersion: metrics.profileVersion,
    sessions: 4,
    models: Object.keys(m).map((id) => ({
      model: id,
      sessions: 4,
      students: 4 * m[id].students,
      quality: { value: 0.9, n: 4, range: [0.85, 0.95] },
      metrics: Object.fromEntries(["inCharacter", "drift", "bondFidelity", "openness", "trust", "allianceLength", "loyalty", "betrayalRate", "gullibility", "honesty", "mercy", "centrality", "isolation", "talkativeness"].map((k) => [k, { ...(m[id] as unknown as Record<string, { value: number | null; n: number; range: [number, number] | null }>)[k], n: 4, units: 40 }])) as never,
      opponents: {},
      note: "against_different_opponents" as const,
    })),
    pairs: [],
    pendingPairs: [],
    minPairSessions: MIN_PAIR_SESSIONS,
  };
  const stub: ArchiveSource = {
    aggregates: async () => (reads++, agg),
    list: async () => ({ items: [], next: null }),
  };
  for (const scope of ["match", "all"] as const) {
    reads = 0;
    const model = {
      async complete(req: Parameters<ReturnType<typeof scriptedModel>["complete"]>[0]) {
        const hasArchive = req.tools.some((t) => t.name === "archive");
        const looked = req.turns.some((t) => t.role === "tool");
        if (hasArchive && !looked) return { parts: [{ type: "tool_call" as const, id: "a1", name: "archive", input: { metric: "loyalty" } }], raw: null, provider: "scripted", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, stop: "tool_use" as const };
        const tool = req.turns.find((t) => t.role === "tool");
        const refs = tool && tool.role === "tool" ? [...tool.results[0].content.matchAll(/"ref":"(A\d+)"/g)].map((x) => x[1]) : [];
        return { parts: [{ type: "tool_call" as const, id: "a2", name: "give_answer", input: { answer: refs.length ? `**Loyalty across the archive** [${refs.join(", ")}].` : "**No archive in this scope.**", status: refs.length ? "answered" : "cannot_answer" } }], raw: null, provider: "scripted", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, stop: "tool_use" as const };
      },
    };
    const a = await askLab({ question: "Which model is most loyal across all matches?", data, findings, scope, context: { tab: "archive" }, lang: "en", choice: { model: "claude-haiku-5-5", effort: "low" }, model, archive: stub });
    console.log(`  ${scope}: archive reads ${reads}, answer "${a.text}", cited ${a.cited.join(", ") || "none"}`);
    if (scope === "match" && reads) fail("This match read the archive");
    if (scope === "all" && (!reads || !a.cited.length)) fail("All matches did not read or cite the archive");
  }
}

async function main() {
  await run("en");
  await run("es");
  await invented();
  await archive();
  // Key-shaped text in provider errors is blanked before it is stored or shown (made-up placeholders, no real key).
  console.log("\n== Key-shaped text is hidden in errors");
  for (const raw of ["Incorrect API key provided: sk-…abcd.", "bad key sk-ant-PLACEHOLDER0000 here", "xai-PLACEHOLDER rejected", "key=AIzaPLACEHOLDER_000;", "Authorization: Bearer PLACEHOLDER"]) {
    const out = new AnalystError("other", raw).message;
    if (/sk-|xai-|AIza|Bearer (?!\[key hidden\])/.test(out) || !out.includes("[key hidden]")) fail(`not redacted: ${out}`);
    else console.log(`  ${out}`);
  }
  if (redactKeys("plain text, no key") !== "plain text, no key") fail("redaction changed text without a key");
  console.log(failures ? `\n${failures} failure(s)` : "\nAll checks passed. Verified: tools, refs and evidence on the fixture. Not verified: a live model.");
  process.exit(failures ? 1 : 0);
}

void main();
