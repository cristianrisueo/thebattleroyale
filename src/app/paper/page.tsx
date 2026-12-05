import type { Metadata } from "next";
import { Paper } from "@/ui/landing/Paper";

export const metadata: Metadata = {
  title: "Why an island? — The Battle Royale",
  description: "A tiny paper on why The Battle Royale exists.",
};

export default function Page() {
  return <Paper />;
}
