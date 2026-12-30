/* Notes and the people pages: private stays private, writing together loses nothing, files follow the note. */
import test, { after, before } from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path";
import { boot } from "./helper.mjs"; import { merge, caret } from "../public/merge.js";
const eq = assert.equal, ok = (r) => { assert.ok(r.s < 300, `${r.s} ${r.t}`); return r.j; };
let x, boss, nancy, sara, omar; const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), IMG = { "Content-Type": "image/png", "x-name": "a.png" };
const all = async (c, i, day = "2027-03-05") => JSON.stringify([ok(await c("GET", "/api/notes")), ok(await c("GET", `/api/calendar?from=2027-03-01&to=2027-03-31`)), ok(await c("GET", `/api/people/${i}`)), ok(await c("GET", "/api/boot"))]);
before(async () => { x = await boot(); ({ boss } = x); nancy = await x.person("nancy", "admin"); sara = await x.person("sara", "employee", ["designer"], { phone: "0944000001" }); omar = await x.person("omar", "employee"); }); after(() => x.close());

test("two people writing at once: both texts stay", () => {
  eq(merge("a\nb\nc", "a\nB\nc", "a\nb\nc\nd"), "a\nB\nc\nd"); eq(merge("a", "a\nx", "a"), "a\nx"); eq(merge("a", "a", "a\ny"), "a\ny");
  const m = merge("one\ntwo", "one\nmine", "one\ntheirs"); assert.ok(m.includes("mine") && m.includes("theirs")); eq(caret("abc", "xxabc", 2), 4);
});
test("a private note is seen by nobody else, management included", async () => {
  const n = ok(await sara("POST", "/api/notes", { title: "SECRET-1", body: "SECRET-2", day: "2027-03-05" })).id; ok(await sara("POST", `/api/notes/${n}/items`, { text: "SECRET-3" })); const f = ok(await sara("POST", `/api/notes/${n}/files`, png, IMG)).id;
  assert.ok((await all(sara, sara.id)).includes("SECRET-1"));
  for (const c of [boss, nancy, omar]) {
    assert.ok(!(await all(c, sara.id)).includes("SECRET")); eq(ok(await c("GET", "/api/notes?q=SECRET")).length, 0);
    for (const [m, u, b] of [["GET", `/api/notes/${n}`], ["PUT", `/api/notes/${n}`, { title: "x" }], ["DELETE", `/api/notes/${n}`], ["GET", `/api/notes/${n}/old`], ["POST", `/api/notes/${n}/pin`, { on: 1 }], ["POST", `/api/notes/${n}/seen`], ["PUT", `/api/notes/${n}/share`, { share: "team" }], ["POST", `/api/notes/${n}/items`, { text: "x" }], ["POST", `/api/notes/${n}/comments`, { body: "x" }], ["GET", `/api/files/${f}`], ["DELETE", `/api/files/${f}`]]) eq((await c(m, u, b)).s, 404, `${m} ${u}`);
    eq((await c("POST", `/api/notes/${n}/files`, png, IMG)).s, 404); eq((await c("PUT", "/api/note-items/1", { done: 1 })).s, 404);
  }
  assert.ok(!(await boss("GET", "/api/activity")).t.includes("SECRET")); eq((await x.as()("GET", `/api/notes/${n}`)).s, 401);
});
test("sharing: with one person, with everyone, and back to private", async () => {
  const n = ok(await sara("POST", "/api/notes", { body: "before sharing" })).id; let v = ok(await sara("GET", `/api/notes/${n}`)).version;
  v = ok(await sara("PUT", `/api/notes/${n}`, { base: "before sharing", version: v, body: "" })).version; v = ok(await sara("PUT", `/api/notes/${n}`, { base: "", version: v, body: "shared text" })).version;
  eq((await sara("PUT", `/api/notes/${n}/share`, { share: "some", people: [] })).s, 400); ok(await sara("PUT", `/api/notes/${n}/share`, { share: "some", people: [omar.id], can_edit: 0 }));
  eq((await nancy("GET", `/api/notes/${n}`)).s, 404); const o = ok(await omar("GET", `/api/notes/${n}`)); eq(o.edit, false); eq(o.old, 0); eq((await omar("PUT", `/api/notes/${n}`, { title: "x" })).s, 403); ok(await omar("POST", `/api/notes/${n}/comments`, { body: "nice" }));
  assert.ok(ok(await omar("GET", "/api/notifications")).some((k) => JSON.stringify(k).includes(`#/note/${n}`)));
  ok(await sara("PUT", `/api/notes/${n}/share`, { share: "team", can_edit: 1 })); ok(await nancy("PUT", `/api/notes/${n}`, { title: "Ideas" })); eq((await omar("GET", `/api/notes/${n}/old`)).s, 403); assert.ok(ok(await sara("GET", `/api/notes/${n}/old`)).some((k) => k.body === "before sharing"));
  eq((await boss("DELETE", `/api/notes/${n}`)).s, 403); eq((await nancy("PUT", `/api/notes/${n}/share`, { share: "me" })).s, 403); eq((await nancy("PUT", `/api/notes/${n}`, { tag: "x" })).s, 403);
  ok(await sara("PUT", `/api/notes/${n}/share`, { share: "me" })); eq((await omar("GET", `/api/notes/${n}`)).s, 404); eq((await nancy("GET", `/api/notes/${n}`)).s, 404);
});
test("saving on top of someone else's change keeps both", async () => {
  const n = ok(await sara("POST", "/api/notes", { body: "a\nb", share: "team" })).id, v = ok(await sara("GET", `/api/notes/${n}`)).version;
  ok(await omar("PUT", `/api/notes/${n}`, { base: "a\nb", version: v, body: "a\nb\nomar" })); const r = ok(await sara("PUT", `/api/notes/${n}`, { base: "a\nb", version: v, body: "sara\na\nb" })); eq(r.body, "sara\na\nb\nomar"); eq(ok(await omar("GET", `/api/notes/${n}`)).body, r.body);
  eq((await sara("PUT", `/api/notes/${n}`, { base: "", version: 1, body: "x".repeat(20001) })).s, 400); eq((await sara("PUT", `/api/notes/${n}`, { color: 9 })).s, 400);
});
test("deleting a note removes its files; a team note of someone who left can be removed by management", async () => {
  const n = ok(await omar("POST", "/api/notes", { body: "bye", share: "team" })).id; ok(await omar("POST", `/api/notes/${n}/files`, png, IMG)); const p = x.app.db.one("SELECT path FROM files WHERE note_id=?", n).path, at = path.join(x.dir, "files", p); assert.ok(fs.existsSync(at));
  const own = ok(await omar("POST", "/api/notes", { body: "mine only" })).id; ok(await boss("PUT", `/api/users/${omar.id}`, { username: "omar", name_ar: "o", name_en: "o", level: "employee", jobs: [], active: 0 })); eq((await sara("DELETE", `/api/notes/${n}`)).s, 403); ok(await boss("DELETE", `/api/notes/${n}`)); assert.ok(!fs.existsSync(at)); eq((await boss("DELETE", `/api/notes/${own}`)).s, 404);
  eq((await sara("GET", `/api/people/${omar.id}`)).s, 404); ok(await boss("GET", `/api/people/${omar.id}`));
});
test("a person's page: only they change it, the phone shows only if they want, no pay on it", async () => {
  ok(await sara("PUT", "/api/me/profile", { about: "hi", skills: "a, b، a", t1: "Site", u1: "https://example.com", show_phone: 0 })); eq((await sara("PUT", "/api/me/profile", { u1: "javascript:alert(1)" })).s, 400);
  const o = await x.person("lina", "employee"); let p = ok(await o("GET", `/api/people/${sara.id}`)); eq(p.phone, ""); assert.deepEqual(p.skills, ["a", "b"]); assert.ok(!/salary|rate|cost|username/.test(JSON.stringify(p))); eq(ok(await nancy("GET", `/api/people/${sara.id}`)).phone, "0944000001");
  ok(await sara("PUT", "/api/me/profile", { about: "hi", show_phone: 1 })); eq(ok(await o("GET", `/api/people/${sara.id}`)).phone, "0944000001");
  eq((await sara("POST", "/api/me/photo", png, { "Content-Type": "image/svg+xml" })).s, 400); ok(await sara("POST", "/api/me/photo", png, IMG)); const g = await o("GET", `/api/people/${sara.id}/photo`); eq(g.s, 200); eq(g.r.headers.get("content-type"), "image/png"); assert.ok(ok(await o("GET", "/api/boot")).users.find((u) => u.id === sara.id).photo >= 1);
  const f = ok(await sara("POST", "/api/me/work", png, IMG)).id; eq((await o("GET", `/api/files/${f}`)).s, 200); eq((await o("DELETE", `/api/files/${f}`)).s, 403); eq((await boss("DELETE", `/api/files/${f}`)).s, 403); ok(await sara("DELETE", `/api/files/${f}`)); ok(await sara("DELETE", "/api/me/photo")); eq((await o("GET", `/api/people/${sara.id}/photo`)).s, 404);
});
test("taken back: its words leave other people's notifications", async () => {
  const n = ok(await sara("POST", "/api/notes", { body: "TOPSECRET line" })).id; ok(await sara("PUT", `/api/notes/${n}/share`, { share: "team" })); const has = () => x.app.db.one("SELECT COUNT(*) n FROM notifications WHERE url=?", `#/note/${n}`).n; assert.ok(has() > 0);
  ok(await sara("PUT", `/api/notes/${n}/share`, { share: "me" })); eq(has(), 0);
});
