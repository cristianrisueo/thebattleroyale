"use client";

import { useSyncExternalStore } from "react";
import { audio } from "@/audio/engine";
import { useT } from "@/i18n";
import { cx } from "./primitives";

const DEFAULT = { enabled: true, volume: 0.6 };

/** Top-bar speaker toggle and volume slider (stored in localStorage). */
/** `compact`: the speaker only; the volume slider opens below it on hover or keyboard focus. */
export function SoundControls({ className, compact = false }: { className?: string; compact?: boolean }) {
  const t = useT();
  const s = useSyncExternalStore(audio.subscribe, () => audio.get(), () => DEFAULT);
  const on = s.enabled && s.volume > 0;
  return (
    <div className={cx("group relative flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={() => {
          audio.unlock();
          audio.set({ enabled: !s.enabled });
        }}
        title={on ? t("sound.mute") : t("sound.unmute")}
        aria-label={on ? t("sound.mute") : t("sound.unmute")}
        aria-pressed={on}
        className={cx("flex items-center justify-center border transition-colors", compact ? "h-9 w-9" : "h-6 w-6", on ? "border-chalk/25 text-chalk-dim hover:text-chalk" : "border-chalk/15 text-chalk-mute hover:text-chalk-dim")}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          <path d="M3 9h4l6-5v16l-6-5H3z" />
          {on ? (
            <>
              <path d="M16.5 8.5a5 5 0 010 7" />
              <path d="M19 6a8.5 8.5 0 010 12" opacity={s.volume > 0.5 ? 1 : 0.35} />
            </>
          ) : (
            <path d="M16 9l6 6M22 9l-6 6" />
          )}
        </svg>
      </button>
      <div className={compact ? "absolute right-0 top-full z-40 hidden border border-chalk/15 bg-room-900 px-3 py-2.5 group-focus-within:block group-hover:block" : "contents"}>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(s.volume * 100)}
        onChange={(e) => {
          audio.unlock();
          audio.set({ volume: Number(e.target.value) / 100, enabled: true });
        }}
        aria-label={t("sound.volume")}
        className="sound-slider w-[72px]"
        style={{ ["--v" as string]: `${on ? s.volume * 100 : 0}%` }}
      />
      </div>
    </div>
  );
}
