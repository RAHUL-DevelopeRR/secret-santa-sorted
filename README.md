<p align="center">
  <img src="docs/art/banner.svg" alt="Secret Santa, Sorted: Santa holding a present under a garland on a snowy night" width="100%">
</p>

<p align="center">
  <b>A Christmas gift exchange for friends in different cities.</b><br>
  Set a budget, share a sealed wishlist, and let a fair draw pick who buys for whom.<br>
  <b>Nobody sees who got whom, not even the organiser.</b> Someone drops out? Only their Santa's draw changes.
</p>

<p align="center">
  <a href="https://main.d21o258qq6u3lo.amplifyapp.com"><b>🎄 Open the live app</b></a>
  &nbsp;·&nbsp; <a href="#how-it-works">How it works</a>
  &nbsp;·&nbsp; <a href="#built-on-aws">Built on AWS</a>
  &nbsp;·&nbsp; <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center">
  Built for <b>WeMakeDevs Winter Hacks 2026</b> (Bharat Builds Tour, with AWS Builder Center), 17–20 December 2026 · Team <b>Tiger T37</b>
</p>

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## The problem

<img src="docs/art/santa.svg" alt="Santa, the mascot, holding a wrapped present" width="200" align="right">

Every December a group chat tries to run Secret Santa, and the same four things go wrong:

- **The organiser knows everyone's pick**, so it isn't secret for them.
- **Couples or siblings draw each other**, so the draw is redone, and everyone can tell.
- **One friend drops out two days before the party**, and the whole group redraws and re-shops.
- **Wishlists get posted in the chat**, so everyone knows what everyone wants.

It is worse when the group is spread across Chennai, Mumbai, Delhi and Kolkata: there is no hat
to pull names from, and no party where it all gets sorted out in person.

**Secret Santa, Sorted** fixes all four. Santa here is our mascot, and he is very good at keeping secrets.

<br clear="right">

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## How it works

<p align="center">
  <img src="docs/art/how-it-works.svg" alt="1 Create and invite, 2 Draw names, 3 Unwrap your person" width="100%">
</p>

1. **Sign in** with Google, or with an email and password.
2. **Create an exchange:** a name, a budget in ₹ and an exchange date. You get a six-letter invite code and a link.
3. **Friends join** from the link, add their city and write a private wishlist.
4. **The organiser marks pairs who shouldn't draw each other:** couples, siblings, roommates.
5. **Draw names.** The draw runs on the server. Each person sees only who *they* got, with that person's city and wishlist.
6. **Unwrap.** Your person is hidden inside a wrapped present. Tap it, and it opens into a gift tag with their name.
7. **Someone drops out?** Their Santa takes over their recipient. If that pair isn't allowed, one swap with one other person fixes it.
   Only the people whose draw changed see a "plans changed" note. Nobody else's draw changes.
8. **Someone joins late?** They are slotted into the existing chain by changing one person's draw.

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## The hard part, and how it is solved

<img src="docs/art/gift.svg" alt="A wrapped red present with a gold bow and a gift tag" width="170" align="right">

The draw is a **perfect matching** problem: every giver gets exactly one receiver, nobody gets
themselves, and no excluded pair is matched. [`shared/draw.ts`](shared/draw.ts) handles it:

- **It always finds a valid draw when one exists.** It uses randomised bipartite matching
  (Kuhn's augmenting-path algorithm), not "shuffle and hope". When no draw is possible, it says why,
  for example *"Asha is excluded from everyone else, so there is nobody left for them to draw."*
- **It avoids two-person loops** (A gets B and B gets A), which let both people guess their Santa.
- **Minimal repair after a dropout:** a handoff (1 change), else a single swap (2 changes),
  and a full redraw only as a last resort.
- **Minimal insert for a late joiner:** 1 existing draw changes.
- **Fair randomness:** the server uses Node's `crypto.randomInt`, not `Math.random`.

<br clear="right">

### How we know it works

- [`shared/draw.test.ts`](shared/draw.test.ts) checks the algorithm against a brute-force search on
  **3,000 random groups**, and checks the repair rules on **2,000 random dropouts** (`npm test`).
- [`scripts/e2e-proxy-test.mjs`](scripts/e2e-proxy-test.mjs) drives the **deployed** Lambda with four
  made-up people (Asha, Bilal, Chitra and late-joiner Dev) and checks **50 things** end to end:
  joining, privacy before the draw, an impossible draw being explained, the draw itself, a late joiner,
  a dropout, and that only the right people's draws change. All 50 passed on the live AWS backend.

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## Built on AWS

| Service | What it does here |
|---|---|
| **AWS Amplify Gen 2** | Defines the whole backend in TypeScript ([`amplify/`](amplify)) and deploys it |
| **AWS Amplify Hosting** | Serves the website over HTTPS, with security headers ([`infra/hosting.yaml`](infra/hosting.yaml)) |
| **Amazon Cognito** | Sign-in: a user pool with Google as an identity provider, plus email and password |
| **AWS AppSync** | The GraphQL API the app calls. Every call carries the user's Cognito token |
| **AWS Lambda** | `santa-api` runs the draw, the dropout repair and every permission check |
| **Amazon DynamoDB** | Stores exchanges, members, wishlists and assignments |
| **AWS CloudFormation** | The hosting app and a least-privilege developer IAM user are defined as code in [`infra/`](infra) |

**Why the secret holds:** no app user can read the data tables. Only the `santa-api` Lambda can
touch them (IAM, `allow.resource`). The Lambda checks who is calling (`identity.sub`) and returns
only that person's own recipient. The organiser's browser never receives the draw, so there is
nothing to find in DevTools.

```
 Browser (React + Vite) ── served by ──▶ Amplify Hosting
        │  sign in (Google or email)
        ▼
     Cognito ── token ──▶ AppSync (GraphQL)
                              │
                              ▼
                  Lambda "santa-api"   draw · repair · permission checks
                              │ IAM only
                              ▼
                  DynamoDB   Exchange · Member · Assignment
```

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## Design

The look is a winter night: deep pine and cranberry, ivory paper cards with a gold hairline border,
softly falling snow and a garland of swaying ornaments. Headings are set in **Fraunces**, body text in
**Figtree**. The logo is a cranberry wax seal pressed with a gold star and a sprig of holly. Every
illustration in this README and in the app is drawn by hand as SVG for this project. Animation turns
itself off for anyone whose device asks for reduced motion.

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## Run it yourself

You need Node.js 20 or later, an AWS account (the Free Tier is enough) and a Google OAuth client.

```powershell
npm install
aws login                                   # AWS credentials for the sandbox
npx ampx sandbox secret set GOOGLE_CLIENT_ID
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
npx ampx sandbox                            # deploys your own backend and writes amplify_outputs.json
npm run dev                                 # http://localhost:5173
npm test                                    # draw algorithm tests
```

In Google Cloud Console, the OAuth client (type *Web application*) needs:

- Authorized JavaScript origin: `https://<cognito-domain>`
- Authorized redirect URI: `https://<cognito-domain>/oauth2/idpresponse`

`<cognito-domain>` is `auth.oauth.domain` in `amplify_outputs.json`, written by the first
`npx ampx sandbox` run. For that first run, set the two Google secrets to any placeholder, then put
in the real values once the Google client exists.

To host the site, deploy [`infra/hosting.yaml`](infra/hosting.yaml) with CloudFormation, then upload
a zip of `dist/` with `aws amplify create-deployment` and `aws amplify start-deployment`. Add the
hosted address to `callbackUrls` and `logoutUrls` in [`amplify/auth/resource.ts`](amplify/auth/resource.ts).

<p align="center"><img src="docs/art/divider.svg" alt="" width="70%"></p>

## AI tools used

Claude Code (Anthropic) helped write the code, the tests, the illustrations and this README.
The hackathon rules ask for this, so it is listed here.

## Licence

[MIT](LICENSE)

<p align="center"><br><img src="docs/art/gift.svg" alt="" width="90"><br><i>Merry Christmas, wherever your friends are.</i></p>
