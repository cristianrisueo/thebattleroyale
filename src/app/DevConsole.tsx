"use client";

// Backtick dev console: the raw event stream (newest last) and sim speed.

import { useEffect, useRef, useState } from "react";
import { formatClock } from "@/config/game";
import type { GameEvent } from "@/engine/events";
import { runtime, useGame } from "@/store/game";

function line(e: GameEvent): string {
  const { t, seq, type, ...rest } = e;
  void t; void seq; void type;
  const r = rest as Record<string, unknown>;
  if (e.type === "match_start") return `seed=${e.seed} names=${e.namesMode} ai=${e.aiEnabled}`;
  return Object.entries(r)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(" ");
}

export function DevConsole() {
  const tail = useGame((s) => s.eventTail);
  const [filter, setFilter] = useState("");
  const [speed, setSpeed] = useState(runtime.runner?.speed ?? 1);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [tail]);
  const shown = tail.filter((e) => !filter || e.type.includes(filter) || line(e).includes(filter)).slice(-120);
  return (
    <div className="absolute bottom-0 left-0 right-0 z-50 h-[38%] border-t border-amber/40 bg-room-950/96 font-mono text-[11px] text-chalk-dim backdrop-blur-sm">
      <div className="flex items-center gap-4 border-b border-chalk/10 px-4 py-1.5">
        <span className="uppercase tracking-[0.2em] text-amber">Dev console · event stream</span>
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter (type or text)" className="w-56 border-b border-chalk/20 bg-transparent px-1 text-chalk outline-none" />
        <span className="ml-auto flex items-center gap-2">
          speed
          {[0.5, 1, 2, 4, 8].map((v) => (
            <button
              key={v}
              onClick={() => {
                if (runtime.runner) runtime.runner.speed = v;
                setSpeed(v);
              }}
              className={`px-1.5 ${speed === v ? "bg-chalk text-room-900" : "text-chalk-dim hover:text-chalk"}`}
            >
              {v}×
            </button>
          ))}
          <span className="pl-3 text-chalk-mute">` to close</span>
        </span>
      </div>
      <div ref={ref} className="no-scrollbar h-[calc(100%-30px)] overflow-y-auto px-4 py-1">
        {shown.map((e) => (
          <div key={e.seq} className="whitespace-nowrap leading-[1.55]">
            <span className="tnum text-chalk-mute">{formatClock(e.t).padStart(5, " ")}</span> <span className="tnum text-chalk-mute">#{e.seq}</span>{" "}
            <span className={e.type === "death" ? "text-program" : e.type.startsWith("zone") || e.type === "announcement" ? "text-amber" : "text-chalk"}>{e.type}</span> {line(e)}
          </div>
        ))}
      </div>
    </div>
  );
}
