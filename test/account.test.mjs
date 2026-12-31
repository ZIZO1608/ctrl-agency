/* Accounts: invitations, forgotten passwords, two-step, devices, roles and an upgrade from an older database. */
import test, { after, before } from "node:test"; import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { DatabaseSync } from "node:sqlite"; import { execFileSync } from "node:child_process";
import { boot } from "./helper.mjs"; import { MIGRATIONS } from "../server/db.mjs"; import { codeAt, stepNow, goodPassword, deviceName, hashPassword, base32 } from "../server/auth.mjs"; import { createApp } from "../server/index.mjs";
const eq = assert.equal, ok = (r) => { assert.ok(r.s < 300, `${r.s} ${r.t}`); return r.j; };
let x, boss, app, nancy, sara; const P1 = "new-pass-99", login = (c, username, password, more = {}) => c("POST", "/api/login", { username, password, ...more });
const forget = () => { for (const u of app.db.all("SELECT id FROM users")) app.db.run("UPDATE users SET totp_step=0 WHERE id=?", u.id); };
before(async () => { x = await boot(); ({ boss, app } = x); nancy = await x.person("nancy", "admin", ["social"]); sara = await x.person("sara", "employee", ["designer"]); }); after(() => x.close());

test("codes match the published examples (RFC 6238)", () => { const k = base32(Buffer.from("12345678901234567890")); eq(codeAt(k, 1), "287082"); eq(codeAt(k, Math.floor(1111111109 / 30)), "081804"); eq(codeAt(k, Math.floor(20000000000 / 30)), "353130"); });
test("easy passwords are refused, ordinary ones pass", () => {
  for (const p of ["short", "12345678", "87654321", "aaaaaaaa", "password", "Password-1", "qwerty123!", "sara2026", "11112222", 12345678, null]) assert.throws(() => goodPassword(p, "sara"), undefined, String(p));
  for (const p of ["new-pass-99", "كلمة سر طويلة", "blue tram lemon", "19840512735", "saraloveslemons"]) eq(goodPassword(p, "sara"), p);
});
test("your username is not a password", () => { for (const [p, u] of [["rami20245", "rami20245"], ["zaven2024", "zaven"], ["__noor__99", "noor.1"]]) assert.throws(() => goodPassword(p, u)); });
test("device names", () => { eq(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1"), "iPhone, Safari"); eq(deviceName("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537 Chrome/140 Safari/537 Edg/140"), "Windows, Edge"); eq(deviceName("<b>x</b>"), ""); });
test("an invitation: nobody else learns the password, the link works once", async () => {
  const r = ok(await boss("POST", "/api/users", { invite: 1, username: "omar", name_ar: "عمر", name_en: "Omar", level: "employee", jobs: [] })); assert.ok(!r.password && r.link.token.length >= 32); eq(r.link.kind, "join");
  let row = ok(await boss("GET", "/api/users")).users.find((u) => u.id === r.id); eq(row.status, "invited"); assert.ok(row.link > Date.now()); assert.ok(!JSON.stringify(ok(await boss("GET", "/api/users"))).match(/totp|"pass"|hash/));
  const c = x.as(); const o = ok(await c("POST", "/api/link", { token: r.link.token })); eq(o.username, "omar"); eq(o.name.en, "Omar"); eq((await c("POST", "/api/link/use", { token: r.link.token, password: "omar1234" })).s, 400); eq((await c("GET", "/api/boot")).s, 401);
  ok(await c("POST", "/api/link/use", { token: r.link.token, password: "blue-tram-7", lang: "en" })); eq(ok(await c("GET", "/api/boot")).user.lang, "en"); eq((await x.as()("POST", "/api/link/use", { token: r.link.token, password: "other-tram-7" })).s, 410); eq((await c("POST", "/api/link", { token: "nope" })).s, 410);
  row = ok(await boss("GET", "/api/users")).users.find((u) => u.id === r.id); eq(row.status, "active"); eq(row.link, null); assert.ok(ok(await boss("GET", "/api/notifications")).some((n) => /joined|انضم/.test(n.title)));
  assert.ok(!app.db.one("SELECT 1 FROM links WHERE hash=?", r.link.token), "links are kept as fingerprints only");
});
test("a form from the screen gets the real answer, and the link is never stored", async () => {
  const r = ok(await boss("POST", "/api/users", { invite: 1, username: "formy", name_ar: "ف", name_en: "F", level: "employee", _req: "abc-1" })); assert.ok(r.link.token); assert.ok(!app.db.all("SELECT * FROM requests").some((q) => q.answer.includes(r.link.token))); eq((await boss("POST", "/api/users", { invite: 1, username: "formy", name_ar: "ف", name_en: "F", level: "employee", _req: "abc-2" })).s, 400);
});
test("two people using one link at the same moment: one wins", async () => {
  const r = ok(await boss("POST", "/api/users", { invite: 1, username: "twin", name_ar: "ت", name_en: "Twin", level: "employee" })); const z = await Promise.all([1, 2, 3].map((i) => x.as()("POST", "/api/link/use", { token: r.link.token, password: `blue-tram-${i}` }))); eq(z.filter((y) => y.s === 200).length, 1); eq(z.filter((y) => y.s === 410).length, 2);
});
test("a new link stops the old one, the old password and every device", async () => {
  const a = ok(await nancy("POST", `/api/users/${sara.id}/link`)); eq(a.kind, "reset"); eq((await sara("GET", "/api/today")).s, 401); eq((await login(x.as(), "sara", P1)).s, 401);
  const b = ok(await nancy("POST", `/api/users/${sara.id}/link`)); eq((await x.as()("POST", "/api/link", { token: a.token })).s, 410); ok(await sara("POST", "/api/link/use", { token: b.token, password: P1 })); ok(await sara("GET", "/api/today"));
  const e = ok(await nancy("POST", `/api/users/${sara.id}/link`)); app.db.run("UPDATE links SET expires=1"); eq((await sara("POST", "/api/link/use", { token: e.token, password: P1 })).s, 410); ok(await sara("POST", "/api/link/use", { token: ok(await nancy("POST", `/api/users/${sara.id}/link`)).token, password: P1 }));
});
test("who may do what to an account", async () => {
  for (const p of ["link", "out", "two-off"]) { eq((await nancy("POST", `/api/users/1/${p}`)).s, 403, p); eq((await sara("POST", `/api/users/${nancy.id}/${p}`)).s, 403, p); eq((await nancy("POST", `/api/users/${nancy.id}/${p}`)).s, 400, p); }
  // an old link made while the person had less access must not open the account after a promotion
  const u = { invite: 1, username: "rana", name_ar: "ر", name_en: "Rana", level: "employee", jobs: [] }, r = ok(await nancy("POST", "/api/users", u)); ok(await boss("PUT", `/api/users/${r.id}`, { ...u, level: "manager" })); eq((await x.as()("POST", "/api/link", { token: r.link.token })).s, 410); eq((await nancy("POST", `/api/users/${r.id}/link`)).s, 403);
  ok(await boss("PUT", `/api/users/${r.id}`, { ...u, active: 0 })); eq((await boss("POST", `/api/users/${r.id}/link`)).s, 400);
});
test("a link made by someone who was switched off stops working", async () => {
  const h = await x.person("hala", "admin"); const r = ok(await h("POST", "/api/users", { invite: 1, username: "guest1", name_ar: "g", name_en: "g", level: "employee" })); ok(await boss("PUT", `/api/users/${h.id}`, { username: "hala", name_ar: "h", name_en: "h", level: "admin", active: 0 })); eq((await x.as()("POST", "/api/link", { token: r.link.token })).s, 410);
});
test("forgot password: same answer for everyone, and only the right people hear", async () => {
  const n = (id) => app.db.one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND url LIKE '#/settings/team/%'", id).n, c = x.as(), a = await c("POST", "/api/forgot", { username: "Sara " }), b = await c("POST", "/api/forgot", { username: "nobody" }); eq(a.t, b.t); eq(a.s, b.s); eq(n(1), 1); eq(n(nancy.id), 1); eq(n(sara.id), 0);
  ok(await c("POST", "/api/forgot", { username: "sara" })); eq(n(1), 1, "not twice in a row"); ok(await c("POST", "/api/forgot", { username: "boss" })); eq(n(nancy.id), 2, "the only manager: an admin at least hears about it"); ok(await sara("GET", "/api/today")); eq((await c("POST", "/api/forgot", { username: { a: 1 } })).s, 200); eq((await c("POST", "/api/forgot", { username: "x" })).s, 429);
});
test("two-step: on, needed at sign-in, each code once, backup codes, off", async () => {
  eq((await sara("POST", "/api/me/two/start", { current: "wrong-pass" })).s, 400); const k = ok(await sara("POST", "/api/me/two/start", { current: P1 })); assert.match(k.secret, /^[A-Z2-7]{32}$/); assert.ok(k.qr.d.length > 500); eq(ok(await sara("GET", "/api/me/security")).two, false, "not on before a code proves it");
  eq((await sara("POST", "/api/me/two/on", { code: "000000" })).s, 400); const code = () => codeAt(k.secret, stepNow()); const { codes } = ok(await sara("POST", "/api/me/two/on", { code: code() })); eq(codes.length, 8);
  const c = x.as(); let r = ok(await login(c, "sara", P1)); eq(r.need, "code"); assert.ok(!r.user); eq((await c("GET", "/api/boot")).s, 401); eq((await login(c, "sara", P1, { code: "123" })).j.code, "code"); eq((await login(c, "sara", P1, { code: code() })).s, 400, "the code used to turn it on can't be used again");
  forget(); const now = code(); ok(await login(c, "sara", P1, { code: now.slice(0, 3) + " " + now.slice(3) })); ok(await c("GET", "/api/boot")); eq((await login(x.as(), "sara", P1, { code: now })).s, 400, "replay");
  ok(await login(x.as(), "sara", P1, { code: codes[0].toUpperCase() })); eq((await login(x.as(), "sara", P1, { code: codes[0] })).s, 400); eq(ok(await sara("GET", "/api/me/security")).codes, 7); eq((await login(x.as(), "sara", "wrong-pass", { code: codes[1] })).s, 401); eq(ok(await sara("GET", "/api/me/security")).codes, 7, "a wrong password spends nothing");
  // a link alone isn't enough when two-step is on
  const l = ok(await nancy("POST", `/api/users/${sara.id}/link`)); eq(ok(await c("POST", "/api/link", { token: l.token })).code, true); eq((await sara("POST", "/api/link/use", { token: l.token, password: P1 })).s, 400); ok(await sara("POST", "/api/link/use", { token: l.token, password: P1, code: codes[2] }));
  ok(await nancy("POST", `/api/users/${sara.id}/two-off`)); ok(await login(x.as(), "sara", P1)); eq(app.db.one("SELECT COUNT(*) n FROM backup_codes").n, 0);
});
test("guessing the second code is limited, also from many places", async () => {
  const p = await x.person("lina", "employee"), k = ok(await p("POST", "/api/me/two/start", { current: P1 })); ok(await p("POST", "/api/me/two/on", { code: codeAt(k.secret, stepNow()) }));
  let s; for (let i = 0; i < 12; i++) s = (await x.as()("POST", "/api/login", { username: "lina", password: P1, code: "111111" }, { "x-forwarded-for": `10.0.0.${i}` })).s; eq(s, 429);
});
test("devices: seen, signed out one by one or all, and not remembered when asked", async () => {
  const m = await x.person("maya", "employee"), a = x.as(), b = x.as(), ua = { "user-agent": "Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537" }; ok(await a("POST", "/api/login", { username: "maya", password: P1 }, ua)); const q = await login(b, "maya", P1, { keep: 0 }); ok(q); const ck = q.r.headers.getSetCookie().find((z) => /^ctrl=/.test(z)); assert.ok(!/Max-Age/.test(ck) && /HttpOnly/.test(ck) && /SameSite=Lax/.test(ck));
  const bc = (await b("GET", "/api/boot")).r.headers.getSetCookie().find((z) => /^ctrl=/.test(z)); assert.ok(!/Max-Age/.test(bc), "opening the system must not turn it into a remembered one"); assert.ok(app.db.one("SELECT MIN(expires) e FROM sessions WHERE keep=0").e < Date.now() + 13 * 3600e3);
  let d = ok(await m("GET", "/api/me/security")).devices; eq(d.length, 3); eq(d.filter((z) => z.here).length, 1); assert.ok(d.some((z) => z.device === "Android, Chrome")); ok(await m("POST", "/api/me/devices/out", { id: d.find((z) => z.device === "Android, Chrome").id })); eq((await a("GET", "/api/today")).s, 401); ok(await b("GET", "/api/today"));
  const other = app.db.one("SELECT substr(hash,1,16) h FROM sessions WHERE user_id=?", nancy.id).h; ok(await m("POST", "/api/me/devices/out", { id: other })); ok(await nancy("GET", "/api/today")); ok(await m("POST", "/api/me/devices/out", { id: "%" })); ok(await m("POST", "/api/me/devices/out", { all: 1 })); eq((await b("GET", "/api/today")).s, 401); ok(await m("GET", "/api/today"));
  const t = () => ok2(m, "/api/notifications").then((l) => l.filter((z) => /new device|جهاز جديد/.test(z.title)).length); const n = await t(); assert.ok(n >= 1); ok(await login(a, "maya", P1)); eq(await t(), n, "a known browser is not news"); ok(await login(x.as(), "maya", P1)); eq(await t(), n + 1);
});
const ok2 = async (c, u) => ok(await c("GET", u));
test("the history: failures are kept without the typed name", async () => {
  await login(x.as(), "my-secret-typed-here", "whatever-1"); const s = await ok2(nancy, "/api/security"); assert.ok(s.logins.some((l) => !l.ok && l.user_id === null)); assert.ok(!JSON.stringify(s).includes("my-secret-typed")); assert.ok(s.logins.some((l) => l.how === "join" && l.ok)); assert.ok(!JSON.stringify(s).match(/"dev"|totp/));
  app.db.log({ id: 1, name_en: "B" }, "email", "lead", 1, "lead@example.com"); assert.ok(!(await ok2(nancy, "/api/security")).activity.some((a) => a.entity === "lead")); assert.ok((await ok2(boss, "/api/security")).activity.some((a) => a.entity === "lead")); eq((await sara("GET", "/api/security")).s, 403);
});
test("first steps show for management until closed", async () => { const t = await ok2(boss, "/api/today"); eq(t.steps.find((s) => s.k === "team").done, true); eq(t.steps.find((s) => s.k === "client").done, false); eq((await ok2(sara, "/api/today")).steps, undefined); ok(await boss("POST", "/api/start/close")); eq((await ok2(boss, "/api/today")).steps, null); assert.ok((await ok2(nancy, "/api/today")).steps); });
test("setup refuses an easy password", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-new-")), y = createApp({ dir, setupCode: "code-1234", send: async () => {} }); await new Promise((r) => y.server.listen(0, "127.0.0.1", r)); const B = `http://127.0.0.1:${y.server.address().port}`, f = async (p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { "x-ctrl": "1" }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
  const u = { code: "code-1234", username: "boss", name_ar: "م", name_en: "M" }; eq((await f("/api/setup", { ...u, password: "password1" })).s, 400); eq((await f("/api/state")).j.setup, true); eq((await f("/api/setup", { ...u, password: "blue-tram-7" })).s, 200); eq((await f("/api/state")).j.setup, false); eq(y.db.one("SELECT how FROM logins").how, "setup");
  await y.close(); fs.rmSync(dir, { recursive: true, force: true });
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
test("a sign-in or password change on its way can't undo what management just did", async () => {
  const pw = "long-word-42", k = await x.person("kinan", "employee"); ok(await k("PUT", "/api/me", { current: "new-pass-99", password: pw }));
  // many at once, so that some are in the middle of the password check when the new link is made
  const tries = Array.from({ length: 6 }, () => { const c = x.as(); return login(c, "kinan", pw).then((r) => ({ c, r })); }), mine = k("PUT", "/api/me", { current: pw, password: "thief-word-42" }); await pause(25);
  const l = ok(await boss("POST", `/api/users/${k.id}/link`)); for (const { c } of await Promise.all(tries)) eq((await c("GET", "/api/today")).s, 401); await mine;
  eq((await login(x.as(), "kinan", "thief-word-42")).s, 401); eq((await login(x.as(), "kinan", pw)).s, 401); eq((await x.as()("POST", "/api/link", { token: l.token })).s, 200, "the new link still works");
});
test("signing in replaces whoever was signed in on that browser", async () => {
  const c = x.as(); ok(await login(c, "nancy", P1)); const was = c.cookie(); eq((await x.as()("GET", "/api/today", null, { cookie: was })).s, 200); ok(await login(c, "nancy", P1)); eq((await x.as()("GET", "/api/today", null, { cookie: was })).s, 401);
});
test("a new device is noticed even without any history", async () => {
  const k = await x.person("lama", "employee"), n = async () => ok(await k("GET", "/api/notifications")).filter((z) => /جهاز جديد/.test(z.title)).length, own = x.as(); eq(await n(), 0);
  app.db.run("DELETE FROM logins WHERE user_id=?", k.id); ok(await login(own, "lama", P1)); eq(await n(), 1); app.db.run("UPDATE logins SET at='2020-01-01T00:00:00Z' WHERE user_id=?", k.id); ok(await login(x.as(), "nancy", P1)); ok(await login(own, "lama", P1)); eq(await n(), 1, "a known device stays known"); ok(await login(x.as(), "lama", P1)); eq(await n(), 2);
});
test("the only manager forgot the password: the admins hear about it", async () => {
  const n = () => app.db.one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND url='#/settings/team/1'", nancy.id).n, was = n(); app.db.run("DELETE FROM sent_reminders WHERE key LIKE 'forgot:%'"); app.db.run("UPDATE users SET active=0 WHERE level='manager' AND id<>1"); ok(await x.as()("POST", "/api/forgot", { username: "boss" }, { "x-forwarded-for": "10.9.9.9" })); eq(n(), was + 1);
});
test("an upload that ends after the person was switched off is refused", async () => {
  const k = await x.person("upper", "employee"), t = ok(await boss("POST", "/api/tasks", { title: "t", kind: "post", due: "2030-01-01", assignee_id: k.id })).id, n = () => fs.readdirSync(path.join(x.dir, "files")).length, was = n();
  const body = new ReadableStream({ async start(c) { c.enqueue(new Uint8Array(10)); await pause(400); c.enqueue(new Uint8Array(10)); c.close(); } }), up = fetch(`${x.base}/api/tasks/${t}/files`, { method: "POST", duplex: "half", body, headers: { cookie: k.cookie(), "x-ctrl": "1", "x-name": "a.png", "Content-Type": "image/png" } });
  await pause(150); ok(await boss("POST", `/api/users/${k.id}/out`)); eq((await up).status, 401); eq(n(), was); eq(app.db.one("SELECT COUNT(*) n FROM files WHERE task_id=?", t).n, 0);
});
test("another manager is asked before the admins", async () => {
  ok(await boss("POST", "/api/users", { invite: 1, username: "notyet", name_ar: "ن", name_en: "N", level: "manager" })); const m = await x.person("second", "manager"), n = (id) => app.db.one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND url='#/settings/team/1'", id).n, was = n(nancy.id); app.db.run("DELETE FROM sent_reminders WHERE key LIKE 'forgot:%'"); ok(await x.as()("POST", "/api/forgot", { username: "boss" }, { "x-forwarded-for": "10.9.9.9" })); eq(n(m.id), 1); eq(n(nancy.id), was);
});
test("a page from before invitations is told to reload", async () => { const u = { username: "older", name_ar: "ا", name_en: "O", level: "employee" }; eq((await boss("POST", "/api/users", u)).s, 409); eq((await boss("POST", `/api/users/${sara.id}/reset`)).s, 409); assert.ok(!app.db.one("SELECT 1 FROM users WHERE username='older'")); });

test("an older database keeps its people, passwords and logins", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-old-")), old = new DatabaseSync(path.join(dir, "ctrl.db")); const N = 4; for (const m of MIGRATIONS.slice(0, N)) old.exec(m); old.exec(`PRAGMA user_version=${N}`);
  const u = old.prepare("INSERT INTO users(username,name_ar,name_en,level,pass,must_change,created_at) VALUES(?,?,?,?,?,?,'2026-12-01T00:00:00Z')"); u.run("zaven", "ز", "Z", "manager", await hashPassword("password"), 0); u.run("temp", "ت", "T", "employee", await hashPassword("temp-pass-1"), 1);
  const { sha } = await import("../server/util.mjs"); old.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(sha("tok"), 1, Date.now() + 864e5, "2026-12-01T00:00:00Z"); old.close();
  const y = createApp({ dir, setupCode: "z", send: async () => {} }); await new Promise((r) => y.server.listen(0, "127.0.0.1", r)); const B = `http://127.0.0.1:${y.server.address().port}`, f = async (m, p, b, cookie = "") => { const r = await fetch(B + p, { method: m, headers: { cookie, "x-ctrl": "1" }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json(), ck: r.headers.getSetCookie().map((z) => z.split(";")[0]).join("; ") }; };
  eq((await f("GET", "/api/boot", null, "ctrl=tok")).s, 200, "still signed in"); eq((await f("POST", "/api/login", { username: "zaven", password: "password" })).s, 200, "a password that would be refused today still works"); eq((await f("GET", "/api/notifications", null, "ctrl=tok")).j.length, 1, "the first sign-in after the update counts as a new device");
  const t = await f("POST", "/api/login", { username: "temp", password: "temp-pass-1" }); eq(t.j.user.must_change, true); eq((await f("GET", "/api/boot", null, t.ck)).s, 403); eq((await f("GET", "/api/users", null, "ctrl=tok")).j.users.find((z) => z.username === "temp").status, "invited"); eq((await f("PUT", "/api/me", { current: "temp-pass-1", password: "blue-tram-7" }, t.ck)).s, 200); eq((await f("GET", "/api/boot", null, t.ck)).s, 200); eq((await f("GET", "/api/users", null, "ctrl=tok")).j.users.find((z) => z.username === "temp").status, "active");
  // the way back in from the server, while the system runs
  const out = execFileSync(process.execPath, ["server/reset.mjs", "zaven", "--no-two"], { env: { ...process.env, DATA_DIR: dir, PUBLIC_URL: "https://x.example/" }, encoding: "utf8" }), tk = /https:\/\/x\.example\/#\/reset\/([\w-]+)/.exec(out)[1]; eq((await f("GET", "/api/boot", null, "ctrl=tok")).s, 200); eq((await f("POST", "/api/link/use", { token: tk, password: "blue-tram-7" })).s, 200); eq((await f("GET", "/api/boot", null, "ctrl=tok")).s, 401); eq((await f("POST", "/api/login", { username: "zaven", password: "blue-tram-7" })).s, 200);
  await y.close(); fs.rmSync(dir, { recursive: true, force: true });
});
