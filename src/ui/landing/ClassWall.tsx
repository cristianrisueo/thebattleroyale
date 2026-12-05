"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ROSTER, displayName } from "@/config/roster";
import { IdCard } from "../IdCard";
import { cx } from "../primitives";

/**
 * How many cards cover the grid's container with full rows only: the column
 * count the grid itself resolved (auto-fill), times enough rows for the lowest
 * card to reach the container's bottom edge. Everything is measured from the
 * DOM (padding, gap, card height), so the look stays in the class names.
 */
function coverCount(grid: HTMLElement, box: HTMLElement): number | null {
  const card = grid.firstElementChild as HTMLElement | null;
  if (!card) return null;
  const cs = getComputedStyle(grid);
  const padTop = parseFloat(cs.paddingTop) || 0;
  const rowGap = parseFloat(cs.rowGap) || 0;
  const cardH = card.offsetHeight;
  const tracks = cs.gridTemplateColumns.split(" ").filter((s) => s.endsWith("px")).length;
  const cols = Math.max(1, tracks);
  const height = box.clientHeight;
  if (!cardH || !height) return null;
  // Lowest card bottom = padTop + rows * cardH + (rows - 1) * rowGap >= height.
  const rows = Math.max(1, Math.ceil((height - padTop + rowGap) / (cardH + rowGap)));
  return cols * rows;
}

/**
 * The whole class, the dossier ID cards, darkened behind the front pages
 * (landing, paper, archive, pre-game form). "deep" darkens it evenly for
 * reading. The prerender paints the 42 students once; on mount the wall
 * re-measures and cycles through the roster in class order until the
 * viewport is covered with full rows, at any size.
 */
export function ClassWall({ tone = "landing", className }: { tone?: "landing" | "deep"; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(ROSTER.length);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const grid = gridRef.current;
    if (!box || !grid) return;
    const measure = () => {
      const n = coverCount(grid, box);
      if (n) setCount((c) => (c === n ? c : n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={boxRef} className={cx("pointer-events-none overflow-hidden", className)} aria-hidden>
      <div ref={gridRef} data-class-wall="" className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3 p-6 opacity-[0.38] blur-[1.2px] saturate-50">
        {Array.from({ length: count }, (_, i) => {
          const r = ROSTER[i % ROSTER.length];
          return <IdCard key={`${r.id}-${i}`} index={i} s={{ id: r.id, name: displayName(r.id), gender: r.gender, tags: r.tags, number: r.number, alive: true }} />;
        })}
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
