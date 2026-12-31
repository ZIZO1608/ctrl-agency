/* Accounts: passwords, signed-in devices, one-time links, codes from a phone app (two-step) and the sign-in history. */
import crypto from "node:crypto";
import { promisify } from "node:util";
import qrcode from "qrcode-generator";
import { iso, sha, token, fail, bad } from "./util.mjs";
import { easy } from "../public/easy.js";
const scrypt = promisify(crypto.scrypt);
const DAYS = 30, SHORT = 12 * 3600e3, P = { N: 16384, r: 8, p: 1 }, LINK_DAYS = { join: 7, reset: 1 };

export async function hashPassword(p){ const s = crypto.randomBytes(16); return `${s.toString("base64")}:${(await scrypt(p, s, 64, P)).toString("base64")}`; }
// a stored value that no password fits, until the person chooses one
export const noPassword = () => `${crypto.randomBytes(16).toString("base64")}:${crypto.randomBytes(64).toString("base64")}`;
async function matches(p, h){ const [s, k] = h.split(":").map((x) => Buffer.from(x, "base64")); return crypto.timingSafeEqual(k, await scrypt(p, s, 64, P)); }
export function goodPassword(p, username = ""){
  if (typeof p !== "string" || p.length < 8 || p.length > 200) throw bad("كلمة السر 8 أحرف على الأقل", "The password needs at least 8 characters");
  const e = easy(p, username); if (e === "easy") throw bad("كلمة السر هذه سهلة التخمين. اختر ثلاث كلمات لا علاقة بينها مثلاً.", "This password is easy to guess. Three unrelated words work well.");
  if (e) throw bad("لا تستعمل اسم المستخدم ككلمة سر", "Don't use your username as the password");
  return p;
}
const DUMMY = await hashPassword("no-such-user");

/* the name of a device as people know it. Nothing else about it is kept */
export function deviceName(ua){
  ua = String(ua || ""); const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg(A|iOS)?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return [os, br].filter(Boolean).join(", ");
}

/* six-digit codes that change every 30 seconds (RFC 6238), as Google Authenticator and similar apps make them */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const base32 = (buf) => { let bits = "", o = ""; for (const b of buf) bits += b.toString(2).padStart(8, "0"); for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)]; return o; };
const un32 = (s) => { let bits = ""; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, "0"); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
export function codeAt(secret, step){ const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac("sha1", un32(secret)).update(n).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); }
export const stepNow = () => Math.floor(Date.now() / 30e3);
// a phone clock may be half a minute off. Returns the step the code belongs to, so the same code can't be used twice
const stepOf = (secret, code, after = 0) => { const now = stepNow(); for (const s of [now, now - 1, now + 1]) if (s > after && codeAt(secret, s) === code) return s; return 0; };
const qr = (text) => { const q = qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return { n, d }; };
const digits = (v) => String(v || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[\s-]/g, "").toLowerCase();

export function makeAuth(db){
  const tries = new Map(), fresh = new Map();   // fresh: two-step keys shown but not confirmed yet
  const key = (...k) => k.join("|");
  function check(k, max){ const t = tries.get(k); if (t && Date.now() - t.first < 15 * 60e3 && t.n >= max) throw fail(429, "محاولات كثيرة، جرّب بعد 15 دقيقة|Too many tries. Wait 15 minutes."); }
  function miss(k){ const t = tries.get(k); if (!t || Date.now() - t.first > 15 * 60e3) tries.set(k, { first: Date.now(), n: 1 }); else t.n++; if (tries.size > 10000) for (const [x, v] of tries) if (Date.now() - v.first > 15 * 60e3) tries.delete(x); }
  function issue(user, { keep = true, device = "", ip = "" } = {}){
    const t = token(32); db.insert("sessions", { hash: sha(t), user_id: user.id, expires: Date.now() + (keep ? DAYS * 864e5 : SHORT), created_at: iso(), device, ip, seen: iso(), keep: keep ? 1 : 0 });
    db.run("DELETE FROM sessions WHERE expires < ?", Date.now()); db.run("DELETE FROM push_subs WHERE session IS NOT NULL AND session NOT IN (SELECT hash FROM sessions)"); return t;
  }
  /* history of sign-ins. dev is a random mark kept by the browser, so a new device can be told from a known one */
  function record(user_id, ok, { device = "", ip = "", dev = "" }, how = "password"){
    const known = !ok || !!db.one("SELECT 1 FROM logins WHERE user_id=? AND ok=1 AND dev=?", user_id, sha(dev));
    db.insert("logins", { user_id, ok: ok ? 1 : 0, how, device, ip, dev: dev ? sha(dev) : "", at: iso() }); // the last sign-in of every device stays, so a new one is still noticed after a long time
    db.run("DELETE FROM logins WHERE (at<? OR id<(SELECT MAX(id) FROM logins)-5000) AND id NOT IN (SELECT MAX(id) FROM logins WHERE ok=1 GROUP BY user_id,dev)", new Date(Date.now() - 180 * 864e5).toISOString()); return known;
  }
  // the second step, for accounts that turned it on: a code from the app, or one of the saved codes (each works once)
  function second(u, code){
    if (!u.totp) return ""; code = digits(code); if (!code) return "need";
    const k = key("2", u.id); check(k, 10); miss(k);
    if (/^\d{6}$/.test(code)) { const s = stepOf(u.totp, code, u.totp_step); if (s && Number(db.run("UPDATE users SET totp_step=? WHERE id=? AND totp_step<?", s, u.id, s).changes)) { tries.delete(k); return "app"; } }
    else if (Number(db.run("DELETE FROM backup_codes WHERE user_id=? AND hash=?", u.id, sha(u.id + code)).changes)) { tries.delete(k); return "backup"; }
    return "bad";
  }
  const BAD_CODE = () => fail(400, "الرمز غير صحيح أو استُعمل من قبل. انتظر الرمز التالي.|That code is wrong or already used. Wait for the next one.", "code");
  const usable = (l) => { const u = l && l.expires > Date.now() && db.one("SELECT * FROM users WHERE id=? AND active=1", l.user_id); if (!u || !api.trust(l.created_by, u)) throw fail(410, "انتهت صلاحية هذا الرابط أو استُعمل من قبل. اطلب رابطاً جديداً من الإدارة.|This link has expired or was already used. Ask management for a new one.", "link"); return u; };
  const api = {
    DAYS, issue, check, miss, key, record, trust: () => true,   // replaced in index.mjs by the check in access.mjs
    // a try is counted before the slow check, so many at once can't slip past the limit
    async login({ username, password, code, keep }, who){
      const name = String(username || "").trim().toLowerCase(), a = key("ip", who.ip), b = key("u", name, who.ip);
      check(a, 40); check(b, 8); miss(a); miss(b);
      const was = db.one("SELECT * FROM users WHERE username=? AND active=1", name), ok = await matches(String(password || "").slice(0, 200), was ? was.pass : DUMMY);
      // the check takes a moment: a password replaced or an account switched off meanwhile must not get in
      const u = ok && was ? db.one("SELECT * FROM users WHERE id=? AND active=1 AND pass=?", was.id, was.pass) : was;
      if (!u || !ok) { record(u ? u.id : null, 0, who); throw fail(401, "اسم المستخدم أو كلمة السر غير صحيحة|Wrong username or password"); }
      const how = second(u, code); if (how === "bad") { record(u.id, 0, who, "code"); throw BAD_CODE(); }
      tries.delete(b); const t = tries.get(a); if (t) t.n--;
      if (how === "need") return { need: "code" };
      if (u.must_change) api.temp(u);
      return { user: u, how, known: record(u.id, 1, who, how || "password"), token: issue(u, { ...who, keep }) };
    },
    // a password someone else typed stops working with the person who typed it, or once the account can open more than they can
    temp(u){ if (!api.trust(u.pass_by, u)) throw fail(401, "كلمة السر المؤقتة لم تعد تعمل. اطلب غيرها من الإدارة.|This temporary password no longer works. Ask management for a new one."); },
    async verify(user, password){ const k = key("pw", user.id); check(k, 8); miss(k); if (!(await matches(String(password || "").slice(0, 200), user.pass))) throw bad("كلمة السر الحالية غير صحيحة", "The current password is wrong"); tries.delete(k); },
    // someone who keeps using the system stays logged in, unless they asked not to be remembered
    kept: (t) => { const s = db.one("SELECT keep FROM sessions WHERE hash=?", sha(t)); return !!(s && s.keep); },
    renew(t){ const h = sha(t), s = db.one("SELECT keep FROM sessions WHERE hash=?", h); if (!s) return false; db.run("UPDATE sessions SET expires=? WHERE hash=?", Date.now() + (s.keep ? DAYS * 864e5 : SHORT), h); return !!s.keep; },
    user(t){ if (!t) return null; return db.one("SELECT u.*, s.seen session_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.active=1", sha(t), Date.now()) || null; },
    seen(t, user, who){ if (user.session_seen && Date.now() - Date.parse(user.session_seen) < 5 * 60e3) return; db.run("UPDATE sessions SET seen=?, ip=?, device=? WHERE hash=?", iso(), who.ip, who.device, sha(t)); },
    // notifications stop together with the login they were turned on from
    out(t){ if (t) { db.run("DELETE FROM push_subs WHERE session=?", sha(t)); db.run("DELETE FROM sessions WHERE hash=?", sha(t)); } },
    outAll(id, keep){ const k = keep ? sha(keep) : ""; db.run("DELETE FROM push_subs WHERE user_id=? AND session IS NOT ?", id, k); db.run("DELETE FROM sessions WHERE user_id=? AND hash<>?", id, k); },
    devices: (id, t) => db.all("SELECT s.hash,s.device,s.ip,s.seen,s.created_at,EXISTS (SELECT 1 FROM push_subs p WHERE p.session=s.hash) push FROM sessions s WHERE s.user_id=? AND s.expires>? ORDER BY s.seen DESC", id, Date.now()).map(({ hash, ...s }) => ({ id: hash.slice(0, 16), ...s, here: hash === sha(t) })),
    outOne(id, part){ const s = /^[0-9a-f]{16}$/.test(part) && db.one("SELECT hash FROM sessions WHERE user_id=? AND substr(hash,1,16)=?", id, part); if (s) { db.run("DELETE FROM push_subs WHERE session=?", s.hash); db.run("DELETE FROM sessions WHERE hash=?", s.hash); } },

    /* one-time links: joining with an invitation, or choosing a new password. Only the newest one of a person works */
    link(user, by, kind = user.joined_at ? "reset" : "join"){
      const t = token(24); db.run("DELETE FROM links WHERE user_id=?", user.id); db.insert("links", { hash: sha(t), user_id: user.id, kind, expires: Date.now() + LINK_DAYS[kind] * 864e5, created_by: by ? by.id : null, created_at: iso() }); return { token: t, kind, days: LINK_DAYS[kind] };
    },
    // links that person holds, and links they made for others
    dropLinks(id){ db.run("DELETE FROM links WHERE user_id=? OR created_by=?", id, id); },
    opened(t){ const l = db.one("SELECT * FROM links WHERE hash=?", sha(t)), u = usable(l); return { kind: l.kind, username: u.username, name: { ar: u.name_ar, en: u.name_en }, lang: u.lang, code: !!u.totp }; },
    async useLink(t, { password, code, lang }, who){
      const h = sha(t); let u = usable(db.one("SELECT * FROM links WHERE hash=?", h)); goodPassword(password, u.username);
      if (u.totp) { const s = second(u, code); if (s === "need" || s === "bad") throw s === "need" ? bad("اكتب الرمز من تطبيق الرموز", "Type the code from your authenticator app") : BAD_CODE(); }
      const pass = await hashPassword(password);
      return db.tx(() => {
        const l = db.one("SELECT * FROM links WHERE hash=?", h); u = usable(l); db.run("DELETE FROM links WHERE user_id=?", u.id);
        db.update("users", u.id, { pass, must_change: 0, joined_at: u.joined_at || iso(), ...(["ar", "en"].includes(lang) ? { lang } : {}) }); api.outAll(u.id);
        record(u.id, 1, who, l.kind); return { user: u, kind: l.kind, token: issue(u, who) };
      });
    },

    /* two-step: the key is saved only after a first code proves the app has it */
    twoStart(u){ const secret = base32(crypto.randomBytes(20)); fresh.set(u.id, { secret, at: Date.now() }); const name = encodeURIComponent(`CTRL:${u.username}`); return { secret, qr: qr(`otpauth://totp/${name}?secret=${secret}&issuer=CTRL`) }; },
    twoOn(u, code){
      const f = fresh.get(u.id); if (!f || Date.now() - f.at > 15 * 60e3) throw bad("مرّ وقت طويل، ابدأ من جديد", "That took too long, start again"); const k = key("2", u.id); check(k, 10); miss(k);
      const s = stepOf(f.secret, digits(code)); if (!s) throw BAD_CODE(); tries.delete(k); fresh.delete(u.id); db.update("users", u.id, { totp: f.secret, totp_step: s }); return api.codes(u.id);
    },
    twoOff(id){ db.update("users", id, { totp: null, totp_step: 0 }); db.run("DELETE FROM backup_codes WHERE user_id=?", id); },
    // shown once, kept only as fingerprints
    codes(id){ db.run("DELETE FROM backup_codes WHERE user_id=?", id); return Array.from({ length: 8 }, () => { const c = base32(crypto.randomBytes(5)).toLowerCase(); db.run("INSERT INTO backup_codes VALUES(?,?)", id, sha(id + c)); return `${c.slice(0, 4)}-${c.slice(4)}`; }); }
  };
  return api;
}
