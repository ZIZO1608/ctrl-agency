/* Who can open what: every route against every switch, no prices where there is no switch for them, and the limits on handing access out. */
import test, { after, before } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { boot, PRICES } from "./helper.mjs"; import { KEYS } from "../server/access.mjs"; 
const eq = assert.equal, ok = (r) => { assert.ok(r.s < 300, `${r.s} ${r.t}`); return r.j; };
let x, boss, app, nancy, coord, acct, plain, cid; const only = (...k) => Object.fromEntries(k.map((y) => [y, 1])), day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
const set = async (p, b) => ok(await boss("PUT", `/api/users/${p.id}`, b)), can = async (p) => ok(await p("GET", "/api/boot")).user.can;
// odd amounts, so that one of them anywhere in an answer is easy to see
const MARK = /7771|77\.71|5553|55\.53|8889|88\.89/;
before(async () => {
  x = await boot(); ({ boss, app } = x); ok(await boss("POST", "/api/prices/load", { ...PRICES, packages: [{ ...PRICES.packages[0], price: 77.71 }], settings: { hour_rate: 55.53, shoot_cost: 88.89 } })); const role = (n) => app.db.one("SELECT id FROM roles WHERE name_en=?", n).id;
  nancy = await x.person("nancy", "admin"); coord = await x.person("coord", "employee", ["social"], { role_id: role("Coordinator") }); acct = await x.person("acct", "employee", [], { role_id: role("Accountant") }); plain = await x.person("plain", "employee", ["photographer"]); await set(plain, { rate_shoot: 55.53 });
  const pack = app.db.one("SELECT id FROM packages").id; cid = ok(await boss("POST", "/api/clients", { name: "Cafe", package_id: pack, fee: 77.71, posts: 4, reels: 2, phone: "0944000000" })).id;
  const inv = ok(await boss("POST", "/api/invoices", { client_id: cid, lines: [{ descr: "Extra", qty: 1, price: 88.89 }], due: day, issue: true })); ok(await boss("POST", "/api/payments", { client_id: cid, invoice_id: inv.id, amount: 55.53, currency: "USD", date: day, holder_id: 1 }));
  ok(await boss("POST", "/api/tasks", { title: "Post one", kind: "post", client_id: cid, assignee_id: coord.id, due: day })); ok(await boss("POST", "/api/shoots", { title: "Menu", client_id: cid, date: day, start: "10:00", end: "11:00", crew: [plain.id] }));
});
after(() => x.close());

const ROUTES = fs.readdirSync(new URL("../server/", import.meta.url)).filter((f) => f.endsWith(".mjs")).flatMap((f) => [...fs.readFileSync(new URL(`../server/${f}`, import.meta.url), "utf8").matchAll(/\bon\("([A-Z]+)", "(\/api\/[^"]+)", "([^"]+)"/g)].map((m) => ({ m: m[1], p: m[2], level: m[3] })));
const url = (p) => p.replace(/:(\w+)/g, (_, k) => ({ month, date: day, key: "u999999", list: "packages", kind: "invoice", token: "x".repeat(32) })[k] || "999999");
test("every route with a switch refuses everyone who doesn't have it, and lets in whoever does", async () => {
  const locked = ROUTES.filter((r) => !["open", "staff", "dev", "client"].includes(r.level) && r.level.split("|").every((k) => KEYS.includes(k))); assert.ok(locked.length > 90, String(locked.length)); assert.ok(ROUTES.every((r) => ["open", "staff", "dev"].includes(r.level) || r.level.split("|").every((k) => KEYS.includes(k))), "an unknown level");
  const p = await x.person("probe", "employee"), by = {}, give = async (l) => { if (!(l.includes("prices") && l.includes("money"))) l = l.filter((k) => k !== "profit"); await set(p, { role_id: null, extra: only(...l) }); if ((await p("GET", "/api/boot")).s === 401) ok(await p("POST", "/api/login", { username: "probe", password: "new-pass-99" })); };   // losing the accounts switch signs a person out
  for (const r of locked) (by[r.level] ||= []).push(r);
  for (const [level, l] of Object.entries(by)) {
    const need = level.split("|"); await give(KEYS.filter((k) => !need.includes(k))); for (const r of l) eq((await p(r.m, url(r.p), r.m === "GET" ? undefined : {})).s, 403, `${r.m} ${r.p} without ${level}`);
    for (const k of need) { await give(k === "profit" ? ["profit", "prices", "money"] : [k]); for (const r of l.filter((r) => r.m === "GET" && r.p !== "/api/expenses/:id")) { const s = (await p("GET", url(r.p))).s; assert.ok(s < 500 && s !== 401 && (s !== 403 || /doc|photographers/.test(r.p)), `GET ${r.p} with ${k}: ${s}`); } }
  }
  for (const r of ROUTES.filter((y) => y.level === "dev")) for (const who of [plain, nancy]) eq((await who(r.m, url(r.p), r.m === "GET" ? undefined : {})).s, 403, `${r.m} ${r.p}`);
});
test("no price reaches someone without a switch for it", async () => {
  const paths = [...new Set(ROUTES.filter((r) => r.m === "GET" && !["open", "dev"].includes(r.level)).map((r) => r.p))].flatMap((p) => { const l = /clients|client/.test(p) ? [cid] : [1, 2, 3, 4]; return p.includes(":id") ? l.map((i) => url(p.replace(":id", i))) : [url(p)]; }).filter((p) => !/events|pdf/.test(p));
  const see = async (who) => { const hit = []; for (const p of paths) { const r = await who("GET", p); if (r.s < 300 && MARK.test(r.t)) hit.push(p); } return hit; };
  assert.deepEqual(await see(coord), []); const own = await see(plain); assert.ok(own.every((p) => /sessions|shoots|photographers|sheet|people|boot|calendar|today|state|round/.test(p)), own.join(" "));   // a photographer sees only their own pay
  assert.ok((await see(acct)).length > 3); assert.ok((await see(boss)).length > 8);
  const c = ok(await coord("GET", `/api/clients/${cid}`)); eq(c.fee, null); eq(c.balance, null); eq(c.invoices.length, 0); assert.ok(!("money_token" in c) || !c.money_token);
  const q = await x.person("onlyprices", "employee", [], { extra: only("prices") }); const b = ok(await q("GET", "/api/boot")); eq(b.packages[0].price, 7771); eq((await q("GET", "/api/invoices")).s, 403);
  // saving a client without seeing the fee must not wipe it
  ok(await coord("PUT", `/api/clients/${cid}`, { name: "Cafe", package_id: app.db.one("SELECT package_id p FROM clients WHERE id=?", cid).p, posts: 5, fee: 1 })); const n = app.db.one("SELECT fee,posts FROM clients WHERE id=?", cid); eq(n.fee, 7771); eq(n.posts, 5);
});
test("the ready-made roles open the same as before", async () => { assert.deepEqual(await can(plain), []); assert.deepEqual([...(await can(nancy))].sort(), KEYS.filter((k) => k !== "leads").sort()); assert.deepEqual([...(await can(boss))].sort(), [...KEYS, "dev"].sort()); assert.deepEqual([...(await can(coord))].sort(), ["clients", "plan", "shoots", "tasks", "team"]); });
test("a switch works at once and stays with the person when the role changes", async () => {
  const p = await x.person("omar", "employee", [], { role_id: app.db.one("SELECT id FROM roles WHERE name_en='Coordinator'").id, extra: { prices: 1, plan: 0 } }); let c = await can(p); assert.ok(c.includes("prices") && !c.includes("plan")); eq((await p("GET", "/api/proposals")).s, 200);
  const r = ok(await boss("POST", "/api/roles", { name_ar: "منتج", name_en: "Producer", can: ["shoots", "nonsense"] })); assert.deepEqual(app.db.one("SELECT can FROM roles WHERE id=?", r.id).can, '["shoots"]');
  await set(p, { role_id: r.id }); assert.deepEqual(await can(p), ["shoots"]); eq((await p("GET", "/api/proposals")).s, 403);
  ok(await boss("PUT", `/api/roles/${r.id}`, { name_ar: "منتج", name_en: "Producer", can: ["shoots", "clients"] })); assert.deepEqual((await can(p)).sort(), ["clients", "shoots"]);
  eq((await boss("POST", "/api/roles", { name_ar: "x", name_en: "producer", can: [] })).s, 400); eq((await boss("DELETE", `/api/roles/${r.id}`)).s, 400, "people still have it"); await set(p, { role_id: null }); ok(await boss("DELETE", `/api/roles/${r.id}`)); eq((await boss("PUT", `/api/users/${p.id}`, { role_id: r.id })).s >= 400, true);
});
test("nobody gives more than they have, or touches someone who has more", async () => {
  const h = await x.person("helperu", "employee", [], { extra: only("users", "tasks") }), t = await x.person("target", "employee");
  ok(await h("PUT", `/api/users/${t.id}`, { extra: only("tasks") })); eq((await h("PUT", `/api/users/${t.id}`, { extra: only("money") })).s, 403); eq((await h("PUT", `/api/users/${t.id}`, { level: "admin" })).s, 403); eq((await h("PUT", `/api/users/${t.id}`, { level: "manager" })).s, 403);
  eq((await h("POST", "/api/users", { invite: 1, username: "sneak", name_ar: "x", name_en: "x", level: "admin" })).s, 403); eq((await h("POST", "/api/roles", { name_ar: "ب", name_en: "Big", can: ["money"] })).s, 403);
  const big = app.db.one("SELECT id FROM roles WHERE name_en='Accountant'").id; eq((await h("PUT", `/api/roles/${big}`, { name_ar: "ب", name_en: "Big", can: [] })).s, 403); eq((await h("DELETE", `/api/roles/${big}`)).s, 403); eq((await h("PUT", `/api/users/${t.id}`, { role_id: big })).s, 403);
  for (const [m, u, b] of [["PUT", "", { name_en: "z" }], ["DELETE", ""], ["POST", "/password", { password: "olive-river-42" }], ["POST", "/link"], ["POST", "/out"], ["POST", "/two-off"]]) for (const v of [nancy.id, acct.id, 1]) eq((await h(m, `/api/users/${v}${u}`, b)).s, 403, `${m} ${u} ${v}`);
  assert.deepEqual(ok(await h("GET", `/api/users/${nancy.id}`)).devices, []); assert.ok(!/salary|rate_/.test((await h("GET", "/api/users")).t));
  eq((await nancy("PUT", "/api/users/1", { active: 0 })).s, 403); eq((await nancy("PUT", `/api/users/${t.id}`, { extra: only("leads") })).s, 403);
});
test("nobody locks themselves out or lifts themselves up", async () => {
  for (const b of [{ level: "employee" }, { active: 0 }, { extra: { money: 0 } }]) eq((await nancy("PUT", `/api/users/${nancy.id}`, b)).s, 400, JSON.stringify(b)); eq((await nancy("PUT", `/api/users/${nancy.id}`, { level: "manager" })).s, 403); eq((await boss("PUT", "/api/users/1", { active: 0 })).s, 400); eq((await boss("DELETE", "/api/users/1")).s, 400);
  const r = ok(await boss("POST", "/api/roles", { name_ar: "ح", name_en: "Accounts", can: ["users", "tasks"] })), s = await x.person("selfish", "employee", [], { role_id: r.id }); eq((await s("PUT", `/api/roles/${r.id}`, { name_ar: "ح", name_en: "Accounts", can: ["users"] })).s, 400);
});
test("a password typed for someone opens the door once, and they choose their own", async () => {
  const p = await x.person("lina", "employee"); eq((await nancy("POST", `/api/users/${p.id}/password`, { password: "short" })).s, 400); ok(await nancy("POST", `/api/users/${p.id}/password`, { password: "olive-river-4821" })); eq((await p("GET", "/api/today")).s, 401);
  const c = x.as(); eq((await c("POST", "/api/login", { username: "lina", password: "new-pass-99" })).s, 401); ok(await c("POST", "/api/login", { username: "lina", password: "olive-river-4821" })); eq((await c("GET", "/api/today")).s, 403); ok(await c("PUT", "/api/me", { current: "olive-river-4821", password: "my-own-word-1" })); ok(await c("GET", "/api/today"));
  assert.ok(!app.db.all("SELECT * FROM activity").some((a) => JSON.stringify(a).includes("olive-river"))); assert.ok(!app.db.all("SELECT * FROM requests").some((q) => String(q.answer).includes("olive-river")));
});
test("removing someone keeps their work, and they can come back; an unused invitation disappears", async () => {
  const p = await x.person("rami", "employee"); ok(await boss("POST", "/api/tasks", { title: "His", kind: "post", client_id: cid, assignee_id: p.id, due: day })); eq(ok(await nancy("DELETE", `/api/users/${p.id}`)).gone, false); eq((await p("GET", "/api/today")).s, 401); eq((await x.as()("POST", "/api/login", { username: "rami", password: "new-pass-99" })).s, 401); eq(app.db.one("SELECT COUNT(*) n FROM tasks WHERE assignee_id=?", p.id).n, 1);
  await set(p, { active: 1 }); ok(await x.as()("POST", "/api/login", { username: "rami", password: "new-pass-99" })); const u = ok(await nancy("POST", "/api/users", { invite: 1, username: "ghost", name_ar: "غ", name_en: "Ghost", level: "employee" })); eq(ok(await nancy("DELETE", `/api/users/${u.id}`)).gone, true); eq(app.db.one("SELECT 1 FROM users WHERE id=?", u.id), undefined);
});
test("what the screens ask for on the way: the client's link on a task, the cash with the expenses", async () => {
  const t = app.db.one("SELECT id FROM tasks WHERE title='Post one'").id; assert.ok(ok(await coord("GET", `/api/tasks/${t}`)).portal); const own = await x.person("maker", "employee"); await boss("PUT", `/api/tasks/${t}`, { title: "Post one", kind: "post", client_id: cid, assignee_id: own.id, due: day }); assert.ok(!ok(await own("GET", `/api/tasks/${t}`)).portal);
  assert.ok(Array.isArray(ok(await acct("GET", `/api/expenses/${month}`)).cash)); eq((await acct("GET", `/api/report/${month}`)).s, 403);
});
test("a link or a temporary password stops with whoever made it, and once the account can open more than they can", async () => {
  const use = async (t) => (await x.as()("POST", "/api/link/use", { token: t, password: "taken-over-1" })).s, into = async (n, w) => (await x.as()("POST", "/api/login", { username: n, password: w })).s; let i = 0;
  const pair = async (h = { extra: only("users") }) => { i++; return [await x.person(`maker${i}`, "employee", [], h), await x.person(`goal${i}`, "employee")]; }, link = async (h, t) => ok(await h("POST", `/api/users/${t.id}/link`)).token, big = app.db.one("SELECT id FROM roles WHERE name_en='Accountant'").id;
  let [h, t] = await pair(), k = await link(h, t); await set(t, { role_id: big }); eq(await use(k), 410); eq(ok(await boss("GET", `/api/users/${t.id}`)).link, null);
  [h, t] = await pair(); k = await link(h, t); await set(t, { extra: only("tasks") }); eq(await use(k), 410); [h, t] = await pair(); k = await link(h, t); eq(await use(k), 200);
  const r = ok(await boss("POST", "/api/roles", { name_ar: "ر", name_en: "Doors", can: ["users"] })); [h, t] = await pair({ role_id: r.id }); k = await link(h, t); ok(await boss("PUT", `/api/roles/${r.id}`, { name_ar: "ر", name_en: "Doors", can: [] })); eq(await use(k), 410); eq((await h("GET", "/api/today")).s, 401);
  [h, t] = await pair(); ok(await h("POST", `/api/users/${t.id}/password`, { password: "olive-river-1" })); await set(t, { level: "manager" }); eq(await into(`goal${i}`, "olive-river-1"), 401);
  [h, t] = await pair(); ok(await h("POST", `/api/users/${t.id}/password`, { password: "olive-river-1" })); const c = x.as(); ok(await c("POST", "/api/login", { username: `goal${i}`, password: "olive-river-1" })); ok(await boss("DELETE", `/api/users/${h.id}`)); eq((await c("PUT", "/api/me", { current: "olive-river-1", password: "my-own-word-1" })).s, 401);
  [h, t] = await pair(); ok(await boss("POST", `/api/users/${t.id}/password`, { password: "olive-river-1" })); await set(t, { level: "admin" }); eq(await into(`goal${i}`, "olive-river-1"), 200);
});
test("a role held by someone with more access, and an older page, can't change what was given since", async () => {
  const h = await x.person("small", "employee", [], { extra: only("users", "tasks") }), r = ok(await boss("POST", "/api/roles", { name_ar: "م", name_en: "Tasks only", can: ["tasks"] })), t = await x.person("holder", "employee", [], { role_id: r.id, extra: only("money") }), body = { name_ar: "م", name_en: "Tasks only", can: [] };
  eq((await h("PUT", `/api/roles/${r.id}`, body)).s, 403); eq(ok(await h("GET", "/api/roles")).find((y) => y.id === r.id).lock, true); eq(ok(await boss("GET", "/api/roles")).find((y) => y.id === r.id).lock, false);
  const seen = ok(await nancy("GET", `/api/users/${t.id}`)).mark, was = ok(await nancy("GET", "/api/roles")).find((y) => y.id === r.id).mark; await set(t, { extra: {} }); eq((await nancy("PUT", `/api/users/${t.id}`, { extra: only("money"), mark: seen })).s, 409); assert.deepEqual(await can(t), ["tasks"]);
  ok(await boss("PUT", `/api/roles/${r.id}`, body)); eq((await nancy("PUT", `/api/roles/${r.id}`, { ...body, can: ["tasks"], mark: was })).s, 409); ok(await nancy("PUT", `/api/users/${t.id}`, { extra: only("plan"), mark: ok(await nancy("GET", `/api/users/${t.id}`)).mark }));
});
test("the profit opens only together with prices and money", async () => {
  const p = await x.person("gain", "employee"); eq((await boss("PUT", `/api/users/${p.id}`, { extra: only("profit") })).s, 400); eq((await boss("POST", "/api/roles", { name_ar: "أ", name_en: "Gain", can: ["profit", "money"] })).s, 400); await set(p, { extra: only("profit", "prices", "money") }); eq((await p("GET", "/api/ahead")).s, 200);
  app.db.run("UPDATE users SET extra='{\"profit\":1}' WHERE id=?", p.id); for (const u of ["/api/ahead", `/api/report/${month}`, `/api/reports/agency/${month}`]) eq((await p("GET", u)).s, 403, u);
});
test("pay is set by someone else, who may manage the person", async () => {
  const m = await x.person("cashier", "employee", [], { extra: only("money", "users") }); for (const w of [nancy, m]) eq((await m("PUT", `/api/photographers/u${w.id}`, { rate: 99 })).s >= 400, true); eq((await m("PUT", `/api/users/${m.id}`, { salary: 900 })).s, 400); eq(app.db.one("SELECT rate_shoot r FROM users WHERE id=?", m.id).r, 0);
  ok(await m("PUT", `/api/photographers/u${plain.id}`, { rate: 55.53 })); eq(ok(await m("GET", `/api/photographers/u${plain.id}`)).person.fix, true); eq(ok(await m("GET", `/api/photographers/u${m.id}`)).person.fix, false);
});
test("private things stay private: phones, sign-ins, old messages about money", async () => {
  app.db.run("UPDATE users SET phone='+963944123123' WHERE id=?", plain.id); const b = await x.person("booker", "employee", [], { extra: only("shoots", "money", "users") }), has = async (w) => (await w("GET", "/api/boot")).t.includes("944123123");
  const ph = async (w) => ok(await w("GET", "/api/boot")).photographers.find((p) => p.user_id === plain.id).phone; const s1 = await x.person("shooter1", "employee", [], { extra: only("shoots") }); eq(await ph(s1), ""); assert.ok(await ph(coord)); assert.ok(!(await has(s1)));
  const log = ok(await b("GET", "/api/security")); assert.ok(log.logins.every((l) => l.user_id !== 1 && l.user_id !== nancy.id)); assert.ok(log.logins.length); assert.ok(ok(await nancy("GET", "/api/security")).logins.some((l) => l.user_id !== nancy.id));
  for (const u of ["#/money/invoices", "#/sessions/pay", "#/tasks"]) app.db.insert("notifications", { user_id: b.id, title: u, body: "$77.71", url: u, created_at: new Date().toISOString() }); await set(b, { extra: only("shoots", "users") }); assert.deepEqual(ok(await b("GET", "/api/notifications")).map((n) => n.title).filter((n) => n[0] === "#"), ["#/tasks"]);
});
test("a profit switch that lost its ground is gone for good, and never blocks other changes", async () => {
  const body = (l) => ({ name_ar: "مالي", name_en: "Fin", can: l }), r = ok(await boss("POST", "/api/roles", body(["prices", "money"]))), p = await x.person("fin1", "employee", [], { role_id: r.id, extra: only("profit") }), m = await x.person("fin2", "employee", [], { extra: only("prices", "money", "users") }); assert.ok((await can(p)).includes("profit"));
  eq((await m("PUT", `/api/roles/${r.id}`, body([]))).s, 403); ok(await boss("PUT", `/api/roles/${r.id}`, body(["prices"]))); ok(await boss("PUT", `/api/users/${p.id}`, { name_en: "Renamed" })); ok(await boss("DELETE", `/api/users/${p.id}`)); ok(await boss("PUT", `/api/users/${p.id}`, { active: 1 })); ok(await m("PUT", `/api/roles/${r.id}`, body(["prices", "money"]))); eq(app.db.one("SELECT extra FROM users WHERE id=?", p.id).extra, "{}");
});
test("nobody sets their own price on a session", async () => {
  const p = await x.person("snap", "employee", ["photographer"], { extra: only("money", "shoots") }), s = ok(await boss("POST", "/api/shoots", { title: "Own", client_id: cid, date: day, start: "18:00", end: "19:00", crew: [p.id] })).id;
  eq((await p("PUT", `/api/shoots/${s}/fees`, { fees: { [`u${p.id}`]: 500 } })).s, 400); ok(await p("PUT", `/api/shoots/${s}/fees`, { fees: { [`u${p.id}`]: "" } })); ok(await boss("PUT", `/api/shoots/${s}/fees`, { fees: { [`u${p.id}`]: 20 } })); ok(await p("PUT", `/api/shoots/${s}/fees`, { fees: { [`u${p.id}`]: 20 } }));
});
