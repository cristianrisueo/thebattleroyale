"use client";

// The student dossier: the right-hand paper sheet while a student is selected.
// Everything is live (StudentView from the store + the match log), never a
// snapshot taken at selection time.

import { memo } from "react";
import { formatClock } from "@/config/game";
import { MODEL_BY_ID } from "@/config/models";
import type { Effort } from "@/engine/types";
import { useT } from "@/i18n";
import type { ActivityEntry, StudentAIStats } from "@/store/log";
import type { StudentView } from "@/store/view";
import { IconClose } from "./icons";
import { DossierPhoto, HpBar, Label, Stamp, TraitTag, WeaponLine, cx } from "./primitives";
import { AgentLangTag } from "./AgentLangTag";
import { NameLink, Segs, type SegHandlers } from "./Segs";
import { useTypewriter } from "./useTypewriter";

const money = (v: number) => (v < 0.1 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`);

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed rule-ink py-[4px]">
      <Label>{label}</Label>
      <span className="min-w-0 truncate text-right font-mono text-[12px] text-ink">{children}</span>
    </div>
  );
}

const TONE: Record<ActivityEntry["tone"], string> = {
  ink: "text-ink",
  red: "text-program",
  amber: "text-amber-deep",
  faint: "text-ink-faint",
};

const ActivityRow = memo(function ActivityRow({ a, h }: { a: ActivityEntry; h: SegHandlers }) {
  useT(); // re-render on a language switch: rows re-read their localized segs (BRLAB-24)
  return (
    <div className="grid grid-cols-[34px_minmax(0,1fr)_auto] items-baseline gap-x-2 border-b border-dashed border-ink/10 py-[3px]">
      <span className="tnum font-mono text-[10px] text-ink-faint">{formatClock(a.t)}</span>
      <div className="min-w-0">
        <div className={cx("font-mono text-[11px] leading-[1.4]", TONE[a.tone], a.kind === "decision" && "uppercase tracking-[0.06em] text-[10.5px]")}>
          <Segs segs={a.segs} h={h} />
        </div>
        {a.sub && <div className="truncate font-mono text-[11px] leading-[1.4] text-ink-soft" title={a.sub}>“{a.sub}”</div>}
      </div>
      {a.tag ? <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-amber-deep">{a.tag}</span> : <span />}
    </div>
  );
});

export function Dossier({
  s,
  activity,
  ai,
  aiStats,
  h,
  onClose,
}: {
  s: StudentView;
  activity: ActivityEntry[];
  /** AI mode: the match's model and effort; null for heuristic bots. */
  ai: { model: string; effort: Effort } | null;
  aiStats: StudentAIStats | null;
  h: SegHandlers;
  onClose?: () => void;
}) {
  const t = useT();
  const g = { gender: s.gender };
  const thought = useTypewriter(s.thought?.text ?? "");
  const deceased = !s.alive;
  const fileNo = `${s.gender === "boy" ? "B" : "G"}-${String(s.number).padStart(2, "0")}`;
  const spec = ai ? MODEL_BY_ID[ai.model] : null;
  const source = spec ? `${spec.badge} · ${t(`effort.${ai!.effort}`)}` : t("dossier.heuristic");
  const fellBack = !!ai && s.thought?.source === "heuristic";
  const recent = activity.slice(-240).reverse();

  return (
    <article className="paper relative flex h-full w-full flex-col overflow-hidden px-7 pb-4 pt-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]" onClick={(e) => e.stopPropagation()}>
      {/* File header */}
      <div className="flex items-center justify-between border-b rule-ink pb-2">
        <Label>{t("student.file", { no: fileNo })}</Label>
        {onClose && (
          <button onClick={onClose} className="-mr-2 flex h-7 items-center gap-1.5 px-2 text-ink-soft transition-colors hover:text-ink" aria-label={t("dossier.close")}>
            <span className="font-mono text-[10px] uppercase tracking-[0.18em]">{t("dossier.closeEsc")}</span>
            <IconClose size={14} />
          </button>
        )}
      </div>

      {/* Identity */}
      <div className="flex gap-5 pt-4">
        <div className="relative">
          <DossierPhoto id={s.id} width={112} rotate={-1.5} deceased={deceased} clip label={fileNo} />
          {deceased && (
            <div className="absolute -left-3 top-14" key={`stamp-${s.id}`}>
              <Stamp animate rotate={-16} size="md">
                {t("common.deceased", g)}
              </Stamp>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 pt-1">
          <div className="whitespace-nowrap font-display text-[12px] font-medium uppercase tracking-[0.18em] text-program">{t.classLabel(s.id)}</div>
          <h2 className={cx("font-display text-[30px] font-semibold uppercase leading-[1] tracking-[0.01em]", deceased ? "text-ink/60 line-through decoration-program decoration-2" : "text-ink")}>{s.name}</h2>
          <div className="mt-2 flex flex-wrap gap-1">
            {s.tags.map((tag) => (
              <TraitTag key={tag}>{t.tag(tag, s.gender)}</TraitTag>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] leading-[1.45] text-ink-soft">{t.pitch(s.id, s.pitch)}</p>
        </div>
      </div>

      {/* Item + vitals */}
      <div className="mt-3 grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-x-6 border-t rule-ink pt-3">
        <div>
          <Label>{s.loots.length ? t("dossier.itemLooted") : t("dossier.itemIssued")}</Label>
          <div className="mt-2">
            <WeaponLine weaponId={s.weaponId} />
          </div>
          {s.loots.length > 0 && (
            <div className="mt-1.5 font-mono text-[10.5px] leading-[1.45] text-ink-soft">
              {t.weapon(s.issuedWeaponId)}
              {s.loots.map((l, i) => (
                <span key={i}>
                  {" → "}
                  <span className="whitespace-nowrap text-ink">{t.weapon(l.weaponId)}</span>, {t("dossier.takenFrom")} <NameLink id={l.fromId} h={h} />
                </span>
              ))}
            </div>
          )}
          <div className="mt-3 flex items-baseline justify-between">
            <Label>{t("dossier.condition")}</Label>
            <span className="tnum font-mono text-[12px] text-ink">{Math.round(s.hp)} / 100</span>
          </div>
          <div className="mt-1.5">
            <HpBar hp={s.hp} />
          </div>
        </div>
        <div>
          <Row label={t("dossier.status")}>
            {deceased ? (
              <span className="uppercase text-program">
                {t("dossier.deceased", g)}
                {s.cause === "zone" ? ` · ${t("dossier.causeZone")}` : s.cause === "collar" ? ` · ${t("dossier.causeTimeLimit")}` : ""}
              </span>
            ) : (
              <span className="uppercase">
                {t("dossier.alive", g)}
                {s.hiding ? ` · ${t("dossier.inHiding", g)}` : ""}
              </span>
            )}
          </Row>
          <Row label={t("dossier.sector")}>{deceased && s.deathSector ? s.deathSector : s.sector}</Row>
          <Row label={t("dossier.collar")}>
            <span className="uppercase">
              {s.collar === "beeping" ? <span className="blink-amber font-medium text-amber-deep">{t("dossier.collarBeeping")}</span> : s.collar === "detonated" ? <span className="text-program">{t("dossier.collarDetonated")}</span> : t("dossier.collarArmed")}
            </span>
          </Row>
          <Row label={t("dossier.kills")}>{s.kills}</Row>
          <Row label={t("dossier.allies")}>
            {s.allies.length
              ? s.allies.map((id, i) => (
                  <span key={id}>
                    {i > 0 && ", "}
                    <NameLink id={id} h={h} />
                  </span>
                ))
              : "—"}
          </Row>
          {deceased && s.killedBy && (
            <Row label={t("dossier.killedBy", g)}>
              <NameLink id={s.killedBy} h={h} />
              {s.deathMs !== undefined && <span className="text-ink-faint"> · {formatClock(s.deathMs)}</span>}
            </Row>
          )}
          {deceased && s.lootedBy.length > 0 && (
            <Row label={t("dossier.looted")}>
              <span className="text-program">{t.weapon(s.lootedBy[0].weaponId)}</span>
              <span className="text-ink-faint"> · {t("dossier.lootedBy")} </span>
              <NameLink id={s.lootedBy[0].id} h={h} />
              {s.lootedBy.length > 1 && <span className="text-ink-faint"> · +{s.lootedBy.length - 1}</span>}
            </Row>
          )}
        </div>
      </div>

      {/* Thinking */}
      <div className="mt-3 border border-ink/20 bg-ink/[0.035] px-3 py-2">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Label tone="red">{deceased ? t("dossier.finalThought") : s.pending ? t("dossier.thinkingNow") : t("dossier.thinking")}</Label>
            <AgentLangTag />
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">
            {source}
            {fellBack && ` · ${t("dossier.botFallback")}`} · {t.n("dossier.decisionsCount", s.decisions)}
          </span>
        </div>
        <p className="mt-1 min-h-[36px] font-mono text-[12px] leading-[1.5] text-ink">
          {thought || <span className="text-ink-faint">{s.departed ? "…" : t("dossier.waiting")}</span>}
          {!deceased && <span className="ml-0.5 inline-block h-3 w-[6px] translate-y-[2px] bg-ink/70 blink-amber" />}
        </p>
      </div>

      {/* Last said */}
      <div className="mt-2.5 flex items-baseline gap-3">
        <span className="flex shrink-0 items-center gap-2">
          <Label>{t("dossier.lastSaid")}</Label>
          <AgentLangTag />
        </span>
        <div className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink" title={s.lastSaid?.text}>
          {s.lastSaid ? (
            <>
              <span className="text-ink-faint">{t("dossier.to")} </span>
              <NameLink id={s.lastSaid.to} h={h} />
              <span className="text-ink-faint"> · {formatClock(s.lastSaid.atMs)} — </span>“{s.lastSaid.text}”
            </>
          ) : (
            <span className="text-ink-faint">{t("dossier.nothingOnRecord")}</span>
          )}
        </div>
      </div>

      {/* AI stats */}
      {ai && aiStats && (
        <div className="mt-2.5 grid grid-cols-4 gap-x-4 border-y rule-ink py-2">
          <Mini label={t("dossier.decisions")} value={t.int(aiStats.decisions)} sub={aiStats.fallbacks ? t.n("dossier.fallbacks", aiStats.fallbacks) : t("dossier.noFallbacks")} />
          <Mini label={t("dossier.avgLatency")} value={aiStats.latencyN ? `${(aiStats.latencyMs / aiStats.latencyN / 1000).toFixed(1)} s` : "—"} />
          <Mini label={t("dossier.tokens")} value={t.int(aiStats.tokens.input + aiStats.tokens.output + aiStats.tokens.cacheRead)} sub={t("dossier.tokensOut", { n: t.int(aiStats.tokens.output) })} />
          <Mini label={t("dossier.cost")} value={money(aiStats.costUsd)} />
        </div>
      )}

      {/* Activity */}
      <div className="mt-3 flex items-baseline justify-between">
        <span className="font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-ink">{t("dossier.activity")}</span>
        <Label>{t.n("dossier.newestFirst", activity.length)}</Label>
      </div>
      <div className="no-scrollbar mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain border-t-2 border-ink pt-1">
        {recent.length ? recent.map((a) => <ActivityRow key={a.key} a={a} h={h} />) : <p className="py-3 font-mono text-[11px] text-ink-faint">{t("dossier.stillInClassroom")}</p>}
      </div>
    </article>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="tnum mt-0.5 font-mono text-[14px] font-medium leading-none text-ink">{value}</div>
      {sub && <div className="mt-0.5 font-mono text-[10px] text-ink-faint">{sub}</div>}
    </div>
  );
}
