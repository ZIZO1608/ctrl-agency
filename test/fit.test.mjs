/* "Can we take this client?" and the notes at a second of a video. */
import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helper.mjs";
import { fit } from "../public/fit.js";
import { clock } from "../server/marks.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), D = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);

test("hours against people: yes, tight, no, and one person is never counted twice", () => {
  const d = (people, now = {}) => ({ hours: { reel: 2, post: 1, story: 0.5, shoot: 2 }, cap: 100, now: { reels: 0, posts: 0, stories: 0, shoots: 0, ...now }, people: people.map((jobs, i) => ({ user_id: i, jobs })) }), x = (reels = 0, posts = 0, shoots = 0) => ({ reels, posts, stories: 0, shoots });
  eq(fit(d([["editor"]]), x(10)).say, "yes"); eq(fit(d([["editor"]], { reels: 35 }), x(10)).say, "tight"); eq(fit(d([["editor"]], { reels: 35 }), x(20)).say, "no"); eq(fit(d([["editor"]]), x()).say, "ask"); eq(fit(d([["designer"]]), x(4)).say, "unknown");
  // the same person films and edits: each part fits alone, together they don't
  const one = fit(d([["editor", "photographer"]]), x(30, 0, 30)); eq(one.say, "no"); eq(one.worst.need, 120); eq(one.worst.have, 100); eq(fit(d([["editor"], ["photographer"]]), x(30, 0, 30)).say, "yes");
  // editors are full, but this client wants posts only
  eq(fit(d([["editor"], ["designer"]], { reels: 90 }), x(0, 5)).say, "yes"); eq(fit(d([["editor", "designer"]], { reels: 49 }), x(0, 5)).say, "no");
  const r = fit(d([["editor"]], { reels: 40 }), x(20)); eq(r.less.reels, 10); eq(fit(d([["editor"]], { reels: 60 }), x(20)).less, null); const miss = fit(d([["editor"]]), x(5, 5)); eq(miss.say, "yes"); eq(miss.none.join(), "designer");
});

test("the numbers come from the clients we have, prices only for whoever sees them", async () => {
  const x = await boot(); try {
    const { boss, app } = x, ed = await x.person("omar", "employee", ["editor"]); ok(await boss("POST", "/api/clients", { name: "A", reels: 4, posts: 6, shoots: 1 })); ok(await boss("POST", "/api/clients", { name: "Ended", reels: 9, starts: "2026-01-01", ends: "2026-02-01" }));
    const d = ok(await boss("GET", "/api/time/fit")); eq(d.now.reels, 4); eq(d.out.n, 0); eq(d.clients, 1); eq(d.people.length, 1); eq(d.cap, 156); assert(d.cost.hour > 0 && !d.real.reel && d.hours.reel > 0); eq((await ed("GET", "/api/time/fit")).s, 403);
    const so = await x.person("lina", "employee"); app.db.run("UPDATE users SET role_id=(SELECT id FROM roles WHERE name_en='Coordinator') WHERE id=?", so.id); const k = ok(await so("GET", "/api/time/fit")); eq(k.cost, null); assert(!JSON.stringify(k).includes("price"));
  } finally { await x.close(); }
});

test("notes at a second: the client's together as one request, the editor ticks them, only on that video", async () => {
  const x = await boot(); try {
    const { boss, app } = x, ed = await x.person("omar", "employee", ["editor"]), sara = await x.person("sara", "employee"), anon = x.as(), db = app.db, c = ok(await boss("POST", "/api/clients", { name: "Cafe", reels: 2 })).id, p = ok(await boss("GET", `/api/clients/${c}`)).portal;
    const t = ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", client_id: c, due: D(), assignee_id: ed.id })).id, file = db.insert("files", { task_id: t, name: "v.mp4", mime: "video/mp4", size: 1, path: "x", user_id: 1, at: "x" }), other = db.insert("files", { task_id: null, name: "o.mp4", mime: "video/mp4", size: 1, path: "y", user_id: 1, at: "x" });
    ok(await boss("POST", `/api/tasks/${t}/stage`, { to: 3 })); const send = (b) => anon("POST", `/api/p/${p}/items/${t}/change`, b); eq((await send({ marks: [] })).s, 400); eq((await send({ marks: [{ file: other, at: 3, note: "x" }] })).s, 400); eq((await send({ marks: [{ file, at: -1, note: "x" }] })).s, 400);
    eq((await send({ marks: [{ file, at: 3, note: "x" }], v: "old" })).s, 409); ok(await send({ marks: [{ file, at: 65, note: "text bigger" }, { file, at: 7, note: "cut <b>" }] })); const k = ok(await ed("GET", `/api/tasks/${t}`)); eq(k.stage, 1); eq(k.client_changes, 1); eq(k.marks.map((m) => m.at).join(), "7,65"); assert(k.thread.at(-1).body.startsWith("0:07 cut <b>\n1:05"));
    ok(await ed("PUT", `/api/marks/${k.marks[0].id}`, { done: 1 })); eq((await sara("PUT", `/api/marks/${k.marks[0].id}`, { done: 0 })).s, 404); eq((await ed("DELETE", `/api/marks/${k.marks[0].id}`)).s, 403); const own = ok(await ed("POST", `/api/tasks/${t}/marks`, { file, at: 9, note: "team only" })).id;
    db.run("UPDATE tasks SET stage=3 WHERE id=?", t); const i = ok(await anon("GET", `/api/p/${p}`)).items[0]; eq(i.marks.length, 2); eq(i.marks[0].done, 1); assert(!JSON.stringify(i.marks).includes("team only")); ok(await ed("DELETE", `/api/marks/${own}`)); eq(clock(3725), "1:02:05");
    ok(await boss("DELETE", `/api/files/${file}`)); const left = ok(await boss("GET", `/api/tasks/${t}`)).marks; eq(left.length, 2); eq(left[0].file_id, null);   // the video goes, the notes stay
  } finally { await x.close(); }
});

test("the month's story: only finished work of that month, no prices, no other client's", async () => {
  const x = await boot(); try {
    const { boss, app } = x, anon = x.as(), db = app.db, c = ok(await boss("POST", "/api/clients", { name: "Cafe", reels: 2, posts: 2, fee: 300 })).id, p = ok(await boss("GET", `/api/clients/${c}`)).portal, now = D().slice(0, 7), prev = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5)) - 2, 10)).toISOString().slice(0, 10), m = prev.slice(0, 7);
    eq((await anon("GET", `/api/p/${p}/story/${m}`)).s, 404); eq(ok(await anon("GET", `/api/p/${p}`)).story, null);
    const add = async (title, o, via = "link") => { const t = ok(await boss("POST", "/api/tasks", { title, kind: "post", client_id: c, due: D(), assignee_id: x.boss.id || 1 })).id; db.run("UPDATE tasks SET due=?,stage=4,first_done=?,client_changes=?,approved_via=? WHERE id=?", prev, prev, o, via, t); return t; }, a = await add("Winter", 0); await add("Menu", 2); await add("Inside", 0, "admin");
    const open1 = ok(await boss("POST", "/api/tasks", { title: "Not ready", kind: "post", client_id: c, due: D(), assignee_id: 1 })).id; db.run("UPDATE tasks SET due=? WHERE id=?", prev, open1);
    const f = (o) => db.insert("files", { task_id: a, name: "a.png", mime: "image/png", size: 1, path: "x", user_id: 1, at: "x", ...o }), good = f({}); f({ old: 1, path: "y" });
    const r = await anon("GET", `/api/p/${p}/story/${m}`), s = ok(r); eq(s.total, 3); eq(s.asked, 2); eq(s.first, 1); eq(s.kinds.post, 3); assert.deepEqual(s.pics.map((k) => k.id), [good]); assert(!/300|fee|price|balance|Not ready/.test(JSON.stringify(s))); eq(ok(await anon("GET", `/api/p/${p}`)).story, m);
    eq((await anon("GET", `/api/p/${p}/story/2099-01`)).s, 404); eq((await anon("GET", `/api/p/${p}/story/nope`)).s, 400); eq((await fetch(`${x.url || x.base}/c/${p}/story/${m}`)).status, 200);
  } finally { await x.close(); }
});
