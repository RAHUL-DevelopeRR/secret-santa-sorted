# 🎁 Secret Santa, Sorted

A Christmas gift exchange for friends in different cities. Set a budget, share a private
wishlist, and let the draw pick who buys for whom. **Nobody sees who got whom, not even the
organiser.** When someone drops out or joins late, only one or two people's draws change.

Built for **WeMakeDevs Winter Hacks 2026** (Bharat Builds Tour, with AWS Builder Center),
December 17–20, 2026. Team **Tiger T37**.

## The problem

Every December a WhatsApp group tries to run Secret Santa. Someone writes names on chits,
photographs them, or uses a random website. Then:

- the organiser knows everyone's pick, so it isn't secret for them;
- couples or siblings draw each other, so the draw is redone and everyone sees it was redone;
- one friend drops out two days before the party, and the whole group has to redraw and re-shop;
- wishlists get posted in the group chat, so everyone knows what everyone wants.

## What it does

1. **Sign in with Google.** No new password.
2. **Create an exchange.** Name, budget in ₹, exchange date. You get an invite code and link.
3. **Friends join** from the link and write a private wishlist.
4. **The organiser marks pairs who shouldn't draw each other** (couples, siblings, roommates).
5. **Draw names.** The draw runs on the server. Each person sees only who *they* got, and
   that person's wishlist.
6. **Someone drops out?** Their Santa simply takes over their recipient. If that pair isn't
   allowed, one swap with one other person fixes it. Only those people see a "plans changed"
   note. Nobody else's draw changes, and nobody learns anything new.
7. **Someone joins late?** They're slotted into the existing chain by changing one person's draw.

## The hard part, and how it is solved

The draw is a **perfect matching** problem: every giver gets exactly one receiver, nobody gets
themselves, and no excluded pair is matched. [`shared/draw.ts`](shared/draw.ts):

- **Always finds a valid draw when one exists.** It uses randomised bipartite matching
  (Kuhn's augmenting-path algorithm), not "shuffle and hope". When no draw is possible it
  says why: *"Asha is excluded from everyone else, so there is nobody left for them to draw."*
- **Avoids two-person loops** (A gets B and B gets A), which let both people guess their Santa.
- **Minimal repair after a dropout.** Handoff (1 change), else a single swap (2 changes),
  else a full redraw only as a last resort.
- **Minimal insert for a late joiner** (1 existing change).
- **Fair randomness.** The server uses Node's `crypto.randomInt`, not `Math.random`.

[`shared/draw.test.ts`](shared/draw.test.ts) checks this against a brute-force search on
3,000 random groups and checks the repair rules on 2,000 random dropouts.

## Built on AWS

| Service | What it does here |
|---|---|
| **AWS Amplify Gen 2** | Defines the whole backend in TypeScript (`amplify/`), deploys it, and hosts the site |
| **Amazon Cognito** | Google sign-in (Cognito user pool with Google as an identity provider) |
| **AWS AppSync** | GraphQL API the app calls; every call carries the user's Cognito token |
| **AWS Lambda** | `santa-api` runs the draw, the dropout repair and every permission check |
| **Amazon DynamoDB** | Stores exchanges, members, wishlists and assignments |

**Why the secret holds:** the data tables are not readable by any app user. Only the
`santa-api` Lambda can touch them (IAM, `allow.resource`). The Lambda checks who is calling
(`event.identity.sub`) and returns only that person's own recipient. The organiser's browser
never receives the draw, so there is nothing to peek at in DevTools.

```
Browser (React) ──Google sign-in──▶ Cognito
      │  GraphQL + Cognito token
      ▼
   AppSync ──▶ Lambda "santa-api" (draw · repair · permission checks)
                    │ IAM only
                    ▼
                DynamoDB (Exchange · Member · Assignment)
```

## Run it yourself

Needs Node.js 20+, an AWS account (the Free Tier is enough) and a Google OAuth client.

```powershell
npm install
aws login                                   # AWS credentials for the sandbox
npx ampx sandbox secret set GOOGLE_CLIENT_ID
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
npx ampx sandbox                            # deploys your own backend, writes amplify_outputs.json
npm run dev                                 # http://localhost:5173
npm test                                    # draw algorithm tests
```

In Google Cloud Console, the OAuth client (type *Web application*) needs:

- Authorized JavaScript origin: `https://<cognito-domain>`
- Authorized redirect URI: `https://<cognito-domain>/oauth2/idpresponse`

`<cognito-domain>` is `auth.oauth.domain` in `amplify_outputs.json`, written by the first
`npx ampx sandbox` run. For that first run, set the two Google secrets to any placeholder,
then put the real values in once the Google client exists.

## AI tools used

Claude Code (Anthropic) helped write the code and the draw algorithm's tests. As the
hackathon rules ask, it is listed here.

## Licence

MIT
