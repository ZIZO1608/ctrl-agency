# CTRL system

The daily work, clients, money, reports and team chat of a creative agency, in Arabic and English. One Node process, one SQLite file, no build step.

## Run it here

```
npm ci
npm run dev        # http://localhost:3000, setup code: dev-setup-code
npm test
```

## Put it on Coolify

1. In your project choose **+ New**, then **Public repository** (or your GitHub App once the repository is private). Paste the repository address, **Check Repository**, branch `main`, Build pack **Dockerfile**. Set **Ports Exposes** to `3000`.
2. Add your domain, starting with `https://`. Notifications and voice need https.
   A chat message shows a card with a soft sound in an open system, and a phone notification when it is closed. Each person turns phone notifications on once (Chat or My account). On an iPhone: Share, Add to Home Screen, open CTRL from the new icon, then turn them on. Settings, People shows who has not.
   The system itself explains how to install it on a computer, Android and iPhone: **Install the app** in the menu, in My account, and as a guided tour.
3. **Persistent Storage**, **Add**, **Volume Mount**, Destination Path `/data`, before the first deploy. Everything lives there: database, files, backups. Without it, every update starts empty.
4. Environment variables:

| Name | Needed | What it is |
|---|---|---|
| `SETUP_CODE` | yes | A long secret you choose. It's asked once, when the first account is made. |
| `PUBLIC_URL` | yes | The full address, for example `https://system.example.com` |
| `OPENROUTER_API_KEY` | for AI | Lead messages, captions and content ideas, voice to task |
| `OPENROUTER_MODELS`, `OPENROUTER_AUDIO_MODELS` | no | Model names, separated by commas |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | for email | Sending email to leads |
| `MAX_UPLOAD_MB` | no | Largest file, 300 by default |

5. Large videos: Coolify's proxy (Traefik) cuts any upload that takes longer than 60 seconds. In Coolify open Servers, your server, Proxy, Configuration and add these under `command:`, then restart the proxy. Check the two names match the `--entrypoints.` lines already there.

```
- '--entrypoints.http.transport.respondingTimeouts.readTimeout=30m'
- '--entrypoints.https.transport.respondingTimeouts.readTimeout=30m'
```

6. Deploy, open the address, enter the setup code, make your account. Then follow the short list on Today: agency details, prices, invite the team.

Run only one copy of the container: SQLite has one writer.

## Questions form

The page is at `/questions`. Anyone can answer it, without an account and even where scripts are blocked. Only the manager can read the answers, under Settings, Developer, where the page can also be closed or given other questions.

## Client calendars and ratings

- **Clients, Calendars**: a month for each client. Spread the package over the days, write the ideas, send the link on WhatsApp. The client approves it all or asks for a change on one item. Then give it to the team: each item becomes a task that follows its day. Any month can be saved as a picture, a tall picture for phones, or an A4 PDF, in both languages, light or dark.
- **Clients, Ratings**: one button sends a link with one question at a time. The system also reminds management to ask during the first days of a month.
- The client's page is `/c/<their key>`, with `/calendar` and `/rate`. It never shows prices or the team's notes.

## What it does by itself

- **Every morning**: each person gets the day's shoots and tasks. **The evening before**, whoever shoots tomorrow gets the time and place. Both times are in Settings.
- **Saturday morning**: management is told how much is late (`#/late` goes through it one card at a time), and whoever holds cash is asked to count it. A count corrects the balance; it never changes profit.
- **The 1st**: package invoices as drafts. **The 25th**: next month's plan for every client with a package, ready to approve. The plan can be turned off in Settings.
- **New clients** (`server/start.mjs`, `/start`): a public form, no account. Requests wait on the Clients page; a person makes them a client. `/start?from=instagram` records where they came from. It can be closed in Settings.
- **Contracts** (`server/contracts.mjs`): made from an offer or a client, signed on the client's phone. After sending, the text can't change. Signing accepts the offer and makes the draft invoice and tasks. The usual terms are a starting text and are edited in Settings.
- **Following up** (`server/follow.mjs`): offers and contracts without an answer. The message is prepared; a person sends it. Three times at most.
- **Call sheet** (`server/sheet.mjs`, `#/sheet/<day>`): arrival times, contact, crew note and shots for each shoot of a day. It shows who opened it and who is coming. A photographer from outside gets a private link (`/s/<key>`) with their own time and no prices; it stops working two days after the shoot.
- **Shots and pictures the client approves**: on the shoot, one shot a line plus pictures and links. The client sees them on `/c/<their key>/shoot` only after management sends them. A change after their approval asks them again. The crew ticks shots off on the day.
- **Versions of a file**: "New version" under a task's file keeps the old one as V1, V2... and any of them can be put back in use. The client sees only the version in use.
- **Work timer** (`server/time.mjs`, `#/time`): one running per person, pause and continue, work without a task, planned hours on a task. Forgotten time is typed by hand with a reason: the old record is switched off, never rewritten.
- **Who is free, and client hours** (`server/load.mjs`, `#/time/load`, `#/time/clients`): a task counts its planned hours or the usual time for its type. A client's limit is the fee divided by the cost of a work hour, or a number typed for the client; management is told at 80% and 100%.
- **Can we take this client?** (`public/fit.js`, `#/time/fit`): the package work promised to active clients plus the new one, in hours, against the hours of the editors, designers and photographers. Someone with two jobs is counted once. Hours per piece are the real average of the last three months when there are at least three, otherwise a guess. Work outside the packages is not counted.
- **Notes at a second of a video** (`server/marks.mjs`, `public/marks.js`): the client pauses a reel and writes; all notes go together as one change request. The editor taps a note to jump to that second and ticks it when done. Notes of the team are never shown to the client.
- **The month's story** (`public/story.js`, `/c/<key>/story/<YYYY-MM>`): finished work, shoots, pictures and results as moving screens, never prices. It is offered on the client's page for the month that ended, and managers send it from Reports, Clients. The picture to share is drawn on the phone itself and does not contain the private link.
- **Dropdowns, days and hours** use our own look (`public/pick.js`, `public/when.js`) over the browser's fields.
- **Sham Cash**: every payment, expense and handover says where the money is (`via`: `cash` or `sham`), and each person has a balance for both. Taking money out is a handover to yourself.
- **Next month** (`#/money/ahead`): packages and extras, minus monthly expenses, salaries and the average of the last three full months (`server/ahead.mjs`). No AI.
- **Writing helper** (`#/helper`, `server/writer.mjs`): captions and ideas in Syrian Arabic. Needs `OPENROUTER_API_KEY`; nothing is saved until a person picks it.
- **Morning round** (`#/round`): late work, each client with one next step, money, the team, then your own day. The next step comes from fixed rules in `server/round.mjs`, worst first. What is finished is remembered per person until midnight.
- **On hold**: a task that waits for someone outside gets a reason and is not counted as late. Going back to it gives back the days it waited.
- **Money in one sentence** (Money, Cash): `public/say.js` reads the amount, currency, direction, kind and names with fixed words and opens the form to check. Nothing is saved before that.
- **Monthly expenses** (Money, Cash): rent, internet and the like are asked about on their day. They are recorded only when a person says they were paid.
- **Both sides confirm**: the crew says "I'm coming" (asked again when the time changes), and a photographer with an account says a payment arrived. A "no" is sent to management.
- **Photo sessions** (`#/sessions`): when a session is done, each photographer's pay is added to what is owed. The price is the person's usual one unless another is typed on the session. Photographers from outside the team need no account. A payment is an expense from someone's cash and covers the oldest sessions first; team pay given for a month covers salary and pieces first, then that month's sessions. Saturday morning, management is told what is still owed. Photographers with an account see only their own sessions and pay.
- A client's account statement has its own private link (`/d/<key>`). "Change the link" on the client's page also changes this one.

## Accounts and signing in

- Management invites people under Settings, Accounts. The system makes a one-time link (7 days) to send on WhatsApp; the person opens it and chooses a password nobody else sees. **Change password** gives a temporary password to pass on (they must choose their own when they sign in) or the same kind of link (24 hours); both sign the account out everywhere.
- **Roles and switches** (`server/access.mjs`): 11 switches decide what a person opens (all tasks, client calendars, all shoots, clients, team, prices, invoices and cash, profit, settings, accounts, leads). Employee (own work, no prices), admin (all but leads) and system manager (everything, plus the developer page) are fixed. Management can add, copy, edit and delete other roles; Coordinator and Accountant come ready. A switch can also differ for one person ("Only them"). Changes apply at once, without signing in again.
- Profit opens only together with prices and invoices, because its pages are made of them. A link or temporary password works only while whoever made it may still manage that account.
- Limits: nobody gives or manages more than they have, only a system manager touches another one, nobody changes their own access. Removing a person signs them out and keeps their work; they can be brought back. An invitation nobody used is deleted.
- A new route names its switch in `on(method, path, "tasks|money", ...)`; `test/roles.test.mjs` checks every route against every switch.
- Two-step sign-in, signed-in devices and the personal sign-in history are on My account. Everyone's sign-ins and changes are under Settings, Security.
- **Locked out, and nobody can help?** In Coolify open the app, **Terminal**, and run `node server/reset.mjs <username>`. It prints a one-time link. Add `--no-two` if the phone with the codes is lost too.

## Notes, people pages and the calendar

- A note is private until its owner shares it with chosen people or the whole team. No screen shows private notes to management, but a database backup contains all of them.
- Several people can write in one note at once (`public/merge.js` puts the texts together, on the screen and on the server). Words the server has not confirmed wait on the device until they are saved.
- Each person has a page with a photo, a few words, links and work samples. Only they can change it.
- The calendar is a pad you can pull a month off (`public/pages/pad.js`). Notes with a day show on it as sticky notes.

## Good to know

- Prices, clients, phone numbers and passwords live in `/data`, never in this repository.
- A copy of the database is saved every day in `/data/backups` (the last 14). Download them from Settings, Developer. Uploaded files in `/data/files` are not inside those copies, so back up the volume too.
- To restore: stop the container, delete `ctrl.db-wal` and `ctrl.db-shm`, put a backup in place of `/data/ctrl.db`, run `chown 1000:1000 ctrl.db` (the app does not run as root), start again.
- If you use a folder on the server instead of a volume for `/data`, it must belong to user 1000: `chown -R 1000:1000 <folder>`.
- Database changes go at the end of `MIGRATIONS` in `server/db.mjs`. Never edit one that is already live.

## Guided tours
The tours people open from "Take the tour" are in `public/tour/tours.js`, in Arabic and English. Edit the text there. Each step points at a `data-tour="..."` mark on the screen; if you rename or remove a marked part, update its step too. `public/tour/site-tour.js` is the engine and needs no changes.
