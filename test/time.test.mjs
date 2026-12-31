import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helper.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), D = (n = 0) => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10);

test("pause and continue keep one clock, other work needs no task, planned time is said once", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee"), c = ok(await boss("POST", "/api/clients", { name: "C", fee: 0 })).id;
    const t = ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", due: D(1), assignee_id: sara.id, client_id: c, plan_h: 1 })).id; eq(ok(await sara("GET", `/api/tasks/${t}`)).plan_min, 60);
    ok(await sara("POST", `/api/tasks/${t}/start`)); app.db.run("UPDATE time_entries SET start=start-1800000 WHERE end IS NULL");
    let r = ok(await sara("POST", "/api/time/pause")).timer; assert(r.paused); assert(Math.abs(r.base - 18e5) < 3000); eq((await sara("GET", "/api/boot")).j.timer.task_id, t);
    r = ok(await sara("POST", "/api/time/resume")).timer; eq(r.paused, null); assert(Math.abs(r.base - 18e5) < 3000); eq(app.db.all("SELECT * FROM time_entries").length, 2);
    // the planned hour passes: one note, not two
    const T = app.jobs.team, n = () => app.db.one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND title IN ('وصلت إلى الوقت المخطط','You reached the planned time')", sara.id).n; T.check(Date.now() + 29 * 6e4); eq(n(), 0); T.check(Date.now() + 31 * 6e4); T.check(Date.now() + 32 * 6e4); eq(n(), 1);
    // other work takes over by itself, and stopping ends it for good
    r = ok(await sara("POST", "/api/time/start", { what: "meeting", client_id: c })).timer; eq(r.what, "meeting"); eq(app.db.all("SELECT * FROM time_entries WHERE end IS NULL").length, 1); eq((await sara("POST", "/api/time/start", { what: "nap" })).s, 400);
    ok(await sara("POST", "/api/time/pause")); ok(await sara("POST", "/api/time/stop")); eq((await sara("GET", "/api/boot")).j.timer, null); eq((await sara("POST", "/api/time/resume")).s, 400);
    // a pause on a task that moved on does not come back
    ok(await sara("POST", `/api/tasks/${t}/start`)); ok(await sara("POST", "/api/time/pause")); ok(await boss("POST", `/api/tasks/${t}/hold`, { reason: "x" })); eq((await sara("GET", "/api/boot")).j.timer, null);
    assert(ok(await boss("GET", `/api/reports/member/${sara.id}/${D().slice(0, 7)}`)).entries.some((e) => e.what === "meeting" && e.client === "C"));
  } finally { await x.close(); }
});

test("forgotten time: typed with a reason, never over other time, the old record stays", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee"), ali = await x.person("ali", "employee"), y = D(-1);
    const add = (b, w = sara) => w("POST", "/api/time/add", { day: y, work: "meeting", from: "10:00", to: "11:30", reason: "forgot", ...b });
    const i = ok(await add({})).id; eq((await add({})).s, 400); eq((await add({ reason: "" })).s, 400); eq((await add({ from: "12:00", to: "12:00" })).s, 400); eq((await add({ day: D(1) })).s, 400); eq((await add({ day: D(-20) })).s, 400); eq((await add({ from: "14:00", to: "13:00" })).s, 400);
    ok(await add({ from: "11:30", to: "12:00" })); eq((await add({ replaces: i, from: "10:00", to: "10:30" }, ali)).s, 403);
    const k = ok(await sara("POST", "/api/time/add", { replaces: i, day: y, from: "10:00", to: "10:30", reason: "left earlier" })).id, a = app.db.one("SELECT * FROM time_entries WHERE id=?", i), b = app.db.one("SELECT * FROM time_entries WHERE id=?", k);
    eq(a.void, 1); eq(a.end - a.start, 54e5); eq(b.hand, 1); eq(b.what, "meeting"); eq(b.end - b.start, 18e5);
    const w = ok(await sara("GET", `/api/time/week/${sara.id}/${y}`)); assert(Math.abs(w.by_day[y] - 1) < 0.001); eq((await ali("GET", `/api/time/week/${sara.id}/${y}`)).s, 403); assert(w.entries.find((e) => e.id === k).flags.includes("hand"));
    // past midnight belongs to the day it began
    const z = D(-3); ok(await add({ day: z, from: "22:00", to: "01:00" })); eq(ok(await boss("GET", `/api/time/week/${sara.id}/${z}`)).by_day[z], 3);
    eq((await ali("POST", `/api/time/${k}/void`, { reason: "x" })).s, 403); ok(await sara("POST", `/api/time/${k}/void`, { reason: "x" }));
    for (const u of [`/api/time/team/${y}`, `/api/time/load/${y}`, `/api/time/clients/${y.slice(0, 7)}`, `/api/time/sheet/${y.slice(0, 7)}`]) { eq((await sara("GET", u)).s, 403, u); ok(await boss("GET", u)); }
  } finally { await x.close(); }
});

test("who is free, and the hours a package pays for", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee"), c = ok(await boss("POST", "/api/clients", { name: "Rose", fee: 100, posts: 4 })).id, d = D(7);
    ok(await boss("PUT", "/api/settings", { hour_rate: 5, day_hours: 6 }));
    ok(await boss("POST", "/api/tasks", { title: "A", kind: "design", due: d, assignee_id: sara.id, plan_h: 4 })); ok(await boss("POST", "/api/tasks", { title: "B", kind: "post", due: d, assignee_id: sara.id }));
    const w = ok(await boss("GET", `/api/time/load/${d}`)), s = w.team.find((u) => u.user_id === sara.id); eq(s.load, 5.5); eq(s.cap, 36); eq(s.free, 30.5);
    // $100 at $5 an hour pays for 20 hours. Work charged apart is not counted
    const t = ok(await boss("POST", "/api/tasks", { title: "In", kind: "post", due: d, assignee_id: sara.id, client_id: c })).id, o = ok(await boss("POST", "/api/tasks", { title: "Out", kind: "post", due: d, assignee_id: sara.id, client_id: c, in_package: 0 })).id, put = (task, h, i) => { const e = Date.now() - i * 30 * 36e5; app.db.insert("time_entries", { user_id: sara.id, task_id: task, start: e - h * 36e5, end: e, seen: e, day: D() }); };
    put(t, 17, 0); put(o, 9, 1); const at = async () => ok(await boss("GET", `/api/time/clients/${D().slice(0, 7)}`)).clients[0]; let k = await at(); eq(k.used, 17); eq(k.limit, 20);
    const said = [], seen = new Set(), run = () => app.jobs.team.alarms((key, f) => { if (!seen.has(key)) { seen.add(key); f(); } }, (m) => said.push(m.en[0])); run(); run(); eq(said.length, 1); put(t, 4, 2); run(); run(); eq(said.length, 2); assert(said[1].includes("used up"));
    ok(await boss("PUT", `/api/clients/${c}`, { name: "Rose", fee: 100, hours_month: 50 })); eq((await at()).limit, 50); eq(ok(await boss("GET", `/api/clients/${c}`)).hours.own, true);
  } finally { await x.close(); }
});
