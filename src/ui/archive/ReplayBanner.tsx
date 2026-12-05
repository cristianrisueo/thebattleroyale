"use client";

// The strip over the right panel while an archived session is replayed
// (prototype #lab with a replay): which session, read only, and the way back.

import { useT } from "@/i18n";
import { Label } from "../primitives";
import type { ReplaySource } from "./replay";

export function ReplayBanner({ source, onRestart, onBack }: { source: ReplaySource; onRestart: () => void; onBack: () => void }) {
  const t = useT();
  const stated = source.origin === "archive" && source.replayVerified === false;
  return (
    <div className="flex items-center justify-between gap-4 border border-chalk/25 bg-room-950/70 px-3 py-1.5">
      <p className="flex min-w-0 items-center gap-3">
        <Label tone="chalk">{t("replay.banner", { seed: source.session.seed })}</Label>
        {stated && <Label tone="faint">{t("archive.stated")}</Label>}
      </p>
      <span className="flex shrink-0 gap-2">
        <button type="button" onClick={onRestart} className="h-7 border border-chalk/30 px-2.5 font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-chalk hover:border-chalk hover:bg-chalk/5">
          {t("replay.restart")}
        </button>
        <button type="button" onClick={onBack} className="h-7 bg-chalk px-2.5 font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-room-900 hover:bg-paper">
          {source.origin === "archive" ? t("replay.backArchive") : t("replay.close")}
        </button>
      </span>
    </div>
  );
}
