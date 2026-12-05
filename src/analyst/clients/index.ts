// One chat client per provider for the analyst. Each key is only sent to its
// own provider, from the browser, and never stored or logged here.

import { providerOf, type Provider } from "@/config/models";
import type { ChatModel } from "../types";
import { anthropicChat } from "./anthropic";
import { googleChat } from "./google";
import { responsesChat } from "./responses";

export function chatModelFor(provider: Provider, key: string): ChatModel {
  switch (provider) {
    case "anthropic":
      return anthropicChat(key);
    case "google":
      return googleChat(key);
    case "openai":
    case "xai":
      return responsesChat(provider, key);
  }
}

/** The client for a catalog model with the player's keys, or null when its provider has no key. */
export function chatModelForModel(model: string, keys: Partial<Record<Provider, string>>): ChatModel | null {
  const p = providerOf(model);
  const key = p ? keys[p] : undefined;
  return p && key ? chatModelFor(p, key) : null;
}
