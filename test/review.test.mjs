// one check for each problem the review found, so none of them comes back
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import os from "node:os"; import { DatabaseSync } from "node:sqlite";
import { boot, PRICES } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs"; import { MIGRATIONS, openDb } from "../server/db.mjs"; import { makeMoney } from "../server/money.mjs"; import { _test } from "../server/leads.mjs"; import { pageInWorker } from "../server/page.mjs";
const eq = assert.equal, today = local().date, month = today.slice(0, 7), PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const ok = (r) => { assert.ok(r.s < 300, `${r.s} ${JSON.stringify(r.j).slice(0, 300)}`); return r.j; };
const x = await boot(), { boss, app } = x, sara = await x.person("sara", "employee", ["editor"], { salary: 100, rate_reel: 5 }), ana = await x.person("ana", "admin"); test.after(() => x.close());
ok(await boss("POST", "/api/prices/load", PRICES)); const client = async (more = {}) => ok(await boss("POST", "/api/clients", { name: "C" + Math.random(), fee: 100, posts: 2, reels: 2, ...more })).id;
const reel = async (cid, due = today, kind = "reel") => ok(await boss("POST", "/api/tasks", { title: "R", kind, client_id: cid, assignee_id: sara.id, due })).id;

test("password guesses are counted before they are checked", async () => {
  const r = await Promise.all(Array.from({ length: 30 }, (_, i) => x.as()("POST", "/api/login", { username: "ana" + " ".repeat(i % 3), password: "wrong-pass" }))); eq(r.filter((z) => z.s === 401).length, 8);
  for (let i = 0; i < 12; i++) ok(await x.as()("POST", "/api/login", { username: "boss", password: "long-pass-1" }));
});
test("hostile pages can't freeze the server; private addresses are refused", async () => {
  await assert.rejects(pageInWorker("<".repeat(300000), "https://a.b", 400)); const p = await pageInWorker('<title>Shop</title><a href="mailto:hi@shop.sy">x</a>', "https://shop.sy"); eq(p.page.title, "Shop"); assert.deepEqual(p.emails, ["hi@shop.sy"]);
  for (const u of ["http://127.0.0.1/", "http://[::ffff:127.0.0.1]/", "http://[::1]/", "http://[64:ff9b::a00:1]/", "http://[2002:7f00:1::]/", "http://169.254.169.254/"]) await assert.rejects(_test.assertPublic(new URL(u)), u); await _test.assertPublic(new URL("http://[2606:4700::1111]/"));
});
test("a pasted list: one per line, or a block per business", () => {
  const n = (t) => _test.parseList(t).map((l) => [l.name, l.phone, l.website, l.tagEmails[0] || ""]);
  assert.deepEqual(n("مطعم ألف 0944000021\nصالون باء 0944000022 example2.com\nClinic C info@cc.com").map((z) => z[0]), ["مطعم ألف", "صالون باء", "Clinic C"]);
  const b = n("Name One\nwww.one.com\nTel: 0944 000 031\n\nName Two\nAleppo street\n0944000032"); eq(b.length, 2); eq(b[0][1], "0944 000 031"); eq(b[1][1], "0944000032");
});
test("after review starts an employee can't change what the client sees", async () => {
  const c = await client(), t = await reel(c), img = { "Content-Type": "image/png" }; ok(await sara("POST", `/api/tasks/${t}/files`, PNG, img)); ok(await sara("POST", `/api/tasks/${t}/stage`, { to: 1 })); ok(await sara("POST", `/api/tasks/${t}/stage`, { to: 2 }));
  eq((await sara("POST", `/api/tasks/${t}/files`, PNG, img)).s, 400); const b = ok(await sara("GET", `/api/tasks/${t}`)); eq((await sara("PUT", `/api/tasks/${t}`, { ...b, caption: "new" })).s, 400); ok(await sara("PUT", `/api/tasks/${t}`, { ...b, notes: "note" })); ok(await boss("POST", `/api/tasks/${t}/files`, PNG, img));
});
test("a password reset also stops notifications on the old phone", async () => {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "a".repeat(80), auth: "b".repeat(20) } }, n = () => app.db.one("SELECT COUNT(*) n FROM push_subs").n; const o = await x.person("tmp", "employee"); ok(await o("POST", "/api/push", { sub })); eq(n(), 1);
  const s2 = x.as(); ok(await s2("POST", "/api/login", { username: "tmp", password: "new-pass-99" })); ok(await s2("PUT", "/api/me", { current: "new-pass-99", password: "newer-pass-1" })); eq(n(), 0); ok(await s2("POST", "/api/push", { sub })); ok(await boss("POST", `/api/users/${o.id}/reset`)); eq(n(), 0);
});
test("a bad address is not an error; settings can't put HTML in documents", async () => {
  const s = await new Promise((r) => http.get({ port: app.server.address().port, path: "//" }, (z) => { z.resume(); r(z.statusCode); })); eq(s, 404); eq(app.db.all("SELECT * FROM errors").length, 0);
  ok(await ana("PUT", "/api/settings", { address: '<bdi></bdi><a href="https://evil.example">x</a>' })); const c = await client(), i = ok(await boss("POST", "/api/invoices", { client_id: c, due: today, lines: [{ descr: "a", qty: 1, price: 5 }], issue: true })).id, k = ok(await boss("GET", `/api/invoices/${i}`)).token; assert.ok(!(await x.as()("GET", `/d/${k}`)).t.includes("<a href=\"https://evil")); ok(await ana("PUT", "/api/settings", { address: "Aleppo" }));
});
test("cancel and correct: the month and its extras are billed once", async () => {
  const c = await client(); ok(await boss("POST", "/api/charges", { client_id: c, descr: "extra", usd: 40 })); ok(await boss("POST", "/api/invoices/monthly")); let i = ok(await boss("GET", "/api/invoices")).find((z) => z.client_id === c); eq(i.total, 14000); ok(await boss("POST", `/api/invoices/${i.id}/issue`));
  const n = ok(await boss("POST", `/api/invoices/${i.id}/correct`, { reason: "price" })).id, d = ok(await boss("GET", `/api/invoices/${n}`)); eq(d.status, "draft"); eq(d.month, month); eq(d.total, 14000); ok(await boss("POST", "/api/invoices/monthly")); eq(ok(await boss("GET", "/api/invoices")).filter((z) => z.client_id === c && z.status !== "void").length, 1); eq(ok(await boss("GET", `/api/clients/${c}`)).charges.length, 0);
  // a removed extra waits for the next invoice
  ok(await boss("PUT", `/api/invoices/${n}`, { client_id: c, due: today, lines: d.lines.filter((l) => !l.charge_id).map((l) => ({ ...l, price: l.price / 100 })) })); eq(ok(await boss("GET", `/api/clients/${c}`)).charges.length, 1); const e = ok(await boss("POST", `/api/clients/${c}/charges/invoice`)).id; eq(ok(await boss("GET", `/api/invoices/${e}`)).total, 4000); ok(await boss("DELETE", `/api/invoices/${e}`)); eq(ok(await boss("GET", `/api/clients/${c}`)).charges.length, 1);
});
test("a monthly proposal never bills a month twice", async () => {
  const win = async (c) => { const p = ok(await boss("POST", "/api/proposals", { client_id: c, to_name: "Up", monthly: 1, valid_until: today, lines: [{ kind: "other", descr: "Bigger", qty: 1, price: 260 }] })).id; ok(await boss("POST", `/api/proposals/${p}/send`)); return ok(await boss("POST", `/api/proposals/${p}/accept`)); }, of = async (c) => ok(await boss("GET", "/api/invoices")).filter((z) => z.client_id === c);
  const a = await client(); ok(await boss("POST", "/api/invoices/monthly")); await win(a); let l = await of(a); eq(l.length, 1); eq(l[0].total, 26000);
  const b = await client(); ok(await boss("POST", "/api/invoices/monthly")); ok(await boss("POST", `/api/invoices/${(await of(b))[0].id}/issue`)); eq((await win(b)).invoice_id, null); l = await of(b); eq(l.length, 1); eq(l[0].total, 10000); eq(ok(await boss("GET", `/api/clients/${b}`)).fee, 26000);
});
test("money held follows today's rate; someone who left can hand over", async () => {
  const c = await client(), h = await x.person("hold", "admin"); ok(await boss("POST", "/api/payments", { client_id: c, amount: 1100000, currency: "SYP", rate: 11000, holder_id: h.id, date: today })); ok(await boss("POST", "/api/payments", { client_id: c, amount: 30, currency: "USD", holder_id: h.id, date: today })); ok(await boss("POST", "/api/expenses", { category: "rent", amount: 1100000, currency: "SYP", rate: 13000, holder_id: h.id, date: today }));
  const held = async () => ok(await boss("GET", `/api/report/${month}`)).cash.find((z) => z.user_id === h.id); eq((await held()).usd, 3000); ok(await boss("PUT", `/api/users/${h.id}`, { username: "hold", name_ar: "h", name_en: "h", level: "admin", active: 0 })); ok(await boss("POST", "/api/transfers", { from_id: h.id, to_id: ana.id, amount: 30, currency: "USD", date: today })); eq((await held()).USD, 0); eq((await boss("POST", "/api/transfers", { from_id: h.id, to_id: ana.id, amount: 30, currency: "USD", date: today })).s, 400);
});
test("reels after a shoot use the plan first, the rest are extras", async () => {
  const c = await client(), a = await reel(c), b = await reel(c), sh = async () => ok(await boss("POST", `/api/shoots/${ok(await boss("POST", "/api/shoots", { client_id: c, title: "S", date: today, start: "10:00", end: "11:00", crew: [sara.id], reels: 2, force: 1 })).id}/done`)); eq((await sh()).linked, 2); eq(ok(await boss("GET", `/api/tasks/${a}`)).stage, 1);
  app.db.run("UPDATE tasks SET stage=2 WHERE id IN (?,?)", a, b); eq((await sh()).created, 2); const m = app.db.all("SELECT due,in_package FROM tasks WHERE client_id=? AND id NOT IN (?,?)", c, a, b); for (const t of m) eq(t.in_package, t.due.slice(0, 7) === month ? 0 : 1);
});
test("the same form sent twice is saved once", async () => {
  const c = await client(), b = { client_id: c, amount: 100, currency: "USD", holder_id: 1, date: today, _req: "form-1" }, a = ok(await boss("POST", "/api/payments", b)); eq(ok(await boss("POST", "/api/payments", b)).number, a.number); eq((await boss("POST", "/api/payments", { ...b, amount: 90 })).s, 409); eq(ok(await boss("GET", `/api/clients/${c}`)).balance, -10000); eq((await boss("POST", "/api/payments", { ...b, amount: -1, _req: "form-2" })).s, 400); ok(await boss("POST", "/api/payments", { ...b, _req: "form-2" }));
});
test("reopened work is paid once; pay keeps its month; leaving keeps the last pay", async () => {
  const c = await client(), t = await reel(c), last = addMonths(month, -1), due = async (m) => (ok(await boss("GET", `/api/report/${m}`)).team.find((z) => z.user_id === sara.id) || {}).due; const before = await due(month); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 4 })); app.db.run("UPDATE tasks SET done_at=?, first_done=? WHERE id=?", last + "-20", last + "-20", t); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 1, note: "fix" })); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 4 })); eq(await due(month), before);
  eq(await due(last), 0, "no pay before joining"); app.db.run("UPDATE pay_rates SET month=? WHERE user_id=?", last, sara.id); eq(await due(last), 10500); const u = { username: "sara", name_ar: "sara", name_en: "sara", level: "employee", jobs: ["editor"], salary: 200, rate_reel: 5 }; ok(await boss("PUT", `/api/users/${sara.id}`, u)); eq(await due(last), 10500); eq(await due(month), before + 10000);
  ok(await boss("PUT", `/api/users/${sara.id}`, { ...u, active: 0 })); eq(await due(month), before + 10000); eq(await due(addMonths(month, 1)), undefined); ok(await boss("PUT", `/api/users/${sara.id}`, { ...u, active: 1 })); eq(await due(addMonths(month, 1)), 20000);
});
test("an unfinished piece sent early earns no early points", async () => {
  const c = await client(), t = await reel(c, addDays(today, -2)); const s = x.as(); ok(await s("POST", "/api/login", { username: "sara", password: "new-pass-99" })); ok(await boss("PUT", `/api/tasks/${t}`, { title: "R: 9 > 2", kind: "reel", client_id: c, assignee_id: sara.id, due: addDays(today, -2), work_url: "https://x.com" }));
  const late = async () => ok(await boss("GET", `/api/team/${month}`)).rows.find((z) => z.user_id === sara.id).late, n = await late(); ok(await s("POST", `/api/tasks/${t}/stage`, { to: 1 })); ok(await s("POST", `/api/tasks/${t}/stage`, { to: 2 })); app.db.run("UPDATE activity SET at=? WHERE entity='task' AND entity_id=?", new Date(Date.now() - 6 * 864e5).toISOString(), t); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 1, note: "not done" })); ok(await s("POST", `/api/tasks/${t}/stage`, { to: 2 })); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 4 })); eq(await late(), n + 1);
});
test("two PDFs at once share one browser; cancelled downloads close their file", async () => {
  const i = ok(await boss("GET", "/api/invoices")).find((z) => z.status === "issued"), get = () => fetch(`${x.base}/d/${i.token}/pdf`).then((r) => r.status); assert.deepEqual(await Promise.all([get(), get()]), [200, 200]); const fds = () => fs.readdirSync("/proc/self/fd").length;
  const c = await client(), t = await reel(c), f = ok(await boss("POST", `/api/tasks/${t}/files`, Buffer.alloc(30e6, 1), { "Content-Type": "video/mp4" })).id, n = fds(); for (let k = 0; k < 25; k++) await new Promise((r) => { const q = http.get({ port: app.server.address().port, path: `/api/files/${f}`, headers: { cookie: boss.cookie() } }, (z) => z.once("data", () => { q.destroy(); r(); })); q.on("error", () => {}); }); await new Promise((r) => setTimeout(r, 500)); assert.ok(fds() - n < 8, `${n} > ${fds()}`);
});
test("a failed backup is tried again and reported once", async () => {
  const d = path.join(x.dir, "backups"); fs.rmSync(d, { recursive: true, force: true }); fs.writeFileSync(d, "x"); const t0 = Date.parse(`${addDays(today, 1)}T09:00:00+03:00`); app.jobs.tick(new Date(t0)); app.jobs.tick(new Date(t0 + 31 * 6e4)); fs.rmSync(d); app.jobs.tick(new Date(t0 + 40 * 6e4)); assert.ok(!fs.existsSync(d)); app.jobs.tick(new Date(t0 + 65 * 6e4)); eq(fs.readdirSync(d).length, 1); eq(app.db.all("SELECT * FROM notifications WHERE title LIKE 'لم تُحفظ%'").length, 1);
});
test("the app's saved copy is named after its content", async () => { const s = await x.as()("GET", "/sw.js"); assert.match(s.t, /const APP = "app-[0-9a-f]{12}"/); });
test("the second check: money", async () => {
  const issue = async (c, price, lines) => { const i = ok(await boss("POST", "/api/invoices", { client_id: c, due: today, lines: lines || [{ descr: "work", qty: 1, price }], issue: true })).id; return i; }, open = async (i) => ok(await boss("GET", `/api/invoices/${i}`)).open, pay = (c, amount, more = {}) => boss("POST", "/api/payments", { client_id: c, amount, currency: "USD", holder_id: 1, date: today, ...more });
  // a corrected invoice keeps its own payment
  const c = await client({ fee: 0 }), a = await issue(c, 100); ok(await pay(c, 100)); const b = await issue(c, 100); eq(await open(b), 10000);
  let n = ok(await boss("POST", `/api/invoices/${a}/correct`, { reason: "typo" })).id; ok(await pay(c, 10)); eq(await open(b), 9000); ok(await boss("POST", `/api/invoices/${n}/issue`)); eq(await open(n), 0); eq(await open(b), 9000);
  // corrected to a smaller amount: the rest moves on; a deleted copy gives everything back
  n = ok(await boss("POST", `/api/invoices/${n}/correct`, { reason: "less" })).id; ok(await boss("PUT", `/api/invoices/${n}`, { client_id: c, due: today, lines: [{ descr: "w", qty: 1, price: 60 }] })); ok(await boss("POST", `/api/invoices/${n}/issue`)); eq(await open(n), 0); eq(await open(b), 5000);
  n = ok(await boss("POST", `/api/invoices/${n}/correct`, { reason: "x" })).id; ok(await boss("DELETE", `/api/invoices/${n}`)); eq(await open(b), 0); eq(ok(await boss("GET", `/api/clients/${c}`)).balance, -1000);
  // moved to another client who already has this month's invoice
  const d = await client(), e = await client(); ok(await boss("POST", "/api/invoices/monthly")); const of = async (x) => ok(await boss("GET", "/api/invoices")).filter((z) => z.client_id === x && z.status !== "void"); const di = (await of(d))[0].id; ok(await boss("POST", `/api/invoices/${di}/issue`)); ok(await pay(d, 100)); n = ok(await boss("POST", `/api/invoices/${di}/correct`, { reason: "client" })).id;
  ok(await boss("PUT", `/api/invoices/${n}`, { client_id: e, due: today, lines: [{ descr: "w", qty: 1, price: 60 }] })); eq((await of(e)).length, 2); eq(ok(await boss("GET", `/api/invoices/${n}`)).paid, 0); ok(await boss("POST", `/api/invoices/${n}/issue`)); eq(await open(n), 6000);
  // a proposal replaces only the package line of the draft
  const f = await client(); ok(await boss("POST", "/api/invoices/monthly")); const dr = (await of(f))[0], full = ok(await boss("GET", `/api/invoices/${dr.id}`)); ok(await boss("PUT", `/api/invoices/${dr.id}`, { client_id: f, due: today, lines: [{ descr: full.lines[0].descr, qty: 1, price: 100 }, { descr: "500 flyers", qty: 1, price: 65 }] }));
  const p = ok(await boss("POST", "/api/proposals", { client_id: f, to_name: "Up", monthly: 1, valid_until: today, lines: [{ kind: "other", descr: "Bigger", qty: 1, price: 260 }] })).id; ok(await boss("POST", `/api/proposals/${p}/send`)); ok(await boss("POST", `/api/proposals/${p}/accept`)); eq((await of(f))[0].total, 32500);
  // an old payment entered late keeps today's exchange rate
  ok(await pay(f, 1300000, { currency: "SYP", rate: 13000 })); ok(await pay(f, 1000, { currency: "SYP", rate: 10000, date: addDays(today, -60) })); eq(app.db.settings().syp_rate, 13000);
  // the same form with a different button is not silently ignored
  const q = { client_id: f, due: today, lines: [{ descr: "z", qty: 1, price: 5 }], _req: "inv-1" }; ok(await boss("POST", "/api/invoices", { ...q, issue: false })); eq((await boss("POST", "/api/invoices", { ...q, issue: true })).s, 409);
});
test("the second check: people", async () => {
  const c = await client({ fee: 0 }), w = await x.person("wael", "employee", ["editor"], { salary: 100, rate_reel: 7 }), u = { username: "wael", name_ar: "w", name_en: "w", level: "employee", jobs: ["editor"], salary: 150, rate_reel: 7 }, row = async (m) => ok(await boss("GET", `/api/report/${m}`)).team.find((z) => z.user_id === w.id);
  const t = ok(await boss("POST", "/api/tasks", { title: "R", kind: "reel", client_id: c, assignee_id: w.id, due: addDays(today, -2) })).id, st = (to, note) => boss("POST", `/api/tasks/${t}/stage`, { to, note });
  // sent early, returned, then finished by the manager: not early
  ok(await st(1)); ok(await st(2, "x")); app.db.run("UPDATE activity SET at=? WHERE entity='task' AND entity_id=?", new Date(Date.now() - 6 * 864e5).toISOString(), t); ok(await st(1, "not done")); ok(await st(4)); const r = ok(await boss("GET", `/api/team/${month}`)).rows.find((z) => z.user_id === w.id); eq(r.early, 0); eq(r.late, 1);
  // a raise saved together with leaving counts, and work finished after leaving is paid
  ok(await boss("PUT", `/api/users/${w.id}`, { ...u, active: 0 })); eq((await row(month)).due, 15700); ok(await boss("PUT", `/api/users/${w.id}`, { ...u, salary: 170, active: 0 })); eq((await row(month)).due, 17700); const next = addMonths(month, 1); eq(await row(next), undefined); app.db.run("UPDATE tasks SET first_done=? WHERE id=?", next + "-02", t); eq((await row(next)).due, 700);
  // the editor chosen for a shoot gets the planned reels
  const p = ok(await boss("POST", "/api/tasks", { title: "plan", kind: "reel", client_id: c, assignee_id: ana.id, due: today })).id, s = ok(await boss("POST", "/api/shoots", { client_id: c, title: "S", date: today, start: "10:00", end: "11:00", crew: [ana.id], editor_id: sara.id, reels: 1, force: 1 })).id; ok(await boss("POST", `/api/shoots/${s}/done`)); eq(ok(await boss("GET", `/api/tasks/${p}`)).assignee_id, sara.id);
});
test("the second check: names in a pasted list, odd logins", async () => {
  const n = (t) => _test.parseList(t).map((l) => l.name); assert.deepEqual(n("Mobile World 0944000031\nPhone House 0944000032\nWeb Design Co 0944000033\nموبايل سنتر 0944000034\nGolden Mobile 0944000035\nClinic D, tel 0944000036\nCafe E email: a@b.com"), ["Mobile World", "Phone House", "Web Design Co", "موبايل سنتر", "Golden Mobile", "Clinic D", "Cafe E"]);
  assert.deepEqual(n("Mobile Zone\nTel 0944000031\nWebsite: www.zone.com"), ["Mobile Zone"]); const e = app.db.all("SELECT * FROM errors").length;
  eq((await x.as()("POST", "/api/login", { username: { toString: 1 }, password: "x" })).s, 401); await new Promise((r) => { const q = http.request({ port: app.server.address().port, path: "/api/login", method: "POST", headers: { "x-ctrl": "1", "content-length": 100 } }); q.on("error", () => {}); q.write("{"); setTimeout(() => { q.destroy(); setTimeout(r, 200); }, 100); }); eq(app.db.all("SELECT * FROM errors").length, e);
});
test("an older database is brought up to date without billing or paying twice", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-old-")), o = new DatabaseSync(path.join(dir, "ctrl.db")); o.exec(MIGRATIONS[0]); o.exec("PRAGMA user_version=1");
  o.exec(`INSERT INTO users(id,username,name_ar,name_en,level,pass,salary,rate_reel,active,created_at) VALUES(1,'a','a','a','manager','x',0,0,1,'2026-01-01T00:00:00Z'),(2,'b','b','b','employee','x',20000,700,0,'2026-06-01T00:00:00Z');
    INSERT INTO activity(user_id,who,action,entity,entity_id,detail,at) VALUES(1,'a','edit','user',2,'b','2026-09-10T00:00:00Z'),(1,'a','move','task',1,'R: 2 > 4','2026-10-05T22:30:00Z');
    INSERT INTO clients(id,name,portal,created_at) VALUES(1,'C','p','2026-01-01T00:00:00Z'); INSERT INTO tasks(id,title,kind,client_id,assignee_id,due,stage,created_at) VALUES(1,'R','reel',1,1,'2026-10-06',1,'2026-10-01T00:00:00Z');
    INSERT INTO invoices(id,client_id,total,due,token,created_at) VALUES(1,1,22000,'2026-12-01','t','2026-12-01T00:00:00Z'); INSERT INTO invoice_lines(invoice_id,pos,descr,qty,price) VALUES(1,0,'pack',1,14000),(1,1,'extra',1,4000),(1,2,'extra',1,4000);
    INSERT INTO charges(id,client_id,kind,descr,usd,status,invoice_id,created_at) VALUES(1,1,'extra','extra',4000,'approved',1,'x'),(2,1,'extra','extra',4000,'approved',1,'x');`); o.close();
  const db = openDb(dir), m = makeMoney(db); assert.deepEqual(db.all("SELECT charge_id c FROM invoice_lines ORDER BY pos").map((z) => z.c), [null, 1, 2]); eq(db.one("SELECT first_done f FROM tasks").f, "2026-10-06"); eq((m.report("2026-09").team.find((z) => z.user_id === 2) || {}).due, 20000); eq(m.report("2026-10").team.find((z) => z.user_id === 2), undefined);
  db.run("UPDATE charges SET descr='renamed' WHERE id=2"); db.run("UPDATE invoice_lines SET charge_id=NULL WHERE charge_id=2"); m.saveInvoice(null, 1, { client_id: 1, due: "2026-12-01", lines: db.all("SELECT descr,qty,price,charge_id FROM invoice_lines ORDER BY pos") }); eq(m.chargeLines(1).length, 0); fs.rmSync(dir, { recursive: true, force: true });
});
test("the last check: exchange rate, who is paid, two people editing one task", async () => {
  const c = await client({ fee: 0 }), rate = () => app.db.settings().syp_rate, pay = async (r, date = today) => ok(await boss("POST", "/api/payments", { client_id: c, amount: 1300000, currency: "SYP", rate: r, holder_id: 1, date })), wait = () => new Promise((r) => setTimeout(r, 5));
  ok(await boss("PUT", "/api/settings", { syp_rate: 14000 })); await wait(); await pay(13000, addDays(today, -1)); eq(rate(), 14000); await wait(); const p = await pay(130); eq(rate(), 130); ok(await boss("POST", `/api/payments/${p.id}/void`, { reason: "typo" })); eq(rate(), 14000);
  const a = await x.person("amer", "employee", ["editor"], { rate_reel: 5 }), b = await x.person("bana", "employee", ["editor"], { rate_reel: 9 }), due = async (u, m = month) => ok(await boss("GET", `/api/report/${m}`)).team.find((z) => z.user_id === u.id)?.due, t = ok(await boss("POST", "/api/tasks", { title: "R", kind: "reel", client_id: c, assignee_id: a.id, due: today })).id, st = async (to) => ok(await boss("POST", `/api/tasks/${t}/stage`, { to, note: "n" }));
  await st(4); eq(await due(a), 500); await st(0); eq(await due(a), 0); await st(4); app.db.run("UPDATE tasks SET first_done=? WHERE id=?", addMonths(month, -1) + "-10", t); app.db.run("UPDATE pay_rates SET month=? WHERE user_id IN (?,?)", addMonths(month, -1), a.id, b.id); await st(1); ok(await boss("PUT", `/api/tasks/${t}`, { assignee_id: b.id })); await st(4); eq(await due(a, addMonths(month, -1)), 500); eq(await due(b, addMonths(month, -1)), 0); eq(await due(b), 0);
  await st(1); ok(await b("PUT", `/api/tasks/${t}`, { caption: "cap", work_url: "https://x.com/v" })); ok(await boss("PUT", `/api/tasks/${t}`, { notes: "brief" })); const g = ok(await boss("GET", `/api/tasks/${t}`)); assert.deepEqual([g.caption, g.work_url, g.notes, g.title], ["cap", "https://x.com/v", "brief", "R"]);
});
test("the last check: a slow client doesn't make the employee late", async () => {
  const c = await client({ fee: 0 }), w = await x.person("lana", "employee", ["editor"]), t = ok(await boss("POST", "/api/tasks", { title: "R", kind: "reel", client_id: c, assignee_id: w.id, due: addDays(today, -3) })).id; for (const to of [1, 2, 1, 3]) ok(await boss("POST", `/api/tasks/${t}/stage`, { to, note: "n" }));
  app.db.run("UPDATE activity SET at=? WHERE entity='task' AND entity_id=?", new Date(Date.now() - 7 * 864e5).toISOString(), t); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 4 })); const r = ok(await boss("GET", `/api/team/${month}`)).rows.find((z) => z.user_id === w.id); eq(r.late, 0); eq(r.early, 1);
});
test("the questions page is there from the start and keeps answers private", async () => {
  const url = `${x.base}/questions`, h = await (await fetch(url)).text(); eq((h.match(/<legend>/g) || []).length, 15); eq((await fetch(url + "/")).status, 200);
  const send = (s) => fetch(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: s }); eq((await send("t13=x")).status, 400); eq((await send("who=Test&t13=secret-word")).status, 303);
  assert.ok(!(await (await fetch(url)).text()).includes("secret-word")); eq((await fetch(`${x.base}/api/dev`)).status, 401); eq((await ana("GET", "/api/dev")).s, 403); eq(ok(await boss("GET", "/api/dev")).answers[0].who, "Test");
  ok(await boss("DELETE", "/api/form")); eq((await fetch(url)).status, 404); eq((await send("who=Test&t13=y")).status, 404); ok(await boss("POST", "/api/form", { first: 1 })); eq((await fetch(url)).status, 200);
});
test("the questions form works without scripts and without an account", async () => {
  const def = { title: "Q", intro: "i", who: ["A", "B"], questions: [{ section: "S", text: "One?", options: ["x", "y<b>"], write: "w" }, { section: "S", text: "Many?", options: ["1", "2", "3"], many: 1 }, { section: "T", text: "Note", long: 1 }] };
  eq((await ana("POST", "/api/form", def)).s, 403); eq((await boss("POST", "/api/form", { title: "x" })).s, 400); ok(await boss("POST", "/api/form", def)); const url = `${x.base}/questions`;
  const html = await (await fetch(url)).text(); assert.match(html, /One\?/); assert.match(html, /value="y&#60;b&#62;"/); eq((await fetch(`${x.base}/f/aaaaaaaaaaaaaaaaaaaa`)).status, 404);
  const send = (s) => fetch(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: s }); eq((await send("q0=x")).status, 400); eq((await send("who=A")).status, 400); const r = await send("who=A&q0=x&q0=hack&q1=1&q1=3&t2=" + encodeURIComponent("مرحبا\r\n<b>")); eq(r.status, 303); assert.match(r.headers.get("location"), /\?ok$/); await send("who=A&q0=x&q0=hack&q1=1&q1=3&t2=" + encodeURIComponent("مرحبا\r\n<b>"));
  const a = ok(await boss("GET", "/api/dev")).answers; eq(a.length, 1); assert.deepEqual(a[0].answers, [{ q: "One?", a: ["x"], t: "" }, { q: "Many?", a: ["1", "3"], t: "" }, { q: "Note", a: [], t: "مرحبا\n<b>" }]); ok(await boss("POST", "/api/form", def)); ok(await boss("DELETE", "/api/form")); eq((await fetch(url)).status, 404);
});
