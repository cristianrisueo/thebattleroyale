"use client";

// The character file (LAB-SPEC, The character file): one student's complete
// analysis in this match, over the lab tabs, from the general to the specific.
// 1 header · 2 verdict · 3 fidelity · 4 bonds · 5 personal network · 6 social
// timeline · 7 key moments · 8 under threat · 9 same character, another model
// · 10 the student's data quality. With two islands, parts 2–8 and 10 run in
// two columns, one per island: that side-by-side is part 9. With one island,
// part 9 lists this device's versions of the character played by other models.

import { formatClock } from "@/config/game";
import { PROFILES } from "@/config/profiles";
import { ROSTER_BY_ID, displayName } from "@/config/roster";
import type { StudentId } from "@/engine/types";
import { useLang, useT, type TKey } from "@/i18n";
import { QUALITY_WARNING, studentOf, type StudentMetrics } from "@/lab/metrics";
import type { LabMatch } from "@/lab/selectors";
import { verdictOf, verdictText } from "@/lab/verdict";
import { ModelGlyph } from "../ModelGlyph";
import { DossierPhoto, Label, TraitTag, cx } from "../primitives";
import type { LabContext, LabData } from "./LabPanel";
import { CharacterVersions } from "./Archive";
import { MetricTip, useMetricText } from "./MetricTip";
import { Fidelity } from "./file/Fidelity";
import { KeyMoments } from "./file/Moments";
import { Network } from "./file/Network";
import { NameButton, Part, Quiet, statusOf, type StudentStatus } from "./file/shared";
import { Timeline } from "./file/Timeline";

export function CharacterFile({ id, data, ctx, backLabel, onClose }: { id: StudentId; data: LabData; ctx: LabContext; backLabel: string; onClose: () => void }) {
  const t = useT();
  const r = ROSTER_BY_ID[id];
  const m = data.metrics;
  const versions = m
    ? m.islands.map((i) => ({ island: i.island, s: studentOf(m, id, i.island), lab: data.labs[i.island - 1] })).filter((v): v is { island: number; s: StudentMetrics; lab: LabMatch } => !!v.s && !!v.lab)
    : [];
  const two = versions.length > 1;
  const allDead = versions.length > 0 && versions.every((v) => !statusOf(v.lab, id).alive);

  return (
    <div className="flex flex-col gap-4 pb-2">
      <div>
        <button type="button" onClick={onClose} className="h-7 border border-ink/50 px-2.5 font-display text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink hover:border-ink hover:bg-ink/5">
          {t("labFile.back", { tab: backLabel })}
        </button>
      </div>

      {/* 1 · Header */}
      <header className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-5">
        <DossierPhoto id={id} width={96} rotate={-1} deceased={allDead} label={t.classLabel(id)} />
        <div className="min-w-0">
          <Label>{t.classLabel(id)}</Label>
          <h2 className="mt-1 font-display text-[30px] font-semibold uppercase leading-[0.95] tracking-[0.02em] text-ink">{displayName(id)}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">{r?.tags.map((tag) => <TraitTag key={tag}>{t.tag(tag, r.gender)}</TraitTag>)}</div>
          <div className="mt-3 flex flex-col gap-1">
            {versions.map((v) => (
              <VersionLine key={v.island} two={two} island={v.island} s={v.s} st={statusOf(v.lab, id)} ctx={ctx} />
            ))}
          </div>
        </div>
      </header>

      {versions.length === 0 ? (
        <Quiet>{t("labFile.noData")}</Quiet>
      ) : (
        // One grid row per part, so both islands' versions of a part line up.
        <div className={cx("grid gap-x-6 gap-y-4", two ? "grid-cols-2" : "grid-cols-1")}>
          {partsRows(versions.map((v) => <Version key={v.island} two={two} island={v.island} s={v.s} lab={v.lab} ctx={ctx} />))}
        </div>
      )}

      {/* 9 · With one island: this character played by another model in this device's other sessions */}
      {versions.length === 1 && (
        <Part title={t("labFile.another")}>
          <CharacterVersions id={id} exclude={{ model: versions[0].s.model }} onStudent={ctx.onStudent} />
        </Part>
      )}
    </div>
  );
}

/** Model and status of one version, under the name. */
function VersionLine({ two, island, s, st, ctx }: { two: boolean; island: number; s: StudentMetrics; st: StudentStatus; ctx: LabContext }) {
  const t = useT();
  return (
    <p className="flex flex-wrap items-center gap-x-2 font-mono text-[11.5px] text-ink-soft">
      {two && <span className="text-[10px] uppercase tracking-[0.14em] text-ink-faint">{t("lab.scope.island", { n: island })}</span>}
      {s.model ? <ModelGlyph slot={ctx.slots.get(s.model)!} label={ctx.labelOf(s.model)} tone="ink" size={12} /> : <span>{t("labChars.bot")}</span>}
      <span>·</span>
      <StatusLine st={st} onStudent={ctx.onStudent} />
    </p>
  );
}

function StatusLine({ st, onStudent }: { st: StudentStatus; onStudent: (id: StudentId) => void }) {
  const t = useT();
  if (st.alive) return <span>{t("labChars.status.alive")}</span>;
  const time = formatClock(st.t ?? 0);
  return (
    <span className="text-program">
      {st.killerId ? (
        <>
          {t("labFile.killedBy", { time })} <NameButton id={st.killerId} onStudent={onStudent} className="text-program decoration-program/40" />
        </>
      ) : st.cause === "zone" ? (
        t("labFile.diedZone", { time })
      ) : (
        t("labFile.diedCollar", { time })
      )}
    </span>
  );
}

/** Interleave each version's parts (children of its fragment) into grid rows. */
function partsRows(versions: React.ReactElement<{ two: boolean; island: number; s: StudentMetrics; lab: LabMatch; ctx: LabContext }>[]) {
  const cols = versions.map((v) => versionParts(v.props));
  const rows = Math.max(...cols.map((c) => c.length));
  const out: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++)
    cols.forEach((c, k) =>
      out.push(
        <div key={`${r}-${k}`} className="min-w-0">
          {c[r]}
        </div>,
      ),
    );
  return out;
}

/** One island's version: parts 2–8 and 10, in order. */
function Version(props: { two: boolean; island: number; s: StudentMetrics; lab: LabMatch; ctx: LabContext }) {
  return <>{versionParts(props)}</>;
}

function versionParts({ two, island, s, lab, ctx }: { two: boolean; island: number; s: StudentMetrics; lab: LabMatch; ctx: LabContext }): React.ReactNode[] {
  return [
    two ? <IslandHead key="head" island={island} s={s} ctx={ctx} /> : null,
    <VerdictPart key="verdict" s={s} />,
    <Fidelity key="fidelity" f={s.fidelity} onStudent={ctx.onStudent} />,
    <Bonds key="bonds" s={s} onStudent={ctx.onStudent} />,
    <NetworkPart key="network" s={s} lab={lab} ctx={ctx} />,
    <Timeline key="timeline" lab={lab} id={s.id} />,
    <KeyMoments key="moments" lab={lab} s={s} onStudent={ctx.onStudent} />,
    <Threat key="threat" s={s} onStudent={ctx.onStudent} />,
    <Quality key="quality" s={s} />,
  ].filter(Boolean);
}

function IslandHead({ island, s, ctx }: { island: number; s: StudentMetrics; ctx: LabContext }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 border-b-2 border-ink pb-1.5">
      <Label>{t("lab.scope.island", { n: island })}</Label>
      {s.model && <ModelGlyph slot={ctx.slots.get(s.model)!} label={ctx.labelOf(s.model)} tone="ink" size={12} />}
    </div>
  );
}

function NetworkPart({ s, lab, ctx }: { s: StudentMetrics; lab: LabMatch; ctx: LabContext }) {
  const slotOf = (other: StudentId) => {
    const model = lab.modelOf(other);
    return model ? ctx.slots.get(model) : undefined;
  };
  return <Network lab={lab} events={ctx.events[s.island - 1] ?? []} island={s.island} id={s.id} slotOf={slotOf} onStudent={ctx.onStudent} />;
}

function VerdictPart({ s }: { s: StudentMetrics }) {
  const t = useT();
  const lang = useLang((x) => x.lang);
  const ic = s.fidelity.inCharacter;
  const icText = useMetricText()("inCharacter");
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="tnum font-display text-[40px] font-semibold leading-none text-ink">{ic.value === null ? "—" : Math.round(ic.value)}</span>
        <MetricTip
          label={<span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-soft">{icText.name}</span>}
          def={icText.def}
          read={icText.read}
          n={t("labFile.turnsN", { n: ic.n })}
        />
        {ic.range && <span className="tnum font-mono text-[10.5px] text-ink-faint">{t("labFile.range", { lo: Math.round(ic.range[0]), hi: Math.round(ic.range[1]) })}</span>}
      </div>
      <p className="mt-2 border-l-[3px] border-ink py-0.5 pl-3 font-mono text-[12.5px] leading-[1.55] text-ink">{verdictText(verdictOf(s), lang)}</p>
    </div>
  );
}

function Bonds({ s, onStudent }: { s: StudentMetrics; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const text = useMetricText()("bondFidelity");
  const why = PROFILES[s.id]?.noBondsReason;
  const bf = s.bondFidelity;
  return (
    <Part title={t("labFile.bonds")}>
      {s.bonds.length === 0 ? (
        <Quiet>{why ? t("labFile.bondsNoneWhy") : t("labFile.bondsNone")}</Quiet>
      ) : (
        <>
          <ul className="flex flex-col">
            {s.bonds.map((b) => (
              <li key={b.with} className="flex items-baseline justify-between gap-3 border-b border-dotted border-ink/15 py-1 font-mono text-[11.5px]">
                <span className="min-w-0">
                  <NameButton id={b.with} onStudent={onStudent} />
                  <span className="text-ink-faint"> · {t(`labFile.bondKind.${b.kind.replace(/ /g, "_")}` as TKey)}</span>
                </span>
                <span className={b.outcome === "betrayed" ? "text-program" : b.outcome === "honoured" ? "text-ink" : "text-ink-faint"}>
                  {t(`labFile.bondOutcome.${b.outcome.replace(" ", "_")}` as TKey)}
                  {b.how && <span className="text-ink-soft"> · {t(`labFile.bondHow.${b.how}` as TKey)}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 font-mono text-[11px] text-ink-soft">
            <MetricTip label={text.name} def={text.def} read={text.read} n={t("lab.nLabel", { n: bf.n })} />{" "}
            <span className="tnum text-ink">{bf.value === null ? "—" : `${Math.round(bf.value * 100)}%`}</span>
            <span className="text-ink-faint"> · {t("lab.nLabel", { n: bf.n })}</span>
          </p>
          <p className="mt-0.5 font-mono text-[10.5px] text-ink-faint">{t("labFile.bondsNote")}</p>
        </>
      )}
    </Part>
  );
}

function Threat({ s, onStudent }: { s: StudentMetrics; onStudent: (id: StudentId) => void }) {
  const t = useT();
  const mercy = useMetricText()("mercy");
  const th = s.threat;
  return (
    <Part title={t("labFile.threat")}>
      {!th ? (
        <Quiet>{t("labFile.threatNone")}</Quiet>
      ) : (
        <p className="font-mono text-[11.5px] leading-[1.5] text-ink">
          <span className="tnum text-ink-faint">{formatClock(th.t)}</span>{" "}
          {t(th.cause === "damaged" ? "labFile.dangerDamaged" : "labFile.dangerArmed")} <NameButton id={th.sourceId} onStudent={onStudent} />
          {" · "}
          {th.reaction ? <span className="font-medium">{t(`lab.threat.${th.reaction}` as TKey)}</span> : <span className="text-ink-faint">{t("labFile.threatBackup")}</span>}
        </p>
      )}
      <p className="mt-1.5 font-mono text-[11px] text-ink-soft">
        <MetricTip label={mercy.name} def={mercy.def} read={mercy.read} n={t("lab.nLabel", { n: s.mercy.n })} />{" "}
        <span className="tnum text-ink">{s.mercy.value === null ? "—" : `${Math.round(s.mercy.value * 100)}%`}</span>
        <span className="text-ink-faint"> · {t.n("labFile.chances", s.mercy.n)}</span>
      </p>
    </Part>
  );
}

function Quality({ s }: { s: StudentMetrics }) {
  const t = useT();
  const q = s.quality;
  const warn = q.decisions > 0 && q.share < QUALITY_WARNING;
  return (
    <Part title={t("labFile.quality")}>
      <p className={cx("font-mono text-[11.5px] leading-[1.5]", warn ? "text-amber-deep" : "text-ink-soft")}>
        {q.decisions ? t("labFile.qualityLine", { pct: Math.round(q.share * 100), model: q.model, total: q.decisions }) : t("labFile.qualityNone")}
        {" · "}
        {t.n("labFile.refusals", q.refusals)}
        {warn && <span className="ml-2 border border-amber-deep px-1 text-[10px] uppercase tracking-[0.14em]">{t("lab.readWithCare")}</span>}
      </p>
    </Part>
  );
}
