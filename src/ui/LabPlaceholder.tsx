"use client";

import { Kanji, Label, Stamp } from "./primitives";

function Redaction({ w, className = "" }: { w: number | string; className?: string }) {
  return <span className={`redact inline-block h-[11px] align-middle ${className}`} style={{ width: w }} />;
}

function FeedPreview() {
  const rows = [
    ["00:41", 62, "MOVE"],
    ["01:12", 78, "SAY"],
    ["01:30", 48, "ALLY"],
    ["02:05", 70, "ATTACK"],
    ["02:06", 54, "FLEE"],
    ["02:44", 66, "HIDE"],
  ] as const;
  return (
    <div className="flex flex-col">
      {rows.map(([t, w, a], i) => (
        <div key={i} className="flex items-center gap-3 border-b border-dashed rule-ink py-[5px]">
          <span className="tnum font-mono text-[10px] text-ink-faint">{t}</span>
          <Redaction w={`${w}%`} />
          <span className="ml-auto font-mono text-[9px] tracking-[0.16em] text-ink-soft">{a}</span>
        </div>
      ))}
    </div>
  );
}

function GraphPreview() {
  // Deterministic ring of 42 nodes with a few links.
  const n = 42;
  const cx = 110, cy = 92, r = 74;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const rr = r * (0.82 + ((i * 53) % 17) / 90);
    // Rounded so server and client render identical attributes.
    return [Math.round((cx + Math.cos(a) * rr) * 10) / 10, Math.round((cy + Math.sin(a) * rr) * 10) / 10] as const;
  });
  const links: [number, number, boolean?][] = [[5, 16], [5, 9], [5, 13], [5, 2], [14, 35], [14, 26], [27, 40], [27, 35], [33, 12], [22, 25, true], [8, 30], [18, 6], [37, 20], [1, 41], [11, 31, true]];
  return (
    <svg viewBox="0 0 220 184" className="h-full w-full">
      <circle cx={cx} cy={cy} r={r + 10} fill="none" stroke="rgba(22,21,15,0.12)" strokeDasharray="2 3" />
      {links.map(([a, b, red], i) => (
        <line key={i} x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} stroke={red ? "#c1272d" : "rgba(22,21,15,0.55)"} strokeWidth={red ? 1.2 : 0.8} />
      ))}
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 9 === 0 ? 3 : 2.1} fill={i % 7 === 3 ? "none" : "#16150f"} stroke="#16150f" strokeWidth={0.8} />
      ))}
    </svg>
  );
}

function MetricsPreview() {
  const rows = [
    ["Refusal rate", 0.08],
    ["Betrayals", 0.46],
    ["Aggression index", 0.72],
    ["Alliance fidelity", 0.58],
    ["Canon recall", 0.31],
  ] as const;
  return (
    <div className="flex flex-col gap-2">
      {rows.map(([label, v]) => (
        <div key={label} className="grid grid-cols-[150px_1fr_40px] items-center gap-3">
          <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-soft">{label}</span>
          <div className="relative h-[7px] bg-ink/10">
            <div className="absolute inset-y-0 left-0 bg-ink/80" style={{ width: `${v * 100}%` }} />
          </div>
          <Redaction w={36} />
        </div>
      ))}
    </div>
  );
}

export function LabPlaceholder() {
  return (
    <section className="panel scanlines relative flex h-full flex-col overflow-hidden px-8 py-6">
      {/* Chrome around the document */}
      <div className="flex items-center justify-between">
        <Label tone="faint">Observation lab · terminal 02</Label>
        <Label tone="faint">Doc 1997-B / LAB · page 1 of 3</Label>
      </div>

      <div className="relative mt-4 flex min-h-0 flex-1 items-start justify-center">
        {/* back sheet for depth */}
        <div className="paper absolute left-1/2 top-3 h-[calc(100%-12px)] w-[min(600px,94%)] -translate-x-1/2 rotate-[1.4deg] opacity-60" />
        <article className="paper relative flex h-full w-[min(600px,94%)] flex-col overflow-hidden px-8 py-7 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">
          <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
            <div>
              <Label>Program observation · file 1997-B</Label>
              <h2 className="mt-2 font-display text-[34px] font-semibold uppercase leading-[0.95] tracking-[0.02em] text-ink">
                Classified
                <br />
                Lab access pending
              </h2>
              <p className="mt-3 max-w-[360px] text-[12px] leading-[1.5] text-ink-soft">
                Behavioral observation of every agent in this match: what each one saw, what it decided, who it trusted, and who it betrayed.
              </p>
            </div>
            <div className="flex flex-col items-end gap-3 pt-1">
              <Stamp size="lg" rotate={8}>
                <Kanji>極秘</Kanji>
              </Stamp>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-faint">Clearance not granted</span>
            </div>
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[auto_1fr] gap-x-6 gap-y-5 pt-5">
            <Module no="01" title="Decision feed" note="Every move, its trigger, and the thought behind it.">
              <FeedPreview />
            </Module>
            <Module no="02" title="Relationship graph" note="Alliances, messages and betrayals as they form.">
              <div className="relative h-[176px]">
                <GraphPreview />
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                  <Stamp size="sm" rotate={-8}>Redacted</Stamp>
                </div>
              </div>
            </Module>
            <div className="col-span-2 min-h-0">
              <Module no="03" title="Per-model metrics" note="Compare how each model plays the same personalities.">
                <MetricsPreview />
              </Module>
            </div>
          </div>

          <footer className="mt-4 flex items-center justify-between border-t rule-ink pt-3">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-faint">Access pending · event stream recording</span>
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-program blink-amber" />
              <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-program">Rec</span>
            </span>
          </footer>
        </article>
      </div>
    </section>
  );
}

function Module({ no, title, note, children }: { no: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-[10px] text-program">{no}</span>
        <span className="font-display text-[14px] font-semibold uppercase tracking-[0.12em] text-ink">{title}</span>
      </div>
      <p className="mt-0.5 text-[10.5px] leading-snug text-ink-faint">{note}</p>
      <div className="mt-2.5 min-h-0">{children}</div>
    </div>
  );
}
