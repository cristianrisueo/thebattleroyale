"use client";

// Renders a log/activity description: plain text, clickable student names
// (open the dossier) and clickable sector codes (flash the sector on the map).

import { useT } from "@/i18n";
import type { Seg } from "@/store/log";
import { useUi } from "@/store/ui";
import { glue } from "./glue";
import { cx } from "./primitives";

export interface SegHandlers {
  nameOf: (id: string) => string;
  onSelect?: (id: string) => void;
  onSector?: (sector: string) => void;
}

export function Segs({ segs, h, nameClass }: { segs: Seg[]; h: SegHandlers; nameClass?: string }) {
  const t = useT();
  return (
    <>
      {segs.map((s, i) => {
        if (typeof s === "string") return <span key={i}>{glue(s)}</span>;
        if ("id" in s) return <NameLink key={i} id={s.id} h={h} className={nameClass} />;
        return (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              h.onSector?.(s.sector);
            }}
            className="whitespace-nowrap border-b border-dotted border-current font-medium hover:border-solid"
            title={t("log.showSector", { sector: s.sector })}
          >
            {s.sector}
          </button>
        );
      })}
    </>
  );
}

export function NameLink({ id, h, className }: { id: string; h: SegHandlers; className?: string }) {
  // Cross-highlight: hovering a name rings the student on the map, and a map hover lights the name here.
  const t = useT();
  const lit = useUi((s) => s.hoverId === id);
  return (
    <button
      type="button"
      onPointerEnter={() => useUi.getState().setHover(id)}
      onPointerLeave={() => useUi.getState().hoverId === id && useUi.getState().setHover(null)}
      onClick={(e) => {
        e.stopPropagation();
        h.onSelect?.(id);
      }}
      title={t("log.openFileOf", { label: t.classLabel(id), name: h.nameOf(id) })}
      className={cx("font-medium underline decoration-ink/30 decoration-1 underline-offset-2 hover:decoration-ink", lit && "bg-ink/10 decoration-ink", className)}
    >
      {h.nameOf(id)}
    </button>
  );
}
