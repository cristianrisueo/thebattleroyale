"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { classLabel } from "@/config/roster";
import { MODEL_BY_ID } from "@/config/models";
import type { StudentView } from "@/store/view";
import { IconClose } from "./icons";
import { DossierPhoto, HpBar, Label, Stamp, TraitTag, WeaponLine, cx } from "./primitives";

export function useTypewriter(text: string, speedMs = 18): string {
  const [shown, setShown] = useState("");
  useEffect(() => {
    let i = 0;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const steps = Math.floor((now - last) / speedMs);
      if (steps > 0) {
        i = Math.min(text.length, i + steps);
        last = now;
        setShown(text.slice(0, i));
      }
      if (i < text.length) raf = requestAnimationFrame(tick);
    };
    setShown("");
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, speedMs]);
  return shown;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed rule-ink py-[5px]">
      <Label>{label}</Label>
      <span className="min-w-0 truncate text-right font-mono text-[12px] text-ink">{children}</span>
    </div>
  );
}

export function StudentCard({
  s,
  nameOf,
  model,
  onClose,
}: {
  s: StudentView;
  nameOf: (id: string) => string;
  model: string | null;
  onClose?: () => void;
}) {
  const thought = useTypewriter(s.thought?.text ?? "");
  const deceased = !s.alive;
  const spec = model ? MODEL_BY_ID[model] : null;
  const fileNo = `${s.gender === "boy" ? "B" : "G"}-${String(s.number).padStart(2, "0")}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8, clipPath: "inset(0 0 100% 0)" }}
      animate={{ opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }}
      exit={{ opacity: 0, y: -6, clipPath: "inset(0 0 100% 0)" }}
      transition={{ duration: 0.26, ease: [0.25, 1, 0.5, 1] }}
      className="relative w-[360px] select-text"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Folder tab */}
      <div className="flex items-end">
        <div className="paper relative h-7 border-b-0 px-3 pt-1.5" style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 100%, 0 100%)" }}>
          <span className="pr-3 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-ink-soft">File · {fileNo}</span>
        </div>
      </div>
      <div className="paper relative -mt-px p-4 shadow-[0_24px_48px_-20px_rgba(0,0,0,0.85),0_2px_0_rgba(0,0,0,0.3)]">
        {onClose && (
          <button
            onClick={onClose}
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center text-ink-soft transition-colors hover:text-program"
            aria-label="Close"
          >
            <IconClose size={16} />
          </button>
        )}

        <div className="flex gap-4">
          <div className="relative">
            <DossierPhoto seed={s.avatarSeed} gender={s.gender} width={104} rotate={-1.5} deceased={deceased} clip label={fileNo} />
            {deceased && (
              <div className="absolute -left-2 top-12">
                <Stamp animate rotate={-16} size="md">
                  Deceased
                </Stamp>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <div className="font-display text-[12px] font-medium uppercase tracking-[0.18em] text-program">{classLabel(s.id)}</div>
            <div className={cx("font-display text-[24px] font-semibold uppercase leading-[1.02] tracking-[0.01em]", deceased ? "text-ink/60 line-through decoration-program decoration-2" : "text-ink")}>
              {s.name}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {s.tags.map((t) => (
                <TraitTag key={t}>{t}</TraitTag>
              ))}
            </div>
            <p className="mt-2 text-[11.5px] leading-[1.45] text-ink-soft">{s.pitch}</p>
          </div>
        </div>

        <div className="mt-4 border-t rule-ink pt-3">
          <Label>Issued item · this match</Label>
          <div className="mt-2">
            <WeaponLine weaponId={s.weaponId} />
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-baseline justify-between">
            <Label>Condition</Label>
            <span className="tnum font-mono text-[12px] text-ink">{Math.round(s.hp)} / 100</span>
          </div>
          <div className="mt-1.5">
            <HpBar hp={s.hp} />
          </div>
        </div>

        <div className="mt-2">
          <Row label="Status">
            {deceased ? (
              <span className="text-program">DECEASED{s.cause === "zone" ? " · ZONE" : s.cause === "collar" ? " · COLLAR" : ""}</span>
            ) : (
              <span>ALIVE{s.hiding ? " · IN HIDING" : ""}</span>
            )}
          </Row>
          {deceased && s.killedBy && <Row label="Killed by">{`${classLabel(s.killedBy)} ${nameOf(s.killedBy)}`}</Row>}
          <Row label="Kills">{s.kills}</Row>
          <Row label="Allies">{s.allies.length ? s.allies.map(nameOf).join(", ") : "—"}</Row>
          <Row label="Sector">{deceased && s.deathSector ? s.deathSector : s.sector}</Row>
          <Row label="Collar">
            {s.collar === "beeping" ? (
              <span className="blink-amber font-medium text-amber-deep">BEEPING</span>
            ) : s.collar === "detonated" ? (
              <span className="text-program">DETONATED</span>
            ) : (
              "ARMED"
            )}
          </Row>
        </div>

        <div className="mt-3">
          <Label>Last said</Label>
          <div className="mt-1 min-h-[34px] font-mono text-[12px] leading-[1.45] text-ink">
            {s.lastSaid ? (
              <>
                <span className="text-ink-faint">to {nameOf(s.lastSaid.to)} — </span>“{s.lastSaid.text}”
              </>
            ) : (
              <span className="text-ink-faint">Nothing on record.</span>
            )}
          </div>
        </div>

        <div className="mt-3 border border-ink/20 bg-ink/[0.035] p-2.5">
          <div className="flex items-center justify-between">
            <Label tone="red">{deceased ? "Final thought" : s.pending ? "Thinking…" : "Thinking"}</Label>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-faint">
              {spec ? spec.badge : "HEURISTIC"} · {s.decisions} decisions
            </span>
          </div>
          <p className="mt-1.5 min-h-[36px] font-mono text-[12px] leading-[1.5] text-ink">
            {thought}
            {!deceased && <span className="ml-0.5 inline-block h-3 w-[6px] translate-y-[2px] bg-ink/70 blink-amber" />}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
