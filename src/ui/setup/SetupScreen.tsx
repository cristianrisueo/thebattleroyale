"use client";

// The start form (LAB-SPEC, How you enter the lab): keys per provider, 1–4
// models from the closed catalog with their relative cost, the live summary
// (one or two islands), the estimated cost, the archive notice and BEGIN THE
// PROGRAM. No effort selector, no seed, no spending cap.
//
// Keys: each one is checked only against its own provider (verifyProviderKey
// → that provider's adapter) and stored only in this browser (sessionStorage,
// or localStorage with "Remember"). The form hands them to onBegin; nothing
// here sends a key anywhere else.

import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { estimateMatchModels, perCallUsd } from "@/agents/cost";
import { loadProviderKey, saveProviderKey, verifyProviderKey, type ProviderKeys } from "@/agents/keys";
import { LAB_EFFORT, MAX_MATCH_MODELS, MODELS, PROVIDER_LABEL, PROVIDERS, type Provider } from "@/config/models";
import { randomSeed } from "@/engine/rng";
import { useT } from "@/i18n";
import type { MatchSettings } from "@/store/view";
import { LangSwitch } from "../LangSwitch";
import { ButtonLink } from "../landing/ButtonLink";
import { ClassWall } from "../landing/ClassWall";
import { Button, Kanji, cx } from "../primitives";

export type KeyStatus = "empty" | "checking" | "valid" | "denied" | "unknown";

export interface KeyState {
  value: string;
  status: KeyStatus;
  /** Catalog models this key reaches (valid), or every model of the provider (unknown). */
  models: string[];
  /** "Paste a key first." after Verify on an empty field. */
  error?: boolean;
}

/** A starting state, for the playground: no storage, no network until the user acts. */
export interface SetupInitial {
  keys?: Partial<Record<Provider, Partial<KeyState>>>;
  selected?: string[];
  /** BEGIN was pressed: the "no model" error shows. */
  tried?: boolean;
}

const emptyKey = (): KeyState => ({ value: "", status: "empty", models: [] });

/** Relative cost tier (1–4) per catalog model: log scale of the per-decision price against the cheapest. */
const TIERS: Record<string, number> = (() => {
  const price = Object.fromEntries(MODELS.map((m) => [m.id, perCallUsd(m.id, LAB_EFFORT)]));
  const min = Math.min(...Object.values(price).filter((v) => v > 0));
  return Object.fromEntries(MODELS.map((m) => [m.id, Math.max(1, Math.min(4, 1 + Math.floor(Math.log10(Math.max(1, price[m.id] / min)) * 2)))]));
})();

const cheapestFirst = (ids: string[]) => [...ids].sort((a, b) => perCallUsd(a, LAB_EFFORT) - perCallUsd(b, LAB_EFFORT));

/** Settings and keys for a session from the chosen models (catalog order = wheel order). */
export function sessionSettings(models: string[], keys: ProviderKeys): { settings: MatchSettings; keys: ProviderKeys } {
  const ordered = MODELS.map((m) => m.id).filter((id) => models.includes(id));
  const islands = ordered.length >= 3 ? 2 : 1;
  const est = estimateMatchModels(ordered);
  return {
    settings: {
      seed: randomSeed(),
      aiEnabled: ordered.length > 0,
      model: null,
      effort: null,
      models: ordered,
      spendCapUsd: Number.POSITIVE_INFINITY, // no cap (LAB-SPEC, Experiment rules)
      estimate: est ? { low: est.low * islands, high: est.high * islands } : null,
    },
    keys,
  };
}

export function SetupScreen({
  onBegin,
  initial,
  background = true,
}: {
  onBegin: (settings: MatchSettings, keys: ProviderKeys) => void;
  initial?: SetupInitial;
  /** Full screen over the darkened class; off: the form alone, in the page flow (playground grid). */
  background?: boolean;
}) {
  const t = useT();
  const demo = initial !== undefined;
  const [keys, setKeys] = useState<Record<Provider, KeyState>>(() => {
    const out = Object.fromEntries(PROVIDERS.map((p) => [p, emptyKey()])) as Record<Provider, KeyState>;
    for (const p of PROVIDERS) if (initial?.keys?.[p]) out[p] = { ...out[p], ...initial.keys[p] };
    return out;
  });
  const [remember, setRemember] = useState(false);
  const [selected, setSelected] = useState<string[]>(initial?.selected ?? []);
  const touched = useRef(!!initial?.selected);
  const [tried, setTried] = useState(!!initial?.tried);
  const [botsMode, setBotsMode] = useState(false);
  const aborts = useRef<Partial<Record<Provider, AbortController>>>({});

  const verify = async (p: Provider, value: string, keepRemember = remember) => {
    const key = value.trim();
    if (!key) {
      setKeys((k) => ({ ...k, [p]: { ...k[p], error: true } }));
      return;
    }
    aborts.current[p]?.abort();
    const ac = new AbortController();
    aborts.current[p] = ac;
    setKeys((k) => ({ ...k, [p]: { ...k[p], status: "checking", error: false } }));
    try {
      const r = await verifyProviderKey(p, key, ac.signal);
      if (ac.signal.aborted) return;
      const next: KeyState =
        r.status === "valid"
          ? { value: key, status: "valid", models: r.models }
          : r.status === "unknown"
            ? { value: key, status: "unknown", models: MODELS.filter((m) => m.provider === p).map((m) => m.id) }
            : { value: key, status: "denied", models: [] };
      setKeys((k) => (k[p].value.trim() === key ? { ...k, [p]: next } : k));
      if (next.status !== "denied") saveProviderKey(p, key, keepRemember);
    } catch {
      if (!ac.signal.aborted) setKeys((k) => ({ ...k, [p]: { ...k[p], status: "unknown", models: MODELS.filter((m) => m.provider === p).map((m) => m.id) } }));
    }
  };

  // Saved keys come back and are checked again (client only; never in the playground).
  useEffect(() => {
    try {
      setBotsMode(new URLSearchParams(window.location.search).has("shots"));
    } catch {
      /* no URL: no bots button */
    }
    if (demo) return;
    let rem = false;
    for (const p of PROVIDERS) {
      const saved = loadProviderKey(p);
      if (!saved.key) continue;
      rem ||= saved.remember;
      setKeys((k) => ({ ...k, [p]: { ...k[p], value: saved.key } }));
      void verify(p, saved.key, saved.remember);
    }
    setRemember(rem);
    const acs = aborts.current;
    return () => Object.values(acs).forEach((a) => a?.abort());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reachable = useMemo(() => new Set(PROVIDERS.flatMap((p) => (keys[p].status === "valid" || keys[p].status === "unknown" ? keys[p].models : []))), [keys]);
  const chosen = MODELS.map((m) => m.id).filter((id) => selected.includes(id) && reachable.has(id));

  // Two cheap models come ticked by default, until the player picks their own.
  useEffect(() => {
    if (touched.current) return;
    setSelected(cheapestFirst([...reachable]).slice(0, 2));
  }, [reachable]);

  const toggle = (id: string) => {
    touched.current = true;
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  const oneEach = () => {
    touched.current = true;
    setSelected(PROVIDERS.map((p) => cheapestFirst(MODELS.filter((m) => m.provider === p && reachable.has(m.id)).map((m) => m.id))[0]).filter(Boolean));
  };

  const n = chosen.length;
  const islands = n >= 3 ? 2 : 1;
  const perModel = n ? Math.round((42 * islands) / n) : 0;
  const tooMany = n > MAX_MATCH_MODELS;
  const sameKey = n >= 2 && new Set(chosen.map((id) => MODELS.find((m) => m.id === id)!.provider)).size === 1;
  const est = n && !tooMany ? estimateMatchModels(chosen) : null;
  const money = (v: number) => new Intl.NumberFormat(t.dict.meta.locale, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  const usableKeys = (): ProviderKeys => Object.fromEntries(PROVIDERS.filter((p) => keys[p].status === "valid" || keys[p].status === "unknown").map((p) => [p, keys[p].value.trim()]));

  const begin = () => {
    setTried(true);
    if (n === 0 || tooMany) return;
    const s = sessionSettings(chosen, usableKeys());
    onBegin(s.settings, s.keys);
  };

  return (
    <div className={background ? "absolute inset-0" : "relative"}>
      {background && <ClassWall tone="deep" className="absolute inset-0" />}
      {background && (
        <div className="absolute right-6 top-5 z-10">
          <LangSwitch size="md" />
        </div>
      )}
      <div className={cx("relative py-8", background && "h-full overflow-y-auto")}>
        <motion.form
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
          onSubmit={(e) => {
            e.preventDefault();
            begin();
          }}
          className="paper relative mx-auto w-[min(580px,calc(100%-32px))] px-6 pb-6 pt-7 text-ink shadow-[8px_8px_0_var(--color-paper-edge)]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[13px] uppercase tracking-[0.1em] text-ink-soft">{t("config.formNo")}</span>
            <Kanji className="shrink-0 whitespace-nowrap text-[18px] text-ink">許可申請</Kanji>
          </div>
          <h2 className="mt-2 border-b-2 border-ink pb-2 font-display text-[40px] font-medium uppercase leading-[1.05] tracking-[0.02em]">{t("config.title")}</h2>

          {/* 01 · keys */}
          <Fieldset n="01" title={t("setup.keysTitle")}>
            {PROVIDERS.map((p) => (
              <KeyRow
                key={p}
                provider={p}
                state={keys[p]}
                onChange={(v) => setKeys((k) => ({ ...k, [p]: { ...emptyKey(), value: v } }))}
                onVerify={() => verify(p, keys[p].value)}
              />
            ))}
            <label className="mt-3 flex cursor-pointer items-center gap-2 font-mono text-[13px] text-ink-soft">
              <Check
                checked={remember}
                onChange={(v) => {
                  setRemember(v);
                  for (const p of PROVIDERS) if (keys[p].status === "valid" || keys[p].status === "unknown") saveProviderKey(p, keys[p].value, v);
                }}
              />
              {t("setup.remember")}
            </label>
            <p className="mt-2 font-mono text-[13px] leading-[1.55] text-ink-soft">{t("setup.keyNote")}</p>
          </Fieldset>

          {/* 02 · models */}
          <Fieldset
            n="02"
            title={t("setup.modelsTitle")}
            action={
              <Button type="button" variant="secondary" size="sm" onClick={oneEach} disabled={reachable.size === 0}>
                {t("setup.oneEach")}
              </Button>
            }
          >
            <div className="divide-y divide-ink/15">
              {MODELS.map((m) => (
                <ModelRow key={m.id} id={m.id} label={m.label} provider={PROVIDER_LABEL[m.provider]} keyed={keys[m.provider].status === "valid" || keys[m.provider].status === "unknown"} reachable={reachable.has(m.id)} checked={chosen.includes(m.id)} onToggle={() => toggle(m.id)} />
              ))}
            </div>
            <p className="mt-2 font-mono text-[13px] text-ink-soft">{t("setup.effortNote")}</p>
            <div className="mt-3 bg-paper-shade px-3 py-2.5 font-mono text-[14px] leading-[1.5]">
              {n && !tooMany ? (
                <>
                  <b className="font-semibold">{t(islands === 2 ? "setup.isl2" : "setup.isl1", { n: perModel })}</b>
                  <br />
                  <span className="text-ink-soft">{t("setup.balanced")}</span>
                </>
              ) : (
                <span className="text-ink-soft">{t("common.none")}</span>
              )}
            </div>
            {tooMany && <Notice strong>{t("setup.err4")}</Notice>}
            {!tooMany && tried && n === 0 && <Notice strong>{t("setup.err0")}</Notice>}
            {n === MAX_MATCH_MODELS && <Notice>{t("setup.warnFour")}</Notice>}
            {sameKey && !tooMany && <Notice>{t("setup.warnSame")}</Notice>}
          </Fieldset>

          {/* 03 · cost */}
          <Fieldset n="03" title={t("setup.costTitle")}>
            <div className="tnum font-display text-[44px] font-semibold leading-none tracking-[0.01em]">{est ? `${money(est.low * islands)} – ${money(est.high * islands)}` : t("common.none")}</div>
            <p className="mt-2 font-mono text-[13px] leading-[1.55] text-ink-soft">{t("setup.costHint")}</p>
          </Fieldset>

          <p className="mt-4 font-mono text-[13px] text-ink-soft">{t("setup.archiveNote")}</p>
          <div className="mt-4 flex gap-2.5">
            <Button type="submit" variant="primary" size="lg" className="flex-1">
              {t("config.begin")}
            </Button>
            <ButtonLink href="/" variant="secondary" size="lg">
              {t("setup.back")}
            </ButtonLink>
          </div>
          {botsMode && (
            <div className="mt-2.5">
              {/* Screenshots and perf scripts only (?shots): a bot battle, no key. */}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  const s = sessionSettings([], {});
                  onBegin({ ...s.settings, aiEnabled: false, models: undefined }, {});
                }}
              >
                {t("config.watch")}
              </Button>
            </div>
          )}
        </motion.form>
      </div>
    </div>
  );
}

function Fieldset({ n, title, action, children }: { n: string; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <fieldset className="mt-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <legend className="font-mono text-[13px] uppercase tracking-[0.1em] text-ink-soft">
          <span className="mr-1.5 text-program">{n}</span>
          {title}
        </legend>
        {action}
      </div>
      {children}
    </fieldset>
  );
}

function KeyRow({ provider, state, onChange, onVerify }: { provider: Provider; state: KeyState; onChange: (v: string) => void; onVerify: () => void }) {
  const t = useT();
  const name = PROVIDER_LABEL[provider];
  const ok = state.status === "valid";
  return (
    <div className="border-b border-ink/15 py-2">
      <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3">
        <span className="font-mono text-[15px]">{name}</span>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={state.value}
          placeholder={t("setup.paste")}
          aria-label={t("setup.keyAria", { provider: name })}
          aria-invalid={state.status === "denied" || state.error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onVerify();
            }
          }}
          className="h-10 min-w-0 border-b border-ink/60 bg-transparent font-mono text-[15px] tracking-[0.04em] outline-none placeholder:text-ink-faint focus:border-ink"
        />
        {ok ? (
          <span className="justify-self-end font-mono text-[13px] text-ink-soft">
            {state.models.length ? t.n("setup.verified", state.models.length) : t("setup.verifiedNone")}
          </span>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={onVerify} disabled={state.status === "checking"}>
            {state.status === "checking" ? t("setup.verifying") : t("setup.verify")}
          </Button>
        )}
      </div>
      {state.error && <Notice strong>{t("setup.errKey")}</Notice>}
      {state.status === "denied" && <Notice strong>{t("setup.denied")}</Notice>}
      {state.status === "unknown" && <Notice>{t("setup.unknown", { provider: name })}</Notice>}
    </div>
  );
}

function ModelRow({ id, label, provider, keyed, reachable, checked, onToggle }: { id: string; label: string; provider: string; keyed: boolean; reachable: boolean; checked: boolean; onToggle: () => void }) {
  const t = useT();
  const tier = TIERS[id] ?? 1;
  const price = perCallUsd(id, LAB_EFFORT);
  return (
    <label className={cx("flex min-h-11 items-center gap-3 py-1.5", reachable ? "cursor-pointer" : "cursor-not-allowed opacity-45")}>
      <Check checked={checked} disabled={!reachable} onChange={onToggle} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <b className="font-mono text-[15px] font-semibold">{label}</b>
        <span className="font-mono text-[13px] text-ink-soft">{provider}</span>
      </span>
      {reachable ? (
        <span
          className={cx("tnum font-mono text-[15px] tracking-[0.04em]", tier >= 4 ? "text-amber-deep" : "text-ink")}
          title={t("setup.relativeCost", { price: `$${price < 0.001 ? price.toFixed(5) : price.toFixed(4)}` })}
          aria-label={t("setup.relativeCost", { price: `$${price.toFixed(4)}` })}
        >
          {"$".repeat(tier)}
        </span>
      ) : (
        <span className="font-mono text-[13px] text-ink-soft">{keyed ? t("setup.notReached") : t("setup.locked")}</span>
      )}
    </label>
  );
}

/** Ink checkbox on paper (the native one follows the page's dark scheme). */
function Check({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <span className="relative inline-grid h-[18px] w-[18px] shrink-0">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer h-[18px] w-[18px] cursor-[inherit] appearance-none border-[1.5px] border-ink/70 bg-transparent transition-colors checked:border-ink checked:bg-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:border-ink/35"
      />
      <svg viewBox="0 0 18 18" aria-hidden className="pointer-events-none absolute inset-0 hidden text-paper peer-checked:block">
        <path d="M4 9.2l3.2 3.2L14 5.6" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    </span>
  );
}

/** Form notices: amber rule (warnings and errors; red stays for betrayal and death). */
function Notice({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return <p className={cx("mt-2 border-l-2 border-amber pl-3 font-mono text-[13px] leading-[1.5] text-ink", strong && "font-semibold")}>{children}</p>;
}
