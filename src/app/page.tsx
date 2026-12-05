import { Suspense } from "react";
import { Front } from "@/ui/landing/Front";
import { Landing } from "@/ui/landing/Landing";
import Game from "./Game";

// "/" is the landing page; BEGIN THE PROGRAM opens the game at "/?play".
export default function Home() {
  return (
    <Suspense fallback={<Landing />}>
      <Front landing={<Landing />} game={<Game />} />
    </Suspense>
  );
}
