// a client's calendar from draft to approval, their rating through the link, and what nobody else may see
import test from "node:test"; import assert from "node:assert/strict";
import { boot, PRICES } from "./helper.mjs"; import { local, addDays, addMonths } from "../server/util.mjs";
const eq = assert.equal, today = local().date, next = addMonths(today.slice(0, 7), 1), ok = (r) => { assert.ok(r.s < 300, `${r.s} ${JSON.stringify(r.j).slice(0, 300)}`); return r.j; };
const x = await boot(), { boss, app } = x, one = (...a) => app.db.one(...a), sara = await x.person("sara", "employee", ["editor"]), out = x.as(); ok(await boss("POST", "/api/prices/load", PRICES));
const client = async (more = {}) => { const id = ok(await boss("POST", "/api/clients", { name: "C" + Math.random(), posts: 2, reels: 1, ...more })).id; return { id, tok: one("SELECT portal FROM clients WHERE id=?", id).portal }; };
const add = async (c, more = {}) => ok(await boss("POST", `/api/plan/${next}/items`, { client_id: c.id, kind: "post", title: "Post", caption: "Hello", idea: "secret idea", date: `${next}-10`, assignee_id: sara.id, ...more })).id;
const share = (c, b = {}) => boss("POST", `/api/cal/${c.id}/${next}/share`, b), page = async (c) => ok(await out("GET", `/api/p/${c.tok}`)), row = (i) => one("SELECT * FROM plan_items WHERE id=?", i);

test("the client sees a month only after it is sent, and never the team's notes", async () => {
  const c = await client(); eq((await share(c)).s, 400); const i = await add(c); eq((await page(c)).calendars.length, 0); eq((await out("POST", `/api/p/${c.tok}/cal/items/${i}`, { state: "ok" })).s, 404); eq((await out("POST", `/api/p/${c.tok}/cal/${next}/ok`)).s, 404);
  ok(await share(c, { note: "Have a look" })); const p = await page(c); eq(p.calendars[0].items[0].caption, "Hello"); eq(p.calendars[0].note, "Have a look"); assert.ok(!JSON.stringify(p).includes("secret idea")); assert.ok(!JSON.stringify(p).includes("sara"));
  ok(await share(c, { off: 1 })); eq((await page(c)).calendars.length, 0);
});
test("approve, ask for a change, and a change of ours asks again", async () => {
  const c = await client(), a = await add(c), b = await add(c, { title: "Second" }), other = await client(); ok(await share(c)); ok(await out("POST", `/api/p/${c.tok}/cal/${next}/seen`)); assert.ok(ok(await boss("GET", `/api/cal/${c.id}/${next}`)).share.seen_at);
  eq((await out("POST", `/api/p/${other.tok}/cal/items/${a}`, { state: "ok" })).s, 404); eq((await out("POST", `/api/p/${c.tok}/cal/items/${a}`, { state: "change" })).s, 400);
  ok(await out("POST", `/api/p/${c.tok}/cal/items/${a}`, { state: "change", note: "Another photo" })); eq(row(a).client_note, "Another photo"); eq(ok(await out("POST", `/api/p/${c.tok}/cal/${next}/ok`)).ok, 1); eq(row(a).state, "change"); eq(row(b).state, "ok");
  ok(await boss("PUT", `/api/plan/items/${b}`, { idea: "only for us" })); eq(row(b).state, "ok"); ok(await boss("PUT", `/api/plan/items/${a}`, { title: "New photo" })); eq(row(a).state, null); eq(row(a).client_note, "");
});
test("given to the team: the task has the text, and follows when the day moves", async () => {
  const c = await client(), i = await add(c), e = await add(c, { kind: "event", title: "Feast" }), r = ok(await boss("POST", `/api/plan/${next}/approve`, { ids: [i, e] })); eq(r.made, 1); eq(row(e).task_id, null);
  const tid = row(i).task_id, t = () => one("SELECT * FROM tasks WHERE id=?", tid); eq(t().caption, "Hello"); eq(t().notes, "secret idea"); eq(t().due, `${next}-10`);
  ok(await boss("PUT", `/api/plan/items/${i}`, { date: `${next}-13`, title: "Moved" })); eq(t().due, `${next}-13`); eq(t().title, "Moved"); eq(ok(await boss("POST", `/api/plan/${next}/approve`, { ids: [i] })).made, 0);
  ok(await boss("POST", `/api/plan/items/${i}/published`, { url: "https://example.com/p/1" })); ok(await share(c)); eq((await page(c)).calendars[0].items.find((z) => z.id === i).published, true); eq((await out("POST", `/api/p/${c.tok}/cal/items/${i}`, { state: "change", note: "x" })).s, 409); ok(await boss("DELETE", `/api/plan/items/${i}`)); eq(t().deleted, 0);
});
test("spreading a package for one client, clearing keeps what was written by hand, and tasks come in once", async () => {
  const c = await client(), d = await client(); eq(ok(await boss("POST", `/api/plan/${next}/make`, { client_id: c.id })).made, 3); eq(one("SELECT COUNT(*) n FROM plan_items WHERE client_id=?", d.id).n, 0);
  const l = ok(await boss("GET", `/api/cal/${c.id}/${next}`)).items; ok(await boss("PUT", `/api/plan/items/${l[0].id}`, { title: "Mine" })); ok(await boss("POST", `/api/plan/${next}/clear`)); eq(one("SELECT COUNT(*) n FROM plan_items WHERE client_id=?", c.id).n, 1);
  ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", client_id: d.id, assignee_id: sara.id, due: `${next}-05` })); eq(ok(await boss("POST", `/api/cal/${d.id}/${next}/pull`)).added, 1); eq(ok(await boss("POST", `/api/cal/${d.id}/${next}/pull`)).added, 0);
});
test("employees don't see calendars or ratings, and a stranger's link does nothing", async () => {
  const c = await client(), i = await add(c); for (const [m, u] of [["GET", `/api/cals/${next}`], ["GET", `/api/cal/${c.id}/${next}`], ["GET", "/api/ratings"], ["PUT", `/api/plan/items/${i}`], ["POST", `/api/cal/${c.id}/${next}/share`], ["POST", "/api/ratings/ask"]]) { eq((await sara(m, u, {})).s, 403); eq((await out(m, u, {})).s, 401); } eq((await out("POST", "/api/p/nothing-like-this/rating", {})).s, 404);
});
test("a rating: asked, opened, answered, changed, and an unhappy one is said clearly", async () => {
  const c = await client(), mine = async () => ok(await boss("GET", "/api/ratings")).clients.find((z) => z.id === c.id); ok(await boss("POST", "/api/ratings/ask", { client_id: c.id })); eq((await mine()).ask.opened_at, null); ok(await out("POST", `/api/p/${c.tok}/rate/open`)); assert.ok((await mine()).ask.opened_at);
  const asp = (await page(c)).aspects, sc = (n) => Object.fromEntries(asp.map((a) => [a, n])); assert.ok(asp.includes("flex")); eq((await out("POST", `/api/p/${c.tok}/rating`, { scores: { ...sc(5), [asp[0]]: 6 } })).s, 400);
  ok(await out("POST", `/api/p/${c.tok}/rating`, { scores: sc(5), picks: ["speed", "<b>"], wishes: ["more"], name: "Abu" })); const r = (await mine()).ratings; eq(r.length, 1); eq(r[0].avg, 5); assert.deepEqual(r[0].picks, ["speed"]);
  ok(await out("POST", `/api/p/${c.tok}/rating`, { scores: sc(2), comment: "Late" })); eq((await mine()).ratings.length, 1); assert.match(one("SELECT title FROM notifications ORDER BY id DESC").title, /isn't happy|غير راضٍ/); eq(ok(await boss("GET", `/api/clients/${c.id}`)).pulse.level, 0);
});
test("steps in a task, the starting checklist, and agreement dates", async () => {
  const c = await client({ steps: 1, starts: today, ends: addDays(today, 10) }), t = ok(await boss("GET", `/api/clients/${c.id}`)); eq(t.tasks.length, 1); eq(t.tasks[0].steps, 7); eq(t.pulse.why.left, 10); eq((await boss("POST", "/api/clients", { name: "Bad", starts: today, ends: today })).s, 400);
  ok(await boss("PUT", `/api/clients/${c.id}`, { name: "Kept" })); eq(one("SELECT ends FROM clients WHERE id=?", c.id).ends, addDays(today, 10));
  const m = ok(await boss("POST", "/api/tasks", { title: "Edit", kind: "reel", assignee_id: sara.id, due: today })).id; ok(await sara("POST", `/api/tasks/${m}/steps`, { text: "Cut\n\n Colour \nSound" })); const l = ok(await sara("GET", `/api/tasks/${m}`)).items; eq(l.length, 3); eq(l[1].text, "Colour"); ok(await sara("PUT", `/api/steps/${l[0].id}`, { done: true })); eq(ok(await sara("GET", `/api/tasks/${m}`)).steps_done, 1);
  const hidden = ok(await boss("GET", `/api/tasks/${t.tasks[0].id}`)).items[0].id; eq((await sara("PUT", `/api/steps/${hidden}`, { done: true })).s, 404); eq((await sara("DELETE", `/api/steps/${hidden}`)).s, 404);
});
test.after(() => x.close());
