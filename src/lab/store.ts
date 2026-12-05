"use client";

// Lab data layer, live part: keeps one LabMatch per match (keyed by match id),
// fed from the event stream, and tells React when to re-render, throttled.
//
// - Live match: follows `runtime.runner` (src/store/game.ts). On every new
//   runner (new match, rerun) it reads the backlog from `match.events` (which
//   holds `match_start` at [0], emitted before any listener can attach),
//   subscribes with `match.onEvent`, and drops the previous live match.
// - Other matches (second island in a Web Worker, archived sessions, fixtures)
//   attach any event source or load a finished log under their own key.
// - Re-renders: `useLab.version` bumps at most every THROTTLE_MS while events
//   arrive (fights reach dozens per second), immediately on match start and end.

import { useEffect } from "react";
import { create } from "zustand";
import type { GameEvent } from "@/engine/events";
import { runtime, useGame } from "@/store/game";
import { LabMatch } from "./selectors";

/** Anything that exposes a match's event log and a subscription (a Match, a worker bridge…). */
export interface LabEventSource {
  readonly events: readonly GameEvent[];
  onEvent(cb: (e: GameEvent) => void): () => void;
}

export const THROTTLE_MS = 250;
const LIVE_PREFIX = "live:";

interface LabState {
  /** Bumps (throttled) whenever any match's data changed. */
  version: number;
  /** Keys of the matches held, in attach order. */
  keys: string[];
  /** Key of the live runner's match, or null in pre-game. */
  liveKey: string | null;
}

export const useLab = create<LabState>(() => ({ version: 0, keys: [], liveKey: null }));

const matches = new Map<string, LabMatch>();
const unsubs = new Map<string, () => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let liveRunnerId: number | null = null;
let syncing = false;

function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  useLab.setState((s) => ({ version: s.version + 1, keys: [...matches.keys()] }));
}

function schedule() {
  if (!timer) timer = setTimeout(flush, THROTTLE_MS);
}

function onEvent(lab: LabMatch, e: GameEvent) {
  if (!lab.ingest(e)) return;
  if (e.type === "match_start" || e.type === "match_end") flush();
  else schedule();
}

/** The lab data of a match, or undefined. Mutable: re-read it when `useLab.version` changes. */
export function getLabMatch(key: string): LabMatch | undefined {
  return matches.get(key);
}

/** Follow a match's events under `key`: backlog first, then the live subscription. */
export function attachLabMatch(key: string, source: LabEventSource): LabMatch {
  detachLabMatch(key);
  const lab = matches.get(key) ?? new LabMatch(key);
  matches.set(key, lab);
  lab.ingestAll(source.events);
  unsubs.set(key, source.onEvent((e) => onEvent(lab, e)));
  flush();
  return lab;
}

/** Load a finished (or partial) log under `key`, without subscribing. */
export function loadLabMatch(key: string, events: readonly GameEvent[]): LabMatch {
  detachLabMatch(key);
  const lab = new LabMatch(key);
  lab.ingestAll(events);
  matches.set(key, lab);
  flush();
  return lab;
}

/** Stop following a match; its data stays. */
export function detachLabMatch(key: string): void {
  unsubs.get(key)?.();
  unsubs.delete(key);
}

/** Forget a match entirely. */
export function removeLabMatch(key: string): void {
  detachLabMatch(key);
  if (matches.delete(key)) flush();
}

/** Attach the current live runner if it changed. */
function syncLive() {
  const runner = runtime.runner;
  const id = runner?.id ?? null;
  if (id === liveRunnerId) return;
  liveRunnerId = id;
  for (const key of [...matches.keys()]) if (key.startsWith(LIVE_PREFIX)) removeLabMatch(key);
  if (!runner) {
    useLab.setState({ liveKey: null });
    return;
  }
  const key = `${LIVE_PREFIX}${runner.id}`;
  attachLabMatch(key, runner.match);
  useLab.setState({ liveKey: key });
}

/** Start following the live runner (idempotent). Re-attaches on every new match: `startMatch` always updates the game store. */
export function ensureLiveSync(): void {
  if (syncing) return;
  syncing = true;
  useGame.subscribe(syncLive);
  syncLive();
}

/**
 * The lab data of a match (the live one by default), re-rendering at most every
 * THROTTLE_MS. Returns the mutable LabMatch and the version to memoise on.
 */
export function useLabMatch(key?: string): { lab: LabMatch | undefined; version: number } {
  useEffect(ensureLiveSync, []);
  const version = useLab((s) => s.version);
  const liveKey = useLab((s) => s.liveKey);
  const k = key ?? liveKey;
  return { lab: k ? matches.get(k) : undefined, version };
}
