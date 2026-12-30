/* For the day the only manager is locked out. Run it inside the container (Coolify: the app, Terminal):
     node server/reset.mjs <username>              prints a one-time link to choose a new password
     node server/reset.mjs <username> --no-two     the same, and turns two-step sign-in off (lost phone) */
import path from "node:path";
import { openDb } from "./db.mjs";
import { makeAuth } from "./auth.mjs";
const [name, flag] = process.argv.slice(2), db = openDb(path.resolve(process.env.DATA_DIR || "/data")), auth = makeAuth(db);
const u = name && db.one("SELECT * FROM users WHERE username=? AND active=1", name.toLowerCase());
if (!u || (flag && flag !== "--no-two")) { console.error(u ? "The only option is --no-two" : `Usage: node server/reset.mjs <username> [--no-two]\nActive accounts: ${db.all("SELECT username FROM users WHERE active=1").map((x) => x.username).join(", ")}`); process.exitCode = 1; }
else {
  const l = db.tx(() => { if (flag) auth.twoOff(u.id); db.log(null, "reset", "user", u.id, `${u.name_en}, from the server`); return auth.link(u, null); });
  console.log(`One-time link for ${u.name_en}, valid for ${l.days === 1 ? "24 hours" : `${l.days} days`}:\n${String(process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "")}/#/${l.kind}/${l.token}`);
}
db.close();
