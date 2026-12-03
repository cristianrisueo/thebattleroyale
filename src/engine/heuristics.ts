// Heuristic bots: the no-AI mode and the fallback for every failed LLM call.
// Five archetypes, decided from the same Observation an LLM agent would get
// (plus the student's own roster entry). All randomness from match.botRng.

import { GAME } from "@/config/game";
import { ROSTER_BY_ID } from "@/config/roster";
import { WEAPONS, attackProfile } from "@/config/weapons";
import { SECTOR_BY_NAME, playableSectors, sectorAt } from "./map";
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
  const late = o.matchMs > 5.5 * 60_000 || o.remaining <= 4;
  const endgame = o.matchMs > 4.5 * 60_000;
  const safe = safeSectorsFor(o);
  const others = o.visible.filter((v) => !v.ally && v.weaponCategory !== "unknown");
  const threatening = (v: VisibleStudent) => v.weaponCategory === "firearm" || v.weaponCategory === "melee" || v.weaponCategory === "thrown";
  const myRange = attackProfile(st.weapon).range;

  // 1) Zone threat: leave forbidden / soon-forbidden ground first.
  const urgent = new Set([...o.zones.active, ...o.zones.announced.filter((z) => z.activatesInMs < 30_000).map((z) => z.sector)]);
  if (urgent.has(self.sector) && safe.length) {
    const target = nearestSector(safe, self.x, self.y);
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
  if (!others.length && o.matchMs > 6 * 60_000) {
    const ally = o.visible.find((v) => v.ally);
    const patience = arch === "pacifist" ? 6.4 * 60_000 : arch === "seeker" ? 6.2 * 60_000 : 6 * 60_000;
    if (ally && o.matchMs > patience) return { action: "attack", target_id: ally.id, thought: T("betray", { t: ally.name }) };
  }

  // 5) Someone in sight.
  if (others.length) {
    const near = others[0];
    const weakest = [...others].sort((a, b) => HP_RANK[b.hpBand] - HP_RANK[a.hpBand] || a.distance - b.distance)[0];
    const friendInSight = others.find((v) => friends.has(v.id));
    const dangerClose = others.find((v) => threatening(v) && v.distance < 40);

    // Everyone gets desperate at the very end.
    if (late && (armedSelf || HP_RANK[near.hpBand] >= 1 || o.matchMs > 6 * 60_000) && (arch !== "pacifist" || o.remaining <= 3 || o.matchMs > 6 * 60_000)) {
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

  // 6) Loot: a better item on a body nearby.
  const myW = WEAPONS[st.weapon];
  const body = o.bodies.find((b) => b.weaponName && b.distance < 90);
  if (body && myW.ticks <= 3 && arch !== "pacifist") {
    const bw = m.get(body.id).bodyWeapon;
    if (bw && WEAPONS[bw].ticks > myW.ticks) return { action: "pick_up", target_id: body.id, thought: T("loot", { t: body.name }) };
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

/** Synchronous controller for the no-AI mode and headless balance runs. */
export class HeuristicController implements Controller {
  request(match: Match, req: DecisionRequest): void {
    const act = heuristicDecide(match, req.id, req.observation);
    match.applyDecision(req.id, act, { outcome: "heuristic", source: "heuristic", trigger: req.trigger });
  }
}
