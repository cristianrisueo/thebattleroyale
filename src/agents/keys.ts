// Browser-side key handling, one key per provider. A key stays in this tab
// (sessionStorage) unless the player ticks "Remember on this device"
// (localStorage). Each key is only ever sent to its own provider, by that
// provider's adapter (src/agents/providers), and only used to list which
// catalog models it can reach and to play those models. No key reaches our server.

import { MODELS, PROVIDERS, type Provider } from "@/config/models";
import { ADAPTERS, type KeyCheck, type ProviderKeys } from "./providers";

export type { KeyCheck, ProviderKeys };

/** Storage slot per provider. Anthropic keeps its Phase 1 slot so saved keys survive. */
const SLOT: Record<Provider, string> = {
  anthropic: "br.anthropicKey",
  openai: "br.key.openai",
  google: "br.key.google",
  xai: "br.key.xai",
};

function load(slot: string): { key: string; remember: boolean } {
  if (typeof window === "undefined") return { key: "", remember: false };
  try {
    const l = window.localStorage.getItem(slot);
    if (l) return { key: l, remember: true };
    return { key: window.sessionStorage.getItem(slot) ?? "", remember: false };
  } catch {
    return { key: "", remember: false };
  }
}

function save(slot: string, key: string, remember: boolean) {
  try {
    if (remember && key) {
      window.localStorage.setItem(slot, key);
      window.sessionStorage.removeItem(slot);
    } else {
      window.localStorage.removeItem(slot);
      if (key) window.sessionStorage.setItem(slot, key);
      else window.sessionStorage.removeItem(slot);
    }
  } catch {
    /* storage unavailable: the key lives only in memory */
  }
}

/** The saved key of one provider. */
export function loadProviderKey(p: Provider) {
  return load(SLOT[p]);
}

export function saveProviderKey(p: Provider, key: string, remember: boolean) {
  save(SLOT[p], key.trim(), remember);
}

/** Every saved key (providers without one are absent). */
export function loadKeys(): ProviderKeys {
  const out: ProviderKeys = {};
  for (const p of PROVIDERS) {
    const { key } = load(SLOT[p]);
    if (key) out[p] = key;
  }
  return out;
}

/** Check one provider's key: which of its catalog models it can reach. */
export async function verifyProviderKey(p: Provider, key: string, signal?: AbortSignal): Promise<KeyCheck> {
  const r = await ADAPTERS[p].listModels(key.trim(), signal);
  if (r.status !== "valid") return r;
  const ids = new Set(r.models);
  return { status: "valid", models: MODELS.filter((m) => m.provider === p && ids.has(m.id)).map((m) => m.id) };
}

// ───────── Phase 1 single-key API (Anthropic), used by the setup form ─────────

export function loadKey(): { key: string; remember: boolean } {
  return loadProviderKey("anthropic");
}

export function saveKey(key: string, remember: boolean) {
  save(SLOT.anthropic, key, remember);
}

/** Verify an Anthropic key by listing models (the full live list, as before). */
export async function verifyKey(key: string): Promise<KeyCheck> {
  return ADAPTERS.anthropic.listModels(key);
}
