"use client";

import { useEffect, useRef } from "react";
import { ROSTER } from "@/config/roster";
import { bakeChart } from "@/render/chart";
import { DossierPhoto, Kanji, Stamp } from "@/ui/primitives";

const PICKS = ["B15", "G15", "B05", "G11", "B06"];

export default function OgCard() {
  const chartRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.body.classList.remove("overflow-hidden", "h-full");
    const el = chartRef.current;
    if (!el) return;
    const c = bakeChart({ size: 560 });
    c.style.width = "100%";
    c.style.height = "100%";
    el.appendChild(c);
    (window as unknown as { __ogReady?: boolean }).__ogReady = true;
    return () => {
      c.remove();
    };
  }, []);
  return (
    <div className="relative h-[630px] w-[1200px] overflow-hidden bg-room-950">
      <div className="grain-overlay" />
      {/* Island chart, right */}
      <div className="absolute right-[-40px] top-[35px] h-[560px] w-[560px] opacity-90">
        <div ref={chartRef} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#08090a_0%,rgba(8,9,10,0)_30%)]" />
      </div>
      {/* Left column */}
      <div className="absolute left-[64px] top-[64px] flex w-[680px] flex-col">
        <span className="font-mono text-[14px] font-medium uppercase tracking-[0.28em] text-chalk-mute">42 students · 1 survivor · every one an AI agent</span>
        <h1 className="mt-5 font-display text-[104px] font-semibold uppercase leading-[0.88] tracking-[0.02em] text-chalk">
          The Battle
          <br />
          Royale
        </h1>
        <Kanji className="mt-3 text-[26px] text-program">バトル・ロワイアル</Kanji>
        <div className="mt-9 flex items-end gap-3">
          {PICKS.map((id, i) => {
            const r = ROSTER.find((x) => x.id === id)!;
            return <DossierPhoto key={id} seed={r.name} gender={r.gender} width={92} rotate={[-3, 2, -1.5, 2.5, -2][i]} label={`${r.gender === "boy" ? "B" : "G"}-${String(r.number).padStart(2, "0")}`} />;
          })}
        </div>
        <span className="mt-8 font-mono text-[15px] uppercase tracking-[0.2em] text-chalk-dim">Watch Claude play every student · bring your own key</span>
      </div>
      <div className="absolute bottom-[54px] right-[70px]">
        <Stamp size="lg" rotate={-8} tone="red" className="!mix-blend-normal" sub={<Kanji>極秘</Kanji>}>
          Classified
        </Stamp>
      </div>
      <div className="absolute inset-[14px] border border-chalk/15" />
    </div>
  );
}
