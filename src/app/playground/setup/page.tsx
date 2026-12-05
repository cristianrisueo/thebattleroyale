import type { Metadata } from "next";
import { SetupPreview } from "./SetupPreview";

export const metadata: Metadata = {
  title: "Start form preview — The Battle Royale",
  robots: { index: false },
};

export default function Page() {
  return <SetupPreview />;
}
