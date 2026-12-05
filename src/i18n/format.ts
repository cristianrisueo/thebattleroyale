// Pure string formatting for translation dictionaries: no React, no bundler
// features, so scripts can use it too (import a locale file directly).

import type { Dict } from "./locales/en";

export type Gender = "boy" | "girl";
export type Vars = { [k: string]: string | number | undefined; gender?: Gender };

type Leaf = string;
type Plural = { one: string; other: string };

/** Dotted paths to string leaves of the dictionary ("topbar.remaining"). */
export type TKey = Paths<Dict, Leaf>;
/** Dotted paths to plural objects ({ one, other }). */
export type PKey = Paths<Dict, Plural>;

type Paths<T, V, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends V ? `${P}${K}` : T[K] extends Record<string, unknown> ? Paths<T[K], V, `${P}${K}.`> : never;
}[keyof T & string];

function lookup(d: unknown, key: string): unknown {
  let v: unknown = d;
  for (const part of key.split(".")) {
    if (v && typeof v === "object" && part in (v as object)) v = (v as Record<string, unknown>)[part];
    else return undefined;
  }
  return v;
}

const GENDERED = /\[\[([^|\]]*)\|([^\]]*)\]\]/g;

/** Fill {vars} and pick [[boy|girl]] fragments. */
export function fill(s: string, vars?: Vars): string {
  let out = s.replace(GENDERED, (_, m: string, f: string) => (vars?.gender === "girl" ? f : m));
  if (vars) out = out.replace(/\{(\w+)\}/g, (all, k: string) => (vars[k] !== undefined ? String(vars[k]) : all));
  return out;
}

/** Resolve `key` in `dict`, falling back to `fallback` (English), then to the key itself. */
export function translate(dict: Dict, fallback: Dict, key: string, vars?: Vars): string {
  const v = lookup(dict, key) ?? lookup(fallback, key);
  return typeof v === "string" ? fill(v, vars) : key;
}

/** Plural: picks `one` or `other` with Intl.PluralRules for the dictionary's locale; {n} is the count. */
export function translatePlural(dict: Dict, fallback: Dict, key: string, n: number, vars?: Vars): string {
  const v = (lookup(dict, key) ?? lookup(fallback, key)) as Partial<Plural> | undefined;
  if (!v || typeof v !== "object") return key;
  const cat = new Intl.PluralRules(dict.meta.locale).select(n);
  const s = (cat === "one" ? v.one : v.other) ?? v.other ?? key;
  return fill(s, { n: formatInt(dict, n), ...vars });
}

export function formatInt(dict: Dict, n: number): string {
  return n.toLocaleString(dict.meta.locale);
}

/**
 * Like fill(), but {name} placeholders listed in `refs` become structured
 * parts (for example a clickable student or sector), in order. A ref may be
 * an array of parts (a list already joined with separators).
 */
export function fillParts<T>(s: string, vars: Vars | undefined, refs: Record<string, T | T[]>): (string | T)[] {
  const text = fill(s, { ...vars, ...Object.fromEntries(Object.keys(refs).map((k) => [k, undefined])) });
  const out: (string | T)[] = [];
  let last = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    const ref = refs[m[1]];
    if (ref === undefined) continue;
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    if (Array.isArray(ref)) out.push(...ref);
    else out.push(ref);
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Joins items with the locale's conjunction ("A, B and C" / "A, B y C"), as parts. */
export function listParts<T>(dict: Dict, items: T[]): (string | T)[] {
  const and = (lookup(dict, "log.and") as string | undefined) ?? " and ";
  const out: (string | T)[] = [];
  items.forEach((x, i) => {
    if (i > 0) out.push(i === items.length - 1 ? and : ", ");
    out.push(x);
  });
  return out;
}
