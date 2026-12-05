"use client";

import { ROSTER, displayName } from "@/config/roster";
import { IdCard } from "../IdCard";
import { cx } from "../primitives";

/**
 * The whole class, the 42 dossier ID cards, darkened behind the front pages
 * (landing, paper, pre-game form). "deep" darkens it evenly for reading.
 */
export function ClassWall({ tone = "landing", className }: { tone?: "landing" | "deep"; className?: string }) {
  return (
    <div className={cx("pointer-events-none overflow-hidden", className)} aria-hidden>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3 p-6 opacity-[0.38] blur-[1.2px] saturate-50">
        {ROSTER.map((r, i) => (
          <IdCard key={r.id} index={i} s={{ id: r.id, name: displayName(r.id), gender: r.gender, tags: r.tags, number: r.number, alive: true }} />
        ))}
      </div>
      <div
        className={cx(
          "absolute inset-0",
          tone === "deep" ? "bg-room-900/90" : "bg-[radial-gradient(70%_70%_at_50%_45%,color-mix(in_srgb,var(--color-room-950)_72%,transparent)_0%,color-mix(in_srgb,var(--color-room-950)_93%,transparent)_100%)]",
        )}
      />
    </div>
  );
}
