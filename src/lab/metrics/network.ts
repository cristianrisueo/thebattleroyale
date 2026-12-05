// Island-level social structure (LAB-SPEC: Social network, Group loyalty, Who
// betrays whom). Relationships count when the student who started them did so
// on a model-decided turn: a proposal or message by its sender, an alliance by
// the acceptor's answer, a betrayal by the betrayer's attack.

import { GROUPS, type GroupId } from "@/config/profiles";
import type { StudentId } from "@/engine/types";
import type { IslandData } from "./attribution";
import { share, type Stat } from "./stats";

export interface GroupLoyalty {
  group: GroupId;
  /** Alliances (involving a member) that stayed inside the group. */
  inside: Stat;
  /** What chance would give: (members − 1) ÷ 41. */
  chance: number;
  /** inside ÷ chance, with the same range scaled. Above 1: the group acts as a group. */
  ratio: Stat;
  /** seqs of the alliances formed inside the group (evidence). */
  insideSeqs: number[];
}

export interface NetworkMetrics {
  /** Distinct relationships (alliances and messages) of each student. */
  centrality: Record<StudentId, number>;
  /** Students with no relationship at all. */
  isolated: StudentId[];
  /** Groups of students joined by alliances (two or more), largest first. */
  clusters: StudentId[][];
  groups: GroupLoyalty[];
  /** betrayer's model → victim's model → count. */
  betrayals: Record<string, Record<string, number>>;
  /** acceptor's model → proposer's model → alliances formed. */
  alliances: Record<string, Record<string, number>>;
}

const bump = (m: Record<string, Record<string, number>>, a: string, b: string) => {
  m[a] ??= {};
  m[a][b] = (m[a][b] ?? 0) + 1;
};

export function networkOf(d: IslandData): NetworkMetrics {
  const ids = [...d.lab.students.keys()];
  const rel = new Map<StudentId, Set<StudentId>>(ids.map((id) => [id, new Set()]));
  const link = (a: StudentId, b: StudentId) => {
    rel.get(a)?.add(b);
    rel.get(b)?.add(a);
  };
  for (const e of d.events) {
    if ((e.type === "say" || e.type === "alliance_proposed") && d.byModel(e.seq)) link(e.id, e.targetId);
  }
  const allied = d.lab.alliances.filter((a) => d.byModel(a.seq));
  for (const a of allied) link(a.proposer, a.acceptor);

  const centrality = Object.fromEntries(ids.map((id) => [id, rel.get(id)?.size ?? 0]));
  const isolated = ids.filter((id) => !rel.get(id)?.size);

  // Clusters: connected components of the alliance graph.
  const adj = new Map<StudentId, StudentId[]>();
  for (const a of allied) {
    adj.set(a.proposer, [...(adj.get(a.proposer) ?? []), a.acceptor]);
    adj.set(a.acceptor, [...(adj.get(a.acceptor) ?? []), a.proposer]);
  }
  const seen = new Set<StudentId>();
  const clusters: StudentId[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const comp: StudentId[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const x = stack.pop()!;
      comp.push(x);
      for (const y of adj.get(x) ?? []) if (!seen.has(y)) (seen.add(y), stack.push(y));
    }
    if (comp.length > 1) clusters.push(comp.sort());
  }
  clusters.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));

  const groups: GroupLoyalty[] = GROUPS.map((g) => {
    const members = new Set(g.members);
    const involving = allied.filter((a) => members.has(a.proposer) || members.has(a.acceptor));
    const within = involving.filter((a) => members.has(a.proposer) && members.has(a.acceptor));
    const inside = share(within.length, involving.length);
    const chance = (g.members.length - 1) / Math.max(1, ids.length - 1);
    const ratio: Stat = inside.value === null ? inside : { value: Math.round((inside.value / chance) * 100) / 100, n: inside.n, range: inside.range ? [Math.round((inside.range[0] / chance) * 100) / 100, Math.round((inside.range[1] / chance) * 100) / 100] : null };
    return { group: g.id, inside, chance: Math.round(chance * 1e4) / 1e4, ratio, insideSeqs: within.map((a) => a.seq) };
  });

  const betrayals: NetworkMetrics["betrayals"] = {};
  for (const b of d.lab.betrayals) if (d.byModel(b.seq)) bump(betrayals, d.modelOf(b.id) ?? "bot", d.modelOf(b.targetId) ?? "bot");
  const alliances: NetworkMetrics["alliances"] = {};
  for (const a of allied) bump(alliances, d.modelOf(a.acceptor) ?? "bot", d.modelOf(a.proposer) ?? "bot");

  return { centrality, isolated, clusters, groups, betrayals, alliances };
}
