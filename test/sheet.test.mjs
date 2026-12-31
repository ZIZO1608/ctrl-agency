import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helper.mjs";
const eq = assert.equal, ok = (r) => (eq(r.s, 200, r.t), r.j), D = (n = 0) => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), img = { "Content-Type": "image/png", "x-name": "a.png" };

test("the call sheet: arrival times, who opened it, and a link for a photographer from outside", async () => {
  const x = await boot(); try {
    const { boss, app } = x, sara = await x.person("sara", "employee", ["photographer"]), omar = await x.person("omar", "employee"), anon = x.as(), c = ok(await boss("POST", "/api/clients", { name: "Shop A" })).id, o = ok(await boss("POST", "/api/photographers", { name: "Sami", phone: "0900000001", rate: 30 })).id;
    const b = { client_id: c, title: "Menu", date: D(2), start: "11:00", end: "13:00", place: "Aziziyeh", crew: [sara.id], out: [o], shots: "- Front door\n2. The chef\n\nFront door" }, i = ok(await boss("POST", "/api/shoots", b)).id, day = (u = boss) => u("GET", `/api/sheet/${D(2)}`).then((r) => ok(r).shoots);
    let s = (await day())[0]; assert.deepEqual(s.list.map((l) => l.text), ["Front door", "The chef"]); eq((await day(omar)).length, 0); eq((await omar("GET", `/api/shoots/${i}`)).s, 404); eq((await sara("PUT", `/api/shoots/${i}/sheet`, {})).s, 403);
    eq((await boss("PUT", `/api/shoots/${i}/sheet`, { arrive: { [`u${sara.id}`]: "13:30" } })).s, 400);
    const r = ok(await boss("PUT", `/api/shoots/${i}/sheet`, { contact: "Lina", contact_phone: "0900000002", crew_note: "Bring the lights", arrive: { [`u${sara.id}`]: "10:15", [`o${o}`]: "10:30" } })); eq(r.told, 1);
    ok(await sara("POST", `/api/shoots/${i}/seen`)); s = (await day(sara))[0]; const me = s.people.find((p) => p.user_id === sara.id); eq(me.arrive, "10:15"); assert(me.seen_at); assert(!("phone" in s.people.find((p) => p.out_id))); assert((await day())[0].people.find((p) => p.out_id).phone);
    ok(await sara("POST", `/api/shoots/${i}/shot`, { text: "The chef", done: 1 })); eq((await sara("POST", `/api/shoots/${i}/shot`, { text: "nope", done: 1 })).s, 400); assert((await day())[0].list[1].done);
    // the outside link
    const t = ok(await boss("POST", `/api/shoots/${i}/out/${o}`)).token; eq(ok(await boss("POST", `/api/shoots/${i}/out/${o}`)).token, t); eq((await fetch(`${x.base}/s/${t}`)).status, 200); const g = ok(await anon("GET", `/api/s/${t}`)); eq(g.me.arrive, "10:30"); eq(g.contact, "Lina"); assert(!/fee|rate|usd|0900000001/i.test(JSON.stringify(g))); eq((await anon("GET", "/api/s/aaaaaaaaaaaaaaaa")).s, 404);
    ok(await anon("POST", `/api/s/${t}/seen`)); ok(await anon("POST", `/api/s/${t}/coming`, { say: "no" })); let k = (await day())[0].people.find((p) => p.out_id); eq(k.coming, "no"); assert(k.seen_at); assert(app.db.one("SELECT 1 FROM notifications WHERE title LIKE '%Sami%'"));
    // editing keeps the times and the link; moving shifts them and asks again
    ok(await boss("PUT", `/api/shoots/${i}`, { ...b, title: "Menu 2" })); k = (await day())[0].people; eq(k.find((p) => p.out_id).arrive, "10:30"); assert(k.find((p) => p.user_id).seen_at); eq(ok(await anon("GET", `/api/s/${t}`)).title, "Menu 2");
    ok(await boss("POST", `/api/shoots/${i}/move`, { date: D(2), start: "12:00", end: "14:00" })); k = (await day())[0].people; eq(k.find((p) => p.user_id).arrive, "11:15"); assert(!k.find((p) => p.user_id).seen_at); eq(k.find((p) => p.out_id).coming, null);
    ok(await boss("PUT", `/api/shoots/${i}`, { ...b, start: "12:00", end: "14:00", out: [] })); eq((await anon("GET", `/api/s/${t}`)).s, 404);
  } finally { await x.close(); }
});

test("the client approves the shots and pictures, and a later change asks again", async () => {
  const x = await boot(); try {
    const { boss } = x, sara = await x.person("sara", "employee", ["photographer"]), anon = x.as(), c = ok(await boss("POST", "/api/clients", { name: "Shop A" })).id, d = ok(await boss("POST", "/api/clients", { name: "Shop B" })).id, P = ok(await boss("GET", `/api/clients/${c}`)).portal, Q = ok(await boss("GET", `/api/clients/${d}`)).portal;
    const i = ok(await boss("POST", "/api/shoots", { client_id: c, title: "Menu", date: D(2), start: "11:00", end: "13:00", crew: [sara.id] })).id; eq((await boss("POST", `/api/shoots/${i}/board`)).s, 400);
    ok(await sara("PUT", `/api/shoots/${i}/shots`, { shots: "Door\nChef" })); const f = ok(await sara("POST", `/api/shoots/${i}/files`, PNG, img)).id; eq((await sara("POST", `/api/shoots/${i}/files`, PNG, { "Content-Type": "video/mp4" })).s, 400); eq((await sara("POST", `/api/shoots/${i}/links`, { url: "javascript:alert(1)" })).s, 400); const l = ok(await sara("POST", `/api/shoots/${i}/links`, { url: "https://example.com/a", title: "Mood" })).id;
    eq(ok(await anon("GET", `/api/p/${P}`)).boards.length, 0); eq((await anon("GET", `/api/p/${P}/files/${f}`)).s, 404); eq((await sara("POST", `/api/shoots/${i}/board`)).s, 403);
    eq(ok(await boss("POST", `/api/shoots/${i}/board`)).token, P); const b = ok(await anon("GET", `/api/p/${P}`)).boards[0]; assert.deepEqual([b.shots, b.pics.length, b.links.length, b.state], [["Door", "Chef"], 1, 1, "sent"]); eq((await anon("GET", `/api/p/${P}/files/${f}`)).s, 200); eq((await anon("GET", `/api/p/${Q}/files/${f}`)).s, 404); eq((await anon("POST", `/api/p/${Q}/boards/${i}`, { say: "ok" })).s, 409);
    eq((await sara("DELETE", `/api/files/${f}`)).s, 400); eq((await anon("POST", `/api/p/${P}/boards/${i}`, { say: "change" })).s, 400); ok(await anon("POST", `/api/p/${P}/boards/${i}`, { say: "change", note: "More light" })); eq(ok(await boss("GET", `/api/shoots/${i}`)).board_note, "More light");
    ok(await boss("POST", `/api/shoots/${i}/board`)); ok(await anon("POST", `/api/p/${P}/boards/${i}`, { say: "ok" })); eq(ok(await boss("GET", `/api/shoots/${i}`)).board, "ok"); ok(await boss("DELETE", `/api/shoots/${i}/links/${l}`)); eq(ok(await boss("GET", `/api/shoots/${i}`)).board, "again");
    ok(await boss("DELETE", `/api/files/${f}`)); ok(await boss("POST", `/api/shoots/${i}/cancel`)); eq(ok(await anon("GET", `/api/p/${P}`)).boards.length, 0);
  } finally { await x.close(); }
});

test("versions of a file: the newest is used, an old one can come back, the client sees one", async () => {
  const x = await boot(); try {
    const { boss } = x, sara = await x.person("sara", "employee", ["editor"]), anon = x.as(), c = ok(await boss("POST", "/api/clients", { name: "Shop A" })).id, P = ok(await boss("GET", `/api/clients/${c}`)).portal, t = ok(await boss("POST", "/api/tasks", { title: "Reel", kind: "reel", client_id: c, due: D(3), assignee_id: sara.id })).id;
    const up = (u, q = "") => u("POST", `/api/tasks/${t}/files${q}`, PNG, img), at = async () => ok(await boss("GET", `/api/tasks/${t}`)).attached, now = async () => (await at()).filter((f) => !f.old).map((f) => f.ver);
    const a = ok(await up(sara)), b = ok(await up(sara, `?of=${a.id}`)); eq(b.ver, 2); const e = ok(await up(sara, `?of=${b.id}`)); eq(e.ver, 3); assert.deepEqual(await now(), [3]); eq((await at()).length, 3); eq((await up(sara, "?of=999")).s, 404); eq(ok(await boss("GET", `/api/tasks/${t}`)).files, 1);
    ok(await sara("POST", `/api/files/${a.id}/use`)); assert.deepEqual(await now(), [1]); ok(await boss("POST", `/api/files/${e.id}/use`)); ok(await boss("DELETE", `/api/files/${e.id}`)); assert.deepEqual(await now(), [2]); eq(ok(await up(sara, `?of=${a.id}`)).ver, 3);
    ok(await boss("POST", `/api/tasks/${t}/stage`, { from: ok(await boss("GET", `/api/tasks/${t}`)).stage, to: 3 })); const i = ok(await anon("GET", `/api/p/${P}`)).items[0]; assert.deepEqual(i.files.map((f) => f.ver), [3]); eq((await anon("GET", `/api/p/${P}/files/${a.id}`)).s, 404); eq((await sara("POST", `/api/files/${a.id}/use`)).s, 400);
  } finally { await x.close(); }
});
