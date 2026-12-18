// Thin wrapper over the GraphQL operations the santa-api Lambda serves.
// Every call goes through AppSync with the signed-in user's Cognito token;
// the Lambda decides what this user may see. The browser never gets other
// people's assignments, so even the organiser cannot peek.
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';

const client = generateClient<Schema>();

export type GroupSummary = {
  id: string;
  name: string;
  budget: number;
  giftDate: string | null;
  status: 'OPEN' | 'DRAWN';
  isOrganizer: boolean;
  memberCount: number;
};

export type Member = {
  id: string;
  displayName: string;
  city: string;
  isMe: boolean;
  isOrganizer: boolean;
  hasWishlist: boolean;
};

export type GroupDetail = {
  group: GroupSummary & { joinCode: string | null };
  members: Member[];
  exclusions: [string, string][] | null; // organiser only
  me: { memberId: string; wishlist: string };
};

export type Recipient = {
  displayName: string;
  city: string;
  wishlist: string;
  changedAt: string | null; // set when a dropout or late joiner changed this person's draw
};

type Envelope<T> = ({ ok: true } & T) | { ok: false; message: string };

async function call<T>(op: () => Promise<{ data?: unknown; errors?: { message: string }[] }>): Promise<T> {
  const { data, errors } = await op();
  if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
  const parsed = (typeof data === 'string' ? JSON.parse(data) : data) as Envelope<T> | null;
  if (!parsed) throw new Error('No response from the server.');
  if (parsed.ok === false) throw new Error((parsed as { message: string }).message);
  return parsed as T;
}

export const api = {
  myGroups: () => call<{ groups: GroupSummary[] }>(() => client.queries.myGroups()),
  getGroup: (groupId: string) => call<GroupDetail>(() => client.queries.getGroup({ groupId })),
  myRecipient: (groupId: string) => call<{ recipient: Recipient }>(() => client.queries.myRecipient({ groupId })),
  createGroup: (input: { name: string; budget: number; giftDate: string; displayName: string; city: string }) =>
    call<{ groupId: string }>(() => client.mutations.createGroup(input)),
  joinGroup: (input: { joinCode: string; displayName: string; city: string }) =>
    call<{ groupId: string; message?: string }>(() => client.mutations.joinGroup(input)),
  updateWishlist: (groupId: string, wishlist: string) =>
    call<object>(() => client.mutations.updateWishlist({ groupId, wishlist })),
  setExclusions: (groupId: string, exclusions: [string, string][]) =>
    call<object>(() => client.mutations.setExclusions({ groupId, exclusions: JSON.stringify(exclusions) })),
  runDraw: (groupId: string) => call<{ message: string }>(() => client.mutations.runDraw({ groupId })),
  leaveGroup: (groupId: string) => call<{ message: string }>(() => client.mutations.leaveGroup({ groupId })),
  removeMember: (groupId: string, memberId: string) =>
    call<{ message: string }>(() => client.mutations.removeMember({ groupId, memberId })),
};
