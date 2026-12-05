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

// Session end (Phase 2, LAB-SPEC "How you enter the lab"). It replaced the Phase 1 end screen.

/** One island's outcome on the session end screen. */
export interface EndIsland {
  island: number;
  winner: StudentView | null;
  /** Model that played the winner, or null (bot session, or no winner). */
  model: string | null;
}

/** What happened to the session in the archive. */
export type ArchiveLine = "added" | "uploading" | "retry" | "rejected" | "stopped" | "bots" | "replay";

const ARCHIVE_TONE: Record<ArchiveLine, string> = {
  added: "text-chalk",
  uploading: "text-chalk-dim",
  retry: "text-chalk-dim",
  rejected: "text-chalk-dim",
  stopped: "text-chalk-dim",
  bots: "text-chalk-mute",
  replay: "text-chalk-mute",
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
      {/* The map stays faintly visible on the left; the Program Log half is covered so no text shows through. */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-bg-room/85" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-bg-room" />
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

        <p role="status" className={cx("mt-8 border border-chalk/12 bg-room-900 px-4 py-3 font-mono text-[12px] leading-snug", ARCHIVE_TONE[archive])}>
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
