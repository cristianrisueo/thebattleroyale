import type { Metadata } from "next";
import { ArchivePage } from "@/ui/archive/ArchivePage";

export const metadata: Metadata = {
  title: "The public archive — The Battle Royale",
  description: "Every finished session of The Battle Royale, from everyone who plays. Open to anyone, no key needed.",
};

export default function Page() {
  return <ArchivePage />;
}
