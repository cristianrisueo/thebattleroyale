// Identifiers never break across lines. One shared rule for the whole UI:
// form and document numbers ("1997-B"), sheet and file references, student
// numbers ("BOY No.16"), seeds ("DUSK-7140"), sector codes, days, times and
// prices render as unbreakable units (white-space: nowrap, so no fallback glyph
// is needed for a non-breaking hyphen). Header lines wrap only at "·".

import { Fragment, type ReactNode } from "react";

const TOKEN = new RegExp(
  [
    String.raw`\b(?:boy|girl|instructor|chico|chica)\s+n(?:o\.?|\.º)\s?\d+\b`, // BOY No.16 · Girl No. 3 · CHICO N.º 16
    String.raw`\b(?:form|doc|file|sheet|seed|day|grid|sector|sectors|terminal|class|formulario|expediente|hoja|semilla|día|cuadrícula|clase)\s+(?:no\.?\s?)?[A-Z0-9][\w-]*(?:\s+×\s+\d+)?`, // FORM 1997-B · SHEET 01 · DAY 2 · GRID 10 × 10
    String.raw`\b[\p{L}\d]+(?:[-–][\p{L}\d]+)+\b`, // 1997-B · DUSK-7140 · B-08 · sawed-off
    String.raw`\$\s?\d[\d.,]*`, // $0.50
    String.raw`\b\d{1,2}:\d{2}(?::\d{2})?\b`, // 0:58 · 13:40
    String.raw`\b1\s:\s10\s000\b`, // map scale
    String.raw`\b\d+\s+(?:m|s|ms|px|fps|%)\b`, // 100 m · 9 s
  ].join("|"),
  "giu",
);

/** Wrap every identifier-like token of a string in a nowrap span. */
export function glue(text: string): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <span key={i} className="whitespace-nowrap">
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last === 0) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Same rule for a plain string: non-breaking hyphens and spaces inside identifiers (for attributes, canvas text, titles). */
export function glueText(text: string): string {
  return text.replace(TOKEN, (t) => t.replace(/-/g, "\u2011").replace(/ /g, "\u00a0"));
}

/** A "a · b · c" header line: each segment is unbreakable, lines wrap only after a "·". */
export function MetaLine({ text }: { text: string }) {
  const parts = text.split(/\s+·\s+/);
  if (parts.length === 1) return <>{glue(text)}</>;
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          <span className="whitespace-nowrap">{p}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Children-aware: strings get the identifier rule, anything else passes through. */
export function Glue({ children }: { children: ReactNode }) {
  if (typeof children === "string") return <MetaLine text={children} />;
  if (Array.isArray(children) && children.every((c) => typeof c === "string" || typeof c === "number")) return <MetaLine text={children.join("")} />;
  return <>{children}</>;
}
