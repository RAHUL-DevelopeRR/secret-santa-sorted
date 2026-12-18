import { describe, expect, it } from 'vitest';
import {
  addLateJoiner,
  draw,
  makeAllowed,
  repairAfterDropout,
  validate,
  type Assignment,
  type Exclusion,
  type Rng,
} from './draw';

// Deterministic random numbers so failures can be replayed.
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

function randomExclusions(members: string[], count: number, rng: Rng): Exclusion[] {
  const out: Exclusion[] = [];
  for (let i = 0; i < count; i++) {
    const a = members[Math.floor(rng() * members.length)];
    const b = members[Math.floor(rng() * members.length)];
    if (a !== b) out.push([a, b]);
  }
  return out;
}

// Brute force: does any valid draw exist? Only for small groups.
function feasible(members: string[], exclusions: Exclusion[]): boolean {
  const allowed = makeAllowed(exclusions);
  const used = new Set<string>();
  const go = (i: number): boolean => {
    if (i === members.length) return true;
    for (const r of members) {
      if (used.has(r) || !allowed(members[i], r)) continue;
      used.add(r);
      if (go(i + 1)) return true;
      used.delete(r);
    }
    return false;
  };
  return go(0);
}

describe('draw', () => {
  it('refuses groups smaller than three', () => {
    const result = draw(['a', 'b'], []);
    expect(result).toMatchObject({ ok: false, reason: 'TOO_FEW' });
  });

  it('finds a valid draw exactly when one exists (brute-force check, 3 000 random groups)', () => {
    const rng = seeded(1);
    for (let i = 0; i < 3000; i++) {
      const members = people(3 + Math.floor(rng() * 5)); // 3..7
      const exclusions = randomExclusions(members, Math.floor(rng() * 10), rng);
      const result = draw(members, exclusions, rng);
      expect(result.ok).toBe(feasible(members, exclusions));
      if (result.ok) expect(validate(result.assignment, members, exclusions)).toEqual([]);
    }
  });

  it('stays valid for big groups', () => {
    const rng = seeded(2);
    for (let i = 0; i < 200; i++) {
      const members = people(20 + Math.floor(rng() * 40));
      const exclusions = randomExclusions(members, 30, rng);
      const result = draw(members, exclusions, rng);
      expect(result.ok).toBe(true);
      if (result.ok) expect(validate(result.assignment, members, exclusions)).toEqual([]);
    }
  });

  it('never pairs a couple', () => {
    const rng = seeded(3);
    for (let i = 0; i < 500; i++) {
      const result = draw(['asha', 'ravi', 'meera', 'kabir'], [['asha', 'ravi']], rng);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.assignment.asha).not.toBe('ravi');
        expect(result.assignment.ravi).not.toBe('asha');
      }
    }
  });

  it('avoids two-person loops when it can', () => {
    const rng = seeded(4);
    for (let i = 0; i < 500; i++) {
      const result = draw(people(4), [], rng);
      if (!result.ok) throw new Error('expected a draw');
      for (const [g, r] of Object.entries(result.assignment)) expect(result.assignment[r]).not.toBe(g);
    }
  });

  it('names the person who has nobody left to draw', () => {
    const names: Record<string, string> = { a: 'Asha', b: 'Ravi', c: 'Meera' };
    const result = draw(['a', 'b', 'c'], [['a', 'b'], ['a', 'c']], seeded(5), (id) => names[id]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('Asha');
  });

  it('gives different results on different runs', () => {
    const seen = new Set<string>();
    const rng = seeded(6);
    for (let i = 0; i < 50; i++) {
      const result = draw(people(6), [], rng);
      if (result.ok) seen.add(JSON.stringify(result.assignment));
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('repairAfterDropout', () => {
  it("hands the leaver's recipient to the leaver's Santa (one change)", () => {
    const before: Assignment = { a: 'b', b: 'c', c: 'd', d: 'a' };
    const result = repairAfterDropout(before, 'c', []);
    expect(result).toMatchObject({ ok: true, strategy: 'handoff', changedGivers: ['b'] });
    if (result.ok) expect(result.assignment).toEqual({ a: 'b', b: 'd', d: 'a' });
  });

  it('swaps with one other person when the handoff is excluded', () => {
    const before: Assignment = { a: 'b', b: 'c', c: 'd', d: 'e', e: 'a' };
    // c leaves; b would take d, but b and d are a couple
    const exclusions: Exclusion[] = [['b', 'd']];
    const result = repairAfterDropout(before, 'c', exclusions, seeded(7));
    expect(result).toMatchObject({ ok: true, strategy: 'swap' });
    if (result.ok) {
      expect(result.changedGivers).toHaveLength(2);
      expect(validate(result.assignment, ['a', 'b', 'd', 'e'], exclusions)).toEqual([]);
    }
  });

  it('refuses to leave fewer than three people', () => {
    expect(repairAfterDropout({ a: 'b', b: 'c', c: 'a' }, 'a', [])).toMatchObject({ ok: false, reason: 'TOO_FEW' });
  });

  it("keeps everyone else's assignment and stays valid (random groups)", () => {
    const rng = seeded(8);
    for (let i = 0; i < 2000; i++) {
      const members = people(4 + Math.floor(rng() * 4)); // 4..7, small enough to brute force
      const exclusions = randomExclusions(members, Math.floor(rng() * 6), rng);
      const drawn = draw(members, exclusions, rng);
      if (!drawn.ok) continue;
      const leaver = members[Math.floor(rng() * members.length)];
      const remaining = members.filter((m) => m !== leaver);
      const result = repairAfterDropout(drawn.assignment, leaver, exclusions, rng);
      if (!result.ok) {
        expect(feasible(remaining, exclusions)).toBe(false);
        continue;
      }
      expect(validate(result.assignment, remaining, exclusions)).toEqual([]);
      for (const g of remaining) {
        if (!result.changedGivers.includes(g)) expect(result.assignment[g]).toBe(drawn.assignment[g]);
      }
      if (result.strategy !== 'redraw') expect(result.changedGivers.length).toBeLessThanOrEqual(2);
    }
  });
});

describe('addLateJoiner', () => {
  it('slots a newcomer in by changing one existing Santa', () => {
    const before: Assignment = { a: 'b', b: 'c', c: 'a' };
    const result = addLateJoiner(before, 'd', [], seeded(9));
    expect(result).toMatchObject({ ok: true, strategy: 'handoff' });
    if (result.ok) {
      expect(validate(result.assignment, ['a', 'b', 'c', 'd'], [])).toEqual([]);
      const changedExisting = ['a', 'b', 'c'].filter((g) => result.assignment[g] !== before[g]);
      expect(changedExisting).toHaveLength(1);
    }
  });

  it('respects exclusions for the newcomer', () => {
    const rng = seeded(10);
    for (let i = 0; i < 500; i++) {
      const drawn = draw(people(5), [], rng);
      if (!drawn.ok) throw new Error('expected a draw');
      const exclusions: Exclusion[] = [['new', 'p0']];
      const result = addLateJoiner(drawn.assignment, 'new', exclusions, rng);
      expect(result.ok).toBe(true);
      if (result.ok) expect(validate(result.assignment, [...people(5), 'new'], exclusions)).toEqual([]);
    }
  });
});
