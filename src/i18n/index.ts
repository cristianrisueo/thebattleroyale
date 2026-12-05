// Interface language, the React side: the current language (a zustand store,
// remembered in localStorage) and the hooks that follow it. Switching
// re-renders every subscribed component without a reload. Everything pure
// (locales, translator(), tFor, …) lives in ./core and is re-exported here, so
// "@/i18n" keeps working everywhere; server code imports "@/i18n/core".

import { useEffect } from "react";
import { create } from "zustand";
import { DEFAULT_LANG, LOCALES, translator, type Lang, type Translator } from "./core";

export * from "./core";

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

/** The current language (outside React). */
export function currentLang(): Lang {
  return useLang.getState().lang;
}
