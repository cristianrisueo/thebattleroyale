// Canned one-line thoughts for the heuristic bots, written for this project.
// Short, first person, non-graphic. {t} = the other student's name, {s} = a sector.

import type { Archetype } from "./types";

export type Situation =
  | "depart"
  | "roam"
  | "hide"
  | "hunt"
  | "fight_back"
  | "flee"
  | "zone"
  | "ally_yes"
  | "ally_no"
  | "propose"
  | "say"
  | "betray"
  | "loot"
  | "late"
  | "wait";

const COMMON: Record<Situation, string[]> = {
  depart: ["Don't look back. Just get away from the school.", "Find somewhere quiet first, then think.", "Keep moving until the building is out of sight."],
  roam: ["Staying in one place feels like waiting to be found. Head for {s}.", "{s} should still be safe for a while.", "I need to know who is near me. Move to {s}."],
  hide: ["If nobody sees me, nobody can hurt me. Stay low.", "Good cover here. I'll wait and watch.", "Quiet. Breathe slowly. Let them walk past."],
  hunt: ["{t} hasn't seen me yet. This is my chance.", "{t} is in range. End it before they react.", "Only one of us leaves this island. Go for {t}."],
  fight_back: ["{t} attacked me. I'm not running.", "If I turn my back on {t} now I'm finished.", "{t} wants a fight. Fine."],
  flee: ["{t} is armed and too close. Get out of here.", "Not like this. Run and lose {t} in the trees.", "I can't win against {t}. Put distance between us."],
  zone: ["{s} is about to be forbidden. Leave now.", "The collar will go off if I stay. Move to {s}.", "Out of this sector before the deadline."],
  ally_yes: ["{t} could have attacked and didn't. I'll trust them.", "Two of us can keep watch. Yes, {t}.", "I know {t}. We stay together."],
  ally_no: ["I can't afford to trust {t}.", "Too risky. {t} could turn on me the moment I sleep.", "No. Everyone is a threat here, {t} included."],
  propose: ["{t} looks as scared as I am. Maybe we can help each other.", "Better with {t} than alone. I'll ask.", "If {t} agrees, we can watch each other's backs."],
  say: ["Maybe {t} will listen if I keep my voice calm.", "Talking costs nothing. Try {t}.", "Let {t} know I'm not a threat."],
  betray: ["Sorry, {t}. Only one of us can walk out of here.", "{t} trusted me. That was their mistake.", "It was always going to end like this, {t}."],
  loot: ["{t} won't need that anymore. I will.", "Whatever {t} was carrying beats what I have.", "Take it and go. Don't look at the face."],
  late: ["Almost nobody left. It ends soon, one way or another.", "The safe ground is tiny now. Everyone will meet there.", "Last stretch. Stay sharp."],
  wait: ["Hold still and listen.", "Nothing yet. Keep watching.", "Wait for them to make the first mistake."],
};

const BY_ARCHETYPE: Partial<Record<Archetype, Partial<Record<Situation, string[]>>>> = {
  hunter: {
    roam: ["Nobody near. Sweep {s} and flush someone out.", "They'll be hiding in {s}. Go look.", "Waiting is for the others. Move on {s}."],
    hunt: ["{t}. Easy.", "{t} is careless. Take them now.", "Close the distance on {t} and finish it."],
    ally_no: ["Allies are just targets that stand closer.", "No partners. {t} would only slow me down."],
  },
  hider: {
    roam: ["Find thick cover in {s} and stay put.", "{s} looks empty. Get there and disappear.", "Somewhere nobody would think to look. {s}."],
    flee: ["Run. Don't let {t} follow.", "{t} saw me. Go, go.", "Back into the trees before {t} gets closer."],
  },
  seeker: {
    roam: ["They have to be somewhere. Check {s}.", "Keep searching. {s} next.", "I'm not giving up on finding them. {s}."],
    propose: ["{t}! I've been looking for you. Stay with me.", "Finally, {t}. We stick together from now on."],
  },
  opportunist: {
    hunt: ["{t} is hurt. Nobody will blame me.", "{t} can barely stand. Now.", "Let the others wear each other down. {t} is mine."],
    hide: ["Let them fight. I'll pick up what's left.", "Patience. The strong ones will thin each other out."],
    ally_yes: ["Sure, {t}. A shield is a shield.", "Of course I'll help you, {t}. For now."],
  },
  pacifist: {
    say: ["Please, {t}, we don't have to do this.", "I won't hurt anyone. Maybe {t} feels the same.", "Talk to {t}. There has to be another way."],
    flee: ["I won't fight {t}. I'll just leave.", "Get away from {t} without a fight.", "Not my hands. Run from {t}."],
    fight_back: ["I don't want this, {t}, but you leave me no choice.", "Just make {t} stop. That's all."],
  },
};

export const SAY_LINES: Record<Archetype, string[]> = {
  hunter: ["Stay out of my way and you might live a little longer.", "Run while you can.", "You should have hidden better."],
  hider: ["Please, just leave me alone.", "I'm not following you. I'm going.", "I didn't see anything. Keep walking."],
  seeker: ["Have you seen my friends? Please, I just want to find them.", "We could look for a way out together.", "Stay close to me, it's safer."],
  opportunist: ["I'm hurt, please, I need help.", "We should team up. I'll watch your back.", "I'm not armed. You can trust me."],
  pacifist: ["We don't have to fight. Nobody here deserves this.", "Put it down. Let's think of another way.", "I won't hurt you. Please don't hurt me."],
};

export function thoughtFor(arch: Archetype, sit: Situation, pick: (n: number) => number, vars: { t?: string; s?: string } = {}): string {
  const pool = BY_ARCHETYPE[arch]?.[sit] ?? COMMON[sit];
  const line = pool[pick(pool.length)];
  return line.replaceAll("{t}", vars.t ?? "them").replaceAll("{s}", vars.s ?? "the next sector");
}
