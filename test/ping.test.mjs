import test from "node:test"; import assert from "node:assert/strict"; import { boot } from "./helper.mjs";
const eq = assert.equal, ok = (r) => { assert.ok(r.s < 300, JSON.stringify(r.j)); return r.j; }, later = (ms = 60) => new Promise((r) => setTimeout(r, ms));

test("a chat message reaches the phone and the open screens of the people it is for, and nobody else", async (t) => {
  const x = await boot(); t.after(() => x.close()); const { boss, pushed, app, base } = x, a = await x.person("sami", "employee", ["editor"]), b = await x.person("lina", "employee", ["designer"]), me = ok(await boss("GET", "/api/boot")).user.id;
  const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "a".repeat(80), auth: "b".repeat(20) } });
  for (const [who, n] of [[a, "a"], [b, "b"], [boss, "boss"]]) ok(await who("POST", "/api/push", { sub: sub(n) }));
  const users = ok(await boss("GET", "/api/users")).users; assert.ok(users.every((u) => u.rings));
  const screen = async (who) => { const got = [], c = new AbortController(), r = await fetch(base + "/api/events", { headers: { cookie: who.cookie() }, signal: c.signal }); (async () => { const d = new TextDecoder(); let s = ""; try { for await (const k of r.body) { s += d.decode(k, { stream: true }); let i; while ((i = s.indexOf("\n\n")) >= 0) { const m = s.slice(0, i); s = s.slice(i + 2); if (m.startsWith("event: ping")) got.push(JSON.parse(m.split("data: ")[1])); } } } catch {} })(); t.after(() => c.abort()); return got; };
  const sa = await screen(a), sb = await screen(b), sm = await screen(boss);
  const dm = ok(await boss("POST", "/api/channels", { with: a.id })).id; pushed.length = 0;
  ok(await boss("POST", `/api/chat/${dm}`, { body: "hello <b>" })); await later();
  eq(pushed.length, 1); eq(pushed[0].to, a.id); eq(pushed[0].body, "hello <b>"); eq(pushed[0].url, `#/chat/${dm}`); eq(pushed[0].from, me); eq(pushed[0].n >= 1, true);
  eq(sa.length, 1); eq(sa[0].id, pushed[0].id); eq(sb.length + sm.length, 0);
  // muted is quiet, in a private chat too
  ok(await a("POST", `/api/chat/${dm}/mute`, { muted: true })); ok(await boss("POST", `/api/chat/${dm}`, { body: "again" })); await later(); eq(pushed.length, 1); eq(sa.length, 1);
  // a channel rings for everyone, says where and who; a muted one only when your name is in it
  const ch = ok(await a("GET", "/api/chat")).find((c) => c.kind === "team"); pushed.length = 0; ok(await a("POST", `/api/chat/${ch.id}`, { body: "done" })); await later();
  assert.deepEqual(pushed.map((p) => p.to).sort(), [me, b.id].sort()); eq(pushed[0].title, ch.name); assert.match(pushed[0].body, /^sami: done$/);
  ok(await b("POST", `/api/chat/${ch.id}/mute`, { muted: true })); pushed.length = 0; ok(await a("POST", `/api/chat/${ch.id}`, { body: "one more" })); ok(await a("POST", `/api/chat/${ch.id}`, { body: "@lina look" })); await later();
  eq(pushed.filter((p) => p.to === b.id).length, 1); assert.match(pushed.find((p) => p.to === b.id).body, /lina look/);
  // a file says what it is
  pushed.length = 0; ok(await boss("POST", `/api/chat/${ch.id}/files`, Buffer.from("x"), { "content-type": "image/png", "x-name": "a.png" })); await later(); assert.match(pushed.find((p) => p.to === a.id).body, /صورة|Photo/);
  // other notifications reach the open screen the same way
  sa.length = 0; ok(await a("POST", "/api/push/test")); await later(); eq(sa.length, 1); eq(sb.filter((p) => p.tag === "test").length, 0);
  eq(app.db.all("SELECT 1 FROM errors").length, 0);
});

test("a wrong address shows a page to a person and data to the system", async (t) => {
  const x = await boot(); t.after(() => x.close()); const see = (u, accept) => fetch(x.base + u, { headers: { accept } });
  const r = await see("/d/aaaaaaaaaaaaaaaaaaaa", "text/html,*/*"), h = await r.text(); eq(r.status, 404); assert.match(r.headers.get("content-type"), /html/); assert.match(h, /no longer works/);
  const q = await see("/%3Cscript%3E", "text/html"); eq(q.status, 404); assert.ok(!/<script>/.test(await q.text()));
  const j = await see("/api/nothing", "text/html"); assert.match(j.headers.get("content-type"), /json/);
});
