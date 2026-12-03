"use client";

// Renders a log/activity description: plain text, clickable student names
// (open the dossier) and clickable sector codes (flash the sector on the map).

import { classLabel } from "@/config/roster";
import type { Seg } from "@/store/log";
import { cx } from "./primitives";

export interface SegHandlers {
  nameOf: (id: string) => string;
  onSelect?: (id: string) => void;
  onSector?: (sector: string) => void;
}

export function Segs({ segs, h, nameClass }: { segs: Seg[]; h: SegHandlers; nameClass?: string }) {
  return (
    <>
      {segs.map((s, i) => {
        if (typeof s === "string") return <span key={i}>{s}</span>;
        if ("id" in s) return <NameLink key={i} id={s.id} h={h} className={nameClass} />;
        return (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              h.onSector?.(s.sector);
            }}
            className="border-b border-dotted border-current font-medium hover:text-program"
            title={`Show ${s.sector} on the map`}
          >
            {s.sector}
          </button>
        );
      })}
    </>
  );
}

export function NameLink({ id, h, className }: { id: string; h: SegHandlers; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        h.onSelect?.(id);
      }}
      title={`${classLabel(id)} ${h.nameOf(id)} · open file`}
      className={cx("font-medium underline decoration-ink/30 decoration-1 underline-offset-2 hover:text-program hover:decoration-program", className)}
    >
      {h.nameOf(id)}
    </button>
  );
}
