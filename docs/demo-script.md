# Demo video script: Secret Santa, Sorted

**Target length: 2:45** (the limit is under 3:00). About 330 spoken words.
The judges see only this video, so every feature you mention must be **on screen**, and **AWS must be visibly working**.

---

## Before you record (20 to 30 minutes)

**Three people, three browser windows.** Set the accounts up *before* recording, so you never wait for a code on camera.

| Window | Who | How they sign in |
|---|---|---|
| A: your normal browser | **You (organiser)**, e.g. "Rahul" in Chennai | **Continue with Google** |
| B: a private / incognito window | **Meera**, Mumbai | Email: **Create an account** with your Zoho address, confirm the 6-digit code from the Zoho inbox |
| C: a different browser (e.g. Edge) | **Arjun**, Delhi | Email: **Create an account** with a third address you can read |

Then:

1. In all three windows, open **https://main.d21o258qq6u3lo.amplifyapp.com** and sign in once, so each is ready.
2. **Delete or ignore old test exchanges.** On camera you'll create a fresh one.
3. In a 4th tab of window A, sign in to the **AWS console** (account 608942062000, us-east-1) and open these, each in its own tab:
   - **Amplify:** the app `secret-santa-sorted`, branch `main`, showing the live domain.
   - **Lambda:** the function whose name contains `santaapi` → *Monitor* → *View CloudWatch logs* → the latest log stream.
   - **DynamoDB:** *Tables* (the Exchange, Member and Assignment tables).
   - **Cognito:** *User pools* → the pool → *Users* (shows the 3 accounts). **Blur the email column** when editing.
4. In a terminal, have the end-to-end test output ready (run it once beforehand, takes about 2 minutes):
   ```powershell
   node scripts/e2e-proxy-test.mjs amplify-secretsantasorted-H-santaapilambda207097A0-vlDlRU2qGYLG friend
   ```
   Keep the final lines (the dropout section and `Result: 50 passed, 0 failed`) on screen.
5. Browser zoom **110 %**, close other tabs, turn on Do Not Disturb, hide bookmarks.
6. Record with **Xbox Game Bar** (`Win + Alt + R`) or OBS, at 1080p. Record your voice separately if the room is noisy.

> **Privacy check:** don't show the AWS account ID bar, email addresses, the Google client secret or any password on screen.

---

## The script

| Time | On screen | You say |
|---|---|---|
| **0:00 – 0:15** | Window A: the landing page, snow falling, garland swaying. Slowly scroll to the three feature cards. | "Every December, friends in different cities try to do Secret Santa over a group chat. The organiser sees every pick, couples draw each other, and when one person drops out, everyone has to redraw. **Secret Santa, Sorted** fixes that." |
| **0:15 – 0:35** | Window A (signed in): fill **Start a new exchange**: *Friends Across India*, budget **500**, date **25 Dec**, *Rahul*, *Chennai* → **Create exchange**. The group page opens. Click **Copy invite link**. | "I'm signed in with Google through **Amazon Cognito**. I create an exchange: a name, a budget in rupees and a date. It gives me a six-letter invite code I can share anywhere." |
| **0:35 – 0:55** | Window B (Meera): paste the invite link → *Meera*, *Mumbai* → **Join**. Type a wishlist: *"A warm scarf, any colour but yellow"* → **Save wishlist**. Then window C (Arjun): paste the link → *Arjun*, *Delhi* → **Join**. | "Meera joins from Mumbai with an email account, and writes a wishlist. Only the person who draws her can ever read it, not even me. Arjun joins from Delhi." |
| **0:55 – 1:10** | Window A: refresh. Show the 3 people. Under **Pairs who shouldn't draw each other**, pick two people → **Add pair**. Then remove it again (with three people it would leave no valid draw). | "As the organiser I can keep couples or siblings apart. If those rules make a draw impossible, the app tells you exactly why, instead of failing silently." |
| **1:10 – 1:30** | Window A: click **🎄 Draw names**. Show the success message and the reveal card with the **wrapped present**. Click **Tap to unwrap**: it opens into a gift tag with the name. | "Draw names. The draw runs on the server, in an **AWS Lambda** function, not in my browser. I only see *my* person. I can't see who anyone else got, and neither can anyone poking around in DevTools." |
| **1:30 – 1:45** | Window B (Meera): open the exchange → **Tap to unwrap** → the gift tag with her person, their city and wishlist. | "Meera unwraps hers and sees her person's city and wishlist. Everyone gets exactly one person, nobody gets themselves, and there are no two-person loops that give the game away." |
| **1:45 – 2:05** | Terminal: the end-to-end test output, scrolled to **"10. A dropout after the draw"** and **`Result: 50 passed, 0 failed`**. | "The hard part is changes. When someone drops out, only the one person who had them gets a new name, and they see a 'plans changed' note. A late joiner changes just one existing draw. This test drives the live AWS backend with four people and checks fifty rules. All fifty pass." |
| **2:05 – 2:35** | AWS console, quick cuts (5 to 7 seconds each): **Amplify** app with the live domain → **Cognito** users (blurred emails) → **Lambda** CloudWatch log lines like `{"op":"runDraw","ok":true}` → **DynamoDB** tables. | "Here's AWS doing the work. **Amplify** hosts the site and defined this whole backend in TypeScript. **Cognito** handles Google and email sign-in. **AppSync** is the API. The **Lambda** runs the draw and every permission check, and notice its logs record the operation, never who drew whom. **DynamoDB** stores everything, and only the Lambda can read it." |
| **2:35 – 2:48** | GitHub repo page: the README banner with Santa, then scroll past *How it works*. End on the live URL. | "It's open source, with tests, on GitHub. It's live right now on AWS Amplify. Secret Santa, Sorted: Merry Christmas, wherever your friends are." |

**Spoken total:** about 330 words, roughly 2:45 at a calm pace. If you run long, cut the pairs step (0:55–1:10) first.

---

## After recording

1. Trim the start and end. Add the live URL as on-screen text for the last 3 seconds.
2. Upload to **YouTube** → visibility **Unlisted** (or Public). Title: *Secret Santa, Sorted: WeMakeDevs Winter Hacks 2026 (AWS)*.
3. **Open the link in a signed-out / private window** to confirm it plays (the rules ask you to check this).
4. Check the length is **under 3:00**.
5. Submit on the Winter Hacks page from **your own** WeMakeDevs account (*Check in* → submission form): the repo link, the YouTube link and the writeup. **Deadline: tonight, 20 Dec, midnight IST.**

**Links to paste**
- Repo: https://github.com/RAHUL-DevelopeRR/secret-santa-sorted
- Live app: https://main.d21o258qq6u3lo.amplifyapp.com
