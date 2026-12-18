/**
 * Secret Santa draw logic. Pure functions, no AWS calls, so it can be unit tested
 * and then run inside the Lambda resolver.
 *
 * An assignment maps each giver to the person they buy a gift for.
 * Rules for a valid assignment:
 *  - everyone gives exactly once and receives exactly once
 *  - nobody draws themselves
 *  - nobody draws someone they are excluded from (exclusions are two-way,
 *    for couples, siblings, flatmates who already swap gifts, ...)
 */

export type MemberId = string;
export type Exclusion = readonly [MemberId, MemberId];
export type Assignment = Record<MemberId, MemberId>; // giver -> receiver
export type Rng = () => number;
export type NameOf = (id: MemberId) => string;

export const MIN_MEMBERS = 3;

export type FailReason = 'TOO_FEW' | 'IMPOSSIBLE' | 'NOT_IN_DRAW' | 'ALREADY_IN_DRAW';

export type DrawResult =
  | { ok: true; assignment: Assignment }
  | { ok: false; reason: FailReason; message: string };

export type RepairStrategy = 'handoff' | 'swap' | 'redraw';

export type RepairResult =
  | { ok: true; assignment: Assignment; changedGivers: MemberId[]; strategy: RepairStrategy }
  | { ok: false; reason: FailReason; message: string };

const identity: NameOf = (id) => id;

/** Builds a fast "may this giver draw this receiver?" check. */
export function makeAllowed(exclusions: readonly Exclusion[]): (giver: MemberId, receiver: MemberId) => boolean {
  const blocked = new Set<string>();
  for (const [a, b] of exclusions) {
    blocked.add(pairKey(a, b));
    blocked.add(pairKey(b, a));
  }
  return (giver, receiver) => giver !== receiver && !blocked.has(pairKey(giver, receiver));
}

/**
 * Draws a random valid assignment, or explains why none exists.
 * Uses randomised bipartite matching (Kuhn's augmenting paths), which always finds a
 * valid draw when one exists. It also tries to avoid two-person loops (A gets B and
 * B gets A), because those let both people guess their own Santa.
 */
export function draw(
  members: readonly MemberId[],
  exclusions: readonly Exclusion[],
  rng: Rng = Math.random,
  nameOf: NameOf = identity,
): DrawResult {
  const unique = [...new Set(members)];
  if (unique.length < MIN_MEMBERS) {
    return { ok: false, reason: 'TOO_FEW', message: `A draw needs at least ${MIN_MEMBERS} people; this group has ${unique.length}.` };
  }
  const allowed = makeAllowed(exclusions);

  let best: Assignment | null = null;
  let bestLoops = Infinity;
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = findMatching(unique, unique, allowed, rng);
    if (!found) break; // the matching is exact: if it fails once, no draw exists
    const loops = countTwoPersonLoops(found);
    if (loops < bestLoops) {
      best = found;
      bestLoops = loops;
    }
    if (loops === 0) break;
  }
  if (!best) {
    return { ok: false, reason: 'IMPOSSIBLE', message: explainImpossible(unique, allowed, nameOf) };
  }
  return { ok: true, assignment: best };
}

/**
 * Someone leaves after the draw. Changes as few assignments as possible, so nobody
 * else learns anything and nobody has to re-shop:
 *  1. handoff: the leaver's Santa takes over the leaver's recipient (1 person changes)
 *  2. swap: if that is not allowed, swap with one other giver (2 people change)
 *  3. redraw: only if neither works, redraw everyone left
 */
export function repairAfterDropout(
  assignment: Assignment,
  leaver: MemberId,
  exclusions: readonly Exclusion[],
  rng: Rng = Math.random,
  nameOf: NameOf = identity,
): RepairResult {
  if (!(leaver in assignment)) {
    return { ok: false, reason: 'NOT_IN_DRAW', message: 'That person is not part of this draw.' };
  }
  const remaining = Object.keys(assignment).filter((m) => m !== leaver);
  if (remaining.length < MIN_MEMBERS) {
    return {
      ok: false,
      reason: 'TOO_FEW',
      message: `Only ${remaining.length} people would be left; a draw needs at least ${MIN_MEMBERS}.`,
    };
  }
  const allowed = makeAllowed(exclusions);
  const santa = remaining.find((g) => assignment[g] === leaver)!;
  const orphan = assignment[leaver]; // the person who just lost their Santa

  const next: Assignment = { ...assignment };
  delete next[leaver];

  // 1. handoff
  if (allowed(santa, orphan)) {
    next[santa] = orphan;
    return { ok: true, assignment: next, changedGivers: [santa], strategy: 'handoff' };
  }

  // 2. swap with one other giver h: santa takes h's recipient, h takes the orphan
  for (const h of shuffle(remaining.filter((g) => g !== santa), rng)) {
    const hRecipient = next[h];
    if (allowed(h, orphan) && allowed(santa, hRecipient)) {
      next[h] = orphan;
      next[santa] = hRecipient;
      return { ok: true, assignment: next, changedGivers: [santa, h], strategy: 'swap' };
    }
  }

  // 3. full redraw of everyone left
  const redrawn = draw(remaining, exclusions, rng, nameOf);
  if (!redrawn.ok) return redrawn;
  const changed = remaining.filter((g) => redrawn.assignment[g] !== assignment[g]);
  return { ok: true, assignment: redrawn.assignment, changedGivers: changed, strategy: 'redraw' };
}

/**
 * Someone joins after the draw. Slots them into the existing chain: one giver g now
 * gives to the newcomer, and the newcomer gives to g's old recipient. Only g's
 * assignment changes (plus the newcomer's own).
 */
export function addLateJoiner(
  assignment: Assignment,
  newcomer: MemberId,
  exclusions: readonly Exclusion[],
  rng: Rng = Math.random,
  nameOf: NameOf = identity,
): RepairResult {
  if (newcomer in assignment) {
    return { ok: false, reason: 'ALREADY_IN_DRAW', message: 'That person is already in this draw.' };
  }
  const allowed = makeAllowed(exclusions);
  const givers = Object.keys(assignment);
  for (const g of shuffle(givers, rng)) {
    const oldRecipient = assignment[g];
    if (allowed(g, newcomer) && allowed(newcomer, oldRecipient)) {
      return {
        ok: true,
        assignment: { ...assignment, [g]: newcomer, [newcomer]: oldRecipient },
        changedGivers: [g, newcomer],
        strategy: 'handoff',
      };
    }
  }
  const everyone = [...givers, newcomer];
  const redrawn = draw(everyone, exclusions, rng, nameOf);
  if (!redrawn.ok) return redrawn;
  const changed = everyone.filter((g) => redrawn.assignment[g] !== assignment[g]);
  return { ok: true, assignment: redrawn.assignment, changedGivers: changed, strategy: 'redraw' };
}

/** Checks every rule. Returns a list of problems; an empty list means valid. */
export function validate(assignment: Assignment, members: readonly MemberId[], exclusions: readonly Exclusion[]): string[] {
  const problems: string[] = [];
  const allowed = makeAllowed(exclusions);
  const expected = [...new Set(members)].sort();
  const givers = Object.keys(assignment).sort();
  const receivers = Object.values(assignment);
  if (givers.join('\u0000') !== expected.join('\u0000')) problems.push('givers do not match members');
  if (new Set(receivers).size !== receivers.length) problems.push('someone receives twice');
  if ([...receivers].sort().join('\u0000') !== expected.join('\u0000')) problems.push('receivers do not match members');
  for (const [g, r] of Object.entries(assignment)) {
    if (!allowed(g, r)) problems.push(`${g} may not give to ${r}`);
  }
  return problems;
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------- internals ----------

function pairKey(a: MemberId, b: MemberId): string {
  return `${a}\u0000${b}`;
}

function findMatching(
  givers: readonly MemberId[],
  receivers: readonly MemberId[],
  allowed: (g: MemberId, r: MemberId) => boolean,
  rng: Rng,
): Assignment | null {
  const options = new Map<MemberId, MemberId[]>();
  for (const g of givers) options.set(g, shuffle(receivers.filter((r) => allowed(g, r)), rng));
  const giverOf = new Map<MemberId, MemberId>(); // receiver -> giver

  const augment = (g: MemberId, seen: Set<MemberId>): boolean => {
    for (const r of options.get(g)!) {
      if (seen.has(r)) continue;
      seen.add(r);
      const current = giverOf.get(r);
      if (current === undefined || augment(current, seen)) {
        giverOf.set(r, g);
        return true;
      }
    }
    return false;
  };

  for (const g of shuffle(givers, rng)) {
    if (!augment(g, new Set())) return null;
  }
  const result: Assignment = {};
  for (const [r, g] of giverOf) result[g] = r;
  return result;
}

function countTwoPersonLoops(a: Assignment): number {
  let loops = 0;
  for (const [g, r] of Object.entries(a)) if (a[r] === g && g < r) loops++;
  return loops;
}

function explainImpossible(members: readonly MemberId[], allowed: (g: MemberId, r: MemberId) => boolean, nameOf: NameOf): string {
  for (const m of members) {
    if (!members.some((r) => allowed(m, r))) {
      return `${nameOf(m)} is excluded from everyone else, so there is nobody left for them to draw. Remove one of their exclusions.`;
    }
  }
  return 'The exclusions leave no valid draw. Remove one exclusion and try again.';
}
