import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { createApp } from "../server/index.mjs";
export const PRICES = { packages: [{ name: "Basic", price: 100, posts: 4, reels: 2, stories: 0, shoots: 1, details: "" }], services: [{ name_ar: "ريل", name_en: "Reel", price: 30 }, { name_ar: "بوست", name_en: "Social media post", price: 10 }], prints: [{ name: "Flyer", unit: "piece", cost: 0.12, design: 5 }] };
export async function boot(opt = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctrl-")), pushed = [];
  const app = createApp({ dir, setupCode: "code-1234", send: async (s, p) => { pushed.push(JSON.parse(p)); }, ...opt });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${app.server.address().port}`;
  const as = () => { let cookie = ""; const jar = new Map(), call = async (m, u, b, h = {}) => { const raw = b instanceof Buffer; const r = await fetch(base + u, { method: m, headers: { cookie, ...(m === "GET" ? {} : { "x-ctrl": "1", ...(raw ? {} : { "Content-Type": "application/json" }) }), ...h }, body: m === "GET" ? undefined : raw ? b : JSON.stringify(b || {}) }); for (const x of r.headers.getSetCookie()) { const [k, v] = x.split(";")[0].split("="); v ? jar.set(k, v) : jar.delete(k); } cookie = [...jar].map((x) => x.join("=")).join("; "); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j, r, t }; }; call.cookie = () => cookie; return call; };
  const boss = as(); await boss("POST", "/api/setup", { code: "code-1234", username: "boss", password: "long-pass-1", name_ar: "المدير", name_en: "Manager" });
  const person = async (name, level, jobs = [], more = {}) => { const r = await boss("POST", "/api/users", { username: name, name_ar: name, name_en: name, level, jobs, invite: 1, ...more }); const c = as(); await c("POST", "/api/link/use", { token: r.j.link.token, password: "new-pass-99" }); c.id = r.j.id; return c; };
  return { app, dir, base, as, boss, person, pushed, async close() { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
