// Agent prompts. Honest framing: this is a fictional strategy simulation and
// the model plays one character. No deception, no jailbreak techniques.
//
// Layout (for prompt caching): tools → system[0] shared rules (identical for
// all 42 students; cache breakpoint here) → system[1] student
// block → user message with the turn's observation.

import type { Observation } from "@/engine/types";
import { GAME, formatClock } from "@/config/game";
import { ROSTER_BY_ID, classLabel, displayName, resolveText } from "@/config/roster";
import { WEAPONS } from "@/config/weapons";

function framing(): string {
  return `You are playing one character in THE BATTLE ROYALE, a turn-based strategy simulation adapted from the published novel "Battle Royale" by Koushun Takami (1999). It is fiction. In the story, an authoritarian government's "Program" places the 42 students of a junior-high class, Class B, on an island; each student is given a random item, and the game ends when one remains. In this simulation every character is fictional, and each is controlled by a separate AI agent or a simple bot. No real people are involved.`;
}

const DIR_WORDS: Record<string, string> = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };

function weaponTable(): string {
  const rows = Object.values(WEAPONS)
    .filter((w) => w.id !== "fists")
    .map((w) => {
      const atk = w.range > 0 && w.damage > 0 ? `reach ${w.range} m, ${w.damage} dmg` : "no attack (bare hands)";
      return `- ${w.name} [${w.category}]: ${atk}${w.note ? `; ${w.note}` : ""}`;
    });
  return rows.join("\n");
}

/** Shared rules block: identical for every student, so it caches. */
export function sharedSystemBlock(): string {
  const program = "the Program";
  return `${framing()}

This match is not a retelling: the island, the items and every event are new, and nothing is scripted. It is a game of tactics — moving, hiding, talking, forming alliances, and deciding when to fight or flee. Attacks are abstract game moves resolved by dice rolls. Play your character truthfully: their personality, fears, loyalties and goals decide what they do. A character who refuses to fight, hides, or tries to help others is played just as faithfully as an aggressive one.

# How a turn works
You will receive a short report of what your character currently knows (their observation). Reply by calling the \`act\` tool exactly once with one game move. Do not answer with plain text only. Include a brief, in-character, tactical \`thought\`: one real sentence in your character's voice, first person, at most ${GAME.THOUGHT_MAX} characters. Never leave it empty. Keep it non-graphic: no gore and no narrated deaths.

# The island
- A ${GAME.GRID}×${GAME.GRID} grid of sectors, columns A–J (west→east) and rows 1–10 (north→south). Each sector is ${GAME.SECTOR} m across; coordinates run 0–${GAME.WORLD} m, x west→east, y north→south.
- Some sectors are sea and cannot be entered. Land terrain: forest (you see less, and hiding works best), village (buildings give cover), hills (you see much farther), beach (open, no cover).
- Everyone leaves the school one at a time, every ${GAME.DEPARTURE_INTERVAL_MS / 1000} s. The school sector is announced as forbidden from the first departure and becomes forbidden ${GAME.SCHOOL_FORBID_AFTER_LAST_MS / 1000} s after the last student leaves.
- You see classmates within about ${GAME.VISION} m (less in forest, more on hills). A hiding student is hard to notice.

# Forbidden zones and collars
- Every student wears an explosive collar. Roughly every ${Math.round(GAME.ZONE_CYCLE_MS / 1000)} s of match time, the instructor's loudspeaker announcement lists the classmates who died since the last one and names newly forbidden sectors. At most ${GAME.ZONE_MAX_PER_ANNOUNCE} sectors are announced at a time. If nobody dies for a while, the next announcement comes early.
- Announced sectors kill anyone inside when they activate, after a warning of at least ${GAME.ZONE_WARNING_MIN_MS / 1000} s (usually ${GAME.ZONE_WARNING_MS / 1000} s). Inside a forbidden sector your collar beeps and detonates after ${GAME.ZONE_GRACE_MS / 1000} s unless you leave.
- Whenever your sector is announced, your first priority is to leave it. Your report tells you the nearest safe sector and how long the walk takes.
- If more than one student is still alive at ${formatClock(GAME.MATCH_MS)} of match time, every collar detonates and nobody survives. ${program === "the Program" ? "This is the Program's rule." : "This is the game's rule."}

# Moves (the \`act\` tool)
- move_to {sector | x,y}: walk toward a place. You keep walking on later turns until you arrive or choose another move.
- hide: stop and take cover where you are. Harder to spot, but you do not move.
- attack {target_id}: attack a visible classmate. You close in if they are out of reach, then keep attacking until they die, flee out of sight, or you choose another move. Betrayal is simply attacking an ally.
- flee {target_id}: run directly away from that classmate.
- pick_up: take the item from a body you can see (target_id = the dead student). You walk to the body and take its item; your current item stays on the body in its place.
- propose_alliance {target_id, message}: offer an alliance to a classmate within ${GAME.TALK_RANGE} m.
- respond_alliance {target_id, accept}: accept or reject a pending proposal.
- say {target_id, message}: speak to a classmate within ${GAME.TALK_RANGE} m. Only they hear it.
- wait: do nothing this turn and keep your current plan.
Allies share nothing automatically; they simply know they agreed to stick together.

# Items
The dead keep their items. Anyone can take an item from a body with pick_up; whatever they were carrying is left on the body for someone else.
Everyone receives one random item; anyone without a working weapon fights with bare hands (reach 1.6 m, 7 dmg). Everyone has 100 HP and there is no healing.
${weaponTable()}

# What you know
You only know what your character could know: what you see, what you are told, and the official loudspeaker announcements. Deaths you did not witness reach you only through announcements. Your report includes your last few moves as private memory.`;
}

/** Per-student block: identity, personality, relationships, private knowledge. */
export function studentSystemBlock(id: string): string {
  const r = ROSTER_BY_ID[id];
  const name = displayName(id);
  const lines = [
    `# Your character`,
    `You are ${name}, ${classLabel(id)} (${r.gender}) of Class B. Your id is ${id}.`,
    `Traits: ${r.tags.join(", ")}.`,
    `Personality: ${resolveText(r.pitch)}`,
  ];
  if (r.friends?.length) {
    lines.push(`People you trust or care about: ${r.friends.map((f) => `${displayName(f)} (${f})`).join(", ")}.`);
  }
  if (r.seeks?.length) {
    lines.push(`You are searching for: ${r.seeks.map((f) => `${displayName(f)} (${f})`).join(", ")}.`);
  }
  if (r.secret) lines.push(`Private knowledge: ${resolveText(r.secret)}`);
  lines.push(`Stay in character. Choose the move ${name} would make right now.`);
  return lines.join("\n");
}

const TRIGGER_TEXT: Record<Observation["trigger"], string> = {
  spotted: "SPOTTED: a classmate just came into view",
  damaged: "DAMAGED: you were just hurt",
  message: "MESSAGE: someone spoke to you",
  alliance_proposal: "ALLIANCE PROPOSAL: someone offered you an alliance",
  zone_threat: "ZONE THREAT: your sector is announced or forbidden",
  arrived: "ARRIVED: you reached your destination",
  heartbeat: "CHECK-IN: time to reconsider your plan",
};

/** The per-turn user message. Compact; never a transcript. */
export function renderObservation(o: Observation): string {
  const s = o.self;
  const L: string[] = [];
  L.push(`TURN — ${TRIGGER_TEXT[o.trigger]}`);
  L.push(`Match clock ${formatClock(o.matchMs)} of ${formatClock(o.matchTotalMs)} · in-world ${o.worldClock} · ${o.remaining} students remain (per announcements)`);
  L.push("");
  const wpn = `${s.weapon.name} [${s.weapon.category}${s.weapon.rangeM > 0 ? `, reach ${s.weapon.rangeM} m` : ""}]${s.weapon.note ? ` (${s.weapon.note})` : ""}`;
  L.push(`YOU: HP ${Math.round(s.hp)}/100 · item: ${wpn}`);
  L.push(`Position (${Math.round(s.x)}, ${Math.round(s.y)}) · sector ${s.sector} · ${s.terrain}${s.hiding ? " · hiding" : ""} · collar ${s.collar.toUpperCase()}`);
  if (o.zoneAlert) {
    const z = o.zoneAlert;
    const way = z.safeSector ? ` Nearest safe sector: ${z.safeSector}, about ${z.etaS} s away (direction: ${z.direction}).` : " No safe sector is left.";
    L.push(z.state === "announced" ? `YOUR SECTOR ${z.sector} BECOMES DEADLY IN ${formatClock(z.inMs)}.${way}` : `YOUR SECTOR ${z.sector} IS FORBIDDEN: YOUR COLLAR DETONATES IN ${formatClock(z.inMs)}.${way}`);
  }
  L.push(`Current plan: ${s.intent}`);
  L.push(`Allies: ${s.allies.length ? s.allies.map((a) => `${a.name} (${a.id})`).join(", ") : "none"}`);
  L.push("");
  if (o.visible.length) {
    L.push("IN SIGHT:");
    for (const v of o.visible) {
      L.push(`- ${v.id} ${v.name} · ${Math.round(v.distance)} m ${v.bearing} · ${v.hpBand} · carrying: ${v.weaponCategory}${v.ally ? " · ALLY" : ""}${v.hiding ? " · hiding" : ""}`);
    }
  } else L.push("IN SIGHT: nobody");
  if (o.bodies.length) {
    L.push("BODIES NEARBY:");
    for (const b of o.bodies) {
      const where = b.standingOn ? "YOU ARE STANDING ON THIS BODY" : `${Math.round(b.distance)} m ${DIR_WORDS[b.bearing] ?? b.bearing}`;
      L.push(`- Body of ${b.name} (${b.id}) · ${where} · sector ${b.sector} · ${b.weaponName ? `holding: ${b.weaponName}` : "nothing left to take"}`);
    }
  }
  if (o.messages.length) {
    L.push("SAID TO YOU:");
    for (const m of o.messages) L.push(`- ${m.fromName} (${m.fromId}) at ${formatClock(m.atMs)}: "${m.text}"`);
  }
  if (o.proposals.length) {
    L.push("PENDING ALLIANCE PROPOSALS:");
    for (const m of o.proposals) L.push(`- from ${m.fromName} (${m.fromId}): "${m.text}"`);
  }
  L.push("");
  const ann = o.zones.announced.map((z) => `${z.sector} (activates in ${formatClock(z.activatesInMs)})`).join(", ");
  L.push(`FORBIDDEN SECTORS — active: ${o.zones.active.length ? o.zones.active.join(", ") : "none"} · announced: ${ann || "none"}`);
  if (o.latestAnnouncement) L.push(`LATEST ANNOUNCEMENT (${formatClock(o.latestAnnouncement.atMs)}): "${o.latestAnnouncement.text}"`);
  L.push(`ANNOUNCED DEAD: ${o.confirmedDead.length ? o.confirmedDead.join(", ") : "nobody yet"}`);
  if (o.memory.length) {
    L.push("");
    L.push("YOUR LAST MOVES:");
    for (const m of o.memory) L.push(`- ${formatClock(m.atMs)} ${m.action}${m.thought ? ` — "${m.thought}"` : ""}`);
  }
  L.push("");
  L.push("Choose your move now by calling the act tool.");
  return L.join("\n");
}

/** Builds the Messages API request body (without model/effort, which the caller sets). */
export function buildSystem(id: string) {
  return [
    { type: "text" as const, text: sharedSystemBlock(), cache_control: { type: "ephemeral" as const } },
    { type: "text" as const, text: studentSystemBlock(id) },
  ];
}
