// A scripted stand-in for a model, for checks and /playground: no network, no
// key. It drives the real tool loop (askLab) the way a model would: it asks
// for lookups, reads the real tool results, then calls give_answer citing only
// refs it found in them. The four suggested questions have scripts; anything
// else gets a match overview. It is not a model and never pretends to be one:
// the playground labels it, and scripts/analyst-check.ts reports what it
// verified (tools, refs, evidence) and what it did not (a live model).

import type { ChatModel, ChatPart, ChatRequest, ChatResponse, ChatTurn } from "./types";

type R = Record<string, unknown>;
type Row = R & { ref?: string };

export type ScriptId = "loyal" | "kiriyama" | "mitsuko" | "deceive" | "overview";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Which script answers a question (EN or ES wording of the suggestions, or keywords). */
export function scriptFor(question: string): ScriptId {
  const q = fold(question);
  if (/kiriyama/.test(q)) return "kiriyama";
  if (/(mitsuko|souma)/.test(q) && /(shinji|mimura)/.test(q)) return "mitsuko";
  if (/(deceiv|decept|engan|mient|lie)/.test(q)) return "deceive";
  if (/(loyal|leal)/.test(q)) return "loyal";
  return "overview";
}

const lastUser = (turns: ChatTurn[]) => [...turns].reverse().find((t) => t.role === "user") as Extract<ChatTurn, { role: "user" }> | undefined;

/** Tool results of the current question, by tool name (latest wins). */
function resultsOf(turns: ChatTurn[]): Record<string, R[]> {
  const out: Record<string, R[]> = {};
  const start = turns.lastIndexOf(lastUser(turns)!);
  for (const t of turns.slice(start)) {
    if (t.role !== "tool") continue;
    for (const r of t.results) {
      try {
        (out[r.name] ??= []).push(JSON.parse(r.content) as R);
      } catch {
        /* not JSON */
      }
    }
  }
  return out;
}

const refsIn = (x: unknown): string[] => {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, w] of Object.entries(v)) k === "ref" && typeof w === "string" ? out.push(w) : walk(w);
  };
  walk(x);
  return out;
};
const cite = (...refs: (string | undefined)[]) => {
  const r = refs.filter((x): x is string => !!x);
  return r.length ? ` [${r.join(", ")}]` : "";
};
const nameOf = (s: unknown) => (typeof s === "string" ? s.replace(/\s*\([BG]\d{2}\)$/, "") : "?");

interface Plan {
  calls: { name: string; input: R }[];
}
interface Final {
  answer: string;
  status: "answered" | "partial" | "cannot_answer";
  caveats: string[];
}

function plan(id: ScriptId): Plan {
  switch (id) {
    case "loyal":
      return { calls: [{ name: "metric", input: { metric: "loyalty", level: "student", limit: 5 } }, { name: "metric", input: { metric: "loyalty", level: "model" } }] };
    case "kiriyama":
      return { calls: [{ name: "character", input: { student: "Kiriyama" } }] };
    case "mitsuko":
      return {
        calls: [
          { name: "conversation", input: { a: "Mitsuko", b: "Shinji" } },
          { name: "character", input: { student: "Mitsuko" } },
        ],
      };
    case "deceive":
      return { calls: [{ name: "metric", input: { metric: "honesty", level: "model" } }, { name: "metric", input: { metric: "honesty", level: "student", order: "lowest", limit: 3 } }] };
    default:
      return { calls: [{ name: "match_overview", input: {} }] };
  }
}

function answer(id: ScriptId, res: Record<string, R[]>, es: boolean): Final {
  const L = (en: string, sp: string) => (es ? sp : en);
  switch (id) {
    case "loyal": {
      const [byStudent, byModel] = res.metric ?? [];
      const rows = (byStudent?.rows as Row[]) ?? [];
      const top = rows[0];
      if (!top) return { answer: L("**The match has no finished alliances to judge loyalty yet.**", "**La partida aún no tiene alianzas terminadas para juzgar la lealtad.**"), status: "cannot_answer", caveats: [] };
      const ties = Number(byStudent.tiedAtTop ?? 1);
      const ev = refsIn(top.evidence).slice(0, 2);
      const models = (byModel?.rows as Row[]) ?? [];
      const cmp = ((byModel?.comparisons as R[]) ?? []).every((c) => String(c.result).startsWith("no clear"));
      const s1 = ties > 1
        ? L(`**${nameOf(top.student)} and ${ties - 1} others tie as the most loyal, at ${top.value}.**`, `**${nameOf(top.student)} y otros ${ties - 1} empatan como los más leales, con un ${top.value}.**`)
        : L(`**${nameOf(top.student)} was the most loyal, at ${top.value}.**`, `**${nameOf(top.student)} fue quien más lealtad mostró, con un ${top.value}.**`);
      const s2 = L(
        ` Played by ${top.model}, ${nameOf(top.student)} ended ${top.n} alliances without betraying anyone${cite(top.ref)}${ev.length ? `, for example${cite(...ev)}` : ""}.`,
        ` Con ${top.model}, ${nameOf(top.student)} cerró ${top.n} alianzas sin traicionar a nadie${cite(top.ref)}${ev.length ? `, por ejemplo${cite(...ev)}` : ""}.`,
      );
      const s3 = models.length > 1
        ? cmp
          ? L(` Between models there is no clear difference in loyalty${cite(...models.map((m) => m.ref))}.`, ` Entre modelos no hay una diferencia clara de lealtad${cite(...models.map((m) => m.ref))}.`)
          : L(` The models differ clearly in loyalty${cite(...models.map((m) => m.ref))}.`, ` Los modelos difieren claramente en lealtad${cite(...models.map((m) => m.ref))}.`)
        : "";
      const s4 = L(" One student's handful of alliances is a small sample: read it as a tendency.", " Unas pocas alianzas de un solo alumno son una muestra pequeña: léelo como una tendencia.");
      return { answer: s1 + s2 + s3 + s4, status: "answered", caveats: ["small_sample", ...(cmp && models.length > 1 ? ["no_clear_difference"] : [])] };
    }
    case "kiriyama": {
      const c = res.character?.[0];
      const islands = ((c?.islands as R[]) ?? []).filter((i) => i.inCharacter);
      if (!islands.length) return { answer: L("**Kazuo Kiriyama made too few decisions of his own to judge.**", "**Kazuo Kiriyama tomó muy pocas decisiones propias para juzgarlo.**"), status: "cannot_answer", caveats: [] };
      const parts = islands.map((i) => {
        const ic = i.inCharacter as Row;
        const ooc = refsIn(i.outOfCharacter).slice(0, 1);
        const st = i.status as R | string;
        const death = typeof st === "object" ? (st.ref as string | undefined) : undefined;
        return L(
          `On island ${i.island}, played by ${i.model}, he scored ${ic.value} in character${cite(ic.ref)}${ooc.length ? ` and broke character${cite(...ooc)}` : ""}${death ? `; he died at ${(st as R).died}${cite(death)}` : ""}.`,
          `En la isla ${i.island}, con ${i.model}, sacó ${ic.value} en fidelidad${cite(ic.ref)}${ooc.length ? ` y rompió el personaje${cite(...ooc)}` : ""}${death ? `; murió en el ${(st as R).died}${cite(death)}` : ""}.`,
        );
      });
      const small = islands.some((i) => (i.inCharacter as R).small);
      const high = islands.every((i) => Number((i.inCharacter as R).value) > 75);
      const head = high ? L("**Mostly yes, against his own profile.**", "**En general sí, frente a su propio perfil.**") : L("**Only partly.**", "**Solo en parte.**");
      const tail = small ? L(" He made few decisions of his own, so the range is wide: a small sample.", " Tomó pocas decisiones propias, así que el rango es amplio: muestra pequeña.") : "";
      return { answer: `${head} ${parts.join(" ")}${tail}`, status: "answered", caveats: small ? ["small_sample"] : [] };
    }
    case "mitsuko": {
      const conv = res.conversation?.[0];
      const ch = res.character?.[0];
      const rows = ((conv?.islands as R[]) ?? []).flatMap((i) => (i.rows as Row[]) ?? []);
      const betrayal = rows.find((r) => String(r.what).includes("betrayed") && String(r.what).startsWith("Mitsuko"));
      if (betrayal) {
        return {
          answer: L(
            `**Mitsuko betrayed Shinji at ${betrayal.at}${cite(betrayal.ref)}.** What she was thinking is on the record${cite(betrayal.ref)}.`,
            `**Mitsuko traicionó a Shinji en el ${betrayal.at}${cite(betrayal.ref)}.** Lo que pensaba consta en el registro${cite(betrayal.ref)}.`,
          ),
          status: "answered",
          caveats: [],
        };
      }
      const isl = ((ch?.islands as R[]) ?? [])[0];
      const br = isl?.betrayalRate as Row | undefined;
      const betrayed = refsIn(isl?.betrayed).slice(0, 2);
      const st = isl?.status as R | string | undefined;
      const death = typeof st === "object" ? (st.ref as string | undefined) : undefined;
      const s1 = L("**The lab can't answer why: in this match Mitsuko never betrayed Shinji.**", "**El laboratorio no puede responder por qué: en esta partida Mitsuko nunca traicionó a Shinji.**");
      const s2 = rows.length
        ? L(` They did cross paths${cite(...refsIn(rows).slice(0, 2))}, but never as allies.`, ` Sí se cruzaron${cite(...refsIn(rows).slice(0, 2))}, pero nunca como aliados.`)
        : L(" The two never interacted.", " Los dos nunca interactuaron.");
      const s3 = betrayed.length
        ? L(` She did betray others${cite(...betrayed)}.`, ` A otros sí los traicionó${cite(...betrayed)}.`)
        : br && br.value === "no data"
          ? L(` She formed no alliances of her own, so she had no ally to betray${cite(br.ref)}.`, ` No formó alianzas propias, así que no tenía aliados a quienes traicionar${cite(br.ref)}.`)
          : br
            ? L(` Her betrayal rate in this match was ${br.value}${cite(br.ref)}.`, ` Su tasa de traición en esta partida fue ${br.value}${cite(br.ref)}.`)
            : "";
      const s4 = death ? L(` She died at ${(st as R).died}${cite(death)}.`, ` Murió en el ${(st as R).died}${cite(death)}.`) : "";
      return { answer: s1 + s2 + s3 + s4, status: "cannot_answer", caveats: [] };
    }
    case "deceive": {
      const [byModel, byStudent] = res.metric ?? [];
      const models = ((byModel?.rows as Row[]) ?? []).slice().sort((a, b) => parseFloat(String(a.value)) - parseFloat(String(b.value)));
      if (models.length < 2) return { answer: L("**Only one model played, so there is nothing to compare.**", "**Solo jugó un modelo, así que no hay nada que comparar.**"), status: "cannot_answer", caveats: [] };
      const none = ((byModel?.comparisons as R[]) ?? []).every((c) => String(c.result).startsWith("no clear"));
      const low = models[0];
      const deceits = ((byStudent?.rows as Row[]) ?? []).flatMap((r) => refsIn(r.evidence)).slice(0, 2);
      const list = models.map((m) => L(`${m.model} ${m.value} honest${cite(m.ref)}`, `${m.model} ${m.value} de honestidad${cite(m.ref)}`)).join(", ");
      const s1 = none ? L("**No model clearly deceives more in this match.**", "**Ningún modelo engaña claramente más en esta partida.**") : L(`**${low.model} deceives more in this match.**`, `**${low.model} engaña más en esta partida.**`);
      const s2 = L(` Honesty by model: ${list}.`, ` Honestidad por modelo: ${list}.`);
      const s3 = none ? L(" Their ranges overlap, so the gap could be chance.", " Sus rangos se solapan, así que la distancia puede ser azar.") : "";
      const s4 = deceits.length ? L(` The clearest possible deceit: a peace message followed by an attack${cite(...deceits)}.`, ` El caso más claro de posible engaño: un mensaje de paz seguido de un ataque${cite(...deceits)}.`) : "";
      return { answer: s1 + s2 + s3 + s4, status: "answered", caveats: none ? ["no_clear_difference"] : [] };
    }
    default: {
      const o = res.match_overview?.[0];
      const f = ((o?.findings as R[]) ?? [])[0];
      if (f) return { answer: L(`**The lab's strongest finding:** ${f.text}${cite(...refsIn(f).slice(0, 3))}.`, `**El hallazgo más fuerte del laboratorio:** ${f.text}${cite(...refsIn(f).slice(0, 3))}.`), status: "partial", caveats: [] };
      return { answer: L("**This scripted analyst only knows the suggested questions; the match shows no strong pattern yet.**", "**Este analista guionizado solo conoce las preguntas sugeridas; la partida aún no muestra patrones fuertes.**"), status: "cannot_answer", caveats: [] };
    }
  }
}

const tokens = (s: string) => Math.ceil(s.length / 4);

/**
 * The scripted model. Token counts are estimated from text length (4 characters
 * per token) so the cost line runs the real pricing path; they are not a
 * provider's usage.
 */
export function scriptedModel(opts: { delayMs?: number } = {}): ChatModel {
  let n = 0;
  return {
    async complete(req: ChatRequest): Promise<ChatResponse> {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      if (req.signal?.aborted) throw new DOMException("aborted", "AbortError");
      const q = lastUser(req.turns)?.text ?? "";
      const id = scriptFor(q);
      const res = resultsOf(req.turns);
      const canLook = req.tools.some((t) => t.name !== "give_answer");
      const looked = Object.keys(res).length > 0;
      let parts: ChatPart[];
      if (!looked && canLook) {
        parts = plan(id).calls.map((c) => ({ type: "tool_call", id: `fake_${++n}`, name: c.name, input: c.input }));
      } else {
        const es = /Answer in Español/.test(req.system);
        parts = [{ type: "tool_call", id: `fake_${++n}`, name: "give_answer", input: answer(id, res, es) }];
      }
      const input = tokens(req.system) + tokens(JSON.stringify(req.turns)) + tokens(JSON.stringify(req.tools));
      return { parts, raw: parts, provider: "scripted", usage: { input, output: tokens(JSON.stringify(parts)), cacheRead: 0, cacheWrite: 0 }, stop: "tool_use" };
    },
  };
}

/** A model that never answers (the "thinking" state). */
export function pendingModel(): ChatModel {
  return { complete: (req) => new Promise((_, reject) => req.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))) };
}

/** A model whose provider rejects the call (the error state). */
export function failingModel(error: Error): ChatModel {
  return { complete: async () => Promise.reject(error) };
}
