import type { Metadata } from "next";
import OgCard from "./OgCard";

// Source for public/og.png (rendered by scripts/og.ts). Not linked anywhere.
export const metadata: Metadata = { title: "OG card", robots: { index: false, follow: false } };

export default function Page() {
  return <OgCard />;
}
