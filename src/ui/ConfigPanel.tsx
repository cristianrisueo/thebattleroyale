"use client";

import { AnimatePresence, motion } from "motion/react";
import type { Effort } from "@/engine/types";
import { IconArrow, IconEye, IconEyeOff, IconShuffle } from "./icons";
import { Button, Kanji, Label, Stamp, cx } from "./primitives";

export type KeyStatus = "empty" | "checking" | "valid" | "denied";

export interface ConfigPanelProps {
  apiKey: string;
  onApiKey: (v: string) => void;
  showKey: boolean;
  onToggleShow: () => void;
  remember: boolean;
  onRemember: (v: boolean) => void;
  keyStatus: KeyStatus;
  models: { id: string; label: string }[];
  modelsLive: boolean;
  modelsNote?: string | null;
  model: string;
  onModel: (v: string) => void;
  efforts: Effort[];
  effort: Effort;
  onEffort: (v: Effort) => void;
  seed: string;
  onSeed: (v: string) => void;
  onShuffle: () => void;
  estimate: { low: number; high: number } | null;
  spendCap: string;
  onSpendCap: (v: string) => void;
  onBegin: () => void;
  onWatch: () => void;
}

function FieldLabel({
  no,
  children,
}: {
  no: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="font-mono text-[10px] text-program">{no}</span>
      <Label>{children}</Label>
    </div>
  );
}

const money = (v: number) =>
  v < 0.1 ? `$${v.toFixed(3)}` : `$${v.toFixed(2)}`;

export function ConfigPanel(p: ConfigPanelProps) {
  const hasKey = p.apiKey.trim().length > 0;
  const keyOk = hasKey && p.keyStatus !== "denied";
  const capNum = Number(p.spendCap);
  const capWarn =
    p.estimate && Number.isFinite(capNum) && capNum < p.estimate.high;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.25, 1, 0.5, 1] }}
      className="relative w-[560px]"
    >
      <div className="paper relative px-8 pb-6 pt-6 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.95),0_2px_0_rgba(0,0,0,0.4)]">
        {/* Header band */}
        <header className="flex items-start justify-between border-b-2 border-ink pb-3">
          <div>
            <Label>Republic of Greater East Asia · Form 1997-B</Label>
            <h1 className="mt-1.5 font-display text-[30px] font-semibold uppercase leading-none tracking-[0.03em] text-ink">
              Program authorization
            </h1>
          </div>
          <div className="flex flex-col items-end gap-1 pt-0.5 text-right">
            <Kanji className="text-[15px] font-bold text-ink">許可申請</Kanji>
            <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.18em] text-ink-faint">
              Class B · 42 students
            </span>
          </div>
        </header>

        {/* 01 Key */}
        <section className="relative mt-4">
          <FieldLabel no="01">Anthropic API key</FieldLabel>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              type={p.showKey ? "text" : "password"}
              value={p.apiKey}
              onChange={(e) => p.onApiKey(e.target.value)}
              placeholder="sk-ant-…"
              spellCheck={false}
              autoComplete="off"
              className="field h-9 flex-1 px-0.5 text-[13px] placeholder:text-ink-faint/70"
            />
            <button
              type="button"
              onClick={p.onToggleShow}
              className="flex h-9 w-9 items-center justify-center text-ink-soft transition-colors hover:text-ink"
              aria-label={p.showKey ? "Hide key" : "Show key"}
            >
              {p.showKey ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-4">
            <label className="flex cursor-pointer items-center gap-2 select-none">
              <span
                className={cx(
                  "flex h-3.5 w-3.5 items-center justify-center border border-ink/70",
                  p.remember && "bg-ink",
                )}
                onClick={() => p.onRemember(!p.remember)}
              >
                {p.remember && <span className="h-1.5 w-1.5 bg-paper" />}
              </span>
              <input
                type="checkbox"
                className="sr-only"
                checked={p.remember}
                onChange={(e) => p.onRemember(e.target.checked)}
              />
              <span className="font-mono text-[10.5px] text-ink-soft">
                Remember on this device
              </span>
            </label>
            <span className="font-mono text-[10px] text-ink-faint">
              {p.keyStatus === "checking"
                ? "Verifying…"
                : p.keyStatus === "valid"
                  ? "Verified"
                  : ""}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-[1.45] text-ink-soft">
            Your key never leaves your browser. Requests go straight from your
            browser to Anthropic.
          </p>
          <AnimatePresence>
            {p.keyStatus === "denied" && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="mt-2 flex items-center gap-4"
              >
                <Stamp animate size="md" rotate={-4}>
                  Authorization denied
                </Stamp>
                <p className="flex-1 text-[11px] leading-[1.4] text-program">
                  Anthropic rejected this key (401). Check that it is active and
                  copied in full.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* 02-03 Model + effort */}
        <section className="mt-4 grid grid-cols-[1fr_150px] gap-5">
          <div>
            <FieldLabel no="02">Model</FieldLabel>
            <select
              value={p.model}
              disabled={!p.modelsLive}
              onChange={(e) => p.onModel(e.target.value)}
              className="field mt-1.5 h-9 w-full text-[13px]"
            >
              {p.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <div className="mt-1 min-h-[14px] font-mono text-[10px] text-ink-faint">
              {p.modelsNote ??
                (p.modelsLive
                  ? "Listed by the Anthropic Models API"
                  : "Enter a key to choose")}
            </div>
          </div>
          <div>
            <FieldLabel no="03">Effort</FieldLabel>
            <select
              value={p.effort}
              disabled={!hasKey}
              onChange={(e) => p.onEffort(e.target.value as Effort)}
              className="field mt-1.5 h-9 w-full text-[13px] uppercase"
            >
              {p.efforts.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* 04 Seed */}
        <section className="mt-3">
          <FieldLabel no="04">Seed</FieldLabel>
          <div className="mt-1.5 flex items-center gap-1">
            <input
              value={p.seed}
              onChange={(e) => p.onSeed(e.target.value.slice(0, 24))}
              spellCheck={false}
              className="field h-9 min-w-0 flex-1 text-[13px] uppercase tracking-[0.1em]"
            />
            <button
              type="button"
              onClick={p.onShuffle}
              className="flex h-9 w-9 items-center justify-center text-ink-soft transition-colors hover:text-ink"
              aria-label="Shuffle seed"
            >
              <IconShuffle size={18} />
            </button>
          </div>
          <div className="mt-1 font-mono text-[10px] leading-snug text-ink-faint">
            Fixes the issued items, the departure order and the forbidden zones.
          </div>
        </section>

        {/* 05-06 Estimate + cap */}
        <section className="mt-4 grid grid-cols-[1fr_150px] items-end gap-5 border-t border-dashed rule-ink pt-3">
          <div>
            <FieldLabel no="05">Estimated cost for this match</FieldLabel>
            <div className="mt-1.5 flex items-baseline gap-2">
              {p.estimate ? (
                <>
                  <span className="tnum font-mono text-[24px] font-medium leading-none text-ink">
                    {money(p.estimate.low)}
                  </span>
                  <span className="font-mono text-[14px] text-ink-faint">
                    –
                  </span>
                  <span className="tnum font-mono text-[24px] font-medium leading-none text-ink">
                    {money(p.estimate.high)}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">
                    USD
                  </span>
                </>
              ) : (
                <span className="font-mono text-[13px] text-ink-faint">
                  — needs a key
                </span>
              )}
            </div>
          </div>
          <div>
            <FieldLabel no="06">Spend cap</FieldLabel>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="font-mono text-[13px] text-ink-soft">$</span>
              <input
                value={p.spendCap}
                onChange={(e) =>
                  p.onSpendCap(
                    e.target.value.replace(/[^0-9.]/g, "").slice(0, 7),
                  )
                }
                inputMode="decimal"
                className="field tnum h-9 min-w-0 flex-1 text-[15px]"
              />
            </div>
          </div>
        </section>
        <div className="mt-1 min-h-[14px] font-mono text-[10px] leading-snug text-ink-faint">
          {capWarn ? (
            <span className="text-amber-deep">
              The cap is below the high estimate: heuristic bots may take over
              late in the match.
            </span>
          ) : (
            "When the cap is reached, the heuristic bots make every remaining decision."
          )}
        </div>

        {/* Actions */}
        <div className="mt-4 flex items-center gap-3">
          <Button
            size="lg"
            className="flex-1"
            disabled={!keyOk || p.keyStatus === "checking"}
            onClick={p.onBegin}
          >
            Begin the Program
            <IconArrow
              size={16}
              className="transition-transform group-hover:translate-x-0.5"
            />
          </Button>
          <Button size="lg" variant="secondary" onClick={p.onWatch}>
            Watch without AI
          </Button>
        </div>
      </div>
      <p className="mt-3 text-center font-mono text-[10px] leading-[1.6] text-chalk-mute">
        Thanks to Koushun Takami for showing us that the educational system
        makes tangerines, not students.
      </p>
    </motion.div>
  );
}
