# CTRL system

The daily work, clients, money, reports and team chat of a creative agency, in Arabic and English. One Node process, one SQLite file, no build step.

## Run it here

```
npm ci
npm run dev        # http://localhost:3000, setup code: dev-setup-code
npm test
```

## Put it on Coolify

1. New resource, from this repository, branch `main`, build pack **Dockerfile**, port **3000**.
2. Add your domain (with https). Notifications and voice need https.
3. Storage: add a **volume** mounted at `/data`. Everything lives there: database, files, backups. Without it, every update starts empty.
4. Environment variables:

| Name | Needed | What it is |
|---|---|---|
| `SETUP_CODE` | yes | A long secret you choose. It's asked once, when the first account is made. |
| `PUBLIC_URL` | yes | The full address, for example `https://system.example.com` |
| `OPENROUTER_API_KEY` | for AI | Lead messages, post ideas, voice to task |
| `OPENROUTER_MODELS`, `OPENROUTER_AUDIO_MODELS` | no | Model names, separated by commas |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | for email | Sending email to leads |
| `MAX_UPLOAD_MB` | no | Largest file, 300 by default |

5. Deploy, open the address, enter the setup code, make your account. Then Settings: prices, team.

Run only one copy of the container: SQLite has one writer.

## Good to know

- Prices, clients, phone numbers and passwords live in `/data`, never in this repository.
- A copy of the database is saved every day in `/data/backups` (the last 14). Download them from Settings, Developer. Uploaded files in `/data/files` are not inside those copies, so back up the volume too.
- To restore: stop the container, delete `ctrl.db-wal` and `ctrl.db-shm`, put a backup in place of `/data/ctrl.db`, start again.
- Database changes go at the end of `MIGRATIONS` in `server/db.mjs`. Never edit one that is already live.
