// Browser-side key handling. The key stays in this tab (sessionStorage) unless
// the player ticks "Remember on this device" (localStorage). It is only ever
// sent to api.anthropic.com by the SDK.

import Anthropic from "@anthropic-ai/sdk";
import { makeClient } from "./client";

const K = "br.anthropicKey";

export function loadKey(): { key: string; remember: boolean } {
  if (typeof window === "undefined") return { key: "", remember: false };
  try {
    const l = window.localStorage.getItem(K);
    if (l) return { key: l, remember: true };
    return { key: window.sessionStorage.getItem(K) ?? "", remember: false };
  } catch {
    return { key: "", remember: false };
  }
}

export function saveKey(key: string, remember: boolean) {
  try {
    if (remember && key) {
      window.localStorage.setItem(K, key);
      window.sessionStorage.removeItem(K);
    } else {
      window.localStorage.removeItem(K);
      if (key) window.sessionStorage.setItem(K, key);
      else window.sessionStorage.removeItem(K);
    }
  } catch {
    /* storage unavailable: the key lives only in memory */
  }
}

export type KeyCheck = { status: "valid"; models: string[] } | { status: "denied" } | { status: "unknown"; note: string };

/** Verify a key by listing models (also gives the live model list). */
export async function verifyKey(key: string): Promise<KeyCheck> {
  const client = makeClient(key, true);
  try {
    const page = await client.models.list({ limit: 100 });
    return { status: "valid", models: page.data.map((m) => m.id) };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: "denied" };
    return { status: "unknown", note: "Couldn't reach the Models API — showing the default list." };
  }
}
