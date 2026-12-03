import type { Metadata } from "next";
import Playground from "./Playground";

export const metadata: Metadata = {
  title: "Playground — The Battle Royale",
  robots: { index: false },
};

export default function Page() {
  return <Playground />;
}
