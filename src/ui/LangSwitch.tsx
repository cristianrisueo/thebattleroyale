"use client";

import { LANGS, LOCALES, setLang, useT } from "@/i18n";
import { audio, fx } from "@/audio/engine";
import { cx } from "./primitives";

/**
 * EN | ES segmented switch. Top right on every screen; the choice is
 * remembered in this browser and applies at once (no reload).
 */
export function LangSwitch({ tone = "chalk", size = "sm", className }: { tone?: "chalk" | "ink"; size?: "sm" | "md"; className?: string }) {
  const t = useT();
  const chalk = tone === "chalk";
  return (
    <div role="group" aria-label={t("lang.switch")} className={cx("inline-flex border", chalk ? "border-chalk/25" : "border-ink/45", className)}>
      {LANGS.map((code) => {
        const on = code === t.lang;
        const d = LOCALES[code];
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={on}
            title={t("lang.switchTo", { name: d.meta.name })}
            onClick={() => {
              if (on) return;
              audio.play(fx.uiClick);
              setLang(code);
            }}
            className={cx(
              "inline-flex items-center justify-center font-mono font-medium uppercase transition-colors",
              size === "md" ? "h-9 min-w-[44px] px-3 text-[13px] tracking-[0.1em]" : "h-6 min-w-[32px] px-2 text-[10px] tracking-[0.16em]",
              on
                ? chalk
                  ? "bg-chalk text-room-900"
                  : "bg-ink text-paper"
                : chalk
                  ? "text-chalk-dim hover:text-chalk"
                  : "text-ink-soft hover:text-ink",
            )}
          >
            {d.meta.label}
          </button>
        );
      })}
    </div>
  );
}
