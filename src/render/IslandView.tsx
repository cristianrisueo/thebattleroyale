"use client";

// React host for the Pixi island. Fits a square into its parent (never
// stretched) and wraps it in the printed sheet frame: double rule, crop marks,
// edge coordinates in the 22 px gutters (they follow the camera), legend,
// compass and scale bar inside the frame, a cursor readout, and the post layer
// (scanlines with a rolling band, 12 fps grain, vignette). Forwards hover and
// click picks, wheel zoom and drag pan to the scene; the scene pulls state
// every animation frame.

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { COLS, GAME } from "@/config/game";
import { useUi } from "@/store/ui";
import { useT, type TKey } from "@/i18n";
import { MODEL_SLOTS, shapePath, type ModelSlot } from "./modelShapes";
import type { Camera, IslandScene, SceneState } from "./scene";

export interface PickLabel {
  title: string;
  sub: string;
  tone: "chalk" | "red";
}

const EDGE = 22; // gutter for coordinate labels on each side

type Readout = { sector: string; terrain: string; status: "open" | "announced" | "forbidden" };

export function IslandView({
  getState,
  onScene,
  onPick,
  labelFor,
  overlay,
  margin = 24,
  fit,
  keys = false,
  chrome = true,
  captionTop,
  captionBottom,
  boot = false,
  legendModels,
}: {
  getState: () => SceneState | null;
  onScene?: (scene: IslandScene | null) => void;
  onPick?: (p: { kind: "student" | "death"; id: string } | null) => void;
  labelFor?: (p: { kind: "student" | "death"; id: string }) => PickLabel | null;
  overlay?: ReactNode;
  margin?: number;
  /** Frame side = min(width − padX, height − padY). Defaults to the margin. */
  fit?: { padX: number; padY: number };
  /** Global keyboard shortcuts (0 F H ? `): only the live game view. */
  keys?: boolean;
  /** Legend, compass, scale bar, readout and post overlays. */
  chrome?: boolean;
  /** 16 px sheet rows printed just outside the frame (title above, classification below). */
  captionTop?: ReactNode;
  captionBottom?: ReactNode;
  /** Play the boot sequence once this turns true (after the opening memo). */
  boot?: boolean;
  /** Lab matches: the models on this island, shown first in the legend with their mark. */
  legendModels?: LegendModel[];
}) {
  const t = useT();
  const outerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<IslandScene | null>(null);
  const [size, setSize] = useState(0);
  const [hover, setHover] = useState<{ kind: "student" | "death"; id: string; x: number; y: number } | null>(null);
  const [cam, setCam] = useState<Camera>({ z: 1, cx: 0, cy: 0, auto: true, tracking: false });
  const [readout, setReadout] = useState<Readout | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);
  const [legendHover, setLegendHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const hoverRef = useRef<string | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const uiHover = useUi((s) => s.hoverId);
  const uiHoverRef = useRef(uiHover);
  uiHoverRef.current = uiHover;
  const keysOpen = useUi((s) => s.keysOpen);
  const fpsOpen = useUi((s) => s.fpsOpen);
  const quality = useUi((s) => s.quality);
  const [fps, setFps] = useState<{ avg: number; low1: number } | null>(null);

  // Fit square.
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = fit ? Math.min(r.width - fit.padX, r.height - fit.padY) : Math.min(r.width, r.height) - 2 * (margin + EDGE);
      setSize(Math.max(200, Math.floor(s)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [margin, fit?.padX, fit?.padY]); // eslint-disable-line react-hooks/exhaustive-deps

  // Legend collapses after 30 s.
  useEffect(() => {
    const t = setTimeout(() => setLegendOpen(false), 30_000);
    return () => clearTimeout(t);
  }, []);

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
      scene.onCamera = (c) => {
        setCam(c);
        if (keys) useUi.setState({ camAuto: c.auto, camTracking: c.tracking, camZoom: c.z });
      };
      scene.onQuality = (q) => useUi.setState({ quality: q });
      onScene?.(scene);
      const loop = () => {
        const st = getStateRef.current();
        if (st && sceneRef.current) sceneRef.current.setState({ ...st, hoverId: hoverRef.current ?? uiHoverRef.current ?? st.hoverId });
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

  // Hidden FPS meter.
  useEffect(() => {
    if (!fpsOpen) return;
    const t = setInterval(() => {
      const s = sceneRef.current?.frameStats();
      if (s) setFps({ avg: s.avg, low1: s.low1 });
    }, 500);
    return () => clearInterval(t);
  }, [fpsOpen]);

  // Keyboard: 0 reset · F track · H photo mode · ? keys · P fps meter.
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const sc = sceneRef.current;
      const ui = useUi.getState();
      if (e.key === "0") sc?.resetCamera();
      else if (e.key === "f" || e.key === "F") {
        const id = getStateRef.current()?.selectedId ?? null;
        sc?.track(sc.camera.tracking ? null : id);
      } else if (e.key === "h" || e.key === "H") useUi.setState({ photoMode: !ui.photoMode });
      else if (e.key === "?") useUi.setState({ keysOpen: !ui.keysOpen });
      else if (e.key === "p" || e.key === "P") useUi.setState({ fpsOpen: !ui.fpsOpen });
      else if (e.key === "Escape") useUi.setState({ keysOpen: false, photoMode: false });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keys]);

  // Wheel zoom needs a non-passive listener.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const sc = sceneRef.current;
      if (!sc) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      sc.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [size > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const local = (e: { clientX: number; clientY: number }) => {
    const host = hostRef.current;
    if (!host) return null;
    const r = host.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };
  const pickAt = (e: { clientX: number; clientY: number }) => {
    const scene = sceneRef.current;
    const p = local(e);
    if (!scene || !p) return null;
    return { hit: scene.pick(p.px, p.py), ...p };
  };

  const label = hover && labelFor ? labelFor(hover) : null;
  // gutter highlight: the hovered sector's column letter and row number
  const hiCol = readout ? COLS.indexOf(readout.sector[0]) : -1;
  const hiRow = readout ? Number(readout.sector.slice(1)) - 1 : -1;
  const gut = (on: boolean) => (on ? "text-signal font-semibold" : "text-chalk-mute");
  const sectorPx = (size / GAME.GRID) * cam.z;
  const toScreen = (wx: number, wy: number) => ({ x: (wx - cam.cx) * cam.z + size / 2, y: (wy - cam.cy) * cam.z + size / 2 });
  const W = size + EDGE * 2;
  // scale bar: 100 m, or 50 m once a sector is wider than 180 px
  const barM = sectorPx > 180 ? 50 : 100;
  const barPx = (barM / GAME.SECTOR) * sectorPx;

  return (
    <div ref={outerRef} className="relative flex h-full w-full items-center justify-center">
      {size > 0 && (
        <div className="relative select-none" style={{ width: W, height: W }}>
          {/* Edge coordinates follow the camera */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {Array.from({ length: GAME.GRID }, (_, i) => {
              const x = toScreen((i + 0.5) * (size / GAME.GRID), 0).x;
              if (x < -4 || x > size + 4) return null;
              return (
                <span key={`c${i}`}>
                  <span className={`absolute top-0 flex h-[22px] w-6 -translate-x-1/2 items-center justify-center font-mono text-[10px] ${gut(i === hiCol)}`} style={{ left: EDGE + x }}>
                    {COLS[i]}
                  </span>
                  <span className={`absolute bottom-0 flex h-[22px] w-6 -translate-x-1/2 items-center justify-center font-mono text-[10px] ${gut(i === hiCol)}`} style={{ left: EDGE + x }}>
                    {COLS[i]}
                  </span>
                </span>
              );
            })}
            {Array.from({ length: GAME.GRID }, (_, i) => {
              const y = toScreen(0, (i + 0.5) * (size / GAME.GRID)).y;
              if (y < -4 || y > size + 4) return null;
              return (
                <span key={`r${i}`}>
                  <span className={`tnum absolute left-0 flex h-4 w-[22px] -translate-y-1/2 items-center justify-center font-mono text-[10px] ${gut(i === hiRow)}`} style={{ top: EDGE + y }}>
                    {i + 1}
                  </span>
                  <span className={`tnum absolute right-0 flex h-4 w-[22px] -translate-y-1/2 items-center justify-center font-mono text-[10px] ${gut(i === hiRow)}`} style={{ top: EDGE + y }}>
                    {i + 1}
                  </span>
                </span>
              );
            })}
          </div>

          {captionTop && <div className="pointer-events-none absolute inset-x-[15px] -top-[22px] flex h-4 items-center">{captionTop}</div>}
          {captionBottom && <div className="pointer-events-none absolute inset-x-[15px] -bottom-[22px] flex h-4 items-center">{captionBottom}</div>}
          {/* Double-rule frame and crop marks */}
          <div className="pointer-events-none absolute border border-chalk/30" style={{ left: EDGE - 3, top: EDGE - 3, width: size + 6, height: size + 6 }} />
          <div className="pointer-events-none absolute border border-chalk/12" style={{ left: EDGE - 7, top: EDGE - 7, width: size + 14, height: size + 14 }} />
          <CropMarks size={W} />

          <div
            ref={hostRef}
            className="absolute overflow-hidden bg-sea-deep"
            style={{ left: EDGE, top: EDGE, width: size, height: size, cursor: dragging ? "grabbing" : "crosshair", touchAction: "none" }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              drag.current = { x: e.clientX, y: e.clientY, moved: false };
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) {
                const dx = e.clientX - d.x, dy = e.clientY - d.y;
                if (d.moved || Math.hypot(dx, dy) > 4) {
                  d.moved = true;
                  setDragging(true);
                  sceneRef.current?.panBy(dx, dy);
                  d.x = e.clientX;
                  d.y = e.clientY;
                }
                return;
              }
              const p = pickAt(e);
              if (!p) return;
              const id = p.hit?.kind === "student" ? p.hit.id : (p.hit?.id ?? null);
              if (hoverRef.current !== id) useUi.getState().setHover(id);
              hoverRef.current = id;
              setHover(p.hit ? { ...p.hit, x: p.px, y: p.py } : null);
              if (chrome) setReadout(sceneRef.current?.readout(p.px, p.py) ?? null);
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              setDragging(false);
              if (d && !d.moved) onPick?.(pickAt(e)?.hit ?? null);
            }}
            onPointerLeave={() => {
              if (drag.current) return;
              if (hoverRef.current) useUi.getState().setHover(null);
              hoverRef.current = null;
              setHover(null);
              setReadout(null);
            }}
          />

          {chrome && <PostLayer left={EDGE} size={size} grain={quality < 1} />}
          {boot && <BootSequence left={EDGE} size={size} onPing={() => sceneRef.current?.depart()} />}

          {/* Target lock: brackets snap onto whatever is under the crosshair */}
          {hover && !dragging && (
            <div className="pointer-events-none absolute" style={{ left: EDGE + hover.x - 11, top: EDGE + hover.y - 11, width: 22, height: 22 }}>
              <svg width="22" height="22" viewBox="0 0 22 22" className={hover.kind === "death" ? "text-program" : "text-signal"}>
                <path d="M1 7V1h6M15 1h6v6M21 15v6h-6M7 21H1v-6" fill="none" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </div>
          )}

          {label && hover && !dragging && (
            <div
              className="pointer-events-none absolute z-10 whitespace-nowrap border border-chalk/15 bg-room-950/95 px-2 py-1 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.9)]"
              style={{ left: EDGE + hover.x + 16, top: EDGE + hover.y - 30 }}
            >
              <div className={label.tone === "red" ? "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-program" : "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-chalk"}>
                {label.title}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-chalk-mute">{label.sub}</div>
            </div>
          )}

          {chrome && (
            <div className="pointer-events-none absolute" style={{ left: EDGE, top: EDGE, width: size, height: size }}>
              {/* Compass */}
              <div className="absolute right-3 top-3 flex flex-col items-center gap-0.5">
                <svg width="18" height="22" viewBox="0 0 18 22" className="text-signal">
                  <path d="M9 1 L14 17 L9 13.5 L4 17 Z" fill="currentColor" fillOpacity="0.9" stroke="var(--color-ink)" strokeWidth="1" />
                  <path d="M9 1 L9 13.5 L4 17 Z" fill="var(--color-ink)" fillOpacity="0.55" />
                </svg>
                <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-signal [text-shadow:0_0_3px_var(--color-ink),0_0_2px_var(--color-ink)]">N</span>
              </div>
              {/* Scale bar */}
              <div className="absolute bottom-3 right-3 flex flex-col items-end gap-1">
                <div className="flex items-end" style={{ width: barPx }}>
                  <div className="h-[5px] flex-1 border border-signal/80 bg-signal/80" />
                  <div className="h-[5px] flex-1 border border-signal/80 bg-ink/60" />
                </div>
                <div className="flex w-full justify-between font-mono text-[10px] text-signal [text-shadow:0_0_3px_var(--color-ink)]" style={{ width: barPx }}>
                  <span>0</span>
                  <span>{barM} m</span>
                </div>
              </div>
              {/* Cursor readout */}
              {readout && (
                <div className="absolute bottom-3 left-3 flex items-center gap-2 border border-chalk/15 bg-room-950/85 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em]">
                  <span className="text-chalk">{readout.sector}</span>
                  <span className="text-chalk-mute">·</span>
                  <span className="text-chalk-dim">{t(`map.terrain.${readout.terrain}` as TKey)}</span>
                  <span className="text-chalk-mute">·</span>
                  <span className={readout.status === "forbidden" ? "text-program" : readout.status === "announced" ? "text-amber" : "text-chalk-dim"}>
                    {readout.status === "forbidden" ? `■ ${t("map.forbidden")}` : readout.status === "announced" ? `▲ ${t("map.announced")}` : t("map.open")}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Legend (collapses after 30 s; hover to reopen) */}
          {chrome && (
            <div
              className="absolute"
              style={{ left: EDGE + 12, top: EDGE + 108 }}
              onPointerEnter={() => setLegendHover(true)}
              onPointerLeave={() => setLegendHover(false)}
            >
              <Legend open={legendOpen || legendHover} models={legendModels} />
            </div>
          )}

          {/* Overlays positioned over the map square */}
          <div className="pointer-events-none absolute" style={{ left: EDGE, top: EDGE, width: size, height: size }}>
            {overlay}
            {keys && !cam.auto && (
              <button
                type="button"
                className="pointer-events-auto absolute left-1/2 top-3 -translate-x-1/2 border border-chalk/25 bg-room-950/90 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-dim hover:text-chalk"
                onClick={() => sceneRef.current?.resetCamera()}
              >
                {cam.tracking ? t("map.tracking") : t("map.manualCamera")}
              </button>
            )}
            {keys && cam.auto && cam.z > 1.02 && (
              <div className="absolute left-1/2 top-3 -translate-x-1/2 border border-chalk/15 bg-room-950/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-chalk-mute">{t("map.autoCamera")}</div>
            )}
            {keysOpen && keys && <KeysOverlay />}
            {fpsOpen && fps && (
              <div className="tnum absolute right-3 top-12 border border-chalk/15 bg-room-950/90 px-2 py-1 font-mono text-[10px] text-chalk-dim">
                {fps.avg.toFixed(0)} fps · 1% low {fps.low1.toFixed(0)} · quality {["full", "no grain", "fog ½", "short trails"][quality]}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** ~2.4 s boot when the chart first comes up: link, scan wipe, status lines. Skipped for reduced motion. */
function BootSequence({ left, size, onPing }: { left: number; size: number; onPing?: () => void }) {
  const t = useT();
  const [done, setDone] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setDone(true), reduce ? 0 : 2400);
    // 1.8–2.4 s: the school pings twice
    const p1 = setTimeout(() => onPing?.(), reduce ? 0 : 1800);
    const p2 = setTimeout(() => onPing?.(), reduce ? 0 : 2150);
    return () => [t, p1, p2].forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (done) return null;
  const lines = [t("map.boot1"), t("map.boot2"), t("map.boot3")];
  return (
    <div className="pointer-events-none absolute z-30 overflow-hidden" style={{ left, top: left, width: size, height: size }}>
      <div className="boot-cover absolute inset-0 bg-room-950" />
      <div className="boot-scan absolute inset-x-0 h-px bg-signal/70 shadow-[0_0_12px_2px_var(--color-signal)]" />
      <div className="boot-text absolute left-6 top-6 flex flex-col gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-chalk-dim">
        {lines.map((l, i) => (
          <span key={l} className="boot-line" style={{ animationDelay: `${0.05 + i * 0.18}s` }}>
            <span className="text-chalk-mute">{String(i + 1).padStart(2, "0")}</span> {l}
          </span>
        ))}
      </div>
    </div>
  );
}

function CropMarks({ size }: { size: number }) {
  const L = 10, o = 2;
  const p = `M${o} ${o + L}V${o}H${o + L} M${size - o - L} ${o}H${size - o}V${o + L} M${size - o} ${size - o - L}V${size - o}H${size - o - L} M${o + L} ${size - o}H${o}V${size - o - L}`;
  return (
    <svg className="pointer-events-none absolute inset-0 text-chalk-dim" width={size} height={size}>
      <path d={p} fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

/** Scanlines with a slow rolling band, 12 fps grain, vignette. Never on the DOM panels. */
function PostLayer({ left, size, grain }: { left: number; size: number; grain: boolean }) {
  return (
    <div className="pointer-events-none absolute overflow-hidden" style={{ left, top: left, width: size, height: size }}>
      <div className="map-scanlines absolute inset-0" />
      <div className="map-band absolute inset-x-0 h-[22%]" />
      {grain && <div className="map-grain absolute -inset-[60px]" />}
      <div className="map-vignette absolute inset-0" />
    </div>
  );
}

export interface LegendModel {
  slot: ModelSlot;
  /** Model name (proper noun, never translated). */
  label: string;
}

export function Legend({ open, models }: { open: boolean; models?: LegendModel[] }) {
  const t = useT();
  return (
    <div className="border border-chalk/15 bg-room-950/85 font-mono text-[10px] uppercase tracking-[0.12em] text-chalk-dim">
      <div className="flex items-center justify-between gap-3 px-2 py-1 text-chalk-mute">
        <span>{t("map.legend")}</span>
        <span>{open ? "−" : "+"}</span>
      </div>
      {open && (
        <div className="grid grid-cols-[14px_1fr] items-center gap-x-2 gap-y-1 border-t border-chalk/10 px-2 pb-2 pt-1.5 tracking-[0.08em]">
          {models?.map((m) => {
            const st = MODEL_SLOTS[m.slot - 1];
            return (
              <Fragment key={m.slot}>
                <LegendSwatch>
                  <path d={shapePath(st.shape, 8, 8, 4.2)} style={{ fill: `var(${st.cssVar})` }} />
                </LegendSwatch>
                <span style={{ color: `var(${st.cssVar})` }}>{m.label}</span>
              </Fragment>
            );
          })}
          <LegendSwatch>
            <circle cx="8" cy="8" r="4.2" fill="var(--color-ink)" />
            <circle cx="8" cy="8" r="3" fill="var(--color-signal)" />
          </LegendSwatch>
          <span>{t("map.legendStudent")}</span>
          <LegendSwatch>
            <circle cx="8" cy="8" r="4.2" fill="var(--color-ink)" />
            <circle cx="8" cy="8" r="3" fill="var(--color-signal)" />
            <circle cx="8" cy="8" r="1.5" fill="var(--color-red)" />
          </LegendSwatch>
          <span>{t("map.legendWounded")}</span>
          <LegendSwatch>
            <circle cx="8" cy="8" r="3" fill="var(--color-chalk-dim)" />
            <circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--color-signal)" strokeOpacity="0.5" strokeWidth="0.9" />
          </LegendSwatch>
          <span>{t("map.legendHiding")}</span>
          <LegendSwatch>
            <circle cx="8" cy="8" r="3" fill="var(--color-signal)" />
            <circle cx="8" cy="8" r="6.4" fill="none" stroke="var(--color-amber)" strokeWidth="1.4" strokeDasharray="2 1.5" />
          </LegendSwatch>
          <span>{t("map.legendBeeping")}</span>
          <LegendSwatch>
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="var(--color-red)" strokeWidth="1.8" />
          </LegendSwatch>
          <span>{t("map.legendKilled")}</span>
          <LegendSwatch>
            <path d="M5 5l6 6M11 5l-6 6" stroke="var(--color-red)" strokeWidth="1.6" />
            <circle cx="8" cy="8" r="6" fill="none" stroke="var(--color-red)" strokeWidth="1" />
          </LegendSwatch>
          <span>{t("map.legendDetonated")}</span>
          <LegendSwatch>
            <path d="M8 4.5l3.5 3.5L8 11.5 4.5 8z" fill="none" stroke="var(--color-signal)" strokeWidth="1.1" />
          </LegendSwatch>
          <span>{t("map.legendWeapon")}</span>
          <LegendSwatch>
            <rect x="2" y="2" width="12" height="12" fill="none" stroke="var(--color-amber)" strokeWidth="1.2" strokeDasharray="3 2" />
            <path d="M2 8l6-6M2 14L14 2M8 14l6-6" stroke="var(--color-amber)" strokeOpacity="0.6" strokeWidth="0.8" />
          </LegendSwatch>
          <span>{t("map.legendAnnounced")}</span>
          <LegendSwatch>
            <rect x="2" y="2" width="12" height="12" fill="var(--color-bg-room)" fillOpacity="0.6" stroke="var(--color-red)" strokeWidth="1.2" />
            <path d="M2 8l6 6M2 2l12 12M8 2l6 6" stroke="var(--color-red)" strokeOpacity="0.6" strokeWidth="0.8" />
          </LegendSwatch>
          <span>{t("map.legendForbidden")}</span>
        </div>
      )}
    </div>
  );
}

function LegendSwatch({ children }: { children: ReactNode }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      {children}
    </svg>
  );
}

function KeysOverlay() {
  const t = useT();
  const rows: [string, string][] = [
    [t("map.keyClick"), t("map.keyClickDo")],
    [t("map.keyScroll"), t("map.keyScrollDo")],
    [t("map.keyDrag"), t("map.keyDragDo")],
    ["0", t("map.keyFitDo")],
    ["F", t("map.keyTrackDo")],
    ["H", t("map.keyPhotoDo")],
    ["Esc", t("map.keyEscDo")],
    ["?", t("map.keyHelpDo")],
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-room-950/60">
      <div className="pointer-events-auto border border-chalk/20 bg-room-950/95 px-5 py-4">
        <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-chalk-mute">{t("map.keys")}</div>
        <div className="grid grid-cols-[64px_1fr] gap-x-4 gap-y-1.5 font-mono text-[11px]">
          {rows.map(([k, v]) => (
            <span key={k} className="contents">
              <span className="text-chalk">{k}</span>
              <span className="text-chalk-dim">{v}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
