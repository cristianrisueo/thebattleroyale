"use client";

// The landing's speaker and its one short motif. Browsers allow audio only
// after a real gesture (click, key, touch; not mouse movement or scroll), so
// nothing touches Web Audio until the first pointerdown or keydown. Then: if
// that gesture was on the speaker, it only toggles mute; if sound is off,
// nothing plays; otherwise the context is unlocked inside the gesture and the
// motif module is loaded on demand and played once.

import { useEffect, useState } from "react";
import { audio } from "@/audio/engine";
import { SoundControls } from "../SoundControls";

/** The first gesture has happened. Module scope: at most once per page load. */
let gestured = false;

/** Keys that do not count: Tab and Shift move focus (so a keyboard user can reach the speaker first); Escape grants no activation. */
const NAV_KEYS = new Set(["Tab", "Shift", "Escape"]);

export function LandingSound({ live = false }: { live?: boolean }) {
  const [pending, setPending] = useState(!gestured);

  useEffect(() => {
    if (!live || gestured) return;
    let up: (() => void) | null = null;
    const stop = () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      if (up) window.removeEventListener("pointerup", up, true);
    };
    const fire = (target: EventTarget | null) => {
      if (gestured) return;
      gestured = true;
      stop();
      setPending(false);
      if (target instanceof Element && target.closest("[data-sound-controls]")) return; // the speaker: toggle only
      const s = audio.get();
      if (!s.enabled || s.volume <= 0) return;
      audio.unlock({ ambience: false });
      void import("@/audio/motif")
        .then(async ({ landingMotif }) => {
          if (await audio.whenRunning()) audio.play(landingMotif);
        })
        .catch(() => {});
    };
    // A mouse press grants activation on pointerdown; touch and pen only on pointerup.
    function onDown(e: PointerEvent) {
      if (e.pointerType === "mouse") fire(e.target);
      else if (!up) {
        const target = e.target;
        up = () => fire(target);
        window.addEventListener("pointerup", up, true);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (!NAV_KEYS.has(e.key)) fire(e.target);
    }
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return stop;
  }, [live]);

  return <SoundControls compact pending={pending} unlockOnToggle={false} />;
}
