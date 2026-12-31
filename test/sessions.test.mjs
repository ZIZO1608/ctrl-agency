import test from "node:test"; import assert from "node:assert/strict";
import { boot } from "./helper.mjs"; import { local, addDays, addMonths, weekday } from "../server/util.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), T = () => local().date, M = () => T().slice(0, 7);

test("photo sessions: prices, what is owed, paying part of it, taking a payment back", async () => {
  const x = await boot(); try {
    const { boss, app, pushed } = x, d = app.db, ph = await x.person("hagop", "employee", ["photographer"], { rate_shoot: 20, salary: 0 }), ed = await x.person("omar", "employee", ["editor"]), me = ok(await boss("GET", "/api/boot")).user.id;
    const c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id;
    const o = ok(await boss("POST", "/api/photographers", { name: "Sami", phone: "0944000111", rate: 35 })).key; eq(o, "o1"); eq((await ed("POST", "/api/photographers", { name: "x" })).s, 403); eq((await boss("POST", "/api/photographers", { name: "sami" })).s, 400); eq((await boss("POST", "/api/photographers", { name: "B", rate: -1 })).s, 400);
    assert.deepEqual(ok(await boss("GET", "/api/boot")).photographers.map((p) => [p.key, p.rate]), [[`u${ph.id}`, 2000], ["o1", 3500]]); eq(ok(await ph("GET", "/api/boot")).photographers, undefined);
    const mk = (more) => boss("POST", "/api/shoots", { client_id: c, title: "S", date: T(), start: "10:00", end: "11:00", crew: [], ...more });
    eq((await mk({})).s, 400); const a = ok(await mk({ crew: [ph.id], out: [1], fees: { [`u${ph.id}`]: "", o1: 50 } })).id; const hit = await mk({ title: "T", out: [1] }); eq(hit.s, 409); assert(hit.t.includes("Sami")); eq((await mk({ start: "12:00", end: "13:00", out: [9] })).s, 404);
    const b = ok(await mk({ title: "Only outside", start: "12:00", end: "13:00", out: [1] })).id;
    const s = ok(await boss("GET", `/api/shoots/${a}`)); assert.deepEqual(s.pay.map((p) => [p.key, p.fee, p.own]), [[`u${ph.id}`, 2000, false], ["o1", 5000, true]]); eq(s.out[0].name, "Sami");
    const mine = ok(await ph("GET", `/api/shoots/${a}`)); eq(mine.pay.length, 1); eq(mine.pay[0].fee, 2000); assert(!JSON.stringify(mine).includes("0944")); eq((await ph("GET", `/api/shoots/${b}`)).s, 404);
    // editing the time keeps the prices; a planned session owes nothing yet
    ok(await boss("PUT", `/api/shoots/${a}`, { client_id: c, title: "S2", date: T(), start: "10:00", end: "11:30", crew: [ph.id], out: [1] })); eq(ok(await boss("GET", `/api/shoots/${a}`)).pay[1].fee, 5000);
    const S = async (who = boss) => ok(await who("GET", `/api/sessions/${M()}`)), P = async (k, who = boss) => (await S(who)).people.find((p) => p.key === k); eq((await S()).owed, 0); eq((await S()).next?.id === a || (await S()).next?.id === b || (await S()).next === null, true);
    ok(await ph("POST", `/api/shoots/${a}/done`, {})); ok(await boss("POST", `/api/shoots/${b}/done`, {})); eq((await S()).owed, 2000 + 5000 + 3500); eq((await P("o1")).waiting, 2);
    // the price can still be put right after the session
    eq((await ph("PUT", `/api/shoots/${a}/fees`, { fees: { o1: 1 } })).s, 403); ok(await boss("PUT", `/api/shoots/${a}/fees`, { fees: { o1: 40, [`u${ph.id}`]: 25 } })); eq((await P("o1")).owed, 7500); eq((await P(`u${ph.id}`)).owed, 2500);
    ok(await boss("PUT", `/api/shoots/${a}/fees`, { fees: { [`u${ph.id}`]: "" } })); eq((await P(`u${ph.id}`)).owed, 2000); eq((await boss("PUT", `/api/shoots/${a}/fees`, { fees: { zz: 1 } })).s, 400);
    // part of it: the oldest session first
    const pay = (k, more) => boss("POST", `/api/photographers/${k}/pay`, { amount: 50, currency: "USD", date: T(), holder_id: me, ...more }); eq((await ph("POST", "/api/photographers/o1/pay", {})).s, 403);
    const one = ok(await pay("o1")); eq(one.owed, 2500); const rows = (await S()).rows, fee = (i) => rows.find((r) => r.id === i).pay.find((p) => p.key === "o1"); eq(fee(a).paid, 4000); eq(fee(b).paid, 1000);
    const over = await pay("o1"); eq(over.s, 409); assert(over.t.includes("$25")); ok(await pay("o1", { force: 1 })); eq((await P("o1")).ahead, 2500); eq((await P("o1")).owed, 0);
    // it is a cost, leaves the cash of who paid, and the month report agrees
    const r = ok(await boss("GET", `/api/report/${M()}`)); eq(r.cats.salary, 10000); eq(r.cash.find((k) => k.user_id === me).USD, -10000); eq(r.outside[0].due, 7500); eq(r.outside[0].paid, 7500); eq(r.unpaid, 2000);
    ok(await boss("POST", `/api/expenses/${one.id}/void`)); eq((await P("o1")).owed, 2500); eq(ok(await boss("GET", `/api/expenses/${M()}`)).rows[0].outside, "Sami");
    // pounds
    const n0 = d.one("SELECT COUNT(*) n FROM notifications WHERE user_id=?", ph.id).n; ok(await pay(`u${ph.id}`, { amount: 130000, currency: "SYP", rate: 13000 })); eq((await P(`u${ph.id}`)).owed, 1000); eq(d.one("SELECT COUNT(*) n FROM notifications WHERE user_id=?", ph.id).n, n0 + 1);
    // the photographer sees only their own
    const v = await S(ph); eq(v.rows.length, 1); eq(v.people.length, 1); eq(v.people[0].owed, 1000); eq(v.pays.length, 1); assert(!JSON.stringify(v).includes("Sami") || v.rows[0].out.length === 1); eq((await ph("GET", "/api/photographers/o1")).s, 404); eq(ok(await ph("GET", `/api/photographers/u${ph.id}`)).pays.length, 1); eq((await ed("GET", `/api/photographers/u${ph.id}`)).s, 404); eq((await S(ed)).people.length, 0);
    const card = ok(await boss("GET", "/api/photographers/o1")); eq(card.rows.length, 2); eq(card.pays.length, 1); eq((await boss("GET", "/api/photographers/o7")).s, 404); eq((await boss("GET", "/api/photographers/x")).s, 404);
    // it did not happen after all: what was paid stays as paid ahead
    ok(await boss("POST", `/api/shoots/${a}/undo`)); eq((await P("o1")).ahead, 1500); eq((await P("o1")).owed, 0);
    // left: not offered any more, still counted
    ok(await boss("PUT", "/api/photographers/o1", { name: "Sami", rate: 40, active: 0 })); eq(ok(await boss("GET", "/api/boot")).photographers.length, 1); eq((await mk({ start: "15:00", end: "16:00", out: [1] })).s, 400); eq((await P("o1")).n, 1);
  } finally { await x.close(); }
});

test("team pay already given for a month also covers its sessions, and nothing is counted twice", async () => {
  const x = await boot(); try {
    const { boss, app } = x, d = app.db, ph = await x.person("hagop", "employee", ["photographer"], { rate_shoot: 20, salary: 100 }), me = ok(await boss("GET", "/api/boot")).user.id, k = `u${ph.id}`;
    const c = ok(await boss("POST", "/api/clients", { name: "Cafe" })).id, shoot = (date) => { d.run("INSERT INTO shoots(client_id,title,date,start,end,status,created_at) VALUES(?,'S',?,'10:00','11:00','done','x')", c, date); d.run("INSERT INTO shoot_crew(shoot_id,user_id) VALUES((SELECT MAX(id) FROM shoots),?)", ph.id); };
    const old = addMonths(M(), -1); d.run("UPDATE pay_rates SET month=?", addMonths(M(), -3)); shoot(`${old}-05`); shoot(`${old}-09`); shoot(`${M()}-01`);
    const owed = async () => ok(await boss("GET", `/api/photographers/${k}`)).person.owed, team = async (m) => ok(await boss("GET", `/api/report/${m}`)).team.find((t) => t.user_id === ph.id);
    eq(await owed(), 6000); eq((await team(old)).due, 14000);
    const wage = async (n) => ok(await boss("POST", "/api/expenses", { category: "salary", payee_id: ph.id, for_month: old, amount: n, currency: "USD", date: T(), holder_id: me }));
    await wage(100); eq(await owed(), 6000); await wage(30); eq(await owed(), 3000); eq((await team(old)).paid, 13000);
    ok(await boss("POST", `/api/photographers/${k}/pay`, { amount: 30, currency: "USD", date: T(), holder_id: me })); eq(await owed(), 0); eq((await team(old)).paid, 14000); eq((await team(M())).due, 12000); eq((await team(M())).paid, 2000);
    // a raise from here counts for this month only
    ok(await boss("PUT", `/api/photographers/${k}`, { rate: 45 })); eq(d.one("SELECT rate_shoot,salary FROM users WHERE id=?", ph.id).salary, 10000); eq(await owed(), 2500); eq((await team(old)).due, 14000);
    // Saturday: a reminder to management while something is owed
    let sat = T(); while (weekday(sat) !== 6) sat = addDays(sat, 1); const at = new Date(`${sat}T09:00:00+03:00`), n = () => d.one("SELECT COUNT(*) n FROM notifications WHERE url='#/sessions/pay' AND user_id=?", me).n; app.jobs.tick(at); eq(n(), 1); app.jobs.tick(at); eq(n(), 1);
  } finally { await x.close(); }
});
