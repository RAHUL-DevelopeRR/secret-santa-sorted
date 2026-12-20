/**
 * santa-api: answers every query and mutation the app makes.
 *
 * Privacy rules enforced here (the tables are unreadable to app users):
 *  - you only see exchanges you are a member of;
 *  - you only ever see your OWN recipient, never anyone else's, organiser included;
 *  - wishlists are only returned to the person who drew that wishlist's owner;
 *  - logs record the operation and outcome, never who drew whom.
 */
import { randomInt } from 'node:crypto';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/santa-api';
import type { Schema } from '../../data/resource';
import {
  addLateJoiner,
  draw,
  MIN_MEMBERS,
  repairAfterDropout,
  type Assignment,
  type Exclusion,
} from '../../../shared/draw';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

type ExchangeRow = Schema['Exchange']['type'];
type MemberRow = Schema['Member']['type'];
type AssignmentRow = Schema['Assignment']['type'];
type Args = Record<string, unknown>;
type Result = Record<string, unknown>;

const MAX_MEMBERS = 100;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups

/** Cryptographically random numbers in [0, 1) for a fair draw. */
const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;

/** An error whose message is safe and useful to show the user. */
class UserError extends Error {}
function fail(message: string): never {
  throw new UserError(message);
}

/**
 * The payload Amplify Gen 2's resolver sends to a function handler. Unlike a plain AppSync
 * Lambda resolver there is no `info` object: `typeName` and `fieldName` sit at the top level.
 */
type AmplifyFunctionEvent = {
  typeName?: string;
  fieldName?: string;
  arguments?: Args | null;
  identity?: { sub?: string } | null;
};

export const handler = async (event: AmplifyFunctionEvent) => {
  const op = event.fieldName ?? '';
  const sub = event.identity?.sub;
  try {
    if (!sub) fail('Please sign in again.');
    const result = await route(op, event.arguments ?? {}, sub);
    console.log(JSON.stringify({ op, ok: true }));
    return { ok: true, ...result };
  } catch (err) {
    if (err instanceof UserError) {
      console.log(JSON.stringify({ op, ok: false, reason: err.message }));
      return { ok: false, message: err.message };
    }
    console.error(JSON.stringify({ op, error: (err as Error).message }));
    return { ok: false, message: 'Something went wrong on our side. Please try again.' };
  }
};

async function route(op: string, args: Args, sub: string): Promise<Result> {
  switch (op) {
    case 'myGroups':
      return myGroups(sub);
    case 'getGroup':
      return getGroup(str(args.groupId), sub);
    case 'myRecipient':
      return myRecipient(str(args.groupId), sub);
    case 'createGroup':
      return createGroup(args, sub);
    case 'joinGroup':
      return joinGroup(args, sub);
    case 'updateWishlist':
      return updateWishlist(str(args.groupId), args.wishlist, sub);
    case 'setExclusions':
      return setExclusions(str(args.groupId), args.exclusions, sub);
    case 'runDraw':
      return runDraw(str(args.groupId), sub);
    case 'leaveGroup':
      return leaveGroup(str(args.groupId), sub);
    case 'removeMember':
      return removeMember(str(args.groupId), str(args.memberId), sub);
    default:
      throw new Error(`Unknown operation ${op}`);
  }
}

// ---------- operations ----------

async function myGroups(sub: string): Promise<Result> {
  const mine = await all((nextToken) => client.models.Member.listMemberByUserSub({ userSub: sub }, { nextToken }));
  const groups = await Promise.all(
    mine.map(async (m) => {
      const ex = await maybe(client.models.Exchange.get({ id: m.exchangeId }));
      if (!ex) return null;
      const members = await membersOf(ex.id);
      return summary(ex, sub, members.length);
    }),
  );
  return { groups: groups.filter((g) => g !== null) };
}

async function getGroup(groupId: string, sub: string): Promise<Result> {
  const { ex, members, me } = await loadAsMember(groupId, sub);
  const isOrganizer = ex.organizerSub === sub;
  return {
    group: { ...summary(ex, sub, members.length), joinCode: isOrganizer ? ex.joinCode : null },
    members: members.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      city: m.city ?? '',
      isMe: m.id === me.id,
      isOrganizer: m.userSub === ex.organizerSub,
      hasWishlist: Boolean(m.wishlist?.trim()),
    })),
    exclusions: isOrganizer ? exclusionsOf(ex) : null,
    me: { memberId: me.id, wishlist: me.wishlist ?? '' },
  };
}

async function myRecipient(groupId: string, sub: string): Promise<Result> {
  const { ex, me } = await loadAsMember(groupId, sub);
  if (ex.status !== 'DRAWN') fail('Names have not been drawn yet.');
  const mine = await all((nextToken) =>
    client.models.Assignment.listAssignmentByGiverMemberId({ giverMemberId: me.id }, { nextToken }),
  );
  const row = mine.find((r) => r.exchangeId === ex.id) ?? fail('You do not have a recipient in this exchange yet.');
  const receiver = (await maybe(client.models.Member.get({ id: row.receiverMemberId }))) ?? fail('Your recipient has left. Refresh in a moment.');
  return {
    recipient: {
      displayName: receiver.displayName,
      city: receiver.city ?? '',
      wishlist: receiver.wishlist ?? '',
      changedAt: row.changedAt ?? null,
    },
  };
}

async function createGroup(args: Args, sub: string): Promise<Result> {
  const name = text(args.name, 'Exchange name', 1, 60);
  const budget = Number(args.budget);
  if (!Number.isInteger(budget) || budget < 50 || budget > 100000) fail('Budget must be a whole number of rupees from 50 to 1,00,000.');
  const giftDate = str(args.giftDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(giftDate)) fail('Pick an exchange date.');
  const displayName = text(args.displayName, 'Your name', 1, 40);
  const city = text(args.city, 'City', 1, 40);

  const ex = await must(
    client.models.Exchange.create({
      name,
      budget,
      giftDate,
      joinCode: await newJoinCode(),
      organizerSub: sub,
      status: 'OPEN',
      exclusions: JSON.stringify([]),
    }),
  );
  await must(client.models.Member.create({ exchangeId: ex.id, userSub: sub, displayName, city, wishlist: '' }));
  return { groupId: ex.id };
}

async function joinGroup(args: Args, sub: string): Promise<Result> {
  const code = str(args.joinCode).trim().toUpperCase();
  const displayName = text(args.displayName, 'Your name', 1, 40);
  const city = text(args.city, 'City', 1, 40);
  const [ex] = await all((nextToken) => client.models.Exchange.listExchangeByJoinCode({ joinCode: code }, { nextToken }));
  if (!ex) fail('No exchange has that invite code. Check it with your organiser.');

  const members = await membersOf(ex.id);
  if (members.some((m) => m.userSub === sub)) return { groupId: ex.id, message: "You're already in this exchange." };
  if (members.length >= MAX_MEMBERS) fail(`This exchange is full (${MAX_MEMBERS} people).`);
  if (members.some((m) => m.displayName.toLowerCase() === displayName.toLowerCase())) {
    fail('Someone in this exchange already uses that name. Add an initial or a nickname.');
  }

  const newcomer = await must(client.models.Member.create({ exchangeId: ex.id, userSub: sub, displayName, city, wishlist: '' }));
  if (ex.status !== 'DRAWN') return { groupId: ex.id };

  // Names were already drawn: slot the newcomer into the existing chain.
  const rows = await assignmentsOf(ex.id);
  const result = addLateJoiner(toAssignment(rows), newcomer.id, exclusionsOf(ex), rng, nameLookup([...members, newcomer]));
  if (!result.ok) {
    await client.models.Member.delete({ id: newcomer.id });
    fail(result.message);
  }
  await applyChanges(ex.id, rows, result.assignment, result.changedGivers, newcomer.id);
  return { groupId: ex.id, message: "You're in! Names were already drawn, so you've been slotted in and have a recipient." };
}

async function updateWishlist(groupId: string, wishlist: unknown, sub: string): Promise<Result> {
  const { me } = await loadAsMember(groupId, sub);
  const value = text(wishlist, 'Wishlist', 0, 1000);
  await must(client.models.Member.update({ id: me.id, wishlist: value }));
  return {};
}

async function setExclusions(groupId: string, raw: unknown, sub: string): Promise<Result> {
  const { ex, members } = await loadAsOrganizer(groupId, sub);
  if (ex.status === 'DRAWN') fail('Names are already drawn, so pairs can no longer change.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(str(raw));
  } catch {
    fail('Those pairs could not be read.');
  }
  if (!Array.isArray(parsed) || parsed.length > 200) fail('Those pairs could not be read.');
  const ids = new Set(members.map((m) => m.id));
  const seen = new Set<string>();
  const clean: Exclusion[] = [];
  for (const pair of parsed) {
    if (!Array.isArray(pair) || pair.length !== 2) fail('Those pairs could not be read.');
    const [a, b] = pair.map(String);
    if (!ids.has(a) || !ids.has(b) || a === b) fail('A pair names someone who is not in this exchange.');
    const key = [a, b].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push([a, b]);
  }
  await must(client.models.Exchange.update({ id: ex.id, exclusions: JSON.stringify(clean) }));
  return {};
}

async function runDraw(groupId: string, sub: string): Promise<Result> {
  const { ex, members } = await loadAsOrganizer(groupId, sub);
  if (ex.status === 'DRAWN') fail('Names are already drawn.');
  if (members.length < MIN_MEMBERS) fail(`A draw needs at least ${MIN_MEMBERS} people.`);

  const result = draw(members.map((m) => m.id), exclusionsOf(ex), rng, nameLookup(members));
  if (!result.ok) fail(result.message);

  // Clear anything left from an interrupted earlier attempt, then save the draw.
  const stale = await assignmentsOf(ex.id);
  await Promise.all(stale.map((r) => client.models.Assignment.delete({ id: r.id })));
  await Promise.all(
    Object.entries(result.assignment).map(([giver, receiver]) =>
      must(client.models.Assignment.create({ exchangeId: ex.id, giverMemberId: giver, receiverMemberId: receiver })),
    ),
  );
  await must(client.models.Exchange.update({ id: ex.id, status: 'DRAWN', drawnAt: new Date().toISOString() }));
  return { message: `Names drawn for ${members.length} people. Everyone can now open the exchange to see who they got.` };
}

async function leaveGroup(groupId: string, sub: string): Promise<Result> {
  const { ex, members, me } = await loadAsMember(groupId, sub);
  if (ex.organizerSub === sub) fail("Organisers can't leave their own exchange.");
  await removeFromExchange(ex, members, me);
  return { message: 'You have left the exchange.' };
}

async function removeMember(groupId: string, memberId: string, sub: string): Promise<Result> {
  const { ex, members } = await loadAsOrganizer(groupId, sub);
  const target = members.find((m) => m.id === memberId) ?? fail('That person is not in this exchange.');
  if (target.userSub === ex.organizerSub) fail("You can't remove yourself as the organiser.");
  return { message: await removeFromExchange(ex, members, target) };
}

/**
 * Removes a member. After the draw, repairs it with the fewest possible changes.
 * The message never says who was affected, so the organiser learns nothing.
 */
async function removeFromExchange(ex: ExchangeRow, members: MemberRow[], target: MemberRow): Promise<string> {
  const exclusions = exclusionsOf(ex).filter(([a, b]) => a !== target.id && b !== target.id);
  let message = `${target.displayName} has been removed.`;

  if (ex.status === 'DRAWN') {
    const rows = await assignmentsOf(ex.id);
    const result = repairAfterDropout(toAssignment(rows), target.id, exclusions, rng, nameLookup(members));
    if (!result.ok) fail(result.message);
    await applyChanges(ex.id, rows, result.assignment, result.changedGivers);
    await Promise.all(rows.filter((r) => r.giverMemberId === target.id).map((r) => client.models.Assignment.delete({ id: r.id })));
    const n = result.changedGivers.length;
    message += n === 1 ? ' One person got a new recipient and will see a note.' : ` ${n} people got new recipients and will see a note.`;
  }

  await client.models.Member.delete({ id: target.id });
  await must(client.models.Exchange.update({ id: ex.id, exclusions: JSON.stringify(exclusions) }));
  return message;
}

// ---------- helpers ----------

async function loadAsMember(groupId: string, sub: string) {
  const ex = (await maybe(client.models.Exchange.get({ id: groupId }))) ?? fail('That exchange no longer exists.');
  const members = await membersOf(ex.id);
  const me = members.find((m) => m.userSub === sub) ?? fail("You're not part of this exchange.");
  return { ex, members, me };
}

async function loadAsOrganizer(groupId: string, sub: string) {
  const loaded = await loadAsMember(groupId, sub);
  if (loaded.ex.organizerSub !== sub) fail('Only the organiser can do that.');
  return loaded;
}

/** Writes new receivers for the givers whose draw changed. */
async function applyChanges(
  exchangeId: string,
  rows: AssignmentRow[],
  next: Assignment,
  changedGivers: string[],
  newcomerId?: string,
) {
  const now = new Date().toISOString();
  await Promise.all(
    changedGivers.map((giver) => {
      const row = rows.find((r) => r.giverMemberId === giver);
      if (row) return must(client.models.Assignment.update({ id: row.id, receiverMemberId: next[giver], changedAt: now }));
      return must(
        client.models.Assignment.create({
          exchangeId,
          giverMemberId: giver,
          receiverMemberId: next[giver],
          changedAt: giver === newcomerId ? null : now,
        }),
      );
    }),
  );
}

function summary(ex: ExchangeRow, sub: string, memberCount: number) {
  return {
    id: ex.id,
    name: ex.name,
    budget: ex.budget,
    giftDate: ex.giftDate ?? null,
    status: ex.status ?? 'OPEN',
    isOrganizer: ex.organizerSub === sub,
    memberCount,
  };
}

function membersOf(exchangeId: string) {
  return all((nextToken) => client.models.Member.listMemberByExchangeId({ exchangeId }, { nextToken })).then((list) =>
    list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
  );
}

function assignmentsOf(exchangeId: string) {
  return all((nextToken) => client.models.Assignment.listAssignmentByExchangeId({ exchangeId }, { nextToken }));
}

function toAssignment(rows: AssignmentRow[]): Assignment {
  return Object.fromEntries(rows.map((r) => [r.giverMemberId, r.receiverMemberId]));
}

function exclusionsOf(ex: ExchangeRow): Exclusion[] {
  const raw = ex.exclusions;
  const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return Array.isArray(value) ? (value as Exclusion[]) : [];
}

function nameLookup(members: MemberRow[]) {
  const names = new Map(members.map((m) => [m.id, m.displayName]));
  return (id: string) => names.get(id) ?? 'Someone';
}

async function newJoinCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    const taken = await all((nextToken) => client.models.Exchange.listExchangeByJoinCode({ joinCode: code }, { nextToken }));
    if (taken.length === 0) return code;
  }
  throw new Error('Could not find a free invite code');
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v);
}

function text(v: unknown, label: string, min: number, max: number): string {
  const value = str(v).trim();
  if (value.length < min) fail(`${label} is required.`);
  if (value.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return value;
}

type GqlErrors = readonly { message: string }[] | undefined;

async function maybe<T>(p: Promise<{ data: T | null; errors?: GqlErrors }>): Promise<T | null> {
  const { data, errors } = await p;
  if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
  return data ?? null;
}

async function must<T>(p: Promise<{ data: T | null; errors?: GqlErrors }>): Promise<T> {
  const data = await maybe(p);
  if (data === null) throw new Error('The database returned nothing');
  return data;
}

async function all<T>(
  page: (nextToken: string | null | undefined) => Promise<{ data: T[]; nextToken?: string | null; errors?: GqlErrors }>,
): Promise<T[]> {
  const out: T[] = [];
  let nextToken: string | null | undefined;
  do {
    const r = await page(nextToken);
    if (r.errors?.length) throw new Error(r.errors.map((e) => e.message).join('; '));
    out.push(...r.data);
    nextToken = r.nextToken;
  } while (nextToken);
  return out;
}
