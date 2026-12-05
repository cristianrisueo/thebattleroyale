"use client";

// Both islands side by side, full screen, without the analysis panel
// (LAB-SPEC, Two islands in parallel). Each map is a live scene of its own
// island; selecting a student on either highlights them on both, and the strip
// below shows the model that plays them on each island.

import type { ReactNode } from "react";
import { useT } from "@/i18n";
import type { Gender } from "@/i18n";
import { IslandView, type LegendModel, type PickLabel } from "@/render/IslandView";
import type { ModelSlot } from "@/render/modelShapes";
import type { IslandScene, SceneState } from "@/render/scene";
import { ModelGlyph } from "./ModelGlyph";
import { Button, cx, portraitSrc } from "./primitives";

export interface BothIsland {
  island: 1 | 2;
  alive: number;
  getState: () => SceneState | null;
  onScene?: (scene: IslandScene | null) => void;
  labelFor?: (p: { kind: "student" | "death"; id: string }) => PickLabel | null;
  legendModels?: LegendModel[];
}

export interface BothSelection {
  id: string;
  name: string;
  gender: Gender;
  /** The same student on each island: who plays them there and how they are doing. */
  islands: { island: 1 | 2; slot: ModelSlot | null; model: string | null; alive: boolean; kills: number }[];
}

export function BothView({
  islands,
  selection,
  onPick,
  onOpen,
  onClear,
  overlay,
}: {
  islands: BothIsland[];
  selection: BothSelection | null;
  onPick: (id: string | null) => void;
  /** Open the student's file on one island (switches to that island). */
  onOpen: (island: 1 | 2) => void;
  onClear: () => void;
  /** Per-island overlay (e.g. a frozen note). */
  overlay?: (island: 1 | 2) => ReactNode;
}) {
  const t = useT();
  return (
    <div className="flex h-full min-h-0 flex-col bg-room-950">
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-px bg-chalk/10">
        {islands.map((is) => (
          <section key={is.island} className="flex min-h-0 flex-col bg-room-950" aria-label={t("topbar.island", { n: is.island })}>
            <div className="flex shrink-0 items-baseline justify-between whitespace-nowrap px-6 pb-1 pt-3">
              <span className="font-display text-[22px] font-medium uppercase leading-none tracking-[0.04em] text-chalk">{t("topbar.island", { n: is.island })}</span>
              <span className="tnum font-mono text-[11px] uppercase tracking-[0.2em] text-chalk-mute">
                {is.alive} / 42 {t("topbar.remaining")}
              </span>
            </div>
            <div className="relative min-h-0 flex-1">
              <IslandView
                getState={is.getState}
                onScene={is.onScene}
                labelFor={is.labelFor}
                onPick={(p) => onPick(p ? p.id : null)}
                fit={{ padX: 40, padY: 48 }}
                legendModels={is.legendModels}
                overlay={overlay?.(is.island)}
              />
            </div>
          </section>
        ))}
      </div>
      <div className="flex h-[68px] shrink-0 items-center border-t border-chalk/10 bg-room-900 px-5">
        {selection ? <SelectionStrip s={selection} onOpen={onOpen} onClear={onClear} /> : <p className="w-full text-center font-mono text-[13px] text-chalk-mute">{t("both.hint")}</p>}
      </div>
    </div>
  );
}

function SelectionStrip({ s, onOpen, onClear }: { s: BothSelection; onOpen: (island: 1 | 2) => void; onClear: () => void }) {
  const t = useT();
  return (
    <div className="flex w-full items-center gap-4 whitespace-nowrap">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={portraitSrc(s.id)} alt="" width={34} height={40} className="h-10 w-[34px] border border-chalk/20 bg-paper object-cover" />
      <div className="flex flex-col">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-mute">{t.classLabel(s.id)}</span>
        <span className="font-display text-[19px] font-medium uppercase leading-none tracking-[0.03em] text-chalk">{s.name}</span>
      </div>
      {s.islands.map((is) => (
        <div key={is.island} className="flex items-center gap-2 border-l border-chalk/10 pl-4 font-mono text-[12px] text-chalk-dim">
          <span className="uppercase tracking-[0.12em] text-chalk-mute">{t("topbar.island", { n: is.island })}</span>
          {is.slot && is.model ? <ModelGlyph slot={is.slot} label={is.model} /> : <span className="uppercase tracking-[0.08em]">{t("both.bot")}</span>}
          <span className={cx("uppercase tracking-[0.08em]", is.alive ? "text-chalk" : "text-program")}>
            {is.alive ? t("both.alive", { gender: s.gender }) : t("common.deceased", { gender: s.gender })}
          </span>
          <span className="tnum">{t("both.kills", { n: is.kills })}</span>
        </div>
      ))}
      <span className="ml-auto flex items-center gap-2">
        {s.islands.map((is) => (
          <Button key={is.island} variant="ghost-chalk" size="sm" onClick={() => onOpen(is.island)}>
            {t("both.open", { n: is.island })}
          </Button>
        ))}
        <Button variant="ghost-chalk" size="sm" onClick={onClear}>
          {t("both.clear")}
        </Button>
      </span>
    </div>
  );
}
