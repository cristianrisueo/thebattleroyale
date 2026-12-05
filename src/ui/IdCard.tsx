"use client";

import type { StudentView } from "@/store/view";
import { useT } from "@/i18n";
import { DossierPhoto, Stamp, TraitTag, cx } from "./primitives";

/** Horizontal dossier ID card: photo left, identity right. Used in the roster "class photo". */
export function IdCard({ s, index = 0, className }: { s: Pick<StudentView, "id" | "name" | "gender" | "tags" | "number" | "alive">; index?: number; className?: string }) {
  const t = useT();
  const rot = ((index * 37) % 7) / 10 - 0.3;
  return (
    <div
      className={cx("paper relative flex h-[124px] w-[236px] gap-3 p-2.5 shadow-[0_1px_0_rgba(0,0,0,0.4),0_10px_20px_-14px_rgba(0,0,0,0.9)]", className)}
      style={{ transform: `rotate(${rot}deg)` }}
    >
      <DossierPhoto id={s.id} width={64} deceased={!s.alive} label={`${s.gender === "boy" ? "B" : "G"}-${String(s.number).padStart(2, "0")}`} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2">
          <span className="whitespace-nowrap font-display text-[11px] font-medium uppercase tracking-[0.16em] text-program">{t.classLabel(s.id)}</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">{t("common.classB")}</span>
        </div>
        <div className="mt-1 font-display text-[16px] font-semibold uppercase leading-[1.05] tracking-[0.02em] text-ink">{s.name}</div>
        <div className="mt-auto flex flex-wrap gap-1">
          {s.tags.map((tag) => (
            <TraitTag key={tag}>{t.tag(tag, s.gender)}</TraitTag>
          ))}
        </div>
      </div>
      {!s.alive && (
        <div className="pointer-events-none absolute left-3 top-8">
          <Stamp size="sm" rotate={-14}>{t("common.deceased", { gender: s.gender })}</Stamp>
        </div>
      )}
    </div>
  );
}
