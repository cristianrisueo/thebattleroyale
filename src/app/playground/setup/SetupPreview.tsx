"use client";

// Full-screen preview of the start form and the opening memo, outside the game:
// BEGIN plays the memo for the chosen session, then shows the settings the game
// would start with. Key values are never shown, only which providers have one.
// ?state=<id> starts from a playground state (fixtures.ts) instead of the
// keys saved in this browser.

import { AnimatePresence } from "motion/react";
import { useEffect, useState } from "react";
import { matchModels } from "@/store/game";
import type { MatchSettings } from "@/store/view";
import { OpeningSequence, openingSessionOf } from "@/ui/Opening";
import { SetupScreen, type SetupInitial } from "@/ui/setup/SetupScreen";
import { SETUP_STATES } from "./fixtures";

export function SetupPreview() {
  const [run, setRun] = useState<{ settings: MatchSettings; providers: string[]; opening: boolean } | null>(null);
  const [initial, setInitial] = useState<SetupInitial | undefined | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("state");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the URL once, after hydration
    setInitial(SETUP_STATES.find((s) => s.id === id)?.initial);
  }, []);
  if (initial === null) return <main className="h-full w-full bg-room-900" />;
  return (
    <main className="relative h-full w-full overflow-hidden bg-room-900">
      {!run && <SetupScreen initial={initial} onBegin={(settings, keys) => setRun({ settings, providers: Object.keys(keys), opening: true })} />}
      <AnimatePresence>
        {run?.opening && <OpeningSequence key="opening" session={openingSessionOf(matchModels(run.settings))} onDone={() => setRun((r) => (r ? { ...r, opening: false } : r))} />}
      </AnimatePresence>
      {run && !run.opening && (
        <div className="grid h-full place-items-center">
          <pre data-testid="settings" className="paper max-w-[640px] whitespace-pre-wrap p-6 font-mono text-[13px] text-ink">
            {JSON.stringify({ ...run.settings, spendCapUsd: String(run.settings.spendCapUsd), keysFor: run.providers }, null, 2)}
          </pre>
        </div>
      )}
    </main>
  );
}
