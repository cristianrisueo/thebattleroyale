"use client";

// The step between "Replay" and the board (BRLAB-18). It loads the archived
// session, warns when another engine recorded it, then replays every island
// headlessly against its record. Only a session that reproduces event for
// event is shown; one that diverges says where, instead of showing a
// different match.

import { useEffect, useRef, useState } from "react";
import { formatClock } from "@/config/game";
import { ENGINE_VERSION } from "@/engine/version";
import { useT } from "@/i18n";
import { assignModelSlots } from "@/render/modelShapes";
import { ClassWall } from "../landing/ClassWall";
import { ModelGlyph } from "../ModelGlyph";
import { Button, Label, cx } from "../primitives";
import { useDateFormat } from "../lab/Archive";
import { modelLabel } from "../lab/LabPanel";
import { verifyReplay, type Divergence, type ReplaySource } from "./replay";

export type GateState =
  | { step: "loading" }
  | { step: "missing" }
  | { step: "older"; source: ReplaySource }
  | { step: "checking"; source: ReplaySource; share: number }
  | { step: "diverged"; source: ReplaySource; d: Divergence };

export function ReplayGate({
  load,
  onStart,
  onBack,
  backLabel,
  initial,
}: {
  load: () => Promise<ReplaySource | null>;
  onStart: (source: ReplaySource) => void;
  onBack: () => void;
  backLabel: string;
  /** Playground: show a fixed state, never load or check. */
  initial?: GateState;
}) {
  const [state, setState] = useState<GateState>(initial ?? { step: "loading" });
  const alive = useRef(true);

  const check = async (source: ReplaySource) => {
    setState({ step: "checking", source, share: 0 });
    const d = await verifyReplay(source.session, (share) => alive.current && setState({ step: "checking", source, share }));
    if (!alive.current) return;
    if (d) setState({ step: "diverged", source, d });
    else onStart(source);
  };

  useEffect(() => {
    alive.current = true;
    if (initial) return;
    load()
      .then((source) => {
        if (!alive.current) return;
        if (!source) return setState({ step: "missing" });
        if (source.engineVersion !== null && source.engineVersion !== ENGINE_VERSION) setState({ step: "older", source });
        else void check(source);
      })
      .catch(() => alive.current && setState({ step: "missing" }));
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="absolute inset-0">
      <ClassWall tone="deep" className="absolute inset-0" />
      <div className="relative flex h-full items-center justify-center p-8">
        <GateCard state={state} onBack={onBack} backLabel={backLabel} onReplay={(s) => void check(s)} />
      </div>
    </div>
  );
}

export function GateCard({ state, onBack, backLabel, onReplay }: { state: GateState; onBack: () => void; backLabel: string; onReplay: (s: ReplaySource) => void }) {
  const t = useT();
  const source = "source" in state ? state.source : null;
  return (
    <article className="paper w-[min(560px,100%)] px-8 pb-7 pt-6 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]" aria-live="polite">
      <Label>{t("replay.title")}</Label>
      {source ? <SessionHead source={source} /> : <h1 className="mt-2 font-display text-[26px] font-semibold uppercase leading-none tracking-[0.02em] text-ink">{t("replay.loadingTitle")}</h1>}

      <div className="mt-5 font-mono text-[12.5px] leading-[1.6] text-ink">
        {state.step === "loading" && <p className="text-ink-soft">{t("replay.loading")}</p>}
        {state.step === "missing" && <p>{t("replay.missing")}</p>}
        {state.step === "older" && (
          <p className="border-l-[3px] border-amber-deep pl-3 text-amber-deep">{t("replay.older", { v: state.source.engineVersion ?? "?", now: ENGINE_VERSION })}</p>
        )}
        {state.step === "checking" && (
          <>
            <p className="text-ink-soft">{t("replay.checking")}</p>
            <div className="mt-2 h-1.5 w-full bg-ink/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.share * 100)} aria-label={t("replay.checking")}>
              <div className="h-full bg-ink transition-[width] duration-150" style={{ width: `${Math.round(state.share * 100)}%` }} />
            </div>
          </>
        )}
        {state.step === "diverged" && (
          <div className="border-l-[3px] border-amber-deep pl-3">
            <p className="text-amber-deep">{t("replay.diverged")}</p>
            <p className="mt-1 text-ink-soft">
              {t("replay.divergedAt", { island: state.d.island, time: state.d.t === null ? "—" : formatClock(state.d.t), index: state.d.index })}
            </p>
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {state.step === "older" && (
          <Button size="sm" onClick={() => onReplay(state.source)}>
            {t("replay.anyway")}
          </Button>
        )}
        <Button size="sm" variant={state.step === "older" ? "secondary" : state.step === "checking" || state.step === "loading" ? "secondary" : "primary"} onClick={onBack}>
          {backLabel}
        </Button>
      </div>
    </article>
  );
}

function SessionHead({ source }: { source: ReplaySource }) {
  const t = useT();
  const s = source.session;
  const slots = assignModelSlots(s.config.models);
  const stated = source.origin === "archive" && source.replayVerified === false;
  const date = useDateFormat();
  return (
    <>
      <h1 className="mt-2 font-display text-[26px] font-semibold uppercase leading-none tracking-[0.02em] text-ink">{t("replay.session", { seed: s.seed })}</h1>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-ink-soft">
        {s.config.models.map((id) => (
          <ModelGlyph key={id} slot={slots.get(id)!} label={modelLabel(id)} tone="ink" size={11} />
        ))}
      </p>
      <p className="tnum mt-1 font-mono text-[11px] text-ink-soft">
        {t.n("replay.islands", s.islands.length)}
        {s.createdAt && ` · ${date.format(new Date(s.createdAt))}`}
      </p>
      {stated && <p className={cx("mt-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-faint")}>{t("archive.stated")}</p>}
    </>
  );
}
