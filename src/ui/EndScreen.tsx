"use client";

import { motion } from "motion/react";
import { GAME, formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import { useT } from "@/i18n";
import type { MatchSettings, MatchStats, StudentView } from "@/store/view";
import { IconRerun } from "./icons";
import { Glue } from "./glue";
import { ModelGlyph } from "./ModelGlyph";
import { Button, DossierPhoto, Kanji, Label, Stamp, WeaponLine, buttonClass, cx } from "./primitives";
import type { ModelSlot } from "@/render/modelShapes";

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

// ───────── Session end (Phase 2, LAB-SPEC "How you enter the lab") ─────────

/** One island's outcome on the session end screen. */
export interface EndIsland {
  island: number;
  winner: StudentView | null;
  /** Model that played the winner, or null (bot session, or no winner). */
  model: string | null;
}

/** What happened to the session in the archive. */
export type ArchiveLine = "added" | "uploading" | "retry" | "rejected" | "stopped" | "bots";

const ARCHIVE_TONE: Record<ArchiveLine, string> = {
  added: "text-chalk",
  uploading: "text-chalk-dim",
  retry: "text-chalk-dim",
  rejected: "text-chalk-dim",
  stopped: "text-chalk-dim",
  bots: "text-chalk-mute",
};

function SurvivorCard({ it, models, onSelect }: { it: EndIsland; models: string[]; onSelect?: (id: string) => void }) {
  const t = useT();
  const w = it.winner;
  const slot = it.model ? models.indexOf(it.model) + 1 : 0;
  if (!w) {
    return (
      <div className="flex min-h-[176px] flex-col justify-between border border-chalk/15 bg-room-900 p-5">
        <Label tone="faint">{t("sessionEnd.island", { n: it.island })}</Label>
        <div>
          <div className="font-display text-[30px] font-semibold uppercase leading-none text-chalk">{t("sessionEnd.noSurvivor")}</div>
          <p className="mt-2 font-mono text-[11px] leading-snug text-chalk-mute">{t("sessionEnd.noSurvivorDetail", { time: formatClock(GAME.MATCH_MS) })}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="paper relative flex min-h-[176px] gap-5 p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.95)]">
      <div className="relative shrink-0">
        <DossierPhoto id={w.id} width={112} rotate={-2} clip label={`${w.gender === "boy" ? "B" : "G"}-${String(w.number).padStart(2, "0")}`} />
        <div className="absolute -bottom-4 left-1/2 -translate-x-1/2">
          <Stamp animate delay={0.45} size="sm" rotate={-10} sub={<Kanji>生存者</Kanji>}>
            {t("end.survivor")}
          </Stamp>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <Label>
          {t("sessionEnd.island", { n: it.island })} · {t.classLabel(w.id)}
        </Label>
        <button type="button" onClick={() => onSelect?.(w.id)} title={t("common.openFile")} className="mt-2 text-left font-display text-[28px] font-semibold uppercase leading-[0.95] text-ink underline-offset-4 hover:underline">
          {w.name}
        </button>
        <div className="mt-auto flex flex-col gap-1.5 pt-3">
          {it.model && slot > 0 && <ModelGlyph slot={slot as ModelSlot} label={MODEL_BY_ID[it.model]?.label ?? it.model} tone="ink" />}
          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-soft">
            {t.n("sessionEnd.kills", w.kills)} · {t.weapon(w.weaponId)}
          </span>
        </div>
      </div>
    </div>
  );
}

function EndStat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="border-t border-chalk/15 pt-2">
      <Label tone="faint">{label}</Label>
      <div className="tnum mt-1.5 font-display text-[30px] font-semibold leading-none text-chalk">{value}</div>
      {sub && <div className="mt-1 font-mono text-[10.5px] leading-snug text-chalk-mute">{sub}</div>}
    </div>
  );
}

/**
 * The end of a session (LAB-SPEC, prototype #end): each island's survivor,
 * duration, decisions, data quality, cost against the estimate, one social
 * finding and what happened in the archive, then Open the lab, New session and
 * Explore the archive. After Stop match it says the session was saved as
 * incomplete and shows no survivors or finding.
 */
export function SessionEnd({
  stopped,
  islands,
  models,
  durationMs,
  decisions,
  qualityPct,
  costUsd,
  estimate,
  finding,
  archive,
  onOpenLab,
  onNew,
  onSelect,
  onReview,
  archiveHref = "/archive",
}: {
  stopped: boolean;
  /** One entry per island, in island order. */
  islands: EndIsland[];
  /** The session's models in slot order (empty: bots only). */
  models: string[];
  durationMs: number;
  decisions: number;
  /** Share of turns decided by the model, 0–100, or null when not measured. */
  qualityPct: number | null;
  costUsd: number;
  estimate: { low: number; high: number } | null;
  /** The session's first social finding as a sentence, or null. */
  finding: string | null;
  archive: ArchiveLine;
  onOpenLab: () => void;
  onNew: () => void;
  onSelect?: (id: string) => void;
  /** Dismiss to the board and the Program Log (shown for bot sessions, where the lab has nothing to measure). */
  onReview?: () => void;
  archiveHref?: string;
}) {
  const t = useT();
  const bots = models.length === 0;
  const time = formatClock(durationMs);
  const sub = stopped
    ? t("sessionEnd.stoppedAt", { time })
    : `${t.n("sessionEnd.islands", islands.length)} · ${bots ? t("sessionEnd.bots") : t.n("sessionEnd.models", models.length)} · ${time}`;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto">
      <div className="pointer-events-none absolute inset-0 bg-bg-room/85" />
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1, ease: [0.25, 1, 0.5, 1] }}
        className="relative flex w-[min(980px,92vw)] flex-col py-10"
      >
        <Label tone="faint">{t("end.result", { program: t("end.program") })}</Label>
        <h1 className="mt-3 font-display text-[64px] font-semibold uppercase leading-[0.9] text-chalk">{t(stopped ? "sessionEnd.stopped" : "sessionEnd.done")}</h1>
        <p className="mt-3 font-mono text-[13px] text-chalk-dim">{sub}</p>

        {!stopped && (
          <div className={cx("mt-8 grid gap-6", islands.length > 1 ? "grid-cols-2" : "max-w-[480px] grid-cols-1")}>
            {islands.map((it) => (
              <SurvivorCard key={it.island} it={it} models={models} onSelect={onSelect} />
            ))}
          </div>
        )}

        <div className="mt-9 grid grid-cols-4 gap-6">
          <EndStat label={t("sessionEnd.duration")} value={time} />
          <EndStat label={t("sessionEnd.decisions")} value={t.int(decisions)} />
          <EndStat label={t("sessionEnd.quality")} value={qualityPct === null ? "—" : `${Math.round(qualityPct)}%`} />
          <EndStat
            label={t("sessionEnd.cost")}
            value={bots ? "$0" : money(costUsd)}
            sub={bots ? undefined : estimate ? t("sessionEnd.estimate", { low: money(estimate.low), high: money(estimate.high) }) : t("sessionEnd.noEstimate")}
          />
        </div>

        {!stopped && finding && (
          <div className="mt-8 border-l-[3px] border-paper py-1 pl-4">
            <Label tone="faint">{t("sessionEnd.finding")}</Label>
            <p className="mt-1.5 max-w-[760px] text-[15px] leading-[1.5] text-chalk">{finding}</p>
          </div>
        )}

        <p role="status" className={cx("mt-8 border border-chalk/12 bg-room-900/80 px-4 py-3 font-mono text-[12px] leading-snug", ARCHIVE_TONE[archive])}>
          {t(`sessionEnd.archive.${archive}`)}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {bots && onReview ? (
            <Button size="lg" variant="primary-chalk" onClick={onReview}>
              {t("sessionEnd.review")}
            </Button>
          ) : (
            <Button size="lg" variant="primary-chalk" onClick={onOpenLab}>
              {t("sessionEnd.openLab")}
            </Button>
          )}
          <Button size="lg" variant="ghost-chalk" onClick={onNew}>
            {t("sessionEnd.newSession")}
          </Button>
          <a href={archiveHref} className={buttonClass("ghost-chalk", "lg")}>
            {t("sessionEnd.explore")}
          </a>
        </div>
      </motion.div>
    </motion.div>
  );
}
