"use client";

import { useEffect, useRef, useState } from "react";
import { audio, fx } from "@/audio/engine";
import { landingMotif } from "@/audio/motif";
import { arcCues, renderArc, renderLandingMotif, toWav, type AudioReport } from "@/audio/offline";
import { MUSIC_STATES, type MusicState } from "@/audio/score";
import type { Mixer } from "@/audio/core";
import { Label, cx } from "@/ui/primitives";

const SFX: { label: string; evokes: string; run: (m: Mixer) => void }[] = [
  { label: "PA chime", evokes: "school loudspeaker, a worn bell", run: (m) => (fx.paStatic(m, { dur: 1 }), fx.paChime(m, { at: m.now() + 0.12 })) },
  { label: "PA chime (after)", evokes: "the announcement closing", run: (m) => fx.paChime(m, { reverse: true }) },
  { label: "Static", evokes: "a cheap amplifier switching on", run: (m) => fx.paStatic(m, { dur: 1.4 }) },
  { label: "Typewriter", evokes: "the PA text being typed", run: (m) => [0, 0.044, 0.088, 0.13, 0.2, 0.25, 0.29].forEach((d) => fx.typeTick(m, { at: m.now() + d })) },
  { label: "Pistol", evokes: "a shot across the island", run: (m) => fx.pistol(m, { pan: -0.6, dist: 0.55 }) },
  { label: "SMG burst", evokes: "a gang member firing blind", run: (m) => fx.smgBurst(m, { pan: 0.6, dist: 0.55 }) },
  { label: "Shotgun", evokes: "something final, close", run: (m) => fx.shotgun(m, { pan: 0, dist: 0.45 }) },
  { label: "Crossbow", evokes: "a silent hunter", run: (m) => fx.crossbow(m, { pan: 0.3, dist: 0.45 }) },
  { label: "Melee", evokes: "a blade in the trees", run: (m) => (fx.meleeSwish(m, { dist: 0.4 }), fx.meleeImpact(m, { dist: 0.4, at: m.now() + 0.12 })) },
  { label: "Thrown", evokes: "a knife through the air", run: (m) => fx.thrownWhoosh(m, { pan: -0.3, dist: 0.45 }) },
  { label: "Death sting", evokes: "a name crossed out", run: (m) => fx.deathSting(m) },
  { label: "Collar detonation", evokes: "a muffled thud, then ringing ears", run: (m) => fx.collarDetonation(m, { pan: 0.2 }) },
  { label: "Collar beep", evokes: "the selected student is in a forbidden zone", run: (m) => [0, 0.64, 1.28].forEach((d) => fx.collarBeep(m, { at: m.now() + d })) },
  { label: "Zone alert", evokes: "the map shrinking", run: (m) => fx.zoneAlert(m) },
  { label: "Zone activation", evokes: "a door closing", run: (m) => fx.zoneActivate(m) },
  { label: "Betrayal", evokes: "a friend turning", run: (m) => fx.betrayalSting(m) },
  { label: "Paper slide", evokes: "a file pulled from the cabinet", run: (m) => fx.paperSlide(m) },
  { label: "Stamp", evokes: "DECEASED, rubber on paper", run: (m) => fx.stampThump(m) },
  { label: "Filter click", evokes: "a switch on the console", run: (m) => fx.uiClick(m) },
  { label: "Opening motif", evokes: "a music box in an empty classroom", run: (m) => fx.openingMotif(m) },
  { label: "Landing motif", evokes: "the front door, once, on the first click or key", run: (m) => landingMotif(m) },
];

function Btn({ children, onClick, active = false }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "h-7 border px-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] transition-colors",
        active ? "border-amber text-amber" : "border-chalk/20 text-chalk-dim hover:border-chalk/40 hover:text-chalk",
      )}
    >
      {children}
    </button>
  );
}

const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "−∞");

export function SoundSection() {
  const [state, setState] = useState<MusicState | null>(null);
  const [intensity, setIntensity] = useState(0.3);
  const [night, setNight] = useState(false);
  const [arc, setArc] = useState<string | null>(null);
  const [report, setReport] = useState<AudioReport | null>(null);
  const [wavUrl, setWavUrl] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Exposed for scripts/audio-check.ts (offline measurement in a real browser).
  useEffect(() => {
    (window as unknown as { __brAudio?: unknown }).__brAudio = { renderArc, renderLandingMotif, toWav };
    return () => timers.current.forEach(clearTimeout);
  }, []);

  const ensure = (seed = "PLAYGROUND") => {
    audio.unlock();
    if (!audio.score) audio.newMatch(seed);
    return audio.mixer!;
  };

  const playArc = (ending: "winner" | "none") => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    audio.unlock();
    audio.newMatch(`ARC-${Date.now()}`);
    const m = audio.mixer!;
    for (const c of arcCues(ending)) {
      timers.current.push(
        setTimeout(() => {
          if (audio.score && audio.amb) c.run(m, audio.score, audio.amb);
          setArc(`${Math.round(c.t)}s · ${c.label}`);
          if (c.label.startsWith("final") || c.label === "early" || c.label === "mid" || c.label === "late" || c.label.startsWith("winner") || c.label.startsWith("no surv")) setState(audio.score?.state ?? null);
        }, c.t * 1000),
      );
    }
    timers.current.push(setTimeout(() => setArc(null), 62_000));
  };

  return (
    <div className="flex flex-col gap-7">
      <div>
        <Label tone="faint">SFX · one button each · combat is distant, panned by the attacker&apos;s x</Label>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {SFX.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => s.run(ensure())}
              className="flex flex-col items-start gap-0.5 border border-chalk/15 px-3 py-2 text-left transition-colors hover:border-chalk/40"
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-chalk">{s.label}</span>
              <span className="text-[10.5px] leading-tight text-chalk-mute">{s.evokes}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1fr] gap-8">
        <div>
          <Label tone="faint">Music state · crossfades</Label>
          <div className="mt-3 flex flex-wrap gap-2">
            {MUSIC_STATES.map((st) => (
              <Btn
                key={st}
                active={state === st}
                onClick={() => {
                  ensure();
                  if (st === "winner" || st === "none" || audio.score?.state === "winner" || audio.score?.state === "none") audio.newMatch(`PG-${st}-${Date.now()}`);
                  audio.music(st);
                  setState(st);
                }}
              >
                {st}
              </Btn>
            ))}
            <Btn
              onClick={() => {
                audio.music("silent");
                setState("silent");
              }}
            >
              silence
            </Btn>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <span className="w-40 font-mono text-[10.5px] uppercase tracking-[0.12em] text-chalk-dim">Intensity {intensity.toFixed(2)}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={intensity * 100}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                setIntensity(v);
                if (audio.score) audio.score.intensity = v;
              }}
              className="sound-slider w-48"
              style={{ ["--v" as string]: `${intensity * 100}%` }}
            />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Btn
              onClick={() => {
                ensure();
                if (audio.score) audio.score.shepard = audio.score.shepard > 0 ? 0 : 1;
              }}
            >
              Shepard (zone countdown)
            </Btn>
            <Btn
              onClick={() => {
                ensure();
                if (audio.score) audio.score.secondsLeft = 8;
                audio.music("final");
                setState("final");
              }}
            >
              Last 10 s ticking
            </Btn>
          </div>
        </div>
        <div>
          <Label tone="faint">Ambience · wind, surf, cicadas, loudspeaker hiss</Label>
          <div className="mt-3 flex gap-2">
            <Btn
              active={!night}
              onClick={() => {
                ensure();
                setNight(false);
                if (audio.amb) audio.amb.dayFrac = 0.76;
              }}
            >
              Dusk (dense cicadas)
            </Btn>
            <Btn
              active={night}
              onClick={() => {
                ensure();
                setNight(true);
                if (audio.amb) audio.amb.dayFrac = 0.98;
              }}
            >
              Night (thin)
            </Btn>
            <Btn onClick={() => (ensure(), audio.duck(true, 4))}>Duck 4 s (PA)</Btn>
          </div>
          <Label tone="faint" className="mt-6 block">
            Simulate match · 60 s arc through every state
          </Label>
          <div className="mt-3 flex items-center gap-2">
            <Btn onClick={() => playArc("winner")}>Play arc → winner</Btn>
            <Btn onClick={() => playArc("none")}>Play arc → no survivors</Btn>
            <Btn
              onClick={() => {
                timers.current.forEach(clearTimeout);
                setArc(null);
                audio.music("silent");
              }}
            >
              Stop
            </Btn>
          </div>
          <div className="mt-2 h-4 font-mono text-[10.5px] text-amber">{arc}</div>
          <div className="mt-3 flex items-center gap-2">
            <Btn
              onClick={async () => {
                setReport(null);
                const { report: r, buffer } = await renderArc(60, "winner");
                setReport(r);
                if (wavUrl) URL.revokeObjectURL(wavUrl);
                setWavUrl(URL.createObjectURL(new Blob([toWav(buffer) as BlobPart], { type: "audio/wav" })));
              }}
            >
              Render offline + measure
            </Btn>
            {wavUrl && (
              <a href={wavUrl} download="arc.wav" className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-chalk-dim underline">
                arc.wav
              </a>
            )}
          </div>
          {report && (
            <div className="mt-3 grid grid-cols-3 gap-x-6 gap-y-1 font-mono text-[11px] text-chalk-dim">
              <span>peak {fmt(report.peakDb)} dBFS</span>
              <span>RMS {fmt(report.rmsDb)} dBFS</span>
              <span>max 400 ms RMS {fmt(report.maxShortRmsDb)}</span>
              <span>DC {report.dcOffset.map((d) => d.toExponential(1)).join(" / ")}</span>
              <span>NaN {report.nans}</span>
              <span className={report.tailDecays ? "text-chalk" : "text-program"}>tail {fmt(report.tailRmsDb)} dB {report.tailDecays ? "· decays" : "· FEEDBACK"}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
