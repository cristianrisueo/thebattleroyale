// The match: a fixed-timestep simulation (20 Hz) of 42 students on the island.
// Pure TS, no DOM. Decisions come from a Controller (heuristic bots or LLM
// agents); the engine only asks, validates and executes. Everything the
// spectator can see is emitted as an event (see events.ts / docs/EVENTS.md).

import { GAME, worldClock } from "@/config/game";
import { ISSUABLE, WEAPONS, attackProfile, type WeaponId } from "@/config/weapons";
import { ROSTER, ROSTER_BY_ID, displayName } from "@/config/roster";
import { SCHOOL, SECTOR_BY_NAME, isWalkable, playableSectors, sectorAt, terrainAt, walkablePointIn, type SectorInfo } from "./map";
import { Rng } from "./rng";
import type { DeathCause, DecisionOutcome, GameEvent, GameEventBody, ZoneReason } from "./events";
import type { ActInput, DecisionTrigger, Gender, HpBand, NamesMode, Observation, StudentId, VisibleStudent } from "./types";

export type IntentKind = "move" | "hide" | "attack" | "flee" | "pickup" | "wait";

export interface Intent {
  kind: IntentKind;
  x: number;
  y: number;
  targetId?: StudentId;
  label: string;
  since: number;
}

export interface StudentState {
  id: StudentId;
  idx: number;
  gender: Gender;
  number: number;
  weapon: WeaponId;
  hp: number;
  x: number;
  y: number;
  alive: boolean;
  departed: boolean;
  departAt: number;
  hiding: boolean;
  stunnedUntil: number;
  cooldownUntil: number;
  kills: number;
  allies: Set<StudentId>;
  intent: Intent;
  /** Students currently in sight (ids). */
  seen: Set<StudentId>;
  /** Last time each other student was in sight, for losing track of targets. */
  lastSeenAt: Map<StudentId, number>;
  lastAttacker: StudentId | null;
  grudges: Set<StudentId>;
  // Decisions
  pending: boolean;
  lastDecisionAt: number;
  queuedTrigger: DecisionTrigger | null;
  decisions: number;
  memory: { atMs: number; action: string; thought: string }[];
  inbox: { fromId: StudentId; text: string; atMs: number }[];
  proposals: { fromId: StudentId; atMs: number }[];
  thought: { text: string; atMs: number; source: "llm" | "heuristic" } | null;
  lastSaid: { to: StudentId; text: string; atMs: number } | null;
  // Death
  cause?: DeathCause;
  killedBy?: StudentId;
  killedWith?: WeaponId;
  deathMs?: number;
  deathSector?: string;
  /** Weapon left on the body (for pick_up). */
  bodyWeapon: WeaponId | null;
  // Collar
  collar: "armed" | "beeping" | "detonated";
  beepSince: number;
  // Movement bookkeeping
  stuckSince: number;
  lastProgressD: number;
}

export interface ZoneState {
  sector: string;
  state: "announced" | "active";
  activatesAt: number;
  reason: ZoneReason;
}

export interface DecisionRequest {
  id: StudentId;
  trigger: DecisionTrigger;
  observation: Observation;
  atMs: number;
}

export interface DecisionMeta {
  outcome: DecisionOutcome;
  source: "llm" | "heuristic";
  trigger: DecisionTrigger;
  latencyMs?: number;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costUsd?: number;
  detail?: string;
}

export interface Controller {
  /** Called when a student needs a decision. Must eventually call match.applyDecision (sync or async). */
  request(match: Match, req: DecisionRequest): void;
}

export interface MatchOptions {
  seed: string;
  namesMode: NamesMode;
  aiEnabled?: boolean;
  model?: string | null;
  effort?: string | null;
  speaker?: string;
}

const TRIGGER_PRIORITY: Record<DecisionTrigger, number> = {
  damaged: 7,
  alliance_proposal: 6,
  message: 5,
  spotted: 4,
  zone_threat: 3,
  arrived: 2,
  heartbeat: 1,
};

const BEARINGS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];

export function bearing(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx); // y grows southward
  const idx = Math.round(a / (Math.PI / 4));
  return BEARINGS[(idx + 8) % 8];
}

export function hpBand(hp: number): HpBand {
  if (hp > 75) return "unhurt";
  if (hp > 45) return "lightly wounded";
  if (hp > 20) return "badly wounded";
  return "near death";
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export class Match {
  readonly seed: string;
  readonly namesMode: NamesMode;
  readonly aiEnabled: boolean;
  readonly speaker: string;
  /** Engine randomness (weapons, departures, combat rolls, zones). */
  readonly rng: Rng;
  /** Separate stream for the heuristic bots, so LLM matches keep identical weapons/zones. */
  readonly botRng: Rng;
  readonly students: StudentState[];
  readonly byId: Map<StudentId, StudentState>;
  readonly departureOrder: StudentId[];
  readonly zones = new Map<string, ZoneState>();
  readonly events: GameEvent[] = [];
  t = 0;
  ended = false;
  winnerId: StudentId | null = null;
  endReason: "winner" | "collars" | "all_dead" | null = null;
  controller: Controller | null = null;

  private seq = 0;
  private acc = 0;
  private tick = 0;
  private listeners: ((e: GameEvent) => void)[] = [];
  private zoneQueue: string[];
  private finalSector: string;
  private lastDeathAt = 0;
  private lastDepartureAt: number;
  private schoolForbidden = false;
  private deadSinceAnnouncement: StudentId[] = [];
  private announcedDead: StudentId[] = [];
  private latestAnnouncement: { atMs: number; text: string } | null = null;
  private schedule: { at: number; kind: "announce" | "activate"; reason: ZoneReason; count?: number; keep?: number; sectors?: string[] }[] = [];

  constructor(opts: MatchOptions) {
    this.seed = opts.seed;
    this.namesMode = opts.namesMode;
    this.aiEnabled = !!opts.aiEnabled;
    this.speaker = opts.speaker ?? (opts.namesMode === "original" ? "Instructor Sakamochi" : "The Instructor");
    this.rng = new Rng(`engine:${opts.seed}`);
    this.botRng = new Rng(`bots:${opts.seed}`);

    // Weapons: seeded, weighted by rarity.
    const weapons: Record<StudentId, WeaponId> = {};
    for (const r of ROSTER) weapons[r.id] = this.rng.weighted(ISSUABLE, (w) => WEAPONS[w].weight);

    // Departure order: seeded shuffle.
    this.departureOrder = this.rng.shuffle(ROSTER.map((r) => r.id));
    const departIdx = new Map(this.departureOrder.map((id, i) => [id, i]));
    this.lastDepartureAt = GAME.DEPARTURE_START_MS + (ROSTER.length - 1) * GAME.DEPARTURE_INTERVAL_MS;

    this.students = ROSTER.map((r, idx) => ({
      id: r.id,
      idx,
      gender: r.gender,
      number: r.number,
      weapon: weapons[r.id],
      hp: GAME.HP,
      x: SCHOOL.x,
      y: SCHOOL.y,
      alive: true,
      departed: false,
      departAt: GAME.DEPARTURE_START_MS + departIdx.get(r.id)! * GAME.DEPARTURE_INTERVAL_MS,
      hiding: false,
      stunnedUntil: 0,
      cooldownUntil: 0,
      kills: 0,
      allies: new Set(),
      intent: { kind: "wait", x: SCHOOL.x, y: SCHOOL.y, label: "waiting in the classroom", since: 0 },
      seen: new Set(),
      lastSeenAt: new Map(),
      lastAttacker: null,
      grudges: new Set(),
      pending: false,
      lastDecisionAt: -Infinity,
      queuedTrigger: null,
      decisions: 0,
      memory: [],
      inbox: [],
      proposals: [],
      thought: null,
      lastSaid: null,
      bodyWeapon: null,
      collar: "armed",
      beepSince: 0,
      stuckSince: 0,
      lastProgressD: Infinity,
    }));
    this.byId = new Map(this.students.map((s) => [s.id, s]));

    // Zone plan: the safe area contracts toward a seeded final sector.
    const playable = playableSectors().filter((s) => s.name !== SCHOOL.name);
    const final = this.rng.pick(playable);
    this.finalSector = final.name;
    const ranked = playable
      .filter((s) => s.name !== final.name)
      .map((s) => ({ s, k: Math.hypot(s.cx - final.cx, s.cy - final.cy) + this.rng.range(-120, 120) }))
      .sort((a, b) => b.k - a.k);
    this.zoneQueue = ranked.map((r) => r.s.name);

    for (let k = 1; k * GAME.ZONE_CYCLE_MS < GAME.ENDGAME_AT_MS; k++) {
      const at = GAME.FIRST_CYCLE_AT_MS + (k - 1) * GAME.ZONE_CYCLE_MS;
      this.schedule.push({ at: at - GAME.ZONE_WARNING_MS, kind: "announce", reason: "cycle", count: GAME.ZONES_PER_CYCLE[k] ?? 4 });
    }
    GAME.ENDGAME_KEEP.forEach((keep, i) => {
      const at = GAME.ENDGAME_AT_MS + i * GAME.ENDGAME_STEP_MS;
      this.schedule.push({ at: at - GAME.ZONE_WARNING_MS, kind: "announce", reason: "endgame", keep });
    });
    this.schedule.push({
      at: GAME.ENDGAME_AT_MS + GAME.ENDGAME_KEEP.length * GAME.ENDGAME_STEP_MS - GAME.ZONE_WARNING_MS,
      kind: "announce",
      reason: "endgame",
      keep: 0,
    });
    this.schedule.sort((a, b) => a.at - b.at);

    this.emit({
      type: "match_start",
      seed: this.seed,
      namesMode: this.namesMode,
      aiEnabled: this.aiEnabled,
      model: opts.model ?? null,
      effort: opts.effort ?? null,
      weapons,
      departureOrder: this.departureOrder,
    });
  }

  // ───────── Public API ─────────

  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  get(id: StudentId): StudentState {
    const s = this.byId.get(id);
    if (!s) throw new Error(`unknown student ${id}`);
    return s;
  }

  name(id: StudentId): string {
    return displayName(id, this.namesMode);
  }

  aliveCount(): number {
    let n = 0;
    for (const s of this.students) if (s.alive) n++;
    return n;
  }

  get phase(): "departure" | "play" | "ended" {
    if (this.ended) return "ended";
    return this.t < this.lastDepartureAt ? "departure" : "play";
  }

  /** Advance by real elapsed ms (accumulates into fixed ticks). Returns ticks run. */
  advance(ms: number, maxTicks = 40): number {
    if (this.ended) return 0;
    this.acc += ms;
    let n = 0;
    while (this.acc >= GAME.TICK_MS && n < maxTicks && !this.ended) {
      this.acc -= GAME.TICK_MS;
      this.step();
      n++;
    }
    if (n >= maxTicks) this.acc = 0;
    return n;
  }

  /** Run to the end synchronously (headless balance runs). */
  runToEnd(): void {
    while (!this.ended) this.step();
  }

  nextZone(): { sector: string; inMs: number } | null {
    let best: ZoneState | null = null;
    for (const z of this.zones.values()) if (z.state === "announced" && (!best || z.activatesAt < best.activatesAt)) best = z;
    return best ? { sector: best.sector, inMs: best.activatesAt - this.t } : null;
  }

  alliancePairs(): [StudentId, StudentId][] {
    const out: [StudentId, StudentId][] = [];
    for (const s of this.students) {
      if (!s.alive) continue;
      for (const a of s.allies) if (s.id < a && this.get(a).alive) out.push([s.id, a]);
    }
    return out;
  }

  visionRadius(s: StudentState): number {
    const terr = terrainAt(s.x, s.y);
    const wc = worldClock(this.t);
    const h = wc.hour;
    const night = h >= 20 || h < 5 ? 0.72 : h < 7 || h >= 18 ? 0.86 : 1;
    return GAME.VISION * (GAME.TERRAIN_VISION[terr] ?? 1) * (WEAPONS[s.weapon].visionBonus ?? 1) * night;
  }

  // ───────── Observation ─────────

  observe(id: StudentId, trigger: DecisionTrigger): Observation {
    const s = this.get(id);
    const vr = this.visionRadius(s);
    const tracker = WEAPONS[s.weapon].trackerRange ?? 0;
    const visible: VisibleStudent[] = [];
    for (const o of this.students) {
      if (o.id === s.id || !o.alive || !o.departed) continue;
      const d = dist(s, o);
      const inSight = s.seen.has(o.id);
      const tracked = !inSight && tracker > 0 && d <= tracker;
      if (!inSight && !tracked) continue;
      const ow = WEAPONS[o.weapon];
      visible.push({
        id: o.id,
        name: this.name(o.id),
        distance: Math.round(d),
        bearing: bearing(o.x - s.x, o.y - s.y),
        hpBand: hpBand(o.hp),
        weaponCategory: tracked ? "unknown" : attackProfile(o.weapon).id === "fists" ? (ow.category === "utility" || ow.category === "useless" ? "unarmed" : ow.category) : ow.category,
        ally: s.allies.has(o.id),
        hiding: o.hiding,
      });
    }
    visible.sort((a, b) => a.distance - b.distance);
    const bodies = this.students
      .filter((o) => !o.alive && o.departed && dist(s, o) <= vr)
      .map((o) => ({ id: o.id, name: this.name(o.id), distance: Math.round(dist(s, o)), bearing: bearing(o.x - s.x, o.y - s.y), weaponName: o.bodyWeapon && o.bodyWeapon !== "fists" ? WEAPONS[o.bodyWeapon].name : null }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 4);
    const w = WEAPONS[s.weapon];
    const atk = attackProfile(s.weapon);
    const zonesActive: string[] = [];
    const zonesAnnounced: { sector: string; activatesInMs: number }[] = [];
    for (const z of this.zones.values()) {
      if (z.state === "active") zonesActive.push(z.sector);
      else zonesAnnounced.push({ sector: z.sector, activatesInMs: Math.max(0, z.activatesAt - this.t) });
    }
    const recent = this.t - 60_000;
    return {
      trigger,
      matchMs: Math.round(this.t),
      matchTotalMs: GAME.MATCH_MS,
      worldClock: worldClock(this.t).label,
      remaining: ROSTER.length - this.announcedDead.length,
      self: {
        id: s.id,
        hp: Math.max(0, Math.round(s.hp)),
        weapon: { name: w.name, category: w.category, rangeM: atk.range, note: w.note },
        x: Math.round(s.x),
        y: Math.round(s.y),
        sector: sectorAt(s.x, s.y).name,
        terrain: terrainAt(s.x, s.y),
        hiding: s.hiding,
        intent: s.intent.label,
        allies: [...s.allies].filter((a) => this.get(a).alive).map((a) => ({ id: a, name: this.name(a) })),
        collar: s.collar === "beeping" ? "beeping" : "armed",
      },
      visible: visible.slice(0, 8),
      bodies,
      messages: s.inbox.filter((m) => m.atMs >= recent).slice(-4).map((m) => ({ fromId: m.fromId, fromName: this.name(m.fromId), text: m.text, atMs: m.atMs })),
      proposals: s.proposals.map((p) => ({ fromId: p.fromId, fromName: this.name(p.fromId), text: "proposes an alliance", atMs: p.atMs })),
      zones: { active: zonesActive.sort(), announced: zonesAnnounced.sort((a, b) => a.activatesInMs - b.activatesInMs) },
      latestAnnouncement: this.latestAnnouncement,
      confirmedDead: this.announcedDead.map((d) => this.name(d)),
      memory: s.memory.slice(-GAME.MEMORY_SIZE),
    };
  }

  // ───────── Decisions ─────────

  private want(s: StudentState, trigger: DecisionTrigger) {
    if (!s.alive || !s.departed || this.ended) return;
    if (!s.queuedTrigger || TRIGGER_PRIORITY[trigger] > TRIGGER_PRIORITY[s.queuedTrigger]) s.queuedTrigger = trigger;
  }

  private pumpDecisions() {
    for (const s of this.students) {
      if (!s.alive || !s.departed || s.pending) continue;
      const since = this.t - s.lastDecisionAt;
      if (!s.queuedTrigger && since >= GAME.HEARTBEAT_MS) s.queuedTrigger = "heartbeat";
      if (!s.queuedTrigger) continue;
      // Damage gets through faster than the normal gap: a hit demands a reaction.
      const gap = s.queuedTrigger === "damaged" ? GAME.MIN_DECISION_GAP_MS * 0.5 : GAME.MIN_DECISION_GAP_MS;
      if (since < gap) continue;
      const trigger = s.queuedTrigger;
      s.queuedTrigger = null;
      s.pending = true;
      s.lastDecisionAt = this.t;
      const req: DecisionRequest = { id: s.id, trigger, observation: this.observe(s.id, trigger), atMs: this.t };
      if (this.controller) this.controller.request(this, req);
      else s.pending = false;
    }
  }

  /** Execute a decision (from any controller). Invalid parts degrade to "wait" with a detail. */
  applyDecision(id: StudentId, act: ActInput, meta: DecisionMeta): void {
    const s = this.byId.get(id);
    if (!s) return;
    s.pending = false;
    if (!s.alive || this.ended) return;
    s.decisions++;
    s.thought = { text: act.thought, atMs: this.t, source: meta.source };
    const detail = this.execute(s, act);
    const actionDesc = this.describe(act);
    s.memory.push({ atMs: Math.round(this.t), action: actionDesc, thought: act.thought });
    if (s.memory.length > 12) s.memory.shift();
    this.emit({
      type: "decision",
      id,
      trigger: meta.trigger,
      action: act.action,
      thought: act.thought,
      targetId: act.target_id,
      sector: act.sector,
      message: act.message,
      accept: act.accept,
      outcome: meta.outcome,
      source: meta.source,
      latencyMs: meta.latencyMs,
      usage: meta.usage,
      costUsd: meta.costUsd,
      detail: [meta.detail, detail].filter(Boolean).join("; ") || undefined,
    });
  }

  private describe(act: ActInput): string {
    const tn = act.target_id ? this.byId.has(act.target_id) ? this.name(act.target_id) : act.target_id : "";
    switch (act.action) {
      case "move_to": return act.sector ? `moved toward ${act.sector}` : "moved";
      case "hide": return "hid";
      case "attack": return `attacked ${tn}`;
      case "flee": return tn ? `fled from ${tn}` : "fled";
      case "pick_up": return `went for ${tn}'s item`;
      case "propose_alliance": return `proposed an alliance to ${tn}`;
      case "respond_alliance": return `${act.accept ? "accepted" : "declined"} ${tn}'s alliance`;
      case "say": return `said to ${tn}: "${act.message ?? ""}"`;
      case "wait": return "waited";
    }
  }

  private setIntent(s: StudentState, kind: IntentKind, x: number, y: number, label: string, targetId?: StudentId) {
    s.intent = { kind, x, y, label, targetId, since: this.t };
    s.stuckSince = this.t;
    s.lastProgressD = Infinity;
    if (kind !== "hide" && s.hiding) {
      s.hiding = false;
      this.emit({ type: "hide", id: s.id, hiding: false });
    }
  }

  private execute(s: StudentState, act: ActInput): string | undefined {
    const target = act.target_id ? this.byId.get(act.target_id) : undefined;
    const talkOk = (o: StudentState | undefined) => !!o && o.alive && o.departed && o.id !== s.id && dist(s, o) <= GAME.TALK_RANGE * 1.5;
    switch (act.action) {
      case "move_to": {
        let p: { x: number; y: number } | null = null;
        if (act.sector && SECTOR_BY_NAME[act.sector.toUpperCase()]) {
          const sec = act.sector.toUpperCase();
          const sc = SECTOR_BY_NAME[sec];
          p = walkablePointIn(sec, sc.cx + this.botRng.range(-25, 25), sc.cy + this.botRng.range(-25, 25));
          if (p) this.setIntent(s, "move", p.x, p.y, `moving to ${sec}`);
        } else if (typeof act.x === "number" && typeof act.y === "number") {
          const sec = sectorAt(act.x, act.y).name;
          p = isWalkable(act.x, act.y) ? { x: act.x, y: act.y } : walkablePointIn(sec, act.x, act.y);
          if (p) this.setIntent(s, "move", p.x, p.y, `moving to ${sec}`);
        }
        if (!p) {
          this.setIntent(s, "wait", s.x, s.y, "waiting");
          return "no walkable ground there";
        }
        return;
      }
      case "hide": {
        if (act.sector && SECTOR_BY_NAME[act.sector.toUpperCase()] && act.sector.toUpperCase() !== sectorAt(s.x, s.y).name) {
          const sec = act.sector.toUpperCase();
          const p = walkablePointIn(sec);
          if (p) {
            this.setIntent(s, "hide", p.x, p.y, `going to hide in ${sec}`);
            return;
          }
        }
        this.setIntent(s, "hide", s.x, s.y, `hiding in ${sectorAt(s.x, s.y).name}`);
        return;
      }
      case "attack": {
        if (!target || !target.alive || !target.departed || target.id === s.id) {
          this.setIntent(s, "wait", s.x, s.y, "waiting");
          return "attack target not available";
        }
        if (!s.seen.has(target.id) && dist(s, target) > this.visionRadius(s) * 1.3) {
          this.setIntent(s, "wait", s.x, s.y, "waiting");
          return "attack target out of sight";
        }
        if (s.allies.has(target.id)) this.betray(s, target);
        this.setIntent(s, "attack", target.x, target.y, `attacking ${this.name(target.id)}`, target.id);
        return;
      }
      case "flee": {
        const threat = target && target.alive ? target : this.nearestThreat(s);
        let p: { x: number; y: number } | null = null;
        if (act.sector && SECTOR_BY_NAME[act.sector.toUpperCase()]) p = walkablePointIn(act.sector.toUpperCase());
        if (!p) p = this.fleePoint(s, threat);
        this.setIntent(s, "flee", p.x, p.y, threat ? `fleeing from ${this.name(threat.id)}` : "fleeing", threat?.id);
        return;
      }
      case "pick_up": {
        const body = target && !target.alive && target.departed ? target : null;
        if (!body || !body.bodyWeapon || body.bodyWeapon === "fists" || dist(s, body) > Math.max(70, this.visionRadius(s))) {
          this.setIntent(s, "wait", s.x, s.y, "waiting");
          return "nothing to pick up there";
        }
        this.setIntent(s, "pickup", body.x, body.y, `going for ${this.name(body.id)}'s ${WEAPONS[body.bodyWeapon].name.toLowerCase()}`, body.id);
        return;
      }
      case "propose_alliance": {
        if (!talkOk(target)) return "too far to propose an alliance";
        if (s.allies.has(target!.id)) return "already allies";
        if (!target!.proposals.some((p) => p.fromId === s.id)) target!.proposals.push({ fromId: s.id, atMs: this.t });
        this.emit({ type: "alliance_proposed", id: s.id, targetId: target!.id });
        this.want(target!, "alliance_proposal");
        return;
      }
      case "respond_alliance": {
        const idx = target ? s.proposals.findIndex((p) => p.fromId === target.id) : -1;
        if (!target || idx < 0) return "no pending proposal from that student";
        s.proposals.splice(idx, 1);
        if (act.accept && target.alive) {
          s.allies.add(target.id);
          target.allies.add(s.id);
          this.emit({ type: "alliance_formed", id: s.id, targetId: target.id });
        } else {
          this.emit({ type: "alliance_declined", id: s.id, targetId: target.id });
        }
        return;
      }
      case "say": {
        const text = (act.message ?? "").trim();
        if (!text) return "empty message";
        if (!talkOk(target)) return "too far to be heard";
        target!.inbox.push({ fromId: s.id, text, atMs: this.t });
        if (target!.inbox.length > 8) target!.inbox.shift();
        s.lastSaid = { to: target!.id, text, atMs: this.t };
        this.emit({ type: "say", id: s.id, targetId: target!.id, text });
        this.want(target!, "message");
        return;
      }
      case "wait": {
        this.setIntent(s, "wait", s.x, s.y, "waiting");
        return;
      }
    }
  }

  nearestThreat(s: StudentState): StudentState | undefined {
    let best: StudentState | undefined;
    let bd = Infinity;
    for (const id of s.seen) {
      const o = this.get(id);
      if (!o.alive || s.allies.has(id)) continue;
      const d = dist(s, o);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  /** A walkable point away from the threat, avoiding forbidden sectors. */
  fleePoint(s: StudentState, threat?: StudentState): { x: number; y: number } {
    const base = threat ? Math.atan2(s.y - threat.y, s.x - threat.x) : this.botRng.range(-Math.PI, Math.PI);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
      for (const r of [140, 100, 60]) {
        const x = s.x + Math.cos(base + off) * r;
        const y = s.y + Math.sin(base + off) * r;
        if (!isWalkable(x, y)) continue;
        const z = this.zones.get(sectorAt(x, y).name);
        const score = r - Math.abs(off) * 40 - (z ? (z.state === "active" ? 400 : 150) : 0);
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    return best ?? { x: s.x, y: s.y };
  }

  private betray(s: StudentState, target: StudentState) {
    s.allies.delete(target.id);
    target.allies.delete(s.id);
    target.grudges.add(s.id);
    this.emit({ type: "betrayal", id: s.id, targetId: target.id });
  }

  // ───────── Simulation ─────────

  private step() {
    const dt = GAME.TICK_MS;
    this.t += dt;
    this.tick++;

    this.runSchedule();
    this.departures();
    this.moveAll(dt / 1000);
    if (this.tick % 4 === 0) this.updateVision();
    this.combat();
    this.collars();
    this.stalemate();
    this.pumpDecisions();
    this.checkEnd();
  }

  private departures() {
    for (const s of this.students) {
      if (s.departed || this.t < s.departAt) continue;
      s.departed = true;
      // Spread out of the school door a little.
      const a = this.rng.range(0, Math.PI * 2);
      const p = { x: SCHOOL.x + Math.cos(a) * 6, y: SCHOOL.y + Math.sin(a) * 6 };
      if (isWalkable(p.x, p.y)) {
        s.x = p.x;
        s.y = p.y;
      }
      s.intent = { kind: "wait", x: s.x, y: s.y, label: "leaving the school", since: this.t };
      this.emit({ type: "depart", id: s.id, weapon: s.weapon });
      this.want(s, "heartbeat");
    }
    if (!this.schoolForbidden && this.t >= this.lastDepartureAt) {
      this.schoolForbidden = true;
      this.announceZones([SCHOOL.name], this.t + GAME.SCHOOL_FORBID_AFTER_LAST_MS, "school", false);
    }
  }

  private speed(s: StudentState): number {
    const terr = terrainAt(s.x, s.y);
    let v = GAME.SPEED * (GAME.TERRAIN_SPEED[terr] ?? 1);
    v *= 0.6 + 0.4 * Math.max(0, s.hp) / GAME.HP; // wounds slow you down
    if (s.intent.kind === "flee") v *= 0.85;
    if (s.intent.kind === "hide") v *= 0.8;
    return v;
  }

  private stepToward(s: StudentState, tx: number, ty: number, maxD: number): boolean {
    const d = Math.hypot(tx - s.x, ty - s.y);
    if (d < 0.01) return true;
    const stepD = Math.min(maxD, d);
    const ang = Math.atan2(ty - s.y, tx - s.x);
    for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0]) {
      const nx = s.x + Math.cos(ang + off) * stepD;
      const ny = s.y + Math.sin(ang + off) * stepD;
      if (isWalkable(nx, ny)) {
        s.x = nx;
        s.y = ny;
        return false;
      }
    }
    return false;
  }

  private moveAll(dtSec: number) {
    for (const s of this.students) {
      if (!s.alive || !s.departed) continue;
      if (this.t < s.stunnedUntil) continue;
      const it = s.intent;
      if (it.kind === "attack" && it.targetId) {
        const tg = this.get(it.targetId);
        if (!tg.alive) {
          this.setIntent(s, "wait", s.x, s.y, "waiting");
          this.want(s, "arrived");
          continue;
        }
        const lastSeen = s.lastSeenAt.get(tg.id) ?? -Infinity;
        if (!s.seen.has(tg.id) && this.t - lastSeen > 4000) {
          this.setIntent(s, "wait", s.x, s.y, `lost sight of ${this.name(tg.id)}`);
          this.want(s, "arrived");
          continue;
        }
        if (s.seen.has(tg.id)) {
          it.x = tg.x;
          it.y = tg.y;
        }
        const w = attackProfile(s.weapon);
        const d = dist(s, { x: it.x, y: it.y });
        const keep = w.category === "firearm" || w.category === "thrown" ? w.range * 0.7 : w.range * 0.8;
        if (d > keep) this.stepToward(s, it.x, it.y, this.speed(s) * dtSec);
        if (this.t - it.since > 20_000) {
          this.setIntent(s, "wait", s.x, s.y, "giving up the chase");
          this.want(s, "arrived");
        }
        continue;
      }
      if (it.kind === "wait") continue;
      const d = Math.hypot(it.x - s.x, it.y - s.y);
      if (d < 2) {
        if (it.kind === "hide") {
          if (!s.hiding) {
            s.hiding = true;
            this.emit({ type: "hide", id: s.id, hiding: true });
          }
          continue;
        }
        if (it.kind === "pickup" && it.targetId) this.pickup(s, this.get(it.targetId));
        const label = it.kind === "move" ? `arrived in ${sectorAt(s.x, s.y).name}` : it.kind === "flee" ? "catching breath" : "waiting";
        this.setIntent(s, "wait", s.x, s.y, label);
        this.want(s, "arrived");
        continue;
      }
      this.stepToward(s, it.x, it.y, this.speed(s) * dtSec);
      // Stuck detection: no progress for 3 s → rethink.
      if (d < s.lastProgressD - 1) {
        s.lastProgressD = d;
        s.stuckSince = this.t;
      } else if (this.t - s.stuckSince > 3000) {
        this.setIntent(s, "wait", s.x, s.y, "path blocked");
        this.want(s, "arrived");
      }
    }
  }

  private pickup(s: StudentState, body: StudentState) {
    if (body.alive || !body.bodyWeapon || body.bodyWeapon === "fists" || dist(s, body) > GAME.PICKUP_RANGE + 2) return;
    const got = body.bodyWeapon;
    const dropped = s.weapon;
    s.weapon = got;
    body.bodyWeapon = dropped === "fists" ? null : dropped;
    this.emit({ type: "pickup", id: s.id, weapon: got, dropped, fromId: body.id });
  }

  private canSee(s: StudentState, o: StudentState, vr: number): boolean {
    const d = dist(s, o);
    let r = vr;
    if (o.hiding) r *= GAME.HIDDEN_VISIBILITY;
    if (terrainAt(o.x, o.y) === "forest") r *= 0.85;
    // Firing a weapon gives your position away.
    if (this.t - o.cooldownUntil < 0 && attackProfile(o.weapon).category === "firearm") r = Math.max(r, 160);
    return d <= r;
  }

  private updateVision() {
    for (const s of this.students) {
      if (!s.alive || !s.departed) continue;
      const vr = this.visionRadius(s);
      for (const o of this.students) {
        if (o === s) continue;
        const visible = o.alive && o.departed && this.canSee(s, o, vr);
        if (visible) {
          s.lastSeenAt.set(o.id, this.t);
          if (!s.seen.has(o.id)) {
            s.seen.add(o.id);
            if (!s.allies.has(o.id)) {
              this.emit({ type: "spotted", id: s.id, targetId: o.id, distance: Math.round(dist(s, o)) });
              this.want(s, "spotted");
            }
          }
        } else if (s.seen.has(o.id)) {
          s.seen.delete(o.id);
        }
      }
    }
  }

  private combat() {
    for (const s of this.students) {
      if (!s.alive || s.intent.kind !== "attack" || !s.intent.targetId) continue;
      if (this.t < s.stunnedUntil || this.t < s.cooldownUntil) continue;
      const tg = this.get(s.intent.targetId);
      if (!tg.alive) continue;
      const w = attackProfile(s.weapon);
      const d = dist(s, tg);
      if (d > w.range) continue;
      this.attack(s, tg, d);
    }
  }

  private attack(a: StudentState, b: StudentState, d: number) {
    const w = attackProfile(a.weapon);
    a.cooldownUntil = this.t + w.cooldown * 1000;
    if (a.hiding) {
      a.hiding = false;
      this.emit({ type: "hide", id: a.id, hiding: false });
    }
    let p = w.accuracy * (GAME.SKILL[ROSTER_BY_ID[a.id].archetype] ?? 1);
    const ranged = w.category === "firearm" || w.category === "thrown";
    if (ranged) p *= 1 - 0.45 * (d / w.range);
    const terr = terrainAt(b.x, b.y);
    p *= 1 - ((GAME.COVER[terr] ?? 0) + (b.hiding ? GAME.HIDING_COVER_BONUS : 0));
    if (this.t < b.stunnedUntil) p = Math.max(p, 0.92);
    const hit = this.rng.chance(p);
    let dmg = 0;
    if (hit) {
      const bw = WEAPONS[b.weapon];
      const armor = ranged ? (bw.damageTakenMul ?? 1) : (bw.meleeTakenMul ?? 1);
      dmg = Math.round(w.damage * this.rng.range(0.85, 1.15) * armor);
      b.hp -= dmg;
    }
    if (a.allies.has(b.id)) this.betray(a, b);
    this.emit({ type: "attack", id: a.id, targetId: b.id, weapon: w.id, hit, damage: dmg, distance: Math.round(d), targetHp: Math.max(0, Math.round(b.hp)) });
    b.lastAttacker = a.id;
    b.grudges.add(a.id);
    if (hit && w.stunSec && b.hp > 0) {
      b.stunnedUntil = this.t + w.stunSec * 1000;
      this.emit({ type: "stun", id: a.id, targetId: b.id, seconds: w.stunSec });
    }
    if (b.hp <= 0) {
      this.kill(b, "combat", a, w.id);
    } else {
      if (b.hiding && hit) {
        b.hiding = false;
        this.emit({ type: "hide", id: b.id, hiding: false });
      }
      // The target notices the attacker even if it could not see them before.
      b.lastSeenAt.set(a.id, this.t);
      if (!b.seen.has(a.id)) b.seen.add(a.id);
      this.want(b, hit ? "damaged" : "spotted");
    }
  }

  private kill(s: StudentState, cause: DeathCause, killer?: StudentState, weapon?: WeaponId) {
    if (!s.alive) return;
    s.alive = false;
    s.hp = 0;
    s.hiding = false;
    s.pending = false;
    s.cause = cause;
    s.deathMs = this.t;
    s.deathSector = sectorAt(s.x, s.y).name;
    s.bodyWeapon = s.weapon === "fists" ? null : s.weapon;
    s.collar = cause === "combat" ? s.collar === "beeping" ? "armed" : s.collar : "detonated";
    if (killer) {
      s.killedBy = killer.id;
      s.killedWith = weapon;
      killer.kills++;
    }
    for (const a of s.allies) this.byId.get(a)?.allies.delete(s.id);
    s.allies.clear();
    this.lastDeathAt = this.t;
    this.deadSinceAnnouncement.push(s.id);
    this.emit({ type: "death", id: s.id, cause, killerId: killer?.id, weapon, sector: s.deathSector, x: Math.round(s.x), y: Math.round(s.y) });
  }

  private collars() {
    for (const s of this.students) {
      if (!s.alive || !s.departed) continue;
      const sec = sectorAt(s.x, s.y).name;
      const z = this.zones.get(sec);
      const inZone = z?.state === "active";
      if (inZone && s.collar === "armed") {
        s.collar = "beeping";
        s.beepSince = this.t;
        this.emit({ type: "collar", id: s.id, state: "beeping", sector: sec });
        this.want(s, "zone_threat");
      } else if (!inZone && s.collar === "beeping") {
        s.collar = "armed";
        this.emit({ type: "collar", id: s.id, state: "armed", sector: sec });
      }
      if (s.collar === "beeping" && this.t - s.beepSince >= GAME.ZONE_GRACE_MS) this.kill(s, "zone");
    }
  }

  // ───────── Zones ─────────

  private runSchedule() {
    while (this.schedule.length && this.schedule[0].at <= this.t) {
      const ev = this.schedule.shift()!;
      if (ev.kind === "announce") {
        const sectors = this.pickZones(ev);
        if (sectors.length) this.announceZones(sectors, ev.at + GAME.ZONE_WARNING_MS, ev.reason, true);
      }
    }
    // Activations.
    const activated: string[] = [];
    for (const z of this.zones.values()) {
      if (z.state === "announced" && z.activatesAt <= this.t) {
        z.state = "active";
        activated.push(z.sector);
      }
    }
    if (activated.length) {
      this.emit({ type: "zone_active", sectors: activated.sort() });
      // Anyone standing in a newly forbidden sector reacts.
      for (const s of this.students) if (s.alive && s.departed && activated.includes(sectorAt(s.x, s.y).name)) this.want(s, "zone_threat");
    }
  }

  private safeSectors(): string[] {
    return playableSectors().map((s) => s.name).filter((n) => !this.zones.has(n));
  }

  private pickZones(ev: { reason: ZoneReason; count?: number; keep?: number }): string[] {
    const safe = new Set(this.safeSectors());
    const queue = this.zoneQueue.filter((n) => safe.has(n));
    let count: number;
    if (ev.reason === "endgame") {
      const target = ev.keep === 0 ? GAME.FINAL_SAFE_SECTORS : Math.max(GAME.FINAL_SAFE_SECTORS, Math.ceil(safe.size * (ev.keep ?? 0.5)));
      count = Math.max(0, safe.size - target);
    } else {
      // Never eat into the endgame reserve before the endgame.
      count = Math.min(ev.count ?? 3, Math.max(0, safe.size - 12));
    }
    return queue.slice(0, count);
  }

  private announceZones(sectors: string[], activatesAt: number, reason: ZoneReason, announce: boolean) {
    for (const sec of sectors) this.zones.set(sec, { sector: sec, state: "announced", activatesAt, reason });
    this.emit({ type: "zone_announced", sectors: [...sectors].sort(), activatesAt, reason });
    for (const s of this.students) if (s.alive && s.departed && sectors.includes(sectorAt(s.x, s.y).name)) this.want(s, "zone_threat");
    if (announce) this.announce(sectors, activatesAt, reason);
  }

  private announce(sectors: string[], activatesAt: number, reason: ZoneReason) {
    const dead = this.deadSinceAnnouncement.splice(0);
    this.announcedDead.push(...dead);
    const text = templateAnnouncement({
      dead: dead.map((d) => this.name(d)),
      sectors,
      atLabel: clockLabel(activatesAt),
      reason,
      remaining: this.aliveCount(),
      first: this.announcedDead.length === dead.length && this.latestAnnouncement === null,
      mode: this.namesMode,
    });
    this.latestAnnouncement = { atMs: Math.round(this.t), text };
    this.emit({ type: "announcement", text, speaker: this.speaker, source: "template", dead, sectors: [...sectors].sort() });
  }

  /** Logged by the LLM controller when a model refuses (the heuristic then decides). */
  recordRefusal(id: StudentId, model: string, detail?: string) {
    this.emit({ type: "refusal", id, model, detail });
  }

  /** Lets the LLM announcer replace a template announcement's text (after its own fact check). */
  replaceLatestAnnouncementText(text: string) {
    if (this.latestAnnouncement) this.latestAnnouncement.text = text;
  }

  private stalemate() {
    if (this.phase !== "play" || this.t >= GAME.ENDGAME_AT_MS - GAME.ZONE_WARNING_MS) return;
    if (this.t - this.lastDeathAt < GAME.STALEMATE_MS) return;
    // Skip when a scheduled announcement is imminent.
    if (this.schedule.length && this.schedule[0].at - this.t < 8000) return;
    this.lastDeathAt = this.t;
    const sectors = this.pickZones({ reason: "stalemate", count: GAME.STALEMATE_SECTORS });
    if (sectors.length) this.announceZones(sectors, this.t + GAME.ZONE_WARNING_MS, "stalemate", true);
  }

  // ───────── End ─────────

  private checkEnd() {
    const alive = this.students.filter((s) => s.alive);
    if (alive.length === 1 && this.t > this.lastDepartureAt) return this.end(alive[0].id, "winner");
    if (alive.length === 0) return this.end(null, "all_dead");
    if (this.t >= GAME.MATCH_MS) {
      for (const s of alive) this.kill(s, "collar");
      this.end(null, "collars");
    }
  }

  private end(winnerId: StudentId | null, reason: "winner" | "collars" | "all_dead") {
    this.ended = true;
    this.winnerId = winnerId;
    this.endReason = reason;
    for (const s of this.students) s.pending = false;
    const dead = this.deadSinceAnnouncement.splice(0);
    this.announcedDead.push(...dead);
    const text = finalAnnouncement(winnerId ? this.name(winnerId) : null, reason);
    this.latestAnnouncement = { atMs: Math.round(this.t), text };
    this.emit({ type: "announcement", text, speaker: this.speaker, source: "template", dead, sectors: [] });
    this.emit({ type: "match_end", winnerId, reason, durationMs: Math.round(this.t) });
  }

  private emit(body: GameEventBody) {
    const e = { ...body, t: Math.round(this.t), seq: this.seq++ } as GameEvent;
    this.events.push(e);
    for (const l of this.listeners) l(e);
  }

  /** Sector helper for controllers. */
  sectorInfo(name: string): SectorInfo | undefined {
    return SECTOR_BY_NAME[name];
  }

  get finalSafeSector(): string {
    return this.finalSector;
  }
}

// ───────── Announcement templates (the LLM announcer rewrites these in M4) ─────────

function clockLabel(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function templateAnnouncement(o: { dead: string[]; sectors: string[]; atLabel: string; reason: ZoneReason; remaining: number; first: boolean; mode: NamesMode }): string {
  const parts: string[] = [];
  parts.push(o.first ? "Attention, Class B. This is your first announcement." : "Attention, Class B.");
  if (o.dead.length) parts.push(`${o.first ? "Since the start" : "Since the last announcement"}: ${list(o.dead)}.`);
  else if (!o.first) parts.push("Nobody has died since the last announcement. That will not do.");
  if (o.sectors.length) {
    const z = o.sectors.length === 1 ? `Sector ${o.sectors[0]} becomes forbidden` : `Sectors ${list(o.sectors)} become forbidden`;
    parts.push(`${z} at ${o.atLabel}.`);
  }
  if (o.reason === "stalemate") parts.push("Too quiet out there. The island is getting smaller.");
  if (o.reason === "endgame") parts.push(`${o.remaining} of you remain. Make it count.`);
  return parts.join(" ");
}

export function finalAnnouncement(winner: string | null, reason: "winner" | "collars" | "all_dead"): string {
  if (winner) return `That's it, everyone. ${winner} is our survivor. The Program is over.`;
  if (reason === "collars") return "Time is up, and more than one of you is still alive. Every remaining collar has been detonated. No survivor this year.";
  return "Nobody is left standing. The Program is over, with no survivor.";
}
