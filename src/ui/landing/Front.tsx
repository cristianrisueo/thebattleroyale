"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * "/" shows the landing page; "/?play" (BEGIN THE PROGRAM) shows the game and
 * its start form. "?shots" also opens the game, for the QA and perf scripts.
 * Reads the URL, so it must sit inside a Suspense boundary (static export).
 */
export function Front({ landing, game }: { landing: ReactNode; game: ReactNode }) {
  const params = useSearchParams();
  return <>{params.has("play") || params.has("shots") ? game : landing}</>;
}
