import test from "node:test"; import assert from "node:assert/strict";
import { boot } from "./helper.mjs"; import { local, addDays, addMonths, weekday } from "../server/util.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), T = () => local().date;
const at = (d, t) => new Date(`${d}T${t}:00+03:00`);

test("late work, templates, publishing by the social media person", async () => {
  const x = await boot(); try {
    const { boss, app } = x, so = await x.person("rita", "employee", ["social"]), ed = await x.person("omar", "employee", ["editor"]), d = app.db;
    const c = ok(await boss("POST", "/api/clients", { name: "Cafe", posts: 4, reels: 2 })).id;
    const late = ok(await boss("POST", "/api/tasks", { title: "Old", kind: "post", client_id: c, assignee_id: ed.id, due: addDays(T(), -2) })).id; ok(await boss("POST", "/api/tasks", { title: "New", kind: "post", assignee_id: ed.id, due: T() }));
    d.run("INSERT INTO shoots(client_id,title,date,start,end,status,created_at) VALUES(?,?,?,?,?,'planned',?)", c, "S", addDays(T(), -1), "10:00", "11:00", new Date().toISOString());
    const l = ok(await boss("GET", "/api/late")); eq(l.tasks.length, 1); eq(l.tasks[0].id, late); eq(l.shoots.length, 1); eq((await ed("GET", "/api/late")).s, 403);
    eq(app.jobs.late(), 2); eq(ok(await boss("GET", "/api/today")).ask_all, 1);
    // templates
    const seeded = ok(await ed("GET", "/api/boot")).templates; eq(seeded.length, 4); assert(seeded[0].steps.includes("\n"));
    const t = ok(await boss("POST", "/api/templates", { name: "Reel", kind: "reel", steps: "a\n\n b ", days: 2, assignee_id: ed.id })).id; eq((await ed("POST", "/api/templates", { name: "x" })).s, 403); eq((await boss("POST", "/api/templates", { name: "x", kind: "nope" })).s, 400);
    const got = () => d.one("SELECT * FROM templates WHERE id=?", t); eq(got().steps, "a\nb"); ok(await boss("PUT", `/api/templates/${t}`, { name: "Reel 2", kind: "reel", assignee_id: ed.id })); eq(got().assignee_id, ed.id); ok(await boss("PUT", `/api/templates/${t}`, { name: "Reel 2", kind: "reel", assignee_id: "" })); eq(got().assignee_id, null);
    const n = ok(await ed("POST", "/api/tasks", { title: "With steps", kind: "other", due: T(), steps: "one\ntwo" })).id; eq(ok(await ed("GET", `/api/tasks/${n}`)).items.length, 2);
    ok(await boss("DELETE", `/api/templates/${t}`)); eq(got(), undefined);
    // publishing
    const item = (date, task) => { d.run("INSERT INTO plan_items(month,client_id,kind,title,date,task_id,created_at) VALUES(?,?,'post','P',?,?,?)", date.slice(0, 7), c, date, task, "x"); return d.one("SELECT MAX(id) i FROM plan_items").i; };
    const a = item(T(), late), old = item(addDays(T(), -9), null), next = item(addDays(T(), 1), null);
    ok(await ed("POST", `/api/tasks/${late}/stage`, { to: 1 })); const f = ok(await ed("POST", `/api/tasks/${late}/files`, Buffer.from("x"), { "content-type": "image/png", "x-name": "a.png" })).id;
    let p = ok(await so("GET", "/api/today")).publish; eq(p.length, 1); eq(p[0].ready, 0); eq(p[0].files.length, 0); eq(ok(await ed("GET", "/api/today")).publish, undefined); eq((await so("GET", `/api/files/${f}`)).s, 404);
    ok(await boss("POST", `/api/tasks/${late}/stage`, { to: 4 })); p = ok(await so("GET", "/api/today")).publish; eq(p[0].ready, 1); eq(p[0].files[0].id, f); eq((await so("GET", `/api/files/${f}`)).s, 200); eq((await so("GET", `/api/tasks/${late}`)).s, 404); assert(!JSON.stringify(p).includes("fee"));
    eq((await ed("POST", `/api/plan/items/${a}/published`, {})).s, 403); eq((await so("POST", `/api/plan/items/${old}/published`, {})).s, 403); eq((await so("POST", `/api/plan/items/${next}/published`, {})).s, 403);
    ok(await so("POST", `/api/plan/items/${a}/published`, { url: "https://example.com/1" })); eq(ok(await so("GET", "/api/today")).publish.length, 0); eq((await so("GET", `/api/cals/${T().slice(0, 7)}`)).s, 403);
  } finally { await x.close(); }
});

test("counting the cash corrects the balance and never the profit; the statement link", async () => {
  const x = await boot(); try {
    const { boss, app, base } = x, em = await x.person("omar", "employee", ["editor"]), ad = await x.person("nancy", "admin"), d = app.db, me = ok(await boss("GET", "/api/boot")).user.id, m = T().slice(0, 7);
    const c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id, cl = () => d.one("SELECT * FROM clients WHERE id=?", c);
    assert(cl().money_token && cl().money_token !== cl().portal);
    const v = ok(await boss("POST", "/api/invoices", { client_id: c, lines: [{ descr: "Reel", qty: 1, price: 150 }], due: T(), issue: 1 })); ok(await boss("POST", "/api/payments", { client_id: c, invoice_id: v.id, holder_id: me, date: T(), amount: 100, currency: "USD" }));
    const held = async () => ok(await boss("GET", `/api/report/${m}`)).cash.find((k) => k.user_id === me) || { USD: 0, SYP: 0 }, profit = async () => ok(await boss("GET", `/api/report/${m}`)).profit, p0 = await profit();
    eq(ok(await boss("GET", "/api/today")).count, null);   // the first money came in today
    d.run("UPDATE payments SET date=?", addDays(T(), -8)); assert.deepEqual(ok(await boss("GET", "/api/today")).count, { usd: 10000, syp: 0, last: null }); eq(ok(await ad("GET", "/api/today")).count, null); eq(ok(await em("GET", "/api/today")).count, undefined);
    eq((await em("POST", "/api/cash/check", {})).s, 403); eq((await boss("POST", "/api/cash/check", { usd: 90, syp: 0, was_usd: 99, was_syp: 0 })).s, 409);
    const a = ok(await boss("POST", "/api/cash/check", { usd: 90.5, syp: 25000, was_usd: 100, was_syp: 0, note: "taxi" })); eq(a.usd, -950); eq((await held()).USD, 9050); eq((await held()).SYP, 2500000); eq(await profit(), p0); eq(ok(await boss("GET", "/api/today")).count, null);
    const b = ok(await boss("POST", "/api/cash/check", { usd: -5, syp: 25000, was_usd: 90.5, was_syp: 25000 })); eq((await held()).USD, -500); eq((await boss("POST", `/api/cash/check/${a.id}/void`)).s, 400);
    ok(await boss("POST", `/api/cash/check/${b.id}/void`)); eq((await held()).USD, 9050); ok(await boss("POST", `/api/cash/check/${a.id}/void`)); eq((await held()).USD, 10000); eq((await held()).SYP, 0); eq(ok(await boss("GET", `/api/expenses/${m}`)).checks.length, 0);
    const u = `${base}/d/${cl().money_token}`, page = await fetch(u); eq(page.status, 200); const h = await page.text(); assert(h.includes("كشف حساب") && h.includes("$150") && h.includes("$50")); const old = cl().money_token;
    ok(await boss("POST", `/api/clients/${c}/link`)); eq((await fetch(u)).status, 404); assert(cl().money_token !== old); eq((await fetch(`${base}/api/p/${cl().portal}`)).status, 200); assert(!(await (await fetch(`${base}/api/p/${cl().portal}`)).text()).includes(cl().money_token));
  } finally { await x.close(); }
});

test("the plan makes itself on the 25th, Saturday and evening reminders, the WhatsApp limit", async () => {
  const x = await boot(); try {
    const { boss, app, pushed } = x, ph = await x.person("sami", "employee", ["photographer"]), d = app.db, me = ok(await boss("GET", "/api/boot")).user.id, tick = (day, t) => app.jobs.tick(at(day, t));
    const cols = d.all("PRAGMA table_info(notifications)").map((k) => k.name), n = (w) => d.all("SELECT * FROM notifications").filter((r) => cols.some((k) => String(r[k]).includes(w))).length;
    const next = addMonths(T().slice(0, 7), 1), day25 = `${T().slice(0, 7)}-25`, items = (m) => d.one("SELECT COUNT(*) n FROM plan_items WHERE month=?", m).n;
    tick(day25, "09:00"); eq(items(next), 0);   // no client with a package: nothing to plan
    d.run("DELETE FROM sent_reminders"); ok(await boss("POST", "/api/clients", { name: "Cafe", posts: 4, reels: 2 })); tick(day25, "09:01"); eq(items(next), 6); tick(day25, "09:02"); eq(items(next), 6); eq(n("خطة الشهر جاهزة") + n("The month plan is ready"), 1); eq(d.one("SELECT who FROM activity WHERE entity='plan'").who, "CTRL"); eq(d.one("SELECT COUNT(*) n FROM errors").n, 0);
    d.run("DELETE FROM sent_reminders"); d.run("DELETE FROM plan_items"); ok(await boss("PUT", "/api/settings", { auto_plan: 0 })); tick(day25, "09:03"); eq(items(next), 0); eq(n("حان وقت خطة") + n("Time to plan"), 1);
    // Saturday morning
    ok(await boss("POST", "/api/tasks", { title: "Old", kind: "other", assignee_id: me, due: addDays(T(), -1) })); let sat = addDays(T(), 1); while (weekday(sat) !== 6) sat = addDays(sat, 1); tick(sat, "09:00"); tick(sat, "09:10"); eq(n("#/late"), 1); tick(addDays(sat, 1), "09:00"); eq(n("#/late"), 1);
    // the evening before a shoot
    const cl = d.one("SELECT id FROM clients").id, tom = addDays(T(), 1); ok(await boss("POST", "/api/shoots", { client_id: cl, title: "S", date: tom, start: "11:00", end: "12:00", leave_at: "10:15", place: "Aziziyeh", crew: [ph.id], reels: 0 }));
    tick(T(), "19:30"); eq(n("Aziziyeh"), 0); tick(T(), "20:05"); tick(T(), "20:06"); eq(n("Aziziyeh"), 1); d.run("DELETE FROM sent_reminders"); ok(await boss("PUT", "/api/settings", { evening: "" })); tick(T(), "20:07"); eq(n("Aziziyeh"), 1);
    // cold WhatsApp messages
    const add = (i) => { d.run("INSERT INTO leads(place,name,phone,created_at) VALUES(?,?,?,?)", `p${i}`, `L${i}`, "0999", "x"); return d.one("SELECT MAX(id) i FROM leads").i; }, go = (i, via = "whatsapp") => boss("PUT", `/api/leads/${i}`, { status: "contacted", via }); const first = add(0); ok(await go(first)); for (let i = 1; i < 15; i++) ok(await go(add(i)));
    const more = add(99); eq((await go(more)).s, 429); eq(d.one("SELECT status FROM leads WHERE id=?", more).status, "new"); ok(await go(first)); ok(await go(more, "instagram")); const g = ok(await boss("GET", "/api/leads")); eq(g.wa, 15); eq(g.wa_max, 15); d.run("UPDATE leads SET contacted_at=? WHERE id=?", new Date(Date.now() - 864e5).toISOString(), first); ok(await go(add(100)));
  } finally { await x.close(); }
});
