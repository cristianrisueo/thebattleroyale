// One adapter per provider (LAB-SPEC: Anthropic, OpenAI, Google, xAI).

import type { Provider } from "@/config/models";
import { anthropicAdapter } from "./anthropic";
import { googleAdapter } from "./google";
import { openaiAdapter, xaiAdapter } from "./responses";
import type { ProviderAdapter } from "./types";

export const ADAPTERS: Record<Provider, ProviderAdapter> = {
  anthropic: anthropicAdapter,
  openai: openaiAdapter,
  google: googleAdapter,
  xai: xaiAdapter,
};

export * from "./types";
export { anthropicDecide, makeAnthropicClient } from "./anthropic";
