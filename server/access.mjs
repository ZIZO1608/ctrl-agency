/*
  Who can open what. Every page and action behind the login belongs to one switch below, and the server checks it on each request.
  A person gets the switches of their role, plus or minus what was changed for them alone.
*/
import { V, bad, fail, iso } from "./util.mjs";

export const KEYS = ["tasks", "plan", "shoots", "clients", "team", "prices", "money", "profit", "settings", "users", "leads"];
// the ready-made roles never change. "dev" (backups, errors) is not a switch: it always and only belongs to a system manager
const FIXED = { employee: [], admin: KEYS.filter((k) => k !== "leads"), manager: [...KEYS, "dev"] };
const list = (s) => { try { const x = JSON.parse(s); return Array.isArray(x) ? x.filter((k) => KEYS.includes(k)) : []; } catch { return []; } };
export const extrasOf = (u) => { try { const x = JSON.parse(u.extra || "{}"); return Object.fromEntries(Object.entries(x).filter(([k, v]) => KEYS.includes(k) && (v === 0 || v === 1))); } catch { return {}; } };

export function makeAccess(db){
  const known = new WeakMap();
  const base = (u) => (u.level === "employee" && u.role_id ? list((db.one("SELECT can FROM roles WHERE id=?", u.role_id) || {}).can) : FIXED[u.level] || []);
  function of(u){
    if (!u) return new Set(); if (known.has(u)) return known.get(u);
    const s = new Set(base(u)); if (u.level !== "manager") for (const [k, v] of Object.entries(extrasOf(u))) v ? s.add(k) : s.delete(k);
    if (!(s.has("prices") && s.has("money"))) s.delete("profit");   // the profit pages are made of prices, pay and cash, so they never open alone
    known.set(u, s); return s;
  }
  // can(u, "money") · can(u, "money", "prices") = any of them
  const can = (u, ...k) => { const s = of(u); return k.some((x) => s.has(x)); };
  // everyone working now who has one of these switches: who a notification goes to
  const who = (...k) => db.all("SELECT * FROM users WHERE active=1 ORDER BY id").filter((u) => can(u, ...k)).map((u) => u.id);
  // nobody hands out, or takes over, more than they have themselves
  const covers = (u, keys) => u.level === "manager" || [...keys].every((k) => of(u).has(k));
  const manages = (u, x) => u.level === "manager" || (x.level !== "manager" && covers(u, of(x)));
  // what a level on a route means: "staff" is anyone signed in, "a|b" is any of these switches
  const allows = (u, level) => level === "staff" || can(u, ...level.split("|"));
  // a link or a temporary password is a key to someone's account. It works only while whoever made it may still manage that account
  const trust = (by, x) => { if (by == null) return true; const u = db.one("SELECT * FROM users WHERE id=? AND active=1", by); return !!u && (u.id === x.id || (can(u, "users") && manages(u, x))); };
  return { of, can, who, covers, manages, allows, base, trust, FIXED };
}

/* ---- roles made by the agency ---- */
export const PROFIT = () => bad("الأرباح تحتاج الأسعار والفواتير معها", "Profit needs prices and invoices with it");
export const OWN_PAY = () => bad("أجرك يحدده شخص آخر", "Someone else has to set your own pay");
// what was on the screen when someone started changing it. If another person changed it since, the older page must not undo that
export const stale = () => fail(409, "غيّر شخص آخر هذه الصلاحيات قبلك. تراجع عن تعديلك وابدأ من الصفحة الجديدة.|Someone else changed this access before you. Undo your change and start again from the new page.", "stale");
export function roleRoutes({ on, db, access, broadcast, lost, h: { id, row, no } }){
  const { all, one, run, insert, update, tx, log } = db, { covers } = access;
  const holders = (r) => all("SELECT * FROM users WHERE role_id=?", r.id), may = (u, r) => covers(u, list(r.can)) && u.role_id !== r.id && holders(r).every((x) => access.manages(u, x));
  const mark = (r) => [r.can, r.name_ar, r.name_en].join("|");
  const out = (r, by) => ({ id: r.id, mark: mark(r), lock: !may(by, r), name: { ar: r.name_ar, en: r.name_en }, can: list(r.can), n: one("SELECT COUNT(*) n FROM users WHERE role_id=? AND active=1", r.id).n });
  const roles = (by) => all("SELECT * FROM roles ORDER BY id").map((r) => out(r, by));
  const read = (c, skip = 0) => {
    const keys = Array.isArray(c.b.can) ? KEYS.filter((k) => c.b.can.includes(k)) : []; if (!covers(c.user, keys)) throw no(); if (keys.includes("profit") && !(keys.includes("prices") && keys.includes("money"))) throw PROFIT();
    const r = { name_ar: V.str(c.b.name_ar, "الاسم بالعربي / Arabic name", { max: 40, req: true }), name_en: V.str(c.b.name_en, "الاسم بالإنكليزي / English name", { max: 40, req: true }), can: JSON.stringify(keys) };
    if (one("SELECT 1 FROM roles WHERE id<>? AND (name_ar=? OR name_en=? COLLATE NOCASE)", skip, r.name_ar, r.name_en)) throw bad("يوجد دور بهذا الاسم", "There is already a role with this name"); return r;
  };
  // changing your own role could lock you out, or hand you more than you were given
  const mine = (c) => { const r = row("roles", id(c)); if (!covers(c.user, list(r.can))) throw no(); if (c.user.role_id === r.id) throw bad("هذا دورك أنت، يغيّره شخص آخر", "This is your own role, someone else has to change it"); if (!may(c.user, r)) throw no(); return r; };
  on("GET", "/api/roles", "users", (c) => roles(c.user));
  on("POST", "/api/roles", "users", (c) => { if (one("SELECT COUNT(*) n FROM roles").n >= 30) throw bad("30 دوراً كحد أقصى", "30 roles at most"); const r = read(c), i = insert("roles", { ...r, created_at: iso() }); log(c.user, "create", "role", i, r.name_en); broadcast("access"); return { id: i }; });
  on("PUT", "/api/roles/:id", "users", (c) => tx(() => {
    const o = mine(c); if (c.b.mark !== undefined && c.b.mark !== mark(o)) throw stale();
    const r = read(c, o.id), was = list(o.can), now = list(r.can), had = holders(o).map((u) => [u.id, access.of(u)]); update("roles", o.id, r); for (const [i, k] of had) { const now = access.of(row("users", i)); if (now.size > k.size && !access.manages(c.user, row("users", i))) throw no(); lost(i, k); }
    const add = now.filter((k) => !was.includes(k)), cut = was.filter((k) => !now.includes(k)); log(c.user, "edit", "role", o.id, [r.name_en, ...add.map((k) => `+${k}`), ...cut.map((k) => `-${k}`)].join(" ")); broadcast("access"); return {};
  }));
  on("DELETE", "/api/roles/:id", "users", (c) => tx(() => { const r = mine(c); if (one("SELECT 1 FROM users WHERE role_id=? AND active=1", r.id)) throw bad("يوجد أشخاص بهذا الدور. انقلهم إلى دور آخر أولاً.", "People still have this role. Move them to another one first."); const had = holders(r).map((u) => [u.id, access.of(u)]); run("UPDATE users SET role_id=NULL WHERE role_id=?", r.id); for (const [i, k] of had) lost(i, k); run("DELETE FROM roles WHERE id=?", r.id); log(c.user, "delete", "role", r.id, r.name_en); broadcast("access"); return {}; }));
  return { roles };
}
