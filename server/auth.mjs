import crypto from "node:crypto";
import { promisify } from "node:util";
import { iso, sha, token, fail, bad } from "./util.mjs";
const scrypt = promisify(crypto.scrypt);
const DAYS = 30, P = { N: 16384, r: 8, p: 1 };

export async function hashPassword(p){ const s = crypto.randomBytes(16); return `${s.toString("base64")}:${(await scrypt(p, s, 64, P)).toString("base64")}`; }
async function matches(p, h){ const [s, k] = h.split(":").map((x) => Buffer.from(x, "base64")); return crypto.timingSafeEqual(k, await scrypt(p, s, 64, P)); }
export function goodPassword(p){ if (typeof p !== "string" || p.length < 8 || p.length > 200) throw bad("كلمة السر 8 أحرف على الأقل", "The password needs at least 8 characters"); return p; }
const DUMMY = await hashPassword("no-such-user");

export function makeAuth(db){
  const tries = new Map();
  const key = (...k) => k.join("|");
  function check(k, max){ const t = tries.get(k); if (t && Date.now() - t.first < 15 * 60e3 && t.n >= max) throw fail(429, "محاولات كثيرة، جرّب بعد 15 دقيقة|Too many tries. Wait 15 minutes."); }
  function miss(k){ const t = tries.get(k); if (!t || Date.now() - t.first > 15 * 60e3) tries.set(k, { first: Date.now(), n: 1 }); else t.n++; if (tries.size > 10000) for (const [x, v] of tries) if (Date.now() - v.first > 15 * 60e3) tries.delete(x); }
  function issue(user){ const t = token(32); db.insert("sessions", { hash: sha(t), user_id: user.id, expires: Date.now() + DAYS * 864e5, created_at: iso() }); db.run("DELETE FROM sessions WHERE expires < ?", Date.now()); return t; }
  return {
    DAYS, issue, check, miss, key,
    async login(username, password, ip){
      const a = key("ip", ip), b = key("u", String(username).toLowerCase(), ip);
      check(a, 40); check(b, 8);
      const u = db.one("SELECT * FROM users WHERE username=? AND active=1", String(username || "").trim());
      const ok = await matches(String(password || "").slice(0, 200), u ? u.pass : DUMMY);
      if (!u || !ok) { miss(a); miss(b); throw fail(401, "اسم المستخدم أو كلمة السر غير صحيحة|Wrong username or password"); }
      tries.delete(b); return { user: u, token: issue(u) };
    },
    async verify(user, password){ const k = key("pw", user.id); check(k, 8); if (!(await matches(String(password || "").slice(0, 200), user.pass))) { miss(k); throw bad("كلمة السر الحالية غير صحيحة", "The current password is wrong"); } },
    user(t){ if (!t) return null; return db.one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.active=1", sha(t), Date.now()) || null; },
    out(t){ if (t) db.run("DELETE FROM sessions WHERE hash=?", sha(t)); },
    outAll(id, keep){ db.run("DELETE FROM sessions WHERE user_id=? AND hash<>?", id, keep ? sha(keep) : ""); }
  };
}
