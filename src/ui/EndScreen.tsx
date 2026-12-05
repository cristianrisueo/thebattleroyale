"use client";

import { motion } from "motion/react";
import { GAME, formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import { useT } from "@/i18n";
import type { MatchSettings, MatchStats, StudentView } from "@/store/view";
import { IconRerun } from "./icons";
import { Glue } from "./glue";
import { Button, DossierPhoto, Kanji, Label, Stamp, WeaponLine, cx } from "./primitives";

const money = (v: number) => (v < 0.1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`);

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="border-t border-chalk/10 pt-2">
      <Label tone="faint">{label}</Label>
      <div className="tnum mt-1 font-mono text-[18px] font-medium leading-none text-chalk">{value}</div>
      {sub && <div className="mt-1 font-mono text-[10px] leading-snug text-chalk-mute">{typeof sub === "string" ? <Glue>{sub}</Glue> : sub}</div>}
    </div>
  );
}

export function EndScreen({
  winner,
  students,
  stats,
  settings,
  nameOf,
  onRerun,
  onNew,
  onSelect,
  onReview,
}: {
  winner: StudentView | null;
  students: StudentView[];
  stats: MatchStats;
  settings: MatchSettings;
  nameOf: (id: string) => string;
  onRerun: () => void;
  onNew: () => void;
  /** Open a student's dossier (dismisses the overlay to the board). */
  onSelect?: (id: string) => void;
  /** Dismiss the overlay to browse the Program Log and dossiers. */
  onReview?: () => void;
}) {
  const t = useT();
  const fmtInt = t.int;
  const killers = [...students].filter((s) => s.kills > 0).sort((a, b) => b.kills - a.kills || a.number - b.number).slice(0, 5);
  const fallbacks = (["fallback_timeout", "fallback_refusal", "fallback_invalid", "fallback_error"] as const).reduce((n, k) => n + (stats.byOutcome[k] ?? 0), 0);
  const aiDecisions = (stats.byOutcome.ok ?? 0) + fallbacks;
  const fbRate = aiDecisions > 0 ? fallbacks / aiDecisions : 0;
  const spec = settings.model ? MODEL_BY_ID[settings.model] : null;
  const lastAlive = students.filter((s) => s.cause === "collar");
  const prog = t("end.program");

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="absolute inset-0 z-40 flex items-center justify-center"
    >
      {/* "The record": the map stays visible behind a 70% scrim; the paper half is covered so no text collides */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-bg-room/70" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-bg-room" />
      <div className="relative grid w-[min(1240px,94vw)] grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-10">
        {/* Hero */}
        <motion.div initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.1, ease: [0.25, 1, 0.5, 1] }}>
          {winner ? (
            <div className="paper relative flex gap-7 p-7 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95)]">
              <div className="relative">
                <DossierPhoto id={winner.id} width={210} rotate={-2} clip label={`${winner.gender === "boy" ? "B" : "G"}-${String(winner.number).padStart(2, "0")}`} />
                <div className="absolute -bottom-7 left-1/2 -translate-x-1/2">
                  <Stamp animate delay={0.45} size="lg" rotate={-12} sub={<Kanji>生存者</Kanji>}>
                    {t("end.survivor")}
                  </Stamp>
                </div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col pt-1">
                <Label>{t("end.winner", { program: prog })}</Label>
                <div className="mt-3 whitespace-nowrap font-display text-[14px] font-medium uppercase tracking-[0.2em] text-program">{t.classLabel(winner.id)}</div>
                <button type="button" onClick={() => onSelect?.(winner.id)} title={t("common.openFile")} className="text-left font-display text-[44px] font-semibold uppercase leading-[0.95] text-ink underline-offset-4 transition-colors hover:underline">
                  {winner.name}
                </button>
                <div className="mt-6">
                  <Label>{t("end.issuedItem")}</Label>
                  <div className="mt-2">
                    <WeaponLine weaponId={winner.weaponId} />
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-4">
                  <div>
                    <Label>{t("end.kills")}</Label>
                    <div className="tnum font-display text-[40px] font-semibold leading-none text-ink">{winner.kills}</div>
                  </div>
                  <div>
                    <Label>{t("end.condition")}</Label>
                    <div className="tnum font-display text-[40px] font-semibold leading-none text-ink">
                      {Math.round(winner.hp)}
                      <span className="text-[18px] text-ink-faint"> {t("end.hp")}</span>
                    </div>
                  </div>
                </div>
                <p className="mt-auto pt-6 text-[12px] leading-[1.5] text-ink-soft">{t.pitch(winner.id, winner.pitch)}</p>
              </div>
            </div>
          ) : (
            <div className="relative flex min-h-[460px] flex-col justify-between border border-chalk/15 bg-room-900 p-8 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95)]">
              <div>
                <Label tone="faint">{t("end.result", { program: prog })}</Label>
                <h2 className="mt-4 font-display text-[88px] font-semibold uppercase leading-[0.85] tracking-[0.01em] text-chalk">
                  {t("end.noSurvivorsLine1")}
                  <br />
                  {t("end.noSurvivorsLine2")}
                </h2>
                <div className="mt-6">
                  <Stamp animate delay={0.3} size="lg" rotate={-5} tone="red" className="!mix-blend-normal">
                    {t("end.allCollars")}
                  </Stamp>
                </div>
                <p className="mt-9 max-w-[420px] text-[13px] leading-[1.55] text-chalk-dim">
                  {t("end.noSurvivorsDetail", { time: formatClock(GAME.MATCH_MS) })}
                </p>
              </div>
              {lastAlive.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-3">
                  {lastAlive.slice(0, 6).map((s) => (
                    <div key={s.id} className="flex items-center gap-2">
                      <DossierPhoto id={s.id} width={34} deceased />
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-chalk-dim">{s.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </motion.div>

        {/* Right column */}
        <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: 0.2, ease: [0.25, 1, 0.5, 1] }} className="flex min-w-0 flex-col">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-[15px] font-semibold uppercase tracking-[0.18em] text-chalk">{t("end.topKillers")}</span>
            <Label tone="faint">{t("end.confirmedKills")}</Label>
          </div>
          <div className="mt-2 flex flex-col gap-1.5">
            {killers.length === 0 && <div className="font-mono text-[12px] text-chalk-mute">{t("end.noKills")}</div>}
            {killers.map((s, i) => (
              <button
                type="button"
                key={s.id}
                onClick={() => onSelect?.(s.id)}
                title={t("common.openFile")}
                className={cx("flex items-center gap-3 border border-chalk/10 bg-room-850 px-3 py-1.5 text-left transition-colors hover:border-chalk/40", i === 0 && "border-chalk/25")}
              >
                <span className="tnum w-4 font-mono text-[11px] text-chalk-mute">{i + 1}</span>
                <DossierPhoto id={s.id} width={30} deceased={!s.alive} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-[14px] font-medium uppercase tracking-[0.04em] text-chalk">{s.name}</div>
                  <div className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-chalk-mute">
                    {t.classLabel(s.id)} · {t.weapon(s.weaponId)}
                    {!s.alive && <span className="text-program"> · {t("end.deceased", { gender: s.gender })}</span>}
                  </div>
                </div>
                <span className="tnum font-display text-[24px] font-semibold text-chalk">{s.kills}</span>
              </button>
            ))}
          </div>

          <div className="mt-6 flex items-baseline justify-between">
            <span className="font-display text-[15px] font-semibold uppercase tracking-[0.18em] text-chalk">{t("end.matchRecord")}</span>
            <Label tone="faint">
              {t("end.seed", { seed: settings.seed })}
            </Label>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-x-6 gap-y-4">
            <Stat label={t("end.duration")} value={formatClock(stats.durationMs)} />
            <Stat
              label={t("end.decisions")}
              value={fmtInt(stats.decisions)}
              sub={
                settings.aiEnabled && spec
                  ? `${spec.badge} · ${settings.effort ? t(`effort.${settings.effort}`) : ""}${stats.scheduler ? ` · ${t("end.concurrency", { min: stats.scheduler.concurrencyMin, max: stats.scheduler.concurrencyMax })}` : ""} · ${t.n("end.zoneOverrides", stats.overrides)}`
                  : `${t("end.heuristicBots")} · ${t.n("end.zoneOverrides", stats.overrides)}`
              }
            />
            <Stat
              label={t("end.fallbackRate")}
              value={settings.aiEnabled ? `${(fbRate * 100).toFixed(1)}%` : "—"}
              sub={
                settings.aiEnabled
                  ? t("end.fallbackBreakdown", {
                      timeout: stats.byOutcome.fallback_timeout ?? 0,
                      refusal: stats.byOutcome.fallback_refusal ?? 0,
                      invalid: stats.byOutcome.fallback_invalid ?? 0,
                      error: stats.byOutcome.fallback_error ?? 0,
                    })
                  : t("end.noAi")
              }
            />
            <Stat label={t("end.refusals")} value={settings.aiEnabled ? fmtInt(stats.refusals) : "—"} />
            <Stat
              label={t("end.tokens")}
              value={settings.aiEnabled ? fmtInt(stats.tokens.input + stats.tokens.output + stats.tokens.cacheRead) : "—"}
              sub={settings.aiEnabled ? t("end.tokensBreakdown", { input: fmtInt(stats.tokens.input), output: fmtInt(stats.tokens.output), cache: fmtInt(stats.tokens.cacheRead) }) : undefined}
            />
            <Stat
              label={t("end.actualCost")}
              value={settings.aiEnabled ? money(stats.costUsd) : "$0"}
              sub={stats.estimate ? t("end.estimate", { low: money(stats.estimate.low), high: money(stats.estimate.high) }) : t("end.noEstimate")}
            />
          </div>

          <div className="mt-auto flex items-center gap-3 pt-8">
            <Button size="lg" variant="primary-chalk" onClick={onRerun} className="flex-1">
              <IconRerun size={16} />
              {t("end.rerun")}
            </Button>
            <Button size="lg" variant="ghost-chalk" onClick={onNew} className="flex-1">
              {t("end.newMatch")}
            </Button>
          </div>
          <p className="mt-2 font-mono text-[10px] leading-snug text-chalk-mute">
            {t("end.rerunNote")}
            {!settings.aiEnabled && t("end.rerunNoteBots")}
          </p>
          {onReview && (
            <button type="button" onClick={onReview} className="mt-4 self-start border-b border-chalk/30 pb-0.5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-chalk-dim transition-colors hover:border-chalk hover:text-chalk">
              {t("end.review")}
            </button>
          )}
          <span className="sr-only">{nameOf("B01")}</span>
        </motion.div>
      </div>
    </motion.div>
  );
}
