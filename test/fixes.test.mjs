/* Everyday mistakes found while going through the whole system: each of these happened once. */
import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helper.mjs";
import { understand } from "../public/say.js";
import { local, addDays, addMonths } from "../server/util.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), D = (n = 0) => addDays(local().date, n), INK = [[10, 100, 60, 40, 120, 150, 200, 60], [210, 90, 260, 95, 300, 60]], HOUR = 36e5;
const at = (t, day = D()) => new Date(Date.parse(`${day}T${t}:00Z`) - 3 * HOUR), run = (name, fn) => test(name, async () => { const x = await boot(); try { await fn(x); } finally { await x.close(); } });
const said = (x, uid) => x.app.db.all("SELECT title,body FROM notifications WHERE user_id=? ORDER BY id", uid).map((n) => `${n.title}|${n.body}`);

run("a task that moves, changes hands or is deleted stops its timer, and people are told", async (x) => {
  const { boss, app } = x, a = await x.person("anna", "employee", ["editor"]), b = await x.person("bob", "employee", ["editor"]), ids = Object.fromEntries(app.db.all("SELECT username,id FROM users").map((u) => [u.username, u.id])), open = (u) => app.db.one("SELECT COUNT(*) n FROM time_entries WHERE user_id=? AND end IS NULL", u).n;
  const t = ok(await boss("POST", "/api/tasks", { title: "Cut", kind: "reel", due: D(2), assignee_id: ids.anna })).id; ok(await a("POST", `/api/tasks/${t}/start`)); eq(open(ids.anna), 1);
  ok(await boss("PUT", `/api/tasks/${t}`, { due: D(3) })); assert(said(x, ids.anna).some((s) => s.includes(D(3)))); eq(open(ids.anna), 1);
  ok(await boss("PUT", `/api/tasks/${t}`, { assignee_id: ids.bob })); eq(open(ids.anna), 0); assert(said(x, ids.anna).some((s) => s.startsWith("انتقلت"))); ok(await b("POST", `/api/tasks/${t}/start`));
  ok(await boss("DELETE", `/api/tasks/${t}`)); eq(open(ids.bob), 0); assert(said(x, ids.bob).some((s) => s.startsWith("حُذفت")));
});

run("time: an entry next to another one in the same minute, a stop while being asked, and days on hold given back", async (x) => {
  const { boss, app } = x, a = await x.person("anna", "employee"), db = app.db, me = db.one("SELECT id FROM users WHERE username='anna'").id, day = D(-1), put = (s, e) => db.insert("time_entries", { user_id: me, what: "admin", start: +at(s, day) + 40e3, end: +at(e, day) + 20e3, seen: 1, day });
  put("10:00", "11:00"); const second = put("11:00", "12:00");
  const r = await a("POST", "/api/time/add", { replaces: second, day, from: "11:00", to: "11:30", reason: "stopped late" }); ok(r);
  const n = db.one("SELECT * FROM time_entries WHERE id=?", r.j.id); eq(n.start, +at("11:00", day) + 40e3); eq(n.end, +at("11:30", day)); eq((await a("POST", "/api/time/add", { day, from: "10:30", to: "10:50", work: "admin", reason: "x" })).s, 400); ok(await a("POST", "/api/time/add", { day, from: "09:00", to: "10:00", work: "admin", reason: "x" })); ok(await a("POST", "/api/time/add", { day, from: "11:30", to: "11:45", work: "admin", reason: "x" }));
  const t = ok(await a("POST", "/api/tasks", { title: "Wait", kind: "other", due: D() })).id; ok(await a("POST", `/api/tasks/${t}/start`)); db.run("UPDATE time_entries SET start=start-600000, asked=? WHERE end IS NULL", Date.now() - 3e5); ok(await a("POST", "/api/time/stop"));
  const e = db.one("SELECT * FROM time_entries WHERE task_id=?", t); eq(e.auto, 0); assert(Date.now() - e.end < 5000);
  ok(await a("POST", `/api/tasks/${t}/hold`, { reason: "client" })); db.run("UPDATE tasks SET hold_on=?, due=? WHERE id=?", D(-3), D(-2), t); ok(await a("POST", `/api/tasks/${t}/start`)); eq(db.one("SELECT due FROM tasks WHERE id=?", t).due, D(1));
});

run("one client from a request and its offer, and a lost offer takes its contract with it", async (x) => {
  const { boss, app } = x, anon = x.as(), offer = async (more = {}) => { const p = ok(await boss("POST", "/api/proposals", { to_name: "Shop", lang: "en", valid_until: D(9), monthly: 1, lines: [{ descr: "Reel", qty: 2, price: 30, kind: "reel" }], ...more })).id; ok(await boss("POST", `/api/proposals/${p}/send`)); return p; };
  const sent = async (p, more = {}) => { const d = ok(await boss("GET", `/api/contracts/new?proposal=${p}`)).draft, i = ok(await boss("POST", "/api/contracts", { ...d, ...more })).id; ok(await boss("POST", `/api/contracts/${i}/send`, { sign: INK })); return app.db.one("SELECT token FROM contracts WHERE id=?", i).token; };
  await fetch(`${x.base}/start`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ name: "Shop", contact: "L", phone: "٠٩٠٠٠٠٠٠٠٣" }) });
  const ask = ok(await boss("GET", "/api/asks"))[0]; eq(ask.phone, "0900000003"); const p = await offer({ ask_id: ask.id }), c = ok(await boss("POST", `/api/asks/${ask.id}/client`, {})).id; eq(ok(await boss("POST", `/api/proposals/${p}/accept`)).client_id, c); eq(app.db.one("SELECT COUNT(*) n FROM clients").n, 1);
  const q = await offer(), tk = await sent(q); ok(await boss("POST", `/api/proposals/${q}/reject`)); eq((await anon("POST", `/api/d/${tk}/sign`, { name: "L", sign: INK, agree: 1 })).s, 400); assert((await fetch(`${x.base}/d/${app.db.one("SELECT token FROM proposals WHERE id=?", q).token}`).then((r) => r.text())).includes("This offer has ended"));
  // a contract that starts next month is billed from next month, and an ended client is not billed
  const next = addMonths(D().slice(0, 7), 1), s = await offer({ to_name: "Later" }), tk2 = await sent(s, { starts: `${next}-10`, ends: `${addMonths(next, 6)}-10` }); ok(await anon("POST", `/api/d/${tk2}/sign`, { name: "L", sign: INK, agree: 1 }));
  const cl = app.db.one("SELECT * FROM clients WHERE name='Later'"), inv = app.db.all("SELECT month FROM invoices WHERE client_id=?", cl.id); eq(inv.length, 1); eq(inv[0].month, next); ok(await boss("POST", "/api/invoices/monthly", {})); eq(app.db.all("SELECT month FROM invoices WHERE client_id=?", cl.id).length, 1);
  assert(said(x, 1).some((n) => n.startsWith("Later")));
});

run("the forecast counts each dollar once", async (x) => {
  const { boss } = x, c = ok(await boss("POST", "/api/clients", { name: "Cafe", fee: 100, posts: 1 })).id, rep = async () => ok(await boss("GET", "/api/ahead")), pay = async (amount) => ok(await boss("POST", "/api/payments", { client_id: c, amount, currency: "USD", date: D(), holder_id: 1 }));
  const inv = ok(await boss("POST", "/api/invoices", { client_id: c, lines: [{ descr: "Work", qty: 1, price: 80 }], due: D(5) })).id; await pay(50); let a = await rep(); eq(a.held, 5000); eq(a.owed, 3000); eq(a.end, a.held + a.owed - a.pay + a.in - a.early - a.out);
  ok(await boss("POST", `/api/invoices/${inv}/issue`)); eq((await rep()).owed, 3000); await pay(60); a = await rep(); eq(a.owed, 0); eq(a.early, 3000); eq(a.end, 11000 + 10000 - 3000);
});

run("two people on one draft invoice: the second one is stopped, nothing disappears", async (x) => {
  const { boss } = x, c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id, body = { client_id: c, due: D(5), lines: [{ descr: "A", qty: 1, price: 10 }] }, i = ok(await boss("POST", "/api/invoices", body)).id, v = ok(await boss("GET", `/api/invoices/${i}`)).v;
  ok(await boss("PUT", `/api/invoices/${i}`, { ...body, v, lines: [...body.lines, { descr: "B", qty: 1, price: 5 }] })); eq((await boss("PUT", `/api/invoices/${i}`, { ...body, v, issue: 1 })).s, 409); eq(ok(await boss("GET", `/api/invoices/${i}`)).lines.length, 2);
  const now = { ...body, v: ok(await boss("GET", `/api/invoices/${i}`)).v, issue: 1, _req: "same-1" }; eq(ok(await boss("PUT", `/api/invoices/${i}`, now)).id, i); eq(ok(await boss("PUT", `/api/invoices/${i}`, now)).id, i);   // the answer was lost and the form was sent again
});

run("the client approves only what they saw, never hears the team's voice note, and can take a change back", async (x) => {
  const { boss, app } = x, anon = x.as(), c = ok(await boss("POST", "/api/clients", { name: "Cafe", reels: 2 })).id, p = ok(await boss("GET", `/api/clients/${c}`)).portal, db = app.db, see = async () => ok(await anon("GET", `/api/p/${p}`));
  const t = ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", client_id: c, due: D(), assignee_id: 1 })).id; db.insert("files", { task_id: t, name: "Voice note", mime: "audio/webm", size: 1, path: "x", user_id: 1, at: "2026-01-01" }); db.insert("files", { task_id: t, name: "song", mime: "audio/mpeg", size: 1, path: "y", user_id: 1, at: "2026-01-01" });
  ok(await boss("PUT", `/api/tasks/${t}`, { caption: "one" })); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 3 })); const a = (await see()).items[0]; eq(a.files.map((f) => f.name).join(), "song"); eq((await anon("GET", `/api/p/${p}/files/${db.one("SELECT id FROM files WHERE name='Voice note'").id}`)).s, 404);
  ok(await boss("PUT", `/api/tasks/${t}`, { caption: "two" })); eq((await anon("POST", `/api/p/${p}/items/${t}/approve`, { v: a.v })).s, 409); ok(await anon("POST", `/api/p/${p}/items/${t}/approve`, { v: (await see()).items[0].v }));
  const m = D().slice(0, 7), item = (title) => db.insert("plan_items", { month: m, client_id: c, kind: "post", title, date: D(), created_at: "x" }), one = item("P1"), two = item("P2"); db.run("INSERT INTO client_months(client_id,month,shared_at,note) VALUES(?,?,'x','')", c, m);
  let k = (await see()).calendars[0].items; db.run("UPDATE plan_items SET title='P2b' WHERE id=?", two); eq((await anon("POST", `/api/p/${p}/cal/${m}/ok`, { seen: k.map((i) => i.v) })).s, 409); eq((await anon("POST", `/api/p/${p}/cal/items/${two}`, { state: "ok", v: k.find((i) => i.id === two).v })).s, 409);
  ok(await anon("POST", `/api/p/${p}/cal/items/${one}`, { state: "change", note: "other" })); k = (await see()).calendars[0].items.filter((i) => !i.state); eq(ok(await anon("POST", `/api/p/${p}/cal/${m}/ok`, { seen: k.map((i) => i.v) })).ok, 1); assert(said(x, 1).at(-1).includes("بقيت")); db.run("UPDATE plan_items SET state=NULL WHERE id=?", two); ok(await anon("POST", `/api/p/${p}/cal/items/${one}`, { state: "ok" })); assert(said(x, 1).at(-1).includes("لم يعد يريد"));
});

run("reminders use each person's own arrival, and a shoot nobody is on goes to whoever plans", async (x) => {
  const { boss, app } = x, id = (await x.person("anna", "employee", ["photographer"])).id ||  app.db.one("SELECT id FROM users WHERE username='anna'").id, c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id, day = D(3); 
  const s = ok(await boss("POST", "/api/shoots", { client_id: c, title: "Menu", date: day, start: "10:00", end: "12:00", crew: [id, 1] })).id; app.db.run("UPDATE shoot_crew SET arrive='08:00' WHERE user_id=?", id); const n = (u) => said(x, u).filter((t) => t.startsWith("تصوير Cafe")).length;
  app.jobs.tick(at("07:31", day)); eq(n(id), 1); eq(n(1), 0); assert(said(x, id).some((t) => t.includes("حضورك 08:00"))); app.jobs.tick(at("09:31", day)); eq(n(id), 1); eq(n(1), 1);
  app.db.run("UPDATE users SET active=0 WHERE id=?", id); app.db.run("DELETE FROM shoot_crew WHERE user_id=1"); app.db.run("DELETE FROM sent_reminders"); app.jobs.tick(at("09:32", day)); eq(n(1), 2); assert(s);
  ok(await boss("POST", "/api/shoots", { client_id: c, title: "Night", date: addDays(day, 1), start: "00:10", end: "02:00", crew: [1] })); app.jobs.tick(at("23:45", day)); eq(n(1), 3);
});

run("an admin who can't come stays that way, and a shoot done twice costs one extra", async (x) => {
  const { boss, app } = x, c = ok(await boss("POST", "/api/clients", { name: "Cafe", shoots: 1 })).id, mk = async (start, end) => { const b = { client_id: c, title: `S${start.slice(0, 2)}`, date: D(), start, end, crew: [1] }; return [ok(await boss("POST", "/api/shoots", b)).id, b]; }, [i, b] = await mk("10:00", "11:00"), [j] = await mk("12:00", "13:00");
  const coming = () => app.db.one("SELECT coming FROM shoot_crew WHERE shoot_id=?", i).coming, extras = () => app.db.one("SELECT COUNT(*) n FROM charges WHERE kind='extra'").n; eq(coming(), "yes"); app.db.run("UPDATE shoot_crew SET coming='no' WHERE shoot_id=?", i); ok(await boss("PUT", `/api/shoots/${i}`, { ...b, title: "S2" })); eq(coming(), "no");
  for (const s of [i, j]) ok(await boss("POST", `/api/shoots/${s}/done`, {})); eq(extras(), 1); app.db.run("UPDATE charges SET status='approved'"); ok(await boss("POST", `/api/shoots/${j}/undo`)); eq(extras(), 0); ok(await boss("POST", `/api/shoots/${j}/done`, {})); eq(extras(), 1);
});

test("half a million, and dots between thousands", () => {
  const o = { today: "2026-12-31", rate: 130 }; eq(understand("دفعت نص مليون ليرة تكسي", o).amount, 500000); eq(understand("دفعت 50.000 ليرة تكسي", o).amount, 50000); eq(understand("دفعت 12.5 دولار تكسي", o).amount, 12.5); eq(understand("دفعت مليون ونص ليرة", o).amount, 1500000);
});
