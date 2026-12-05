"use client";

import { useT } from "@/i18n";
import { cx } from "./primitives";

/**
 * "EN" tag next to what a student said or thought: agents always play in
 * English and their words are shown as is, never translated.
 */
export function AgentLangTag({ tone = "ink", className }: { tone?: "ink" | "chalk"; className?: string }) {
  const t = useT();
  return (
    <span
      lang="en"
      title={t("common.agentLanguageHint")}
      className={cx(
        "inline-flex h-[14px] shrink-0 items-center border px-1 font-mono text-[10px] font-medium leading-none tracking-[0.08em]",
        tone === "ink" ? "border-ink/40 text-ink-soft" : "border-chalk/30 text-chalk-dim",
        className,
      )}
    >
      {t("common.agentLanguageTag")}
    </span>
  );
}
