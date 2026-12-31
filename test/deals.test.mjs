import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helper.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), D = (n = 0) => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10), INK = [[10, 100, 60, 40, 120, 150, 200, 60], [210, 90, 260, 95, 300, 60]];
const send = (x, b, lang = "") => fetch(`${x.base}/start${lang}`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(b) });

test("a request from the public form reaches the clients page, and becomes a client", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee"), anon = x.as();
    eq((await fetch(`${x.base}/start`)).status, 200); const b = { name: "كافيه تجربة", kind: "food", want: "reels", contact: "سامي", phone: "0900000001", voice: "nope", how: "month", budget: "<b>100</b>", from: "x" };
    let r = await send(x, b); eq(r.status, 303); eq(r.headers.get("location"), "/start?ok"); eq((await send(x, { ...b, phone: "1" })).status, 400); eq((await send(x, { ...b, name: "" })).status, 400);
    await send(x, { ...b, kind: "shop" }); eq(ok(await boss("GET", "/api/asks")).length, 1); await send(x, { ...b, name: "robot", phone: "0900000002", website: "spam" }); let l = ok(await boss("GET", "/api/asks")); eq(l.length, 1);
    eq(l[0].answers.find((a) => a.k === "kind").a[1], "Shop or store"); assert(!l[0].answers.some((a) => a.k === "voice")); eq((await sara("GET", "/api/asks")).s, 403); eq((await anon("GET", "/api/asks")).s, 401);
    eq(app.db.one("SELECT COUNT(*) n FROM notifications WHERE title LIKE '%كافيه تجربة%'").n, 1);
    const day = D(2); ok(await boss("POST", `/api/asks/${l[0].id}/meet`, { date: day, time: "11:00" })); assert(app.db.one("SELECT 1 FROM tasks WHERE due=? AND title LIKE '%11:00%'", day));
    const c = ok(await boss("POST", `/api/asks/${l[0].id}/client`, { steps: 1 })).id; eq(ok(await boss("POST", `/api/asks/${l[0].id}/client`, {})).id, c); const k = ok(await boss("GET", `/api/clients/${c}`)); eq(k.phone, "0900000001"); eq(k.asked.name, b.name); assert(k.tasks.length === 1); eq((await boss("DELETE", `/api/asks/${l[0].id}`)).s, 400);
    ok(await boss("PUT", "/api/settings", { start_open: 0 })); eq((await fetch(`${x.base}/start`)).status, 404); eq((await send(x, { ...b, name: "late" })).status, 404);
  } finally { await x.close(); }
});

test("a contract signed on the phone starts the work by itself, once, and its text stays", async () => {
  const x = await boot(); try {
    const { boss, app } = x, anon = x.as(), sara = await x.person("sara", "employee"); await send(x, { name: "Shop A", contact: "Lina", phone: "0900000003" }, "?lang=en"); const ask = ok(await boss("GET", "/api/asks"))[0]; eq(ask.lang, "en");
    const p = ok(await boss("POST", "/api/proposals", { to_name: "Shop A", phone: "0900000003", lang: "en", ask_id: ask.id, monthly: 1, valid_until: D(10), lines: [{ descr: "Reel", qty: 2, price: 30, kind: "reel" }, { descr: "Logo", qty: 1, price: 50, kind: "design", once: 1 }] })).id;
    eq(ok(await boss("GET", `/api/asks/${ask.id}`)).status, "offer"); eq((await boss("GET", `/api/contracts/new?proposal=${p}`)).s, 400); ok(await boss("POST", `/api/proposals/${p}/send`));
    const d = ok(await boss("GET", `/api/contracts/new?proposal=${p}`)).draft; assert(d.work.includes("2 × Reel") && d.price.startsWith("$60 every month") && d.price.includes("$50 once") && !d.terms.includes("{") && d.ends > D(360));
    const i = ok(await boss("POST", "/api/contracts", d)).id; eq((await boss("POST", "/api/contracts", d)).s, 400); eq(ok(await boss("GET", `/api/contracts/new?proposal=${p}`)).id, i); const tk = app.db.one("SELECT token FROM contracts WHERE id=?", i).token;
    eq((await anon("GET", `/d/${tk}`)).s, 404); eq((await boss("POST", `/api/contracts/${i}/send`, {})).j.code, "sign"); eq((await boss("POST", `/api/contracts/${i}/send`, { sign: [["<script>", 1]] })).s, 400); ok(await boss("POST", `/api/contracts/${i}/send`, { sign: INK })); eq((await boss("PUT", `/api/contracts/${i}`, d)).s, 400);
    ok(await boss("POST", `/api/d/${tk}/seen`)); eq(ok(await boss("GET", `/api/contracts/${i}`)).seen_at, null); ok(await anon("POST", `/api/d/${tk}/seen`)); assert(ok(await boss("GET", `/api/contracts/${i}`)).seen_at);
    const h = await fetch(`${x.base}/d/${tk}`).then((r) => r.text()); assert(h.includes('id="sg"') && h.includes("polyline"));
    eq((await anon("POST", `/api/d/${tk}/sign`, { name: "Lina", sign: INK })).s, 400); eq((await anon("POST", `/api/d/${tk}/sign`, { name: "Lina", agree: 1, sign: [[1, 1, 2, 2]] })).s, 400);
    ok(await anon("POST", `/api/d/${tk}/sign`, { name: "Lina", role: "Owner", agree: 1, sign: INK })); const k = ok(await boss("GET", `/api/contracts/${i}`)); eq(k.status, "signed"); eq(k.code.length, 16); assert(k.client_id);
    ok(await anon("POST", `/api/d/${tk}/sign`, { name: "Other", agree: 1, sign: INK })); eq(ok(await boss("GET", `/api/contracts/${i}`)).sign_name, "Lina");
    const c = ok(await boss("GET", `/api/clients/${k.client_id}`)); eq(c.ends, d.ends); eq(c.invoices.length, 1); eq(c.invoices[0].status, "draft"); eq(c.invoices[0].total, 11000); eq(ok(await boss("GET", `/api/proposals/${p}`)).status, "accepted"); eq(ok(await boss("GET", `/api/asks/${ask.id}`)).client_id, k.client_id); eq(app.db.all("SELECT * FROM clients").length, 1);
    assert((await fetch(`${x.base}/d/${tk}`).then((r) => r.text())).includes("Signed, thank you")); eq((await sara("GET", "/api/contracts")).s, 403);
    // an existing client, cancelled before signing
    const d2 = ok(await boss("GET", `/api/contracts/new?client=${k.client_id}`)).draft, j = ok(await boss("POST", "/api/contracts", d2)).id; ok(await boss("POST", `/api/contracts/${j}/send`, {})); ok(await boss("POST", `/api/contracts/${j}/void`)); eq((await anon("POST", `/api/d/${app.db.one("SELECT token FROM contracts WHERE id=?", j).token}/sign`, { name: "L", agree: 1, sign: INK })).s, 400);
  } finally { await x.close(); }
});

test("an offer without an answer comes back after three days, three times at most", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee"), F = async () => ok(await boss("GET", "/api/follow")), back = (n) => new Date(Date.now() - n * 864e5).toISOString();
    const p = ok(await boss("POST", "/api/proposals", { to_name: "Shop B", valid_until: D(20), lines: [{ descr: "Reel", qty: 1, price: 30, kind: "reel" }] })).id; ok(await boss("POST", `/api/proposals/${p}/send`)); eq((await F()).length, 0);
    app.db.run("UPDATE proposals SET sent_at=? WHERE id=?", back(3), p); let l = await F(); eq(l.length, 1); eq(l[0].seen, false); eq(ok(await boss("GET", "/api/today")).follow.length, 1); eq(ok(await sara("GET", "/api/today")).follow, undefined); eq((await sara("POST", `/api/follow/offer/${p}`, { do: "sent" })).s, 403);
    ok(await boss("POST", `/api/follow/offer/${p}`, { do: "later" })); eq((await F()).length, 0); app.db.run("UPDATE proposals SET later=? WHERE id=?", D(), p); eq((await F()).length, 1);
    for (let n = 1; n <= 3; n++) { ok(await boss("POST", `/api/follow/offer/${p}`, { do: "sent" })); eq((await F()).length, 0); app.db.run("UPDATE proposals SET nudged_at=? WHERE id=?", back(3), p); eq((await F())[0].n, n); } eq((await F())[0].end, true);
    ok(await boss("POST", `/api/proposals/${p}/reject`)); eq((await F()).length, 0); ok(await boss("PUT", "/api/settings", { follow_days: 0 }));
  } finally { await x.close(); }
});
