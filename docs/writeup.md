# Secret Santa, Sorted

WeMakeDevs Winter Hacks 2026 (Bharat Builds Tour, with AWS Builder Center). Team Tiger T37.

## The problem

Every December, friends and families spread across Chennai, Mumbai, Delhi and Kolkata try to run Secret Santa over a group chat. With everyone in different cities, there is no hat to draw from and no party to sort it out. The organiser knows everyone's pick. Couples draw each other and the draw is redone. One person drops out and the whole group redraws and re-shops.

## What it does

Sign in with Google or with email and password. Create an exchange with a budget in rupees and a date, and share the invite link. Friends join, add their city and write a private wishlist. The organiser marks pairs who shouldn't draw each other. Each person sees only their own recipient, with that person's city and wishlist, inside a wrapped present they tap to open. If someone drops out, usually only the person who had them gets a new recipient. A late joiner normally changes one existing draw.

## How it's built

A React and Vite front end. The draw uses randomised bipartite matching, so it always finds a valid draw when one exists, and explains why when none does. 13 unit tests pass, one checking the draw against brute force on 3,000 random groups. An end-to-end script ran 50 checks against the deployed Lambda with four made-up people. All passed.

## Where AWS fits

- **Amplify Gen 2**: the whole backend, defined in TypeScript and deployed.
- **Amplify Hosting**: serves the site over HTTPS with security headers.
- **Cognito**: Google and email sign-in.
- **AppSync**: the GraphQL API. Every call carries the user's token.
- **Lambda**: runs the draw, the repairs and every permission check.
- **DynamoDB**: exchanges, members, wishlists and assignments.
- **CloudFormation**: the hosting app and a least-privilege developer IAM user.

No app user can read the tables directly: every request goes through the Lambda, which returns only the caller's own recipient. The organiser cannot peek.

## What was hard

Keeping the secret from the organiser: every request goes through one Lambda that checks who is asking. Then repairing the draw without leaking anything. A dropout is a handoff (one change), else one swap (two changes), and a full redraw only as a last resort.

## AI tools used

Claude Code (Anthropic) helped write the code, tests, illustrations and README.

## Short version

Secret Santa for friends and families spread across Indian cities, run over group chats. Sign in, set a budget in rupees, share an invite link, write a private wishlist. A server-side draw on AWS respects couples and siblings. Each person sees only their own recipient; the organiser cannot peek. A dropout or late joiner usually changes one or two draws, not everyone's. Built on Amplify Gen 2, Amplify Hosting, Cognito, AppSync, Lambda, DynamoDB and CloudFormation. 13 unit tests and 50 end-to-end checks on the deployed Lambda pass. Built with help from Claude Code.

## Links

- Live app: https://main.d21o258qq6u3lo.amplifyapp.com
- Repo: https://github.com/RAHUL-DevelopeRR/secret-santa-sorted
- Demo video: https://youtu.be/ph7-m-Xh4xQ
