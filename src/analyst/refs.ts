// Evidence references. Every row a tool returns that can back a claim gets a
// short ref: a moment of the match (`M<island>-<seq>`), a lab metric (`K<n>`)
// or an archive aggregate (`A<n>`). The model cites them in square brackets.
// Only refs a tool actually returned during this question can be linked: any
// other ref the model writes is removed and counted, so evidence can never be
// invented.

import type { GameEvent } from "@/engine/events";
import type { StudentId } from "@/engine/types";
import type { Stat } from "@/lab/metrics";

export interface MomentRef {
  kind: "moment";
  ref: string;
  island: number;
  seq: number;
  t: number;
  type: GameEvent["type"];
  id?: StudentId;
  target?: StudentId;
  /** What was said / thought (untrusted model text), for the evidence card. */
  said?: string;
  thought?: string;
  /** Out-of-character rule text, when the moment is one. */
  rule?: string;
}

export interface MetricRef {
  kind: "metric";
  ref: string;
  /** Metric key (see METRIC_INFO in tools.ts). */
  metric: string;
  level: "model" | "student" | "session";
  model?: string;
  student?: StudentId;
  /** Island for student metrics; undefined: both islands combined. */
  island?: number;
  stat: Stat;
  /** Too few observations to read as more than a hint. */
  small: boolean;
}

export interface ArchiveRef {
  kind: "archive";
  ref: string;
  metric: string;
  model: string;
  /** The other model, for an "A versus B" comparison. */
  versus?: string;
  stat: Stat & { units?: number };
  sessions: number;
  small: boolean;
}

export type Ref = MomentRef | MetricRef | ArchiveRef;

/** Every ref handed out during one question. */
export class RefRegistry {
  private refs = new Map<string, Ref>();
  private k = 0;
  private a = 0;

  get size(): number {
    return this.refs.size;
  }

  get(ref: string): Ref | undefined {
    return this.refs.get(ref);
  }

  all(): Ref[] {
    return [...this.refs.values()];
  }

  moment(m: Omit<MomentRef, "kind" | "ref">): string {
    const ref = `M${m.island}-${m.seq}`;
    const prev = this.refs.get(ref) as MomentRef | undefined;
    // Keep the richest version (a later tool may add the thought or the rule).
    this.refs.set(ref, { ...prev, ...m, kind: "moment", ref, said: m.said ?? prev?.said, thought: m.thought ?? prev?.thought, rule: m.rule ?? prev?.rule });
    return ref;
  }

  metric(m: Omit<MetricRef, "kind" | "ref">): string {
    for (const r of this.refs.values()) {
      if (r.kind === "metric" && r.metric === m.metric && r.level === m.level && r.model === m.model && r.student === m.student && r.island === m.island) return r.ref;
    }
    const ref = `K${++this.k}`;
    this.refs.set(ref, { ...m, kind: "metric", ref });
    return ref;
  }

  archive(m: Omit<ArchiveRef, "kind" | "ref">): string {
    for (const r of this.refs.values()) {
      if (r.kind === "archive" && r.metric === m.metric && r.model === m.model && r.versus === m.versus) return r.ref;
    }
    const ref = `A${++this.a}`;
    this.refs.set(ref, { ...m, kind: "archive", ref });
    return ref;
  }
}

const ONE = String.raw`(?:M\d+-\d+|K\d+|A\d+)`;
/** `[M1-532]`, `[K3]`, or several in one bracket: `[M1-532, K3]`. */
const CITE = new RegExp(String.raw`\[\s*(${ONE}(?:\s*[,;]\s*${ONE})*)\s*\]`, "g");

export type Segment = { kind: "text"; text: string; bold: boolean } | { kind: "ref"; ref: string } | { kind: "break" };

/** Keep only refs the registry knows; report the cited and the dropped ones. */
export function checkCitations(text: string, reg: RefRegistry): { text: string; cited: string[]; dropped: string[] } {
  const cited: string[] = [];
  const dropped: string[] = [];
  const out = text.replace(CITE, (_, inner: string) => {
    const keep = inner.split(/[,;]/).map((s) => s.trim()).filter((r) => {
      if (reg.get(r)) {
        if (!cited.includes(r)) cited.push(r);
        return true;
      }
      if (!dropped.includes(r)) dropped.push(r);
      return false;
    });
    return keep.map((r) => `[${r}]`).join(" ");
  });
  return { text: out.replace(/[ \t]+([.,;:])/g, "$1").replace(/[ \t]{2,}/g, " ").trim(), cited, dropped };
}

/** The answer as segments for rendering: paragraphs, **bold** runs and ref chips. */
export function segmentsOf(text: string): Segment[] {
  const out: Segment[] = [];
  const paragraphs = text.split(/\n\s*\n|\n/);
  paragraphs.forEach((p, pi) => {
    if (pi > 0) out.push({ kind: "break" });
    const bolds = p.split("**");
    bolds.forEach((chunk, bi) => {
      const bold = bi % 2 === 1;
      let last = 0;
      for (const m of chunk.matchAll(new RegExp(String.raw`\[(${ONE})\]`, "g"))) {
        if (m.index! > last) out.push({ kind: "text", text: chunk.slice(last, m.index), bold });
        out.push({ kind: "ref", ref: m[1] });
        last = m.index! + m[0].length;
      }
      if (last < chunk.length) out.push({ kind: "text", text: chunk.slice(last), bold });
    });
  });
  return out;
}
