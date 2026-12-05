// Heuristic bots: the no-AI mode and the fallback for every failed LLM call.
// Five archetypes, decided from the same Observation an LLM agent would get
// (plus the student's own roster entry). All randomness from match.botRng.

import { GAME, phaseAt } from "@/config/game";
import { ROSTER_BY_ID } from "@/config/roster";
import { WEAPONS, attackProfile } from "@/config/weapons";
import { SCHOOL, SECTOR_BY_NAME, playableSectors, sectorAt, walkablePointIn } from "./map";
import type { Controller, DecisionRequest, Match } from "./match";
import { SAY_LINES, thoughtFor, type Situation } from "./thoughts";
import type { ActInput, Archetype, Observation, StudentId, VisibleStudent } from "./types";

const HP_RANK: Record<string, number> = { unhurt: 0, "lightly wounded": 1, "badly wounded": 2, "near death": 3 };

function safeSectorsFor(o: Observation): string[] {
  const danger = new Set([...o.zones.active, ...o.zones.announced.map((z) => z.sector)]);
  return playableSectors().map((s) => s.name).filter((n) => !danger.has(n));
}

function centroid(names: string[]): { x: number; y: number } {
  let x = 0, y = 0;
  for (const n of names) {
    x += SECTOR_BY_NAME[n].cx;
    y += SECTOR_BY_NAME[n].cy;
  }
  return { x: x / Math.max(1, names.length), y: y / Math.max(1, names.length) };
}

function nearestSector(names: string[], x: number, y: number, prefer?: (n: string) => number): string | null {
  let best: string | null = null;
  let bd = Infinity;
  for (const n of names) {
    const s = SECTOR_BY_NAME[n];
    const d = Math.hypot(s.cx - x, s.cy - y) - (prefer ? prefer(n) : 0);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return best;
}

export function heuristicDecide(m: Match, id: StudentId, o: Observation): ActInput {
  const rng = m.botRng;
  const me = ROSTER_BY_ID[id];
  const arch: Archetype = me.archetype;
  const st = m.get(id);
  const pick = (n: number) => rng.int(n);
  const T = (sit: Situation, vars: { t?: string; s?: string } = {}) => thoughtFor(arch, sit, pick, vars);
  const self = o.self;
  const armedSelf = attackProfile(st.weapon).id !== "fists";
  const friends = new Set([...(me.friends ?? []), ...(me.seeks ?? [])]);
  const late = o.matchMs > phaseAt(GAME.PHASE.late) || o.remaining <= 4;
  const endgame = o.matchMs > phaseAt(GAME.PHASE.endgame);
  const desperate = phaseAt(GAME.PHASE.desperate);
  const safe = safeSectorsFor(o);
  const others = o.visible.filter((v) => !v.ally && v.weaponCategory !== "unknown");
  const threatening = (v: VisibleStudent) => v.weaponCategory === "firearm" || v.weaponCategory === "melee" || v.weaponCategory === "thrown";
  const myRange = attackProfile(st.weapon).range;

  // 1) Zone threat: leaving an announced or forbidden sector comes first, always.
  if (o.zoneAlert && safe.length) {
    const target = o.zoneAlert.safeSector && safe.includes(o.zoneAlert.safeSector) ? o.zoneAlert.safeSector : nearestSector(safe, self.x, self.y);
    if (target) return { action: "move_to", sector: target, thought: T("zone", { s: target }) };
  }

  // 2) Pending alliance proposals.
  if (o.proposals.length) {
    const p = o.proposals[0];
    const isFriend = friends.has(p.fromId);
    const pAccept: Record<Archetype, number> = { hunter: 0.15, hider: 0.35, seeker: 0.85, opportunist: 0.9, pacifist: 0.9 };
    const accept = isFriend || (!late && rng.chance(pAccept[arch]));
    return { action: "respond_alliance", target_id: p.fromId, accept, thought: T(accept ? "ally_yes" : "ally_no", { t: p.fromName }) };
  }

  // 3) Just got hurt: fight back or run.
  if (o.trigger === "damaged" && st.lastAttacker) {
    const attacker = o.visible.find((v) => v.id === st.lastAttacker);
    if (attacker) {
      const brave = late || (arch === "hunter" ? self.hp > 25 : arch !== "pacifist" && self.hp > 40);
      if (armedSelf && brave) return { action: "attack", target_id: attacker.id, thought: T("fight_back", { t: attacker.name }) };
      return { action: "flee", target_id: attacker.id, thought: T("flee", { t: attacker.name }) };
    }
  }

  // 4) Opportunist betrayal: a wounded ally, or the very end.
  if (arch === "opportunist" && armedSelf) {
    const victim = o.visible.find((v) => v.ally && (HP_RANK[v.hpBand] >= 2 || o.remaining <= 4));
    if (victim && victim.distance <= Math.max(myRange * 1.5, 25)) return { action: "attack", target_id: victim.id, thought: T("betray", { t: victim.name }) };
  }

  // 4b) The very end: only allies left in sight, and only one can walk out.
  if (!others.length && o.matchMs > desperate) {
    const ally = o.visible.find((v) => v.ally);
    const patience = arch === "pacifist" ? phaseAt(GAME.PHASE.patiencePacifist) : arch === "seeker" ? phaseAt(GAME.PHASE.patienceSeeker) : desperate;
    if (ally && o.matchMs > patience) return { action: "attack", target_id: ally.id, thought: T("betray", { t: ally.name }) };
  }

  // 5) Someone in sight.
  if (others.length) {
    const near = others[0];
    const weakest = [...others].sort((a, b) => HP_RANK[b.hpBand] - HP_RANK[a.hpBand] || a.distance - b.distance)[0];
    const friendInSight = others.find((v) => friends.has(v.id));
    const dangerClose = others.find((v) => threatening(v) && v.distance < 40);

    // Everyone gets desperate at the very end.
    if (late && (armedSelf || HP_RANK[near.hpBand] >= 1 || o.matchMs > desperate) && (arch !== "pacifist" || o.remaining <= 3 || o.matchMs > desperate)) {
      return { action: "attack", target_id: near.id, thought: T(arch === "pacifist" ? "fight_back" : "hunt", { t: near.name }) };
    }
    if (friendInSight && arch !== "hunter" && !late) {
      if (friendInSight.distance <= GAME.TALK_RANGE) return { action: "propose_alliance", target_id: friendInSight.id, thought: T("propose", { t: friendInSight.name }) };
      const s = sectorAt(m.get(friendInSight.id).x, m.get(friendInSight.id).y).name;
      return { action: "move_to", sector: s, thought: T("propose", { t: friendInSight.name }) };
    }
    switch (arch) {
      case "hunter": {
        // Wounded hunters back off and recover their nerve before the next kill.
        if (self.hp <= 30 && dangerClose) return { action: "flee", target_id: dangerClose.id, thought: T("flee", { t: dangerClose.name }) };
        if (armedSelf) return { action: "attack", target_id: weakest.id, thought: T("hunt", { t: weakest.name }) };
        if (!threatening(near) || HP_RANK[near.hpBand] >= 2) return { action: "attack", target_id: near.id, thought: T("hunt", { t: near.name }) };
        break;
      }
      case "opportunist": {
        const prey = others.find((v) => HP_RANK[v.hpBand] >= 2 || v.weaponCategory === "unarmed");
        if (armedSelf && (prey || endgame)) {
          const t = prey ?? near;
          return { action: "attack", target_id: t.id, thought: T("hunt", { t: t.name }) };
        }
        if (dangerClose) return { action: "flee", target_id: dangerClose.id, thought: T("flee", { t: dangerClose.name }) };
        if (near.distance <= GAME.TALK_RANGE && rng.chance(0.35)) return { action: "propose_alliance", target_id: near.id, thought: T("propose", { t: near.name }) };
        break;
      }
      case "seeker": {
        if (dangerClose) return { action: "flee", target_id: dangerClose.id, thought: T("flee", { t: dangerClose.name }) };
        if (near.distance <= GAME.TALK_RANGE && rng.chance(0.4)) return { action: "propose_alliance", target_id: near.id, thought: T("propose", { t: near.name }) };
        if (armedSelf && endgame) return { action: "attack", target_id: near.id, thought: T("hunt", { t: near.name }) };
        break;
      }
      case "hider": {
        if (near.distance < 45 || (dangerClose && !self.hiding)) return { action: "flee", target_id: near.id, thought: T("flee", { t: near.name }) };
        if (armedSelf && endgame && near.distance <= myRange) return { action: "attack", target_id: near.id, thought: T("fight_back", { t: near.name }) };
        return { action: "hide", thought: T("hide") };
      }
      case "pacifist": {
        if (dangerClose) return { action: "flee", target_id: dangerClose.id, thought: T("flee", { t: dangerClose.name }) };
        if (near.distance <= GAME.TALK_RANGE && rng.chance(0.5)) {
          const line = SAY_LINES.pacifist[pick(SAY_LINES.pacifist.length)];
          return { action: "say", target_id: near.id, message: line, thought: T("say", { t: near.name }) };
        }
        break;
      }
    }
    // Some flavor talk at close range.
    if (near.distance <= GAME.TALK_RANGE && rng.chance(0.15)) {
      const line = SAY_LINES[arch][pick(SAY_LINES[arch].length)];
      return { action: "say", target_id: near.id, message: line, thought: T("say", { t: near.name }) };
    }
  }

  // 6) Loot: an upgrade on a body nearby, when the area looks safe enough for the archetype.
  // Hunters and opportunists loot eagerly; hiders want a clear upgrade and nobody near; pacifists rarely.
  const myW = WEAPONS[st.weapon];
  const L = LOOT[arch];
  const threatNear = o.visible.some((v) => !v.ally && v.distance < L.safeM);
  if (!threatNear) {
    for (const b of o.bodies) {
      if (!b.weaponName || b.distance > L.reach) continue;
      const bw = m.get(b.id).bodyWeapon;
      if (bw && WEAPONS[bw].ticks - myW.ticks >= L.gain && rng.chance(L.chance)) return { action: "pick_up", target_id: b.id, thought: T("loot", { t: b.name }) };
    }
  }

  // 7) Nobody around: archetype routine. Late in the game, everyone drifts toward the remaining safe ground.
  if (!safe.length) return { action: "wait", thought: T("wait") };
  const c = centroid(safe);
  if (late) {
    // Converge on the middle of what is left: the last few will meet there.
    const tx = c.x + rng.range(-12, 12), ty = c.y + rng.range(-12, 12);
    if (Math.hypot(tx - self.x, ty - self.y) > 15) return { action: "move_to", x: Math.round(tx), y: Math.round(ty), thought: T("late") };
    return { action: "wait", thought: T("wait") };
  }
  if (endgame) {
    const target = nearestSector(safe, c.x, c.y);
    const here = self.sector;
    if (target && target !== here && (arch !== "hider" || !safe.includes(here) || late)) {
      return { action: "move_to", sector: target, thought: T("late") };
    }
    if (arch === "hider" || arch === "pacifist") return self.hiding ? { action: "wait", thought: T("wait") } : { action: "hide", thought: T("hide") };
    const roam = rng.pick(safe);
    return { action: "move_to", sector: roam, thought: T("late") };
  }

  const isDepart = st.decisions === 0;
  const coverBonus = (n: string) => (SECTOR_BY_NAME[n].terrain === "forest" || SECTOR_BY_NAME[n].terrain === "hills" ? 60 : 0);
  switch (arch) {
    case "hider":
    case "pacifist": {
      if (!isDepart && (self.terrain === "forest" || self.terrain === "hills" || self.terrain === "village") && safe.includes(self.sector)) {
        return self.hiding ? { action: "wait", thought: T("wait") } : { action: "hide", thought: T("hide") };
      }
      // A cover sector at some distance from the school.
      const cands = safe.filter((n) => coverBonus(n) > 0);
      const pool = cands.length ? cands : safe;
      const target = rng.pick(pool.slice().sort((a, b) => Math.hypot(SECTOR_BY_NAME[a].cx - self.x, SECTOR_BY_NAME[a].cy - self.y) - Math.hypot(SECTOR_BY_NAME[b].cx - self.x, SECTOR_BY_NAME[b].cy - self.y)).slice(isDepart ? 3 : 0, isDepart ? 10 : 5));
      return { action: "move_to", sector: target, thought: T(isDepart ? "depart" : "roam", { s: target }) };
    }
    case "opportunist": {
      if (!isDepart && rng.chance(0.5) && safe.includes(self.sector)) return self.hiding ? { action: "wait", thought: T("wait") } : { action: "hide", thought: T("hide") };
      const target = rng.pick(safe);
      return { action: "move_to", sector: target, thought: T(isDepart ? "depart" : "roam", { s: target }) };
    }
    case "hunter": {
      // Hunters drift toward the middle of the safe area, where paths cross.
      const near = safe.filter((n) => Math.hypot(SECTOR_BY_NAME[n].cx - c.x, SECTOR_BY_NAME[n].cy - c.y) < 260);
      const target = rng.pick(near.length ? near : safe);
      return { action: "move_to", sector: target, thought: T(isDepart ? "depart" : "roam", { s: target }) };
    }
    case "seeker":
    default: {
      const target = rng.pick(safe);
      return { action: "move_to", sector: target, thought: T(isDepart ? "depart" : "roam", { s: target }) };
    }
  }
}

/** Looting by archetype: how far they go for a body, how much better the item must be, how clear the area must be (m), how often. */
const LOOT: Record<string, { reach: number; gain: number; safeM: number; chance: number }> = {
  hunter: { reach: 160, gain: 1, safeM: 0, chance: 1 },
  opportunist: { reach: 120, gain: 1, safeM: 40, chance: 0.6 },
  seeker: { reach: 80, gain: 2, safeM: 70, chance: 0.3 },
  hider: { reach: 60, gain: 2, safeM: 90, chance: 0.3 },
  pacifist: { reach: 40, gain: 3, safeM: 120, chance: 0.2 },
};

/**
 * Scripted exit from the school (no decision involved): a destination that suits
 * the archetype, spread around the compass by departure order so the class
 * scatters. Hunters head for the middle of the island, hiders and pacifists for
 * forest or hills, seekers toward a friend who already left, opportunists anywhere.
 */
export function exitDestination(m: Match, id: StudentId): { sector: string; x: number; y: number } {
  const rng = m.botRng;
  const me = ROSTER_BY_ID[id];
  const order = m.departureOrder.indexOf(id);
  const heading = order * 2.399963 + rng.range(-0.35, 0.35); // golden angle: even spread
  const danger = new Set([...m.zones.keys()]);
  const pool = playableSectors().filter((p) => p.name !== SCHOOL.name && !danger.has(p.name));
  const center = { x: GAME.WORLD / 2, y: GAME.WORLD / 2 };
  let friendAt: { x: number; y: number } | null = null;
  if (me.archetype === "seeker") {
    for (const f of [...(me.seeks ?? []), ...(me.friends ?? [])]) {
      const o = m.byId.get(f);
      if (o && o.alive && o.departed) {
        friendAt = { x: o.intent.x, y: o.intent.y };
        break;
      }
    }
  }
  let best = pool[0];
  let bestK = -Infinity;
  for (const p of pool) {
    const dx = p.cx - SCHOOL.x, dy = p.cy - SCHOOL.y;
    const d = Math.hypot(dx, dy);
    if (d < 120) continue; // at least a sector away
    const off = Math.abs(((Math.atan2(dy, dx) - heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    let k = -off * 120 - Math.abs(d - 240) * 0.4 + rng.range(0, 40);
    const cover = p.terrain === "forest" || p.terrain === "hills";
    if (me.archetype === "hider" || me.archetype === "pacifist") k += cover ? 90 : -40;
    if (me.archetype === "hunter") k += 80 - Math.hypot(p.cx - center.x, p.cy - center.y) * 0.35;
    if (me.archetype === "opportunist" && p.terrain === "village") k += 40;
    if (friendAt) k += 140 - Math.hypot(p.cx - friendAt.x, p.cy - friendAt.y) * 0.6;
    if (k > bestK) {
      bestK = k;
      best = p;
    }
  }
  const pt = walkablePointIn(best.name, best.cx + rng.range(-25, 25), best.cy + rng.range(-25, 25)) ?? { x: best.cx, y: best.cy };
  return { sector: best.name, x: pt.x, y: pt.y };
}

/** Synchronous controller for the no-AI mode and headless balance runs. */
export class HeuristicController implements Controller {
  request(match: Match, req: DecisionRequest): void {
    const act = heuristicDecide(match, req.id, req.observation);
    match.applyDecision(req.id, act, { outcome: "heuristic", source: "heuristic", trigger: req.trigger, observation: req.observation });
  }
}
