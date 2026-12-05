// Interface language. Every locale file in ./locales is picked up at build
// time (Turbopack's import.meta.glob), so adding a language means adding one
// file there: no code changes. The choice is remembered in localStorage and
// switching re-renders every subscribed component without a reload.
//
// The experiment itself always runs in English: agents' prompts never go
// through this module, and what students say or think is shown as is.

import { useEffect } from "react";
import { create } from "zustand";
import { ROSTER_BY_ID, resolveText } from "@/config/roster";
import type { WeaponId } from "@/config/weapons";
import en, { type Dict } from "./locales/en";
import { type Gender, type PKey, type TKey, type Vars, formatInt, translate, translatePlural } from "./format";

export type { Dict, Gender, PKey, TKey, Vars };

const modules = import.meta.glob<Dict>("./locales/*.ts", { eager: true, import: "default" });

/** Every available locale, by code ("en", "es", …), in file-name order. */
export const LOCALES: Record<string, Dict> = Object.fromEntries(Object.values(modules).map((d) => [d.meta.code, d]));
export type Lang = string;
export const LANGS: Lang[] = Object.keys(LOCALES);
export const DEFAULT_LANG: Lang = "en";

const STORAGE_KEY = "br.lang";

export const useLang = create<{ lang: Lang }>(() => ({ lang: DEFAULT_LANG }));

export function setLang(lang: Lang) {
  if (!LOCALES[lang]) return;
  useLang.setState({ lang });
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Storage can be blocked (private mode, policies): the choice lasts for this page only.
  }
}

let booted = false;
/** Restore the saved language once per page (client only, after hydration). */
export function bootLang() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved && LOCALES[saved]) useLang.setState({ lang: saved });
  const apply = (l: Lang) => {
    document.documentElement.lang = l;
  };
  apply(useLang.getState().lang);
  useLang.subscribe((s) => apply(s.lang));
}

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
  t.lang = lang;
  t.dict = dict;
  cache.set(lang, t);
  return t;
}

/** The translator for the current language; re-renders the caller when it changes. */
export function useT(): Translator {
  useEffect(bootLang, []);
  const lang = useLang((s) => s.lang);
  return translator(lang);
}

/** Outside React (callbacks, canvas labels): the translator for the current language. */
export function getT(): Translator {
  return translator(useLang.getState().lang);
}
