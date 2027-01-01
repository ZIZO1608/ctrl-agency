import crypto from "node:crypto";
export const TZ = process.env.APP_TZ || "Asia/Damascus";
export const fail = (status, message, code) => Object.assign(new Error(message), { status, code, expose: true });
// messages go to the screen, so each one carries both languages: "ar|en"
export const bad = (ar, en) => fail(400, `${ar}|${en}`);
export const iso = () => new Date().toISOString();
export const token = (n = 24) => crypto.randomBytes(n).toString("base64url");
export const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

/* the agency's own clock: dates are stored as local YYYY-MM-DD and HH:MM */
const partsFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function local(at = new Date()){
  const p = Object.fromEntries(partsFmt.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, month: `${p.year}-${p.month}` };
}
// digits from an Arabic or Persian keyboard, as 0-9
export const latin = (s) => String(s).replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (x) => String(x.charCodeAt(0) & 15));
// a task back from "on hold" gets the days it waited, and is never late the moment it returns
export const waited = (t, d) => (t.hold && t.hold_on && t.due <= d ? [d, addDays(t.due, Math.round((Date.parse(d) - Date.parse(t.hold_on)) / 864e5))].sort()[1] : t.due);
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (m, n) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
export const monthDays = (m) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
export const weekday = (d) => new Date(d + "T12:00:00Z").getUTCDay();
export const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/* input checks: nothing from the browser reaches the database without one of these */
// a field is named "عربي / English": each language gets its own half
export const half = (n, i) => String(n).split(" / ")[i] ?? n;
const missing = (n) => bad(`الحقل "${half(n, 0)}" مطلوب`, `"${half(n, 1)}" is required`);
const wrong = (n) => bad(`القيمة غير صحيحة: ${half(n, 0)}`, `Not valid: ${half(n, 1)}`);
export const V = {
  str(v, n, { max = 200, req = false } = {}){
    if (v === undefined || v === null) v = "";
    if (typeof v !== "string" && typeof v !== "number") throw wrong(n);
    v = String(v).replace(/\u0000/g, "").trim();
    if (!v) { if (req) throw missing(n); return ""; }
    if (v.length > max) throw bad(`النص طويل جداً: ${half(n, 0)}`, `Too long: ${half(n, 1)}`);
    return v;
  },
  int(v, n, { min = 0, max = 1e9, req = true, def = null } = {}){
    if (v === undefined || v === null || v === "") { if (req) throw missing(n); return def; }
    const x = Number(v);
    if (!Number.isInteger(x) || x < min || x > max) throw wrong(n);
    return x;
  },
  num(v, n, { min = 0, max = 1e9, req = true, def = null } = {}){
    if (v === undefined || v === null || v === "") { if (req) throw missing(n); return def; }
    const x = Number(v);
    if (!Number.isFinite(x) || x < min || x > max) throw wrong(n);
    return x;
  },
  // money typed as 12.5 becomes 1250 cents; more than 2 decimals is refused, never rounded silently
  cents(v, n, { min = 0, max = 1e8, req = true } = {}){
    if (v === undefined || v === null || v === "") { if (req) throw missing(n); return 0; }
    if (!/^-?\d+(\.\d{1,2})?$/.test(String(v).trim())) throw wrong(n);
    const c = Math.round(Number(v) * 100);
    if (c < min * 100 || c > max * 100) throw wrong(n);
    return c;
  },
  date(v, n, { req = true } = {}){
    if (!v) { if (req) throw missing(n); return null; }
    if (!/^20\d\d-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v + "T12:00:00Z").toISOString().slice(0, 10) !== v) throw wrong(n);
    return v;
  },
  month(v, n){ if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(v || "")) throw wrong(n); return v; },
  time(v, n, { req = true } = {}){ if (!v) { if (req) throw missing(n); return null; } if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw wrong(n); return v; },
  one(v, list, n, def){ if ((v === undefined || v === "" || v === null) && def !== undefined) return def; if (!list.includes(v)) throw wrong(n); return v; },
  url(v, n, { req = false } = {}){
    v = V.str(v, n, { max: 1500, req });
    if (!v) return "";
    if (!/^https?:\/\//i.test(v)) v = "https://" + v;
    let u; try { u = new URL(v); } catch { throw wrong(n); }
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw wrong(n);
    return u.href;
  },
  email(v, n){ v = V.str(v, n, { max: 200 }).toLowerCase(); if (v && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(v)) throw wrong(n); return v; },
  phone(v, n){ v = latin(V.str(v, n, { max: 40 })); if (v && !/^[+\d][\d\s().-]{5,}$/.test(v)) throw wrong(n); return v; }
};

/* when a piece was handed in: the last move before management accepted it, if that move was "sent for review", or else the moment it was accepted. Something sent early, returned and never sent again was not handed in early, and waiting for the client never counts */
const moved = `a.entity='task' AND a.entity_id=t.id AND a.action='move'`;
const accepted = `(SELECT MIN(a.id) FROM activity a WHERE ${moved} AND (a.detail LIKE '%> 3' OR a.detail LIKE '%> 4'))`;
export const SENT = `COALESCE((SELECT CASE WHEN a.detail LIKE '%> 2' THEN a.at END FROM activity a WHERE ${moved} AND a.id < COALESCE(${accepted}, 9e15) ORDER BY a.id DESC LIMIT 1), (SELECT x.at FROM activity x WHERE x.id=${accepted}))`;
