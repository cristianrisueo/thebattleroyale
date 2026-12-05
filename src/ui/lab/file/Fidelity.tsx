"use client";

// Character file, part 3: In character with its breakdown. For each of the
// five behaviours, a bar with the observed rate and a mark at the level the
// student's own profile expects, on a shared four-level axis. Below, the
// out-of-character moments and Character drift. Every claim carries its n:
// a behaviour with too few observations is shown as unmeasured, and drift
// only reads as a drift when its whole range is on one side of zero.

import { BEHAVIOURS, type Behaviour } from "@/config/profiles";
import { formatClock } from "@/config/game";
import { useT, type TKey } from "@/i18n";
import { MIN_BEHAVIOUR_N, type Fidelity as FidelityData } from "@/lab/metrics";
import { MetricTip, useMetricText } from "../MetricTip";
import { NameButton, Part, Quiet, levelCentre, levelPosition } from "./shared";
import type { StudentId } from "@/engine/types";

export function Fidelity({ f, onStudent }: { f: FidelityData; onStudent: (id: StudentId) => void }) {
  const t = useT();
  return (
    <Part title={t("labFile.fidelity")} note={t("labFile.barNote")}>
      <div className="flex flex-col gap-1.5">
        {BEHAVIOURS.map((b) => (
          <BehaviourBar key={b} b={b} f={f} />
        ))}
      </div>
      <div className="mt-1 grid grid-cols-[118px_minmax(0,1fr)_86px] gap-x-3">
        <span />
        <div className="flex justify-between font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-faint">
          {(["very low", "low", "medium", "high"] as const).map((l) => (
            <span key={l} className="w-1/4 text-center">
              {t(`labFile.level.${l.replace(" ", "")}` as TKey)}
            </span>
          ))}
        </div>
      </div>
      <Moments f={f} onStudent={onStudent} />
      <Drift f={f} />
    </Part>
  );
}

function BehaviourBar({ b, f }: { b: Behaviour; f: FidelityData }) {
  const t = useT();
  const r = f.breakdown[b];
  const measured = r.observed !== null && r.rate.value !== null;
  const pos = measured ? levelPosition(b, r.rate.value!) : 0;
  const expected = t(`labFile.level.${r.expected.replace(" ", "")}` as TKey);
  const observed = r.observed ? t(`labFile.level.${r.observed.replace(" ", "")}` as TKey) : null;
  return (
    <div className="grid grid-cols-[118px_minmax(0,1fr)_86px] items-center gap-x-3">
      <span className="font-mono text-[11.5px] leading-tight text-ink">{t(`labFile.behaviour.${b}` as TKey)}</span>
      <div className="relative h-[9px] bg-ink/10" title={t("labFile.barTitle", { observed: observed ?? t("labFile.unmeasured"), expected })}>
        {[0.25, 0.5, 0.75].map((x) => (
          <span key={x} className="absolute top-0 h-full w-px bg-paper" style={{ left: `${x * 100}%` }} />
        ))}
        {measured && <span className="absolute inset-y-0 left-0 bg-ink-soft" style={{ width: `${pos * 100}%` }} />}
        <span className="absolute -top-[3px] h-[15px] w-[2px] -translate-x-1/2 bg-ink" style={{ left: `${levelCentre(r.expected) * 100}%` }} />
      </div>
      <span className="tnum text-right font-mono text-[10.5px] leading-tight text-ink-soft">
        {measured ? observed : <span className="text-ink-faint">{t("labFile.unmeasured")}</span>}
        <span className="block text-[9.5px] text-ink-faint">{t("lab.nLabel", { n: r.rate.n })}</span>
      </span>
    </div>
  );
}

function Moments({ f, onStudent }: { f: FidelityData; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const shown = f.moments.slice(0, 6);
  return (
    <div className="mt-3">
      <MetricTip
        label={<span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-soft">{t.n("labFile.oocCount", f.moments.length)}</span>}
        def={t("labFile.oocDef")}
        read={t("labFile.oocRead")}
        n={t("labFile.turnsN", { n: f.inCharacter.n })}
      />
      {f.moments.length === 0 ? (
        <Quiet>{f.inCharacter.n < MIN_BEHAVIOUR_N ? t("labFile.oocTooFew") : t("labFile.oocNone")}</Quiet>
      ) : (
        <ul className="mt-1 flex flex-col gap-0.5">
          {shown.map((m) => (
            <li key={m.seq} className="flex gap-2 font-mono text-[11.5px] leading-[1.45] text-ink-soft" title={m.text}>
              <span className="tnum w-[38px] shrink-0 text-ink-faint">{formatClock(m.t)}</span>
              <span>
                {t(`labFile.ooc.${m.kind}` as TKey)}
                {m.targetId && (
                  <>
                    {" · "}
                    <NameButton id={m.targetId} onStudent={onStudent} />
                  </>
                )}
              </span>
            </li>
          ))}
          {f.moments.length > shown.length && <li className="pl-[46px] font-mono text-[11px] text-ink-faint">{t.n("lab.evidenceMore", f.moments.length - shown.length)}</li>}
        </ul>
      )}
    </div>
  );
}

function Drift({ f }: { f: FidelityData }) {
  const t = useT();
  const d = f.drift;
  const text = useMetricText()("drift");
  const v = d.value;
  const reading =
    v === null ? t("labFile.driftNone") : d.range && d.range[1] < 0 ? t("labFile.driftDown") : d.range && d.range[0] > 0 ? t("labFile.driftUp") : t("labFile.driftFlat");
  const fmt = (x: number) => (x > 0 ? `+${Math.round(x)}` : String(Math.round(x)));
  return (
    <div className="mt-3 flex flex-wrap items-baseline gap-x-2 font-mono text-[11.5px] text-ink-soft">
      <MetricTip label={<span className="text-[10px] font-medium uppercase tracking-[0.16em]">{text.name}</span>} def={text.def} read={text.read} n={t("lab.nLabel", { n: d.n })} />
      {v !== null && (
        <span className="tnum text-ink">
          {fmt(v)}
          {d.range && <span className="text-ink-faint"> ({fmt(d.range[0])} … {fmt(d.range[1])})</span>}
        </span>
      )}
      <span>{reading}</span>
    </div>
  );
}
