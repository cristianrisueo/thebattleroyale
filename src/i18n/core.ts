// Interface language, the pure part: locales, translators and the helpers that
// take an explicit language. No React and no zustand, so server code (the
// archive route through src/lab) and scripts can import it. The React side
// (current language, useT) is in ./index.ts, which re-exports all of this.
//
// Every locale file in ./locales is picked up at build time (Turbopack's
// import.meta.glob), so adding a language means adding one file there: no code
// changes. The experiment itself always runs in English: agents' prompts never
// go through this module, and what students say or think is shown as is.

import { ROSTER_BY_ID, resolveText } from "@/config/roster";
import type { WeaponId } from "@/config/weapons";
import en, { type Dict } from "./locales/en";
import { type Gender, type PKey, type TKey, type Vars, fillParts, formatInt, listParts, translate, translatePlural } from "./format";

export type { Dict, Gender, PKey, TKey, Vars };

let modules: Record<string, Dict>;
try {
  modules = import.meta.glob<Dict>("./locales/*.ts", { eager: true, import: "default" });
} catch {
  // Outside the Next.js bundle (tsx scripts) there is no import.meta.glob: English only.
  modules = { "./locales/en.ts": en };
}

/** Every available locale, by code ("en", "es", …), in file-name order. */
export const LOCALES: Record<string, Dict> = Object.fromEntries(Object.values(modules).map((d) => [d.meta.code, d]));
export type Lang = string;
export const LANGS: Lang[] = Object.keys(LOCALES);
export const DEFAULT_LANG: Lang = "en";

export interface Translator {
  (key: TKey, vars?: Vars): string;
  /** Plural form; {n} is the formatted count. */
  n: (key: PKey, count: number, vars?: Vars) => string;
  /** Integer with the locale's grouping. */
  int: (n: number) => string;
  /** "BOY No.16" / "CHICO N.º 16". */
  classLabel: (id: string) => string;
  /** Weapon display name by id. */
  weapon: (id: WeaponId) => string;
  /** Weapon class mark ("CLASS A", "UTILITY", …) as stored in config. */
  mark: (mark: string) => string;
  /** Trait tag, agreeing with the student's gender. */
  tag: (tag: string, gender?: Gender) => string;
  /** Character pitch with names resolved. */
  pitch: (id: string, fallback: string) => string;
  /** "DAY 2 · 13:40" (the engine's world-clock label) in this language. */
  worldClock: (label: string) => string;
  /** Template with structured parts: {name} placeholders in `refs` become those values (see fillParts). */
  parts: <T>(key: TKey, vars: Vars | undefined, refs: Record<string, T | T[]>) => (string | T)[];
  /** "A, B and C" in this language. */
  list: (items: string[]) => string;
  /** Same as list(), keeping structured items. */
  listParts: <T>(items: T[]) => (string | T)[];
  lang: Lang;
  dict: Dict;
}

const MARKS: Record<string, TKey> = {
  "CLASS A": "weaponMarks.classA",
  "CLASS B": "weaponMarks.classB",
  "CLASS C": "weaponMarks.classC",
  UTILITY: "weaponMarks.utility",
  "NON-LETHAL": "weaponMarks.nonLethal",
};

const cache = new Map<Lang, Translator>();

/** A translator for `lang` (memoized: stable identity per language). */
export function translator(lang: Lang): Translator {
  const hit = cache.get(lang);
  if (hit) return hit;
  const dict = LOCALES[lang] ?? en;
  const t = ((key: TKey, vars?: Vars) => translate(dict, en, key, vars)) as Translator;
  t.n = (key, count, vars) => translatePlural(dict, en, key, count, vars);
  t.int = (n) => formatInt(dict, n);
  t.classLabel = (id) => {
    const r = ROSTER_BY_ID[id as keyof typeof ROSTER_BY_ID];
    return r ? t("student.classLabel", { n: r.number, gender: r.gender }) : id;
  };
  t.weapon = (id) => translate(dict, en, `weapons.${id}`);
  t.mark = (mark) => (MARKS[mark] ? t(MARKS[mark]) : mark);
  t.tag = (tag, gender) => {
    const s = translate(dict, en, `tags.${tag}`, { gender });
    return s === `tags.${tag}` ? tag : s;
  };
  t.pitch = (id, fallback) => {
    const s = translate(dict, en, `pitches.${id}`);
    return resolveText(s === `pitches.${id}` ? fallback : s);
  };
  t.worldClock = (label) => {
    const m = /^DAY (\d+) · (.+)$/.exec(label);
    return m ? t("time.dayAt", { day: m[1], time: m[2] }) : label;
  };
  t.parts = (key, vars, refs) => {
    // Pass the vars so [[boy|girl]] fragments see the gender; ref keys stay
    // undefined so they survive as {placeholders} for fillParts.
    const keep = Object.fromEntries(Object.keys(refs).map((k) => [k, undefined]));
    const s = translate(dict, en, key, { ...vars, ...keep });
    return fillParts(s, vars, refs);
  };
  t.list = (items) => listParts(dict, items).join("");
  t.listParts = (items) => listParts(dict, items);
  t.lang = lang;
  t.dict = dict;
  cache.set(lang, t);
  return t;
}

/** Translate for a given language outside React (stores, the PA view, log rows). */
export function tFor(lang: Lang, key: TKey, vars?: Vars): string {
  return translator(lang)(key, vars);
}

/** Plural for a given language outside React. */
export function tnFor(lang: Lang, key: PKey, count: number, vars?: Vars): string {
  return translator(lang).n(key, count, vars);
}

/** Structured template for a given language outside React (Program log segs). */
export function tParts<T>(lang: Lang, key: TKey, vars: Vars | undefined, refs: Record<string, T | T[]>): (string | T)[] {
  return translator(lang).parts(key, vars, refs);
}
