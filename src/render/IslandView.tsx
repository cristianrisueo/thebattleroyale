"use client";

// React host for the Pixi island. Fits a square into its parent (never
// stretched), draws the chart's edge coordinates in DOM type, and forwards
// hover/click picks. The scene pulls state each animation frame.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { COLS, GAME } from "@/config/game";
import type { IslandScene, SceneState } from "./scene";

export interface PickLabel {
  title: string;
  sub: string;
  tone: "chalk" | "red";
}

const EDGE = 22; // px reserved for coordinate labels on each side

export function IslandView({
  getState,
  onScene,
  onPick,
  labelFor,
  overlay,
  margin = 24,
}: {
  getState: () => SceneState | null;
  onScene?: (scene: IslandScene | null) => void;
  onPick?: (p: { kind: "student" | "death"; id: string } | null) => void;
  labelFor?: (p: { kind: "student" | "death"; id: string }) => PickLabel | null;
  overlay?: ReactNode;
  margin?: number;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<IslandScene | null>(null);
  const [size, setSize] = useState(0);
  const [hover, setHover] = useState<{ kind: "student" | "death"; id: string; x: number; y: number } | null>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const hoverRef = useRef<string | null>(null);

  // Fit square.
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = Math.floor(Math.min(r.width, r.height) - 2 * (margin + EDGE));
      setSize(Math.max(200, s));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [margin]);

  // Create scene once we know the size.
  useEffect(() => {
    if (!size || sceneRef.current || !hostRef.current) return;
    let cancelled = false;
    let raf = 0;
    (async () => {
      const { IslandScene } = await import("./scene");
      if (cancelled || !hostRef.current) return;
      const scene = await IslandScene.create(hostRef.current, size);
      if (cancelled) {
        scene.destroy();
        return;
      }
      sceneRef.current = scene;
      onScene?.(scene);
      const loop = () => {
        const st = getStateRef.current();
        if (st && sceneRef.current) sceneRef.current.setState({ ...st, hoverId: hoverRef.current ?? st.hoverId });
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size > 0]);

  // Re-layout on resize (debounced: rebakes the chart).
  useEffect(() => {
    if (!sceneRef.current || !size || sceneRef.current.size === size) return;
    const t = setTimeout(() => sceneRef.current?.layout(size), 180);
    return () => clearTimeout(t);
  }, [size]);

  useEffect(
    () => () => {
      sceneRef.current?.destroy();
      sceneRef.current = null;
      onScene?.(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const pickAt = (e: React.PointerEvent | React.MouseEvent) => {
    const scene = sceneRef.current;
    const host = hostRef.current;
    if (!scene || !host) return null;
    const r = host.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    return { hit: scene.pick(px, py), px, py };
  };

  const label = hover && labelFor ? labelFor(hover) : null;
  const sector = size / GAME.GRID;

  return (
    <div ref={outerRef} className="relative flex h-full w-full items-center justify-center">
      {size > 0 && (
        <div className="relative" style={{ width: size + EDGE * 2, height: size + EDGE * 2 }}>
          {/* Edge coordinates */}
          {Array.from({ length: GAME.GRID }, (_, i) => (
            <span key={`t${i}`} className="absolute top-0 flex h-[22px] items-center justify-center font-mono text-[10px] text-chalk-mute" style={{ left: EDGE + i * sector, width: sector }}>
              {COLS[i]}
            </span>
          ))}
          {Array.from({ length: GAME.GRID }, (_, i) => (
            <span key={`b${i}`} className="absolute bottom-0 flex h-[22px] items-center justify-center font-mono text-[10px] text-chalk-mute" style={{ left: EDGE + i * sector, width: sector }}>
              {COLS[i]}
            </span>
          ))}
          {Array.from({ length: GAME.GRID }, (_, i) => (
            <span key={`l${i}`} className="tnum absolute left-0 flex w-[22px] items-center justify-center font-mono text-[10px] text-chalk-mute" style={{ top: EDGE + i * sector, height: sector }}>
              {i + 1}
            </span>
          ))}
          {Array.from({ length: GAME.GRID }, (_, i) => (
            <span key={`r${i}`} className="tnum absolute right-0 flex w-[22px] items-center justify-center font-mono text-[10px] text-chalk-mute" style={{ top: EDGE + i * sector, height: sector }}>
              {i + 1}
            </span>
          ))}
          {/* Frame */}
          <div className="pointer-events-none absolute border border-chalk/25" style={{ left: EDGE - 4, top: EDGE - 4, width: size + 8, height: size + 8 }} />
          <div className="pointer-events-none absolute border border-chalk/10" style={{ left: EDGE - 8, top: EDGE - 8, width: size + 16, height: size + 16 }} />

          <div
            ref={hostRef}
            className="absolute overflow-hidden bg-[#0c1216]"
            style={{ left: EDGE, top: EDGE, width: size, height: size, cursor: hover ? "pointer" : "default" }}
            onPointerMove={(e) => {
              const p = pickAt(e);
              if (!p) return;
              hoverRef.current = p.hit?.id ?? null;
              setHover(p.hit ? { ...p.hit, x: p.px, y: p.py } : null);
            }}
            onPointerLeave={() => {
              hoverRef.current = null;
              setHover(null);
            }}
            onClick={(e) => {
              const p = pickAt(e);
              onPick?.(p?.hit ?? null);
            }}
          />

          {label && hover && (
            <div
              className="pointer-events-none absolute z-10 whitespace-nowrap border border-chalk/15 bg-room-950/95 px-2 py-1 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.9)]"
              style={{ left: EDGE + hover.x + 12, top: EDGE + hover.y - 30 }}
            >
              <div className={label.tone === "red" ? "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-program" : "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-chalk"}>
                {label.title}
              </div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-chalk-mute">{label.sub}</div>
            </div>
          )}

          {/* Overlays positioned over the map square */}
          <div className="pointer-events-none absolute" style={{ left: EDGE, top: EDGE, width: size, height: size }}>
            {overlay}
          </div>
        </div>
      )}
    </div>
  );
}
