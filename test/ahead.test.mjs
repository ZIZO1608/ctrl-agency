import test from "node:test"; import assert from "node:assert/strict"; import { DatabaseSync } from "node:sqlite"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { boot } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs"; import { understand } from "../public/say.js"; import { MIGRATIONS, openDb } from "../server/db.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), T = () => local().date, M = () => T().slice(0, 7);

test("Sham Cash has its own balance: payments, expenses, handovers, taking out, counting", async () => {
  const x = await boot(); try {
    const { boss, app } = x, me = ok(await boss("GET", "/api/boot")).user.id, ana = await x.person("ana", "admin"), sara = await x.person("sara", "employee"), c = ok(await boss("POST", "/api/clients", { name: "C", fee: 0 })).id;
    const of = async (id) => ok(await boss("GET", `/api/report/${M()}`)).cash.find((k) => k.user_id === id) || {}, pay = (b) => boss("POST", "/api/payments", { client_id: c, currency: "USD", holder_id: me, date: T(), ...b });
    ok(await pay({ amount: 100 })); ok(await pay({ amount: 200, via: "sham" })); ok(await pay({ amount: 13000, currency: "SYP", rate: 130, via: "sham" })); eq((await pay({ amount: 5, via: "bank" })).s, 400);
    let h = await of(me); eq(h.USD, 10000); eq(h.sham_usd, 20000); eq(h.sham_syp, 1300000); eq(h.SYP, 0); eq(h.usd, 40000);
    ok(await boss("POST", "/api/expenses", { category: "ads", amount: 30, currency: "USD", holder_id: me, date: T(), via: "sham" })); eq((await of(me)).sham_usd, 17000);
    // out of the phone, into the hand: one person, the total stays
    const out = ok(await boss("POST", "/api/transfers", { from_id: me, to_id: me, via: "sham", via_to: "cash", amount: 50, currency: "USD", date: T() })).id; h = await of(me); eq(h.USD, 15000); eq(h.sham_usd, 12000); eq(h.usd, 37000);
    eq((await boss("POST", "/api/transfers", { from_id: me, to_id: me, via: "sham", amount: 5, currency: "USD", date: T() })).s, 400); eq((await sara("POST", "/api/transfers", { from_id: me, to_id: me, via: "sham", via_to: "cash", amount: 5, currency: "USD", date: T() })).s, 403);
    ok(await boss("POST", "/api/transfers", { from_id: me, to_id: ana.id, via: "sham", amount: 20, currency: "USD", date: T() })); eq((await of(ana.id)).sham_usd, 2000); eq((await of(ana.id)).USD, 0); ok(await boss("POST", `/api/transfers/${out}/void`)); eq((await of(me)).USD, 10000);
    // each is counted on its own, and undoing one leaves the other
    const k = ok(await boss("POST", "/api/cash/check", { via: "sham", usd: 148, syp: 13000, was_usd: 150, was_syp: 13000 })); eq(k.usd, -200); eq((await of(me)).sham_usd, 14800); eq((await of(me)).USD, 10000); ok(await boss("POST", "/api/cash/check", { usd: 99, syp: 0, was_usd: 100, was_syp: 0 }));
    ok(await boss("POST", `/api/cash/check/${k.id}/void`)); h = await of(me); eq(h.sham_usd, 15000); eq(h.USD, 9900);
    const p = app.db.one("SELECT token FROM payments WHERE via='sham' LIMIT 1").token; assert((await (await fetch(`${x.base}/d/${p}`)).text()).includes("شام كاش"));
  } finally { await x.close(); }
});

test("old handovers survive the new table", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-up-")), n = MIGRATIONS.length; let d = new DatabaseSync(path.join(dir, "ctrl.db")); for (let i = 0; i < n - 1; i++) d.exec(MIGRATIONS[i]); d.exec(`PRAGMA user_version=${n - 1}`);
  d.exec("INSERT INTO users(id,username,name_ar,name_en,level,pass,created_at) VALUES(1,'a','a','a','admin','x','t'),(2,'b','b','b','admin','x','t'); INSERT INTO transfers(id,date,from_id,to_id,usd,currency,amount,rate,note,created_by,created_at) VALUES(7,'2026-12-01',1,2,500,'USD',500,1,'n',1,'t')"); d.close();
  const db = openDb(dir), r = db.one("SELECT * FROM transfers"); eq(r.id, 7); eq(r.usd, 500); eq(r.via, "cash"); eq(r.via_to, "cash"); eq(db.all("PRAGMA foreign_key_check").length, 0); db.close(); fs.rmSync(dir, { recursive: true, force: true });
});

test("next month's money", async () => {
  const x = await boot(); try {
    const { boss, app } = x, d = app.db, me = ok(await boss("GET", "/api/boot")).user.id, get = async () => ok(await boss("GET", "/api/ahead")), next = addMonths(M(), 1), old = [1, 2, 3].map((n) => addMonths(M(), -n));
    let a = await get(); eq(a.month, next); eq(a.in, 0); eq(a.out, 0); eq(a.end, 0); const sara = await x.person("sara", "employee", ["editor"], { salary: 200, rate_reel: 5 }); eq((await sara("GET", "/api/ahead")).s, 403);
    const c = ok(await boss("POST", "/api/clients", { name: "Stay", fee: 260 })).id; ok(await boss("POST", "/api/clients", { name: "Ends", fee: 100, ends: `${M()}-28`, starts: `${addMonths(M(), -5)}-01` })); ok(await boss("POST", "/api/repeats", { name: "Rent", category: "rent", amount: 13000, currency: "SYP", day: 1 }));
    a = await get(); eq(a.in, 26000); eq(a.clients.find((k) => k.name === "Ends").usd, 0); eq(a.no_rate, true); eq(a.out, 20000);
    ok(await boss("PUT", "/api/settings", { syp_rate: 130 })); a = await get(); eq(a.out, 30000); eq(a.no_rate, false); eq(a.pay, 20000 + 10000);
    // three past months: rent is in the monthly list already, taxis are averaged, a partner's withdrawal is not a cost
    const spend = (category, amount, date) => boss("POST", "/api/expenses", { category, amount, currency: "USD", holder_id: me, date, ...(category === "draw" ? { payee_id: me } : {}) }); for (const m of old) { ok(await spend("rent", 100, `${m}-05`)); ok(await spend("transport", 30, `${m}-09`)); ok(await spend("draw", 70, `${m}-10`)); }
    a = await get(); assert.deepEqual(a.usual, [{ category: "transport", usd: 3000 }]); eq(a.past, 3); eq(a.out, 33000);
    ok(await boss("POST", "/api/charges", { client_id: c, descr: "Extra", usd: 40 })); a = await get(); eq(a.in, 30000);
    // an invoice made early replaces the package price, and is not counted twice
    const i = app.db.insert("invoices", { client_id: c, month: next, total: 28000, due: `${next}-07`, token: "tok", created_at: "t" }); a = await get(); eq(a.in, 28000); eq(a.owed, 0); d.run("DELETE FROM invoices WHERE id=?", i);
    ok(await boss("POST", "/api/invoices", { client_id: c, lines: [{ descr: "Now", qty: 1, price: 50 }], due: T(), issue: 1 })); a = await get(); eq(a.owed, 5000); eq(a.end, a.held + a.owed - a.pay + a.in - a.out);
  } finally { await x.close(); }
});

test("sentences know Sham Cash and the new pound", () => {
  const u = (t, rate = 130) => understand(t, { clients: [[1, "كافيه الشام"], [2, "Rose Clinic"]], team: [[1, "نانسي", "Nancy"], [2, "هاغوب", "Hagop"]], me: 1, today: "2026-12-31", rate }), is = (t, want, r) => { const g = u(t, r); assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, g && g[k]])), want, t); };
  is("قبضت 200 دولار من كافيه الشام عالشام كاش", { kind: "payment", amount: 200, client_id: 1, via: "sham" }); is("دفعت 500 تكسي", { kind: "expense", currency: "SYP", via: "cash" }); is("دفعت 500 تكسي", { currency: "USD" }, 0); is("paid 25 for canva with sham cash", { kind: "expense", currency: "USD", category: "subscriptions", via: "sham" });
  is("سحبت 300 دولار من شام كاش", { kind: "move", way: "out", amount: 300 }); is("deposited 100 dollars in Sham Cash", { kind: "move", way: "in" }); is("سحبت 100 دولار", { kind: "expense", category: "draw" }); is("سلمت هاغوب 50 دولار شام كاش", { kind: "handover", to_id: 2, via: "sham" }); is("Rose Clinic paid us 1,200", { kind: "payment", currency: "USD", amount: 1200 }); is("قبضت 150 دولار من كافيه الشام", { client_id: 1, via: "cash" });
});

test("the writing helper: off without a key, private notes stay with management, the answer is cleaned", async () => {
  let x = await boot({ env: {} }); try { eq((await x.boss("POST", "/api/write/caption", { about: "x" })).j.code, "noai"); } finally { await x.close(); }
  x = await boot({ env: { OPENROUTER_API_KEY: "k" } }); const real = globalThis.fetch; let sent; globalThis.fetch = async (u, o) => { if (!String(u).startsWith("https://openrouter.ai/")) return real(u, o); sent = JSON.parse(o.body); const p = Object.keys(sent.response_format.json_schema.schema.properties)[0]; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(p === "captions" ? { captions: [{ text: "شو رأيك — هلأ؟", tags: ["#حلب", "قهوة حلوة"] }] } : { ideas: [{ title: "A", idea: "B" }, { title: "", idea: "C" }] }) } }] })); };
  try {
    const { boss } = x, sara = await x.person("sara", "employee"), c = ok(await boss("POST", "/api/clients", { name: "Rose", fee: 10, notes: "SECRET-NOTE" })).id;
    assert.deepEqual(ok(await sara("POST", "/api/write/caption", { client_id: c, kind: "post", about: "قهوة" })).texts, ["شو رأيك، هلأ؟\n\n#حلب #قهوة_حلوة"]); assert(!JSON.stringify(sent).includes("SECRET-NOTE")); assert(JSON.stringify(sent).includes("Rose"));
    assert.deepEqual(ok(await boss("POST", "/api/write/ideas", { client_id: c, kind: "reel" })).ideas, [{ title: "A", idea: "B" }]); assert(JSON.stringify(sent).includes("SECRET-NOTE")); eq((await boss("POST", "/api/write/caption", { client_id: c })).s, 400); eq((await x.as()("POST", "/api/write/ideas", {})).s, 401);
  } finally { globalThis.fetch = real; await x.close(); }
});
