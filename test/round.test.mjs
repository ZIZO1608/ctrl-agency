import test from "node:test"; import assert from "node:assert/strict";
import { boot, PRICES } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs"; import { understand } from "../public/say.js";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), T = () => local().date, M = () => T().slice(0, 7);

test("one sentence about money", () => {
  const o = { clients: [[1, "كافيه لمّة"], [2, "Rose Clinic"], [3, "مطعم الشرق"], [4, "مطعم البيت"]], team: [[1, "نانسي", "Nancy"], [2, "هاغوب", "Hagop"], [3, "سارة", "Sara"]], me: 1, today: "2026-12-31" }, u = (t) => understand(t, o);
  const is = (t, want) => { const g = u(t); assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, g && g[k]])), want, t); };
  is("دفعت 50 ألف تكسي لكافيه لمة", { kind: "expense", amount: 50000, currency: "SYP", category: "transport", client_id: 1, date: "2026-12-31" });
  is("قبضت 200 دولار من لمّة", { kind: "payment", amount: 200, currency: "USD", client_id: 1 });
  is("مطعم الشرق دفع 150$ امبارح", { kind: "payment", amount: 150, currency: "USD", client_id: 3, date: "2026-12-30" });
  is("صرفت خمسمية ألف ليرة طباعة بروشورات", { kind: "expense", amount: 500000, currency: "SYP", category: "print", client_id: "" });
  is("اشتريت عدسة بمية وخمسين دولار", { kind: "expense", amount: 150, currency: "USD", category: "equipment" });
  is("١٫٥ مليون إيجار المكتب", { kind: "expense", amount: 1500000, currency: "SYP", category: "rent" });
  is("راتب سارة 100 دولار", { kind: "expense", category: "salary", payee_id: 3, amount: 100 });
  is("سلمت هاغوب 300 دولار", { kind: "handover", to_id: 2, amount: 300 });
  is("سحبت 40 دولار", { kind: "expense", category: "draw", payee_id: 1, amount: 40 });
  is("paid 25 for canva", { kind: "expense", amount: 25, currency: "USD", category: "subscriptions" });
  is("Rose Clinic paid us 1,200 dollars", { kind: "payment", client_id: 2, amount: 1200, currency: "USD" });
  is("received 90 dollars from rose clinic for 3 reels", { kind: "payment", client_id: 2, amount: 90 });
  is("paid 20k taxi for Rose Clinic yesterday", { kind: "expense", amount: 20000, currency: "SYP", category: "transport", client_id: 2, date: "2026-12-30" });
  is("paid 30 dollars ads for rose clinic", { kind: "expense", category: "ads", client_id: 2 });
  is("gave Hagop 50 dollars", { kind: "handover", to_id: 2, amount: 50 });
  is("مليون ونص اعلانات", { kind: "expense", amount: 1500000, category: "ads" });
  is("دفعت الفين ليرة", { amount: 2000, currency: "SYP", category: "other" });
  // two restaurants: "restaurant" alone is nobody
  is("قبضت 100 دولار من المطعم", { kind: "payment", client_id: "" }); eq(u(""), null); eq(u("مرحبا كيفك"), null); eq(u("hello there"), null);
});

test("on hold, coming to a shoot, money received", async () => {
  const x = await boot(); try {
    const { boss, app } = x, d = app.db, ed = await x.person("omar", "employee", ["editor"]), ph = await x.person("hagop", "employee", ["photographer"], { rate_shoot: 20, salary: 0 }), me = ok(await boss("GET", "/api/boot")).user.id;
    const c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id, t = ok(await boss("POST", "/api/tasks", { title: "Logo", kind: "post", client_id: c, assignee_id: ed.id, due: addDays(T(), -2) })).id;
    const late = async () => ok(await boss("GET", "/api/late")).tasks.length; eq(await late(), 1); eq((await ph("POST", `/api/tasks/${t}/hold`, { reason: "x" })).s, 404); eq((await ed("POST", `/api/tasks/${t}/hold`, { reason: " " })).s, 400);
    ok(await ed("POST", `/api/tasks/${t}/hold`, { reason: "waiting for the logo" })); eq(await late(), 0); eq(app.jobs.late(), 0); eq(ok(await boss("GET", "/api/today")).late_all, 0); eq(ok(await boss("GET", `/api/clients/${c}`)).pulse.why.late, undefined);
    const one = ok(await boss("GET", `/api/tasks/${t}`)); eq(one.hold, "waiting for the logo"); assert(one.thread[0].body.includes("waiting for the logo")); assert(d.one("SELECT 1 FROM notifications WHERE user_id=? AND url=?", me, `#/task/${t}`));
    // it waited three days: the due day moves by three, never into the past
    d.run("UPDATE tasks SET hold_on=? WHERE id=?", addDays(T(), -3), t); eq(ok(await ed("POST", `/api/tasks/${t}/resume`)).due, addDays(T(), 1)); eq(ok(await boss("GET", `/api/tasks/${t}`)).hold, null);
    ok(await boss("POST", `/api/tasks/${t}/hold`, { reason: "y" })); ok(await ed("POST", `/api/tasks/${t}/start`)); eq(ok(await boss("GET", `/api/tasks/${t}`)).hold, null); ok(await boss("POST", `/api/tasks/${t}/hold`, { reason: "y" })); eq(ok(await ed("GET", "/api/boot")).timer, null);
    ok(await boss("POST", `/api/tasks/${t}/stage`, { from: 1, to: 4 })); eq(ok(await boss("GET", `/api/tasks/${t}`)).hold, null); eq((await boss("POST", `/api/tasks/${t}/hold`, { reason: "y" })).s, 400);
    // coming to a shoot
    const day = addDays(T(), 1), body = { client_id: c, title: "S", date: day, start: "10:00", end: "11:00", crew: [ph.id, me] }, s = ok(await boss("POST", "/api/shoots", body)).id, said = async () => ok(await boss("GET", `/api/shoots/${s}`)).said;
    assert.deepEqual(await said(), { [me]: "yes" }); eq((await ed("POST", `/api/shoots/${s}/coming`, { say: "yes" })).s, 404); eq((await ph("POST", `/api/shoots/${s}/coming`, { say: "maybe" })).s, 400); eq(ok(await boss("GET", "/api/round")).unsure.length, 1);
    ok(await ph("POST", `/api/shoots/${s}/coming`, { say: "yes" })); eq((await said())[ph.id], "yes"); eq(ok(await boss("GET", "/api/round")).unsure.length, 0);
    ok(await boss("PUT", `/api/shoots/${s}`, { ...body, place: "Azizieh" })); eq((await said())[ph.id], "yes"); ok(await boss("PUT", `/api/shoots/${s}`, { ...body, start: "09:00" })); eq((await said())[ph.id], undefined);
    ok(await ph("POST", `/api/shoots/${s}/coming`, { say: "no" })); assert(d.one("SELECT 1 FROM notifications WHERE user_id=? AND title LIKE '%can%t come%' OR title LIKE '%لا يستطيع%'", me)); ok(await ph("POST", `/api/shoots/${s}/move`, { date: addDays(day, 1), start: "09:00", end: "10:00" })); assert.deepEqual(await said(), { [ph.id]: "yes" });
    // the money arrived, or not
    const pay = ok(await boss("POST", `/api/photographers/u${ph.id}/pay`, { amount: 20, currency: "USD", date: T(), holder_id: me, force: 1 })).id, got = async () => ok(await boss("GET", `/api/photographers/u${ph.id}`)).pays[0].got; eq(await got(), null);
    eq((await ed("POST", `/api/expenses/${pay}/got`, { say: "yes" })).s, 404); eq((await boss("POST", `/api/expenses/${pay}/got`, { say: "yes" })).s, 404); ok(await ph("POST", `/api/expenses/${pay}/got`, { say: "no" })); eq(await got(), "no"); ok(await ph("POST", `/api/expenses/${pay}/got`, { say: "yes" })); eq(await got(), "yes");
    ok(await boss("POST", `/api/expenses/${pay}/void`)); eq((await ph("POST", `/api/expenses/${pay}/got`, { say: "no" })).s, 404);
  } finally { await x.close(); }
});

test("expenses that come back every month", async () => {
  const x = await boot(); try {
    const { boss, app } = x, d = app.db, ed = await x.person("omar", "employee", ["editor"]), me = ok(await boss("GET", "/api/boot")).user.id, due = async () => ok(await boss("GET", `/api/expenses/${M()}`)).due;
    eq((await ed("POST", "/api/repeats", {})).s, 403); eq((await boss("POST", "/api/repeats", { name: "Pay", category: "salary", amount: 5, day: 1 })).s, 400); eq((await boss("POST", "/api/repeats", { name: "Rent", category: "rent", amount: 0, day: 1 })).s, 400); eq((await boss("POST", "/api/repeats", { name: "Rent", category: "rent", amount: 5, day: 31 })).s, 400);
    const r = ok(await boss("POST", "/api/repeats", { name: "Rent", category: "rent", amount: 100, currency: "USD", day: 1 })).id; assert.deepEqual((await due()).map((k) => [k.id, k.month]), [[r, M()]]); eq(ok(await boss("GET", "/api/today")).repeats, 1);
    // nothing is counted until it is recorded
    eq(ok(await boss("GET", `/api/expenses/${M()}`)).rows.length, 0); const rec = () => boss("POST", "/api/expenses", { category: "rent", amount: 100, currency: "USD", date: T(), holder_id: me, repeat_id: r, repeat_month: M() }), e = ok(await rec()).id; eq((await due()).length, 0); eq((await rec()).s, 400); eq(ok(await boss("GET", `/api/expenses/${M()}`)).rows.length, 1);
    ok(await boss("POST", `/api/expenses/${e}/void`)); eq((await due()).length, 1); ok(await boss("POST", `/api/repeats/${r}/skip`, { month: M() })); eq((await due()).length, 0);
    // last month is still asked about when nobody answered
    d.run("UPDATE repeats SET created_at=?", `${addMonths(M(), -2)}-10T10:00:00.000Z`); eq((await due())[0].month, addMonths(M(), -1)); const n = () => d.one("SELECT COUNT(*) n FROM notifications WHERE title LIKE '%Rent%'").n; const at = new Date(`${T()}T09:00:00+03:00`); app.jobs.tick(at); app.jobs.tick(at); eq(n(), 1);
    ok(await boss("PUT", `/api/repeats/${r}`, { name: "Rent 2", category: "rent", amount: 120, day: 2 })); ok(await boss("DELETE", `/api/repeats/${r}`)); eq((await due()).length, 0); eq(ok(await boss("GET", `/api/expenses/${M()}`)).repeats.length, 0);
  } finally { await x.close(); }
});

test("the morning round and the next step of a client", async () => {
  const x = await boot(); try {
    const { boss, app } = x, d = app.db, ed = await x.person("omar", "employee", ["editor"]); eq((await ed("GET", "/api/round")).s, 403); eq((await ed("POST", "/api/round", { key: "late" })).s, 403); eq(ok(await boss("GET", "/api/today")).round, null); d.setKv("off_days", []);
    const a = ok(await boss("POST", "/api/clients", { name: "A" })).id, b = ok(await boss("POST", "/api/clients", { name: "B", ends: addDays(T(), 10) })).id, R = async () => ok(await boss("GET", "/api/round")), keys = async (i) => (await R()).clients.find((c) => c.id === i).next.map((n) => n.k);
    assert.deepEqual(await keys(a), []); assert.deepEqual(await keys(b), ["ends"]);
    const t = ok(await boss("POST", "/api/tasks", { title: "Old", kind: "post", client_id: a, assignee_id: ed.id, due: addDays(T(), -2) })).id; assert.deepEqual(await keys(a), ["late"]); ok(await boss("POST", `/api/tasks/${t}/hold`, { reason: "logo" })); const h = (await R()).clients[0].next; eq(h[0].k, "hold"); eq(h[0].why, "logo"); ok(await boss("POST", `/api/tasks/${t}/resume`));
    d.run("UPDATE tasks SET stage=3, due=? WHERE id=?", addDays(T(), 3), t); assert.deepEqual(await keys(a), ["send"]); d.run("UPDATE tasks SET client_sent_at=? WHERE id=?", new Date(Date.now() - 3 * 864e5).toISOString(), t); assert.deepEqual(await keys(a), ["wait"]); d.run("UPDATE tasks SET client_sent_at=? WHERE id=?", new Date().toISOString(), t); assert.deepEqual(await keys(a), []);
    d.run("INSERT INTO shoots(client_id,title,date,start,end,status,created_at) VALUES(?,?,?,?,?,'planned',?)", a, "S", addDays(T(), -1), "10:00", "11:00", new Date().toISOString()); assert.deepEqual(await keys(a), ["shoot"]); eq(ok(await boss("GET", `/api/clients/${a}`)).next[0].k, "shoot");
    const inv = ok(await boss("POST", "/api/invoices", { client_id: b, lines: [{ descr: "x", qty: 1, price: 50 }], due: T(), issue: 1 })).id; d.run("UPDATE invoices SET due=? WHERE id=?", addDays(T(), -4), inv); const nb = (await R()).clients[1].next[0]; eq(nb.k, "owed"); eq(nb.usd, 5000); eq(nb.days, 4); eq((await R()).money.overdue.length, 1);
    // what is done is remembered for the day
    eq(ok(await boss("GET", "/api/today")).round.begun, false); for (const k of ["zz", "c99", ""]) assert([400, 404].includes((await boss("POST", "/api/round", { key: k })).s), k); ok(await boss("POST", "/api/round", { key: `c${a}` })); eq((await R()).clients[0].seen, true); ok(await boss("POST", "/api/round", { key: "late" })); ok(await boss("POST", "/api/round", { key: "late" })); eq(ok(await boss("GET", "/api/today")).round.n, 1);
    ok(await boss("POST", "/api/round", { key: "late", on: 0 })); assert.deepEqual((await R()).done, []); for (const k of ["late", "clients", "money", "team", "me"]) ok(await boss("POST", "/api/round", { key: k })); eq(ok(await boss("GET", "/api/today")).round, null); d.run("UPDATE rounds SET date=?", addDays(T(), -1)); eq(ok(await boss("GET", "/api/today")).round.n, 0);
  } finally { await x.close(); }
});
test("a price file also sets how the calculators count, all or nothing, and nothing else", async () => {
  const x = await boot(), { boss, app } = x, sara = await x.person("sara", "employee", ["editor"]);
  const f = { ...PRICES, settings: { hour_rate: 4, shoot_cost: 3, reels_shoot: 2, levels: { simple: { shoot: 1, edit: 1 }, medium: { shoot: 2, edit: 2 }, complex: { shoot: 5, edit: 5 } }, agency_en: "Other" } };
  eq((await boss("POST", "/api/prices/load", { settings: { hour_rate: 9, reels_shoot: 0 } })).s, 400); eq(app.db.settings().hour_rate, 500);
  ok(await boss("POST", "/api/prices/load", f)); const s = app.db.settings(); eq(s.hour_rate, 400); eq(s.shoot_cost, 300); eq(s.levels.medium.edit, 2); eq(s.agency_en, "CTRL"); eq((await sara("POST", "/api/prices/load", f)).s, 403);
  await x.close();
});
