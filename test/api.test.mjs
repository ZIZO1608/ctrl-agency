import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { boot, PRICES } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs";
const eq = assert.equal, today = local().date, month = today.slice(0, 7), PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const x = await boot(); const { boss, app } = x; const nancy = await x.person("ana", "admin"), sara = await x.person("sara", "employee", ["designer", "editor"], { salary: 200, rate_reel: 5 }), omar = await x.person("omar", "employee", ["photographer"]);
test.after(() => x.close()); let cid, tid;
const ok = (r) => { assert.ok(r.s < 300, `${r.s} ${JSON.stringify(r.j).slice(0, 300)}`); return r.j; };

test("setup closes after the first account; wrong passwords fail", async () => {
  eq((await x.as()("POST", "/api/setup", { code: "code-1234", username: "evil", password: "long-pass-2", name_ar: "a", name_en: "a" })).s, 403);
  eq((await x.as()("POST", "/api/login", { username: "boss", password: "nope-nope" })).s, 401); eq((await x.as()("GET", "/api/boot")).s, 401);
  const r = await fetch(x.base + "/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); eq(r.status, 403);
});
test("prices load, client with a package", async () => {
  ok(await boss("POST", "/api/prices/load", PRICES)); ok(await boss("POST", "/api/prices/load", PRICES)); const b = ok(await boss("GET", "/api/boot")); eq(b.packages.length, 1); eq(b.services.length, 2);
  cid = ok(await nancy("POST", "/api/clients", { name: "Test Cafe", phone: "0944123456", package_id: b.packages[0].id, fee: 100, posts: 4, reels: 2, shoots: 1 })).id;
});
test("employees reach nothing about money, clients or the team", async () => {
  for (const u of ["/api/clients", `/api/clients/${cid}`, "/api/invoices", "/api/payments", `/api/report/${month}`, "/api/users", "/api/security", "/api/proposals", "/api/charges", "/api/time/live", `/api/reports/agency/${month}`, `/api/reports/team/${month}`, `/api/reports/client/${cid}/${month}`, `/api/doc/statement/${cid}`, "/api/leads", "/api/dev", `/api/plan/${month}`, `/api/quota?client=${cid}&month=${month}`]) eq((await sara("GET", u)).s, 403, u);
  eq((await nancy("GET", "/api/leads")).s, 403); eq((await nancy("GET", "/api/dev")).s, 403); eq((await sara("GET", `/api/reports/member/${omar.id}/${month}`)).s, 403); ok(await sara("GET", `/api/reports/member/${sara.id}/${month}`));
  const b = ok(await sara("GET", "/api/boot")); assert.ok(!JSON.stringify(b).match(/price|salary|fee|phone|settings/)); const td = JSON.stringify(ok(await sara("GET", "/api/today"))); assert.ok(!td.includes("attention"));
  eq((await nancy("PUT", "/api/users/1", { username: "boss", name_ar: "x", name_en: "x", level: "employee" })).s, 403); eq((await nancy("POST", "/api/users/1/link")).s, 403); eq((await sara("PUT", `/api/users/${sara.id}`, { level: "admin" })).s, 403);
});
test("a task from start to done, with timer and proof", async () => {
  tid = ok(await boss("POST", "/api/tasks", { title: "Post 1", kind: "post", client_id: cid, assignee_id: sara.id, due: today })).id;
  eq((await omar("GET", `/api/tasks/${tid}`)).s, 404); eq((await boss("POST", `/api/tasks/${tid}/start`)).s, 400);
  ok(await sara("POST", `/api/tasks/${tid}/start`)); const t2 = ok(await sara("POST", "/api/tasks", { title: "Own", kind: "other", due: today })).id; ok(await sara("POST", `/api/tasks/${t2}/start`));
  eq(app.db.all("SELECT * FROM time_entries WHERE end IS NULL").length, 1, "one timer at a time"); ok(await sara("POST", `/api/tasks/${tid}/start`));
  app.db.run("UPDATE time_entries SET start=start-7200000 WHERE end IS NULL"); eq((await sara("POST", `/api/tasks/${tid}/stage`, { to: 2 })).j.code, "proof");
  const f = ok(await sara("POST", `/api/tasks/${tid}/files`, PNG, { "Content-Type": "image/png", "x-name": "a.png" })); eq((await omar("GET", `/api/files/${f.id}`)).s, 404); eq((await sara("GET", `/api/files/${f.id}`)).r.headers.get("content-type"), "image/png"); eq((await sara("POST", `/api/tasks/${tid}/files`, Buffer.from("<script>"), { "Content-Type": "text/html" })).s, 400);
  ok(await sara("POST", `/api/tasks/${tid}/stage`, { to: 2, from: 1 })); eq(app.db.all("SELECT * FROM time_entries WHERE end IS NULL").length, 0, "sending stops the timer"); eq((await sara("POST", `/api/tasks/${tid}/stage`, { to: 4 })).s, 403);
  assert.ok(Math.abs(ok(await boss("GET", `/api/tasks/${tid}/time`)).hours - 2) < 0.01); ok(await nancy("POST", `/api/tasks/${tid}/stage`, { to: 3 }));
});
test("client link: only their work, changes past the limit suggest a price, approval closes it", async () => {
  const c = ok(await boss("GET", `/api/clients/${cid}`)), p = x.as(), u = `/api/p/${c.portal}`; let d = ok(await p("GET", u)); eq(d.items.length, 1); assert.ok(!/usd|fee|price|phone/.test(JSON.stringify(d)));
  eq((await p("GET", `${u}/files/${d.items[0].files[0].id}`)).s, 200); eq((await p("GET", "/api/p/aaaaaaaaaaaaaaaaaaaaaaaa")).s, 404);
  for (let i = 0; i < 3; i++) { ok(await p("POST", `${u}/items/${tid}/change`, { note: "bigger logo" })); ok(await sara("POST", `/api/tasks/${tid}/stage`, { to: 2 })); ok(await boss("POST", `/api/tasks/${tid}/stage`, { to: 3 })); }
  const ch = ok(await boss("GET", "/api/charges")); eq(ch.length, 1); eq(ch[0].usd, 250); eq(ch[0].kind, "edit"); ok(await boss("PUT", `/api/charges/${ch[0].id}`, { status: "approved" }));
  ok(await p("POST", `${u}/items/${tid}/approve`)); eq((await p("POST", `${u}/items/${tid}/approve`)).s, 409); eq(ok(await boss("GET", `/api/tasks/${tid}`)).stage, 4);
  d = ok(await p("GET", u)); ok(await p("POST", `${u}/rating`, { scores: Object.fromEntries(d.aspects.map((a) => [a, 4])), comment: "good" })); eq((await p("POST", `${u}/rating`, { scores: { communication: 9 } })).s, 400);
  ok(await boss("POST", `/api/clients/${cid}/link`)); eq((await p("GET", u)).s, 404);
});
test("one more than the package becomes an extra with a price", async () => {
  const mk = async () => ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", client_id: cid, assignee_id: sara.id, due: today })).id; await mk(); await mk(); const e = await mk(); eq(ok(await boss("GET", `/api/tasks/${e}`)).in_package, 0);
  ok(await boss("POST", `/api/tasks/${e}/stage`, { to: 4 })); const c = ok(await boss("GET", "/api/charges")).find((z) => z.kind === "extra"); eq(c.usd, 3000); eq(c.status, "suggested"); ok(await boss("PUT", `/api/charges/${c.id}`, { status: "dismissed" }));
});
test("a day of money: every number checked by hand", async () => {
  eq(ok(await boss("POST", "/api/invoices/monthly")).made, 1); eq(ok(await boss("POST", "/api/invoices/monthly")).made, 0); let i = ok(await boss("GET", "/api/invoices"))[0]; eq(i.total, 10250); eq(i.number, null); eq(ok(await boss("GET", "/api/charges")).length, 0);
  ok(await boss("POST", `/api/invoices/${i.id}/issue`)); eq((await boss("PUT", `/api/invoices/${i.id}`, { client_id: cid, due: today, lines: [{ descr: "a", qty: 1, price: 1 }] })).s, 400); eq((await boss("DELETE", `/api/invoices/${i.id}`)).s, 400);
  const p1 = ok(await boss("POST", "/api/payments", { client_id: cid, invoice_id: i.id, amount: 550000, currency: "SYP", rate: 11000, holder_id: 1, date: today })); i = ok(await boss("GET", `/api/invoices/${i.id}`)); eq(i.paid, 5000); eq(i.open, 5250);
  ok(await boss("POST", "/api/payments", { client_id: cid, amount: 60, currency: "USD", holder_id: nancy.id, date: today })); eq(ok(await boss("GET", `/api/clients/${cid}`)).balance, -750);
  const i2 = ok(await boss("POST", "/api/invoices", { client_id: cid, due: today, lines: [{ descr: "Design", qty: 2, price: 10.05 }], discount: 0.1, issue: true })).id; let v = ok(await boss("GET", `/api/invoices/${i2}`)); eq(v.total, 2000); eq(v.paid, 750); eq(v.open, 1250);
  ok(await boss("POST", `/api/payments/${p1.id}/void`, { reason: "typo" })); eq(ok(await boss("GET", `/api/clients/${cid}`)).balance, 6250); eq((await boss("POST", `/api/payments/${p1.id}/void`, { reason: "x" })).s, 400);
  ok(await boss("POST", `/api/invoices/${i2}/void`, { reason: "wrong" })); eq(ok(await boss("GET", `/api/clients/${cid}`)).balance, 4250); i = ok(await boss("GET", `/api/invoices/${i.id}`)); eq(i.open, 4250);
  ok(await boss("POST", "/api/expenses", { category: "transport", amount: 5, currency: "USD", client_id: cid, holder_id: nancy.id, date: today })); ok(await boss("POST", "/api/expenses", { category: "draw", amount: 10, currency: "USD", payee_id: nancy.id, holder_id: nancy.id, date: today })); ok(await boss("POST", "/api/transfers", { from_id: nancy.id, to_id: 1, amount: 20, currency: "USD", date: today }));
  const r = ok(await boss("GET", `/api/reports/agency/${month}`)); eq(r.income, 10250); eq(r.costs, 500); eq(r.profit, 9750); eq(r.draws, 1000); eq(r.received, 6000); eq(r.cash.find((c) => c.user_id === nancy.id).usd, 2500); eq(r.cash.find((c) => c.user_id === 1).usd, 2000); eq(r.team.find((t) => t.user_id === sara.id).due, 20500);
  const cl = r.clients.find((c) => c.id === cid); eq(cl.profit, 9750); assert.ok(cl.hours >= 2); assert.ok(Math.abs(cl.per_hour - 9750 / 2) < 60);
  eq((await boss("POST", "/api/payments", { client_id: cid, amount: -5, currency: "USD", holder_id: 1, date: today })).s, 400); eq((await boss("POST", "/api/payments", { client_id: cid, amount: 5, currency: "USD", holder_id: sara.id, date: today })).s, 400);
  const ids = app.db.all("SELECT number FROM invoices WHERE number IS NOT NULL ORDER BY id").map((z) => z.number.slice(-4)); assert.deepEqual(ids, ["0001", "0002"]);
});
test("shoots: clash, done makes editing work, only the crew sees it", async () => {
  const s = { client_id: cid, title: "Menu", date: today, start: "10:00", end: "12:00", crew: [omar.id], reels: 2 }, i = ok(await boss("POST", "/api/shoots", s)).id; eq((await boss("POST", "/api/shoots", { ...s, start: "11:00", end: "13:00" })).j.code, "clash"); eq((await boss("POST", "/api/shoots", { ...s, leave_at: "10:30", start: "10:00" })).s, 400);
  eq((await sara("GET", `/api/shoots/${i}`)).s, 404); ok(await omar("GET", `/api/shoots/${i}`)); const r = ok(await omar("POST", `/api/shoots/${i}/done`)); eq(r.created, 0); eq(r.linked, 2, "reels already planned are used first"); eq(r.editor, sara.id); eq((await omar("POST", `/api/shoots/${i}/done`)).s, 400);
});
test("month plan spreads the package and turns into tasks once", async () => {
  const m = addMonths(month, 2); eq(ok(await boss("POST", `/api/plan/${m}/make`)).made, 6); eq(ok(await boss("POST", `/api/plan/${m}/make`)).made, 0); const p = ok(await boss("GET", `/api/plan/${m}`)).items; assert.ok(p.every((i) => new Date(i.date + "T12:00Z").getUTCDay() !== 5)); eq(new Set(p.map((i) => i.date)).size, 6);
  eq(ok(await boss("POST", `/api/plan/${m}/approve`)).made, 6); eq(ok(await boss("POST", `/api/plan/${m}/approve`)).made, 0); eq(ok(await boss("POST", `/api/plan/${m}/make`)).made, 0);
});
test("proposal to client: draft hidden, accept makes invoice and tasks once", async () => {
  const i = ok(await boss("POST", "/api/proposals", { to_name: "New <b>Shop</b>", lang: "en", valid_until: addDays(today, 5), lines: [{ kind: "reel", descr: "Reel", qty: 2, price: 30 }] })).id, p = ok(await boss("GET", `/api/proposals/${i}`)), out = x.as(); eq((await out("GET", `/d/${p.token}`)).s, 404);
  ok(await boss("POST", `/api/proposals/${i}/send`)); const h = await out("GET", `/d/${p.token}`); eq(h.s, 200); assert.ok(!h.t.includes("<b>Shop")); ok(await out("POST", `/api/d/${p.token}/accept`)); const r = ok(await boss("POST", `/api/proposals/${i}/accept`)); eq(r.tasks, 2); eq((await boss("POST", `/api/proposals/${i}/accept`)).s, 400); eq(ok(await boss("GET", `/api/invoices/${r.invoice_id}`)).total, 6000);
});
test("chat: announcements only from management, private stays private", async () => {
  const [news, team] = ok(await sara("GET", "/api/chat")); eq((await sara("POST", `/api/chat/${news.id}`, { body: "hi" })).s, 400); ok(await boss("POST", `/api/chat/${news.id}`, { body: "Meeting" })); eq(ok(await sara("GET", "/api/boot")).chat, 1);
  const d = ok(await sara("POST", "/api/channels", { with: omar.id })).id; eq(ok(await omar("POST", "/api/channels", { with: sara.id })).id, d); const m = ok(await sara("POST", `/api/chat/${d}`, { body: "secret" })).id; eq((await boss("GET", `/api/chat/${d}`)).s, 404); eq((await boss("DELETE", `/api/messages/${m}`)).s, 404); eq((await boss("POST", `/api/messages/${m}/react`, { emoji: "👍" })).s, 404);
  const f = ok(await sara("POST", `/api/chat/${d}/files`, PNG, { "Content-Type": "image/png" })); const fid = ok(await omar("GET", `/api/chat/${d}`)).rows.at(-1).files[0].id; eq((await boss("GET", `/api/files/${fid}`)).s, 404); eq((await omar("GET", `/api/files/${fid}`)).s, 200); eq((await boss("DELETE", `/api/files/${fid}`)).s, 403);
  eq((await sara("POST", `/api/chat/${team.id}`, { body: "x", reply_id: m })).s, 404); eq((await omar("DELETE", `/api/messages/${f.id}`)).s, 403); ok(await sara("DELETE", `/api/messages/${f.id}`)); eq((await omar("GET", `/api/files/${fid}`)).s, 404);
  const cl = ok(await boss("POST", "/api/channels", { name: "Closed", kind: "team", closed: 1, members: [nancy.id] })).id; eq((await sara("GET", `/api/chat/${cl}`)).s, 404); assert.ok(!ok(await sara("GET", "/api/chat")).some((c) => c.id === cl));
});
test("reminders go out once, the timer asks then stops at the time it asked", async () => {
  const at = (t, d = today) => new Date(`${d}T${t}:00+03:00`), d = addDays(today, 1); ok(await boss("POST", "/api/shoots", { client_id: cid, title: "Tomorrow", date: d, start: "15:00", end: "17:00", leave_at: "14:30", crew: [omar.id] })); const n = (t) => app.db.all("SELECT * FROM notifications WHERE user_id=? AND title LIKE ?", omar.id, t).length;
  app.jobs.tick(at("13:50", d)); eq(n("تصوير Test Cafe%"), 0); app.jobs.tick(at("14:01", d)); app.jobs.tick(at("14:02", d)); eq(n("تصوير Test Cafe%"), 1); app.jobs.tick(at("17:29", d)); const b = n("هل تم تصوير%"); app.jobs.tick(at("17:31", d)); app.jobs.tick(at("17:40", d)); eq(n("هل تم تصوير%"), b + 1);
  const t = ok(await omar("POST", "/api/tasks", { title: "Long", kind: "other", due: today })).id; ok(await omar("POST", `/api/tasks/${t}/start`)); const now = Date.now(), T = x.app.jobs.team; T.check(now + 89 * 6e4); eq(T.running(omar.id).asked, null); T.check(now + 91 * 6e4); assert.ok(T.running(omar.id).asked); ok(await omar("POST", "/api/time/here")); eq(T.running(omar.id).asked, null); T.check(now + 91 * 6e4); T.check(now + 102 * 6e4); eq(T.running(omar.id), null); const e = app.db.all("SELECT * FROM time_entries WHERE user_id=?", omar.id).at(-1); eq(e.auto, 1); assert.ok(e.end <= now + 91 * 6e4 + 5);
  ok(await boss("POST", `/api/time/${e.id}/void`, { reason: "forgot" })); eq(ok(await boss("GET", `/api/reports/member/${omar.id}/${month}`)).hours, 0);
});
test("documents and reports are real PDFs; backups open", async () => {
  const pdf = async (c, u) => { const r = await fetch(x.base + u, { headers: { cookie: c.cookie ? c.cookie() : "" } }), b = Buffer.from(await r.arrayBuffer()); eq(r.status, 200, u + b.slice(0, 200)); eq(b.slice(0, 5).toString(), "%PDF-"); return b; }; const i = ok(await boss("GET", "/api/invoices")).find((z) => z.status === "issued"), pay = ok(await boss("GET", "/api/payments"))[0];
  for (const u of [`/api/doc/invoice/${i.id}`, `/api/doc/receipt/${pay.id}?lang=en`, `/api/doc/statement/${cid}`, `/api/reports/client/${cid}/${month}/pdf`, `/d/${i.token}/pdf`]) await pdf(boss, u); const c = ok(await boss("GET", `/api/clients/${cid}`)); await pdf({}, `/api/p/${c.portal}/report/${month}`);
  ok(await boss("POST", "/api/dev/backup")); const b = ok(await boss("GET", "/api/dev")).backups; assert.ok(b.length); eq((await boss("GET", "/api/dev/backup/..%2f..%2fetc")).s, 404); eq(app.db.all("PRAGMA integrity_check")[0].integrity_check, "ok"); eq(app.db.all("PRAGMA foreign_key_check").length, 0); eq(app.db.all("SELECT * FROM errors").length, 0, JSON.stringify(app.db.all("SELECT * FROM errors")));
});
test("leaderboard: points only from approved work, shoutouts capped, award announced", async () => {
  const b = ok(await sara("GET", `/api/team/${month}`)), s = b.rows.find((r) => r.user_id === sara.id), o = b.rows.find((r) => r.user_id === omar.id); assert.ok(!/usd|salary/.test(JSON.stringify(b))); eq(s.ontime + s.early + s.late, 2); eq(o.shoots, 1); eq(o.points, 10); const p = s.points;
  for (let i = 0; i < 5; i++) ok(await omar("POST", "/api/shoutouts", { to_id: sara.id, body: "great", icon: "🔥" })); eq((await omar("POST", "/api/shoutouts", { to_id: sara.id, body: "great" })).s, 400); eq((await omar("POST", "/api/shoutouts", { to_id: omar.id, body: "me" })).s, 400);
  const r2 = ok(await sara("GET", `/api/team/${month}`)).rows.find((r) => r.user_id === sara.id); eq(r2.points, p + 15); assert.ok(r2.badges.includes("loved")); assert.ok(r2.score <= 100 && r2.streak >= 1);
  eq((await sara("POST", "/api/awards", { month, user_id: sara.id })).s, 403); ok(await nancy("POST", "/api/awards", { month, user_id: sara.id, note: "Best reels" })); eq(ok(await omar("GET", "/api/today")).winner.user_id, sara.id); eq((await nancy("POST", "/api/awards", { month: addMonths(month, 1), user_id: sara.id })).s, 400);
});
