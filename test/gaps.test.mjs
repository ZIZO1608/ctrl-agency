// the ways the day really goes: what happens after a shoot, after an approval, and after a client says yes
import test from "node:test"; import assert from "node:assert/strict";
import { boot, PRICES } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs"; import { _test } from "../server/leads.mjs";
const eq = assert.equal, today = local().date, month = today.slice(0, 7), ok = (r) => { assert.ok(r.s < 300, `${r.s} ${JSON.stringify(r.j).slice(0, 300)}`); return r.j; };
const x = await boot(), { boss, app } = x, all = (...a) => app.db.all(...a), one = (...a) => app.db.one(...a), sara = await x.person("sara", "employee", ["editor"], { salary: 100 }), dina = await x.person("dina", "employee", ["designer"]), omar = await x.person("omar", "employee", ["photographer"]); test.after(() => x.close());
ok(await boss("POST", "/api/prices/load", PRICES));
const client = async (more = {}) => ok(await boss("POST", "/api/clients", { name: "C" + Math.random(), fee: 100, posts: 2, reels: 2, ...more })).id;
const shoot = async (c, more = {}) => { const b = { client_id: c, title: "Menu", date: today, start: "10:00", end: "12:00", leave_at: "09:15", crew: [omar.id], reels: 0, force: 1, ...more }; return { b, id: ok(await boss("POST", "/api/shoots", b)).id }; };
const told = (p) => all("SELECT title,body FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 3", p.id).map((n) => JSON.stringify(n)).join(" ");

test("after a shoot with no number of reels: the answer opens the work, and a wrong tap can be undone", async () => {
  const c = await client({ shoots: 1 }), s = await shoot(c), r = ok(await omar("POST", `/api/shoots/${s.id}/done`, { reels: 2, photos: 1 })); eq(r.created, 2); eq(r.photos, 1);
  const l = all("SELECT * FROM tasks WHERE shoot_id=? AND deleted=0 ORDER BY id", s.id); eq(l.length, 3); eq(l[2].assignee_id, dina.id); eq(l[2].in_package, 1); const t = ok(await sara("GET", `/api/tasks/${l[0].id}`)); eq(t.shoot.id, s.id);
  eq((await omar("POST", `/api/shoots/${s.id}/undo`)).s, 403); ok(await boss("POST", `/api/shoots/${s.id}/undo`)); eq(one("SELECT status FROM shoots WHERE id=?", s.id).status, "planned"); eq(all("SELECT * FROM tasks WHERE shoot_id=? AND deleted=0", s.id).length, 0);
  ok(await omar("POST", `/api/shoots/${s.id}/done`, {})); eq(all("SELECT * FROM charges WHERE client_id=?", c).length, 0);
  const s2 = await shoot(c, { title: "Second" }); ok(await boss("POST", `/api/shoots/${s2.id}/done`, {})); eq(all("SELECT * FROM charges WHERE client_id=? AND kind='extra'", c).length, 1); ok(await boss("POST", `/api/shoots/${s2.id}/undo`)); eq(all("SELECT * FROM charges WHERE client_id=?", c).length, 0);
});
test("the crew hears about a changed shoot, and leaving moves with the start", async () => {
  const c = await client(), s = await shoot(c, { date: addDays(today, 3) }); ok(await boss("PUT", `/api/shoots/${s.id}`, { ...s.b, crew: [sara.id] })); assert.match(told(omar), /no longer|لم تعد/); assert.match(told(sara), /New shoot|موعد تصوير جديد/);
  ok(await boss("PUT", `/api/shoots/${s.id}`, { ...s.b, crew: [sara.id], place: "Citadel" })); assert.match(told(sara), /Citadel/);
  ok(await boss("POST", `/api/shoots/${s.id}/move`, { date: addDays(today, 4), start: "15:30", end: "17:00", force: 1 })); eq(one("SELECT leave_at FROM shoots WHERE id=?", s.id).leave_at, "14:45");
});
test("approved work: its maker is told, and it is marked until the client has the link", async () => {
  const c = await client(), t = ok(await boss("POST", "/api/tasks", { title: "Reel A", kind: "reel", client_id: c, assignee_id: sara.id, due: today })).id; ok(await sara("POST", `/api/tasks/${t}/stage`, { to: 1 })); ok(await sara("PUT", `/api/tasks/${t}`, { work_url: "https://a.b/c" })); ok(await sara("POST", `/api/tasks/${t}/stage`, { to: 2 }));
  ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 3 })); assert.match(told(sara), /approved|تمت الموافقة/); eq(ok(await boss("GET", "/api/today")).waiting.find((z) => z.id === t).client_sent_at, null);
  eq((await sara("POST", `/api/tasks/${t}/sent`)).s, 403); ok(await boss("POST", `/api/tasks/${t}/sent`)); assert.ok(ok(await boss("GET", `/api/tasks/${t}`)).client_sent_at); ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 1, note: "music" })); eq(ok(await boss("GET", `/api/tasks/${t}`)).client_sent_at, null);
});
test("work the package doesn't have is an extra from the start", async () => {
  const c = await client({ reels: 0 }), mk = async (kind, more = {}) => one("SELECT in_package p FROM tasks WHERE id=?", ok(await boss("POST", "/api/tasks", { title: "T", kind, client_id: c, assignee_id: sara.id, due: today, ...more })).id).p;
  eq(await mk("post"), 1); eq(await mk("design"), 0); eq(await mk("reel"), 0); eq(await mk("design", { in_package: 1 }), 1); eq(await mk("design", { client_id: null }), 1);
});
test("a package with a logo: the logo is paid once, and the month plan is ready", async () => {
  const pk = one("SELECT * FROM packages WHERE posts>0 ORDER BY id"), body = { to_name: "New Cafe", monthly: 1, package_id: pk.id, valid_until: today, lines: [{ kind: "other", descr: "Package", qty: 1, price: 200 }, { kind: "design", descr: "Logo", qty: 1, price: 150, once: 1 }] };
  const p = ok(await boss("POST", "/api/proposals", body)).id; ok(await boss("POST", `/api/proposals/${p}/send`)); const r = ok(await boss("POST", `/api/proposals/${p}/accept`)), c = one("SELECT * FROM clients WHERE id=?", r.client_id);
  eq(c.fee, 20000); eq(one("SELECT total FROM invoices WHERE id=?", r.invoice_id).total, 35000); eq(r.tasks, 1); assert.ok([month, addMonths(month, 1)].includes(r.plan)); assert.ok(all("SELECT * FROM plan_items WHERE client_id=?", c.id).length > 0); eq(all("SELECT DISTINCT client_id FROM plan_items").length, 1);
  // a client already billed this month still pays for the logo
  const d = await client(); ok(await boss("POST", "/api/invoices/monthly")); const i = ok(await boss("GET", "/api/invoices")).find((z) => z.client_id === d); ok(await boss("POST", `/api/invoices/${i.id}/issue`));
  const q = ok(await boss("POST", "/api/proposals", { ...body, client_id: d })).id; ok(await boss("POST", `/api/proposals/${q}/send`)); const w = ok(await boss("POST", `/api/proposals/${q}/accept`)), v = one("SELECT * FROM invoices WHERE id=?", w.invoice_id); eq(v.total, 15000); eq(v.month, null);
});
test("a salary counts for the month it is for", async () => {
  const last = addMonths(month, -1), before = ok(await boss("GET", `/api/report/${month}`)), pay = { category: "salary", currency: "USD", amount: 100, payee_id: sara.id, holder_id: one("SELECT id FROM users WHERE level<>'employee' ORDER BY id").id, date: today };
  ok(await boss("POST", "/api/expenses", { ...pay, for_month: last })); const now = ok(await boss("GET", `/api/report/${month}`)), was = ok(await boss("GET", `/api/report/${last}`)); eq(now.costs, before.costs); eq(was.team.find((t) => t.user_id === sara.id).paid, 10000);
  ok(await boss("POST", "/api/expenses", pay)); eq(ok(await boss("GET", `/api/report/${month}`)).costs, before.costs + 10000);
});
test("a channel for chosen people, and closing it later", async () => {
  const c = ok(await boss("POST", "/api/channels", { name: "Edit", kind: "team", closed: "1", members: [sara.id] })).id, sees = async (p) => ok(await p("GET", "/api/chat")).some((z) => z.id === c); eq(await sees(sara), true); eq(await sees(dina), false);
  ok(await boss("PUT", `/api/channels/${c}`, { name: "Edit", closed: "0", members: [] })); eq(await sees(dina), true); ok(await boss("PUT", `/api/channels/${c}`, { name: "Edit", closed: "1", members: [dina.id] })); eq(await sees(sara), false); eq(await sees(dina), true);
});
test("a pasted list never gives one business the phone of another", () => {
  const r = _test.parseList("Cafe One 0944000041\nCafe Two\nCafe Three 0944000043\nCafe Four https://instagram.com/cafefour"), n = Object.fromEntries(r.map((l) => [l.name, l.phone || l.social])); eq(n["Cafe One"], "0944000041"); eq(n["Cafe Three"], "0944000043"); assert.match(n["Cafe Four"], /cafefour/); eq(n["Cafe Two"], undefined); assert.deepEqual(r.skipped, ["Cafe Two"]);
});
