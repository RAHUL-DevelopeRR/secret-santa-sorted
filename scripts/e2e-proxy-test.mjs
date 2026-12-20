// End-to-end test of the deployed santa-api Lambda with made-up people.
// Each "person" is just a fake Cognito sub; no accounts or passwords are involved.
// Usage: node scripts/e2e-proxy-test.mjs <santa-api-lambda-function-name> <aws-profile>
// It leaves one test exchange in DynamoDB, owned by fake users that no real account can see.
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [fn, profile] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), 'santa-e2e-'));
const runId = Date.now().toString(36);
const people = {
  asha: { sub: `proxy-asha-${runId}`, name: 'Asha', city: 'Chennai' },
  bilal: { sub: `proxy-bilal-${runId}`, name: 'Bilal', city: 'Mumbai' },
  chitra: { sub: `proxy-chitra-${runId}`, name: 'Chitra', city: 'Delhi' },
  dev: { sub: `proxy-dev-${runId}`, name: 'Dev', city: 'Kolkata' },
};

let passed = 0;
let failed = 0;
const check = (label, cond, detail = '') => {
  if (cond) {
    passed++;
    console.log(`  PASS  ${label}`);
  } else {
    failed++;
    console.log(`  FAIL  ${label} ${detail}`);
  }
};

function call(person, fieldName, args = {}) {
  const typeName = ['myGroups', 'getGroup', 'myRecipient'].includes(fieldName) ? 'Query' : 'Mutation';
  const payload = { typeName, fieldName, arguments: args, identity: { sub: person.sub, username: person.sub } };
  const inFile = join(dir, 'in.json');
  const outFile = join(dir, 'out.json');
  writeFileSync(inFile, JSON.stringify(payload));
  const meta = execFileSync(
    'aws',
    ['lambda', 'invoke', '--function-name', fn, '--region', 'us-east-1', '--profile', profile,
      '--cli-binary-format', 'raw-in-base64-out', '--payload', `file://${inFile}`, outFile],
    { encoding: 'utf8' },
  );
  if (meta.includes('FunctionError')) throw new Error(`Lambda crashed on ${fieldName}: ${readFileSync(outFile, 'utf8')}`);
  return JSON.parse(readFileSync(outFile, 'utf8'));
}

const { asha, bilal, chitra, dev } = people;

console.log('\n1. Asha creates an exchange');
const created = call(asha, 'createGroup', { name: 'Proxy test exchange', budget: 500, giftDate: '2026-12-25', displayName: asha.name, city: asha.city });
check('createGroup ok', created.ok === true, JSON.stringify(created));
const groupId = created.groupId;

console.log('\n2. Validation on create');
const badBudget = call(asha, 'createGroup', { name: 'x', budget: 10, giftDate: '2026-12-25', displayName: 'A', city: 'B' });
check('budget below 50 is refused with a clear message', badBudget.ok === false && /Budget/.test(badBudget.message), badBudget.message);

console.log('\n3. Bilal and Chitra join with the invite code');
const g0 = call(asha, 'getGroup', { groupId });
check('organiser sees the invite code', typeof g0.group?.joinCode === 'string' && g0.group.joinCode.length === 6, JSON.stringify(g0.group));
const code = g0.group.joinCode;
check('join code avoids 0/O/1/I', !/[01OI]/.test(code), code);
const jb = call(bilal, 'joinGroup', { joinCode: code.toLowerCase(), displayName: bilal.name, city: bilal.city });
check('Bilal joins (lower-case code accepted)', jb.ok === true && jb.groupId === groupId, JSON.stringify(jb));
const jc = call(chitra, 'joinGroup', { joinCode: code, displayName: chitra.name, city: chitra.city });
check('Chitra joins', jc.ok === true, JSON.stringify(jc));
const again = call(chitra, 'joinGroup', { joinCode: code, displayName: chitra.name, city: chitra.city });
check('joining twice is harmless', again.ok === true && /already/.test(again.message ?? ''), JSON.stringify(again));
const clash = call(dev, 'joinGroup', { joinCode: code, displayName: 'asha', city: 'Pune' });
check('a duplicate name (any case) is refused', clash.ok === false && /name/.test(clash.message), clash.message);
const wrong = call(dev, 'joinGroup', { joinCode: 'ZZZZZZ', displayName: 'Dev', city: 'Pune' });
check('an unknown code is refused', wrong.ok === false, wrong.message);

console.log('\n4. Privacy before the draw');
const gb = call(bilal, 'getGroup', { groupId });
check('a member sees all 3 people', gb.members?.length === 3, JSON.stringify(gb.members));
check('a non-organiser does not get the invite code', gb.group?.joinCode === null);
check('a non-organiser does not get the exclusions', gb.exclusions === null);
const outsider = call(dev, 'getGroup', { groupId });
check('an outsider cannot open the exchange', outsider.ok === false, outsider.message);
const early = call(bilal, 'myRecipient', { groupId });
check('no recipient before the draw', early.ok === false && /not been drawn/.test(early.message), early.message);

console.log('\n5. Wishlists');
for (const p of [asha, bilal, chitra]) {
  const w = call(p, 'updateWishlist', { groupId, wishlist: `${p.name}'s wish: a warm scarf and a good book` });
  check(`${p.name} saves a wishlist`, w.ok === true, JSON.stringify(w));
}

console.log('\n6. Organiser-only actions');
const gm = call(asha, 'getGroup', { groupId });
const idOf = Object.fromEntries(gm.members.map((m) => [m.displayName, m.id]));
const notOrg = call(bilal, 'runDraw', { groupId });
check('a non-organiser cannot run the draw', notOrg.ok === false && /organiser/.test(notOrg.message), notOrg.message);

console.log('\n7. An impossible draw is explained, not attempted');
const ex1 = call(asha, 'setExclusions', { groupId, exclusions: JSON.stringify([[idOf.Asha, idOf.Bilal]]) });
check('organiser sets Asha and Bilal to avoid each other', ex1.ok === true, JSON.stringify(ex1));
const impossible = call(asha, 'runDraw', { groupId });
check('with 3 people and one avoided pair the draw is refused with a reason', impossible.ok === false, JSON.stringify(impossible));
console.log(`        message: "${impossible.message}"`);

console.log('\n8. The real draw');
const ex2 = call(asha, 'setExclusions', { groupId, exclusions: JSON.stringify([]) });
check('exclusions cleared', ex2.ok === true);
const drawn = call(asha, 'runDraw', { groupId });
check('runDraw ok', drawn.ok === true, JSON.stringify(drawn));
const twice = call(asha, 'runDraw', { groupId });
check('drawing twice is refused', twice.ok === false, twice.message);

function recipients(list) {
  const map = {};
  for (const p of list) {
    const r = call(p, 'myRecipient', { groupId });
    check(`${p.name} gets a recipient`, r.ok === true, JSON.stringify(r));
    map[p.name] = r.recipient;
  }
  return map;
}
function checkChain(map, label) {
  const givers = Object.keys(map);
  const receivers = givers.map((g) => map[g]?.displayName);
  check(`${label}: nobody draws themselves`, givers.every((g) => map[g]?.displayName !== g), JSON.stringify(receivers));
  check(`${label}: everyone is someone's recipient exactly once`, new Set(receivers).size === givers.length && receivers.every((r) => givers.includes(r)), JSON.stringify(receivers));
}

const r1 = recipients([asha, bilal, chitra]);
checkChain(r1, 'after draw');
check('the recipient comes with their wishlist and city', Object.values(r1).every((r) => /warm scarf/.test(r.wishlist) && r.city), JSON.stringify(r1));
console.log(`        draw: ${Object.entries(r1).map(([g, r]) => `${g} -> ${r.displayName}`).join(', ')}`);
const orgView = call(asha, 'getGroup', { groupId });
check('the organiser view contains no assignments', !JSON.stringify(orgView).match(/receiver|assignment/i));

console.log('\n9. Late joiner after the draw');
const jd = call(dev, 'joinGroup', { joinCode: code, displayName: dev.name, city: dev.city });
check('Dev joins after the draw and is slotted in', jd.ok === true && /slotted in/.test(jd.message ?? ''), JSON.stringify(jd));
call(dev, 'updateWishlist', { groupId, wishlist: "Dev's wish: a warm scarf and a good book" });
const r2 = recipients([asha, bilal, chitra, dev]);
checkChain(r2, 'after late join');
const changedByJoin = ['Asha', 'Bilal', 'Chitra'].filter((n) => r1[n].displayName !== r2[n].displayName);
check('only one existing draw changed for the late joiner', changedByJoin.length === 1, JSON.stringify(changedByJoin));
check('the person whose draw changed sees a "plans changed" flag', changedByJoin.every((n) => r2[n].changedAt));
check('Dev, the newcomer, has no "plans changed" flag', !r2.Dev.changedAt);
console.log(`        draw: ${Object.entries(r2).map(([g, r]) => `${g} -> ${r.displayName}`).join(', ')}`);

console.log('\n10. A dropout after the draw');
const left = call(bilal, 'leaveGroup', { groupId });
check('Bilal leaves', left.ok === true, JSON.stringify(left));
const orgLeave = call(asha, 'leaveGroup', { groupId });
check('the organiser cannot leave', orgLeave.ok === false, orgLeave.message);
const r3 = recipients([asha, chitra, dev]);
checkChain(r3, 'after dropout');
const changedByDrop = ['Asha', 'Chitra', 'Dev'].filter((n) => r2[n].displayName !== r3[n].displayName);
check('only the person who had Bilal got a new recipient', changedByDrop.length === 1 && r2[changedByDrop[0]].displayName === 'Bilal', JSON.stringify(changedByDrop));
console.log(`        draw: ${Object.entries(r3).map(([g, r]) => `${g} -> ${r.displayName}`).join(', ')}`);
const gone = call(bilal, 'myRecipient', { groupId });
check('Bilal can no longer see a recipient', gone.ok === false, gone.message);

console.log('\n11. Lists');
const mg = call(asha, 'myGroups');
check('Asha sees the exchange in her list as DRAWN with 3 members', mg.groups?.some((g) => g.id === groupId && g.status === 'DRAWN' && g.memberCount === 3), JSON.stringify(mg.groups));

console.log(`\nResult: ${passed} passed, ${failed} failed. groupId=${groupId} run=${runId}`);
process.exit(failed ? 1 : 0);
