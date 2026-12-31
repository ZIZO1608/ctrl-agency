/*
  Photo sessions: the schedule of the month, who shoots, the price of each person on each session, and what was paid.
  Whoever plans the shoots sees every session, and whoever works with the money sees the pay. Anyone else sees only their own sessions and their own pay, never a client's price.
*/
import { OWN_PAY } from "./access.mjs";
import { bad, fail, iso, local, addDays, V } from "./util.mjs";

export function sessionRoutes({ on, db, money, notes, access, broadcast, h }){
  const { all, one, run, tx, insert, update, log } = db, { row, can, no, nf, shoot, shootsOut, holder, date, note, setPay } = h, { wages } = money;
  const PRICE = "السعر / Price", one$ = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
  const personOf = (key) => { const k = wages.split(key); if (!k || !one(`SELECT 1 FROM ${k.own ? "users" : "outsiders"} WHERE id=?`, k.id)) throw nf(); return { ...k, key: `${k.own ? "u" : "o"}${k.id}` }; };
  const may = (c) => { const p = personOf(c.p.key); if (!can(c.user, "money") && !(p.own && p.id === c.user.id)) throw nf(); return p; };

  /* ---- who is on a session, and for how much ---- */
  const outIn = (b) => [...new Set((Array.isArray(b.out) ? b.out : []).map((x) => V.int(x, "المصور / Photographer", { min: 1 })))].map((i) => row("outsiders", i));
  function setOut(shoot, b){
    if (b.out === undefined) return; const l = outIn(b), had = new Map(all("SELECT * FROM shoot_out WHERE shoot_id=?", shoot).map((x) => [x.out_id, x]));
    for (const o of l) if (!o.active && !had.has(o.id)) throw bad("هذا المصور لم يعد يعمل معنا", "This photographer no longer works with us");
    run("DELETE FROM shoot_out WHERE shoot_id=?", shoot); for (const o of l) insert("shoot_out", had.get(o.id) || { shoot_id: shoot, out_id: o.id, fee: o.rate });
  }
  // an empty price means the usual one
  function setFees(shoot, fees, by){
    if (!fees || typeof fees !== "object" || Array.isArray(fees)) throw bad("الأسعار غير صحيحة", "The prices are not valid");
    for (const [key, v] of Object.entries(fees)) {
      const k = wages.split(key); if (!k) throw bad("الأسعار غير صحيحة", "The prices are not valid"); const fee = v === "" || v === null ? null : V.cents(v, PRICE);
      if (k.own && k.id === by.id && by.level === "employee") { const x = one("SELECT fee FROM shoot_crew WHERE shoot_id=? AND user_id=?", shoot, k.id); if (x && x.fee !== fee) throw OWN_PAY(); }
      if (k.own) run("UPDATE shoot_crew SET fee=? WHERE shoot_id=? AND user_id=?", fee, shoot, k.id);
      else run("UPDATE shoot_out SET fee=COALESCE(?,(SELECT rate FROM outsiders WHERE id=out_id)) WHERE shoot_id=? AND out_id=?", fee, shoot, k.id);
    }
  }
  const clash = (s, out, skip = 0) => { const x = out.length && one(`SELECT s.start,s.end,c.name client,o.name FROM shoots s JOIN shoot_out k ON k.shoot_id=s.id JOIN outsiders o ON o.id=k.out_id JOIN clients c ON c.id=s.client_id WHERE s.status='planned' AND s.date=? AND s.id<>? AND s.start<? AND s.end>? AND k.out_id IN (${out.map(() => "?").join(",")}) LIMIT 1`, s.date, skip, s.end, s.start, ...out.map((o) => o.id)); return x ? { ar: `${x.name} عنده تصوير ${x.client} من ${x.start} إلى ${x.end}`, en: `${x.name} is at the ${x.client} shoot from ${x.start} to ${x.end}` } : null; };

  /* the pay lines of some sessions: one for each photographer; what was paid is known once the session is done */
  function pays(rows, u){
    const books = new Map(), of = (key, s) => { if (s.status !== "done") return null; if (!books.has(key)) books.set(key, new Map(wages.book(key).rows.map((r) => [r.id, r]))); return books.get(key).get(s.id); }, all$ = can(u, "money");
    return new Map(rows.map((s) => {
      const l = all("SELECT user_id,fee FROM shoot_crew WHERE shoot_id=?", s.id).filter((k) => all$ || k.user_id === u.id).map((k) => { const usual = wages.rates(k.user_id, s.date.slice(0, 7)).rate_shoot, key = `u${k.user_id}`, d = of(key, s); return { key, user_id: k.user_id, own: k.fee !== null, usual, fee: k.fee ?? usual, paid: d ? d.paid : 0 }; });
      const o = all$ ? all("SELECT k.out_id,k.fee,o.name,o.phone,o.rate FROM shoot_out k JOIN outsiders o ON o.id=k.out_id WHERE k.shoot_id=? ORDER BY o.id", s.id).map((k) => { const key = `o${k.out_id}`, d = of(key, s); return { key, out_id: k.out_id, name: k.name, phone: k.phone, own: true, usual: k.rate, fee: k.fee, paid: d ? d.paid : 0 }; }) : [];
      return [s.id, [...l, ...o]];
    }));
  }
  const withPay = (rows, u) => { const p = pays(rows, u); return shootsOut(rows).map((s) => ({ ...s, pay: p.get(s.id) })); };
  const payOf = (s, u) => pays([s], u).get(s.id);

  /* ---- people and balances ---- */
  const line = (p, m) => { const b = wages.book(p.key), l = b.rows.filter((r) => r.month === m); return { ...p, n: b.n, earned: b.earned, paid: b.paid, owed: b.owed, ahead: b.ahead, waiting: b.waiting, month: { n: l.length, earned: l.reduce((a, r) => a + r.fee, 0) } }; };
  const meOnly = (u) => wages.people().filter((p) => p.user_id === u.id);
  const PAYS = "SELECT e.id,e.date,e.usd,e.currency,e.amount,e.holder_id,e.note,e.got,e.payee_id,e.out_id,o.name FROM expenses e LEFT JOIN outsiders o ON o.id=e.out_id WHERE e.sessions=1 AND e.void=0";
  const payRow = (e, b) => ({ ...e, key: e.payee_id ? `u${e.payee_id}` : `o${e.out_id}`, ...(b ? {} : { holder_id: undefined }) });
  on("GET", "/api/sessions/:month", "staff", (c) => {
    const u = c.user, b = can(u, "money"), m = V.month(c.p.month, "month"), t = local(), mine = b || can(u, "shoots") ? "" : ` AND EXISTS (SELECT 1 FROM shoot_crew k WHERE k.shoot_id=s.id AND k.user_id=${u.id})`;
    const rows = withPay(all(`SELECT s.* FROM shoots s WHERE s.status<>'cancelled' AND s.date LIKE ?${mine} ORDER BY s.date,s.start`, `${m}-%`), u);
    const next = one(`SELECT s.* FROM shoots s WHERE s.status='planned' AND (s.date>?1 OR (s.date=?1 AND s.end>?2))${mine} ORDER BY s.date,s.start LIMIT 1`, t.date, t.time);
    const people = (b ? wages.people() : meOnly(u)).map((p) => line(p, m)).filter((p) => p.active || p.owed || p.month.n);
    return { month: m, rows, next: next ? withPay([next], u)[0] : null, people: b || people.some((p) => p.earned || p.paid || p.rate) ? people : [], owed: people.reduce((a, p) => a + p.owed, 0), waiting: people.reduce((a, p) => a + p.waiting, 0),
      pays: all(`${PAYS}${b ? "" : ` AND e.payee_id=${u.id}`} ORDER BY e.date DESC,e.id DESC LIMIT 40`).map((e) => payRow(e, b)) };
  });
  on("GET", "/api/photographers/:key", "staff", (c) => {
    const p = may(c), b = can(c.user, "money"), t = local(), base = wages.people().find((x) => x.key === p.key) || (() => { const u = row("users", p.id); return { key: p.key, user_id: u.id, name: "", phone: u.phone, rate: u.rate_shoot, active: u.active }; })();
    const rows = all(`SELECT s.* FROM shoots s JOIN ${p.own ? "shoot_crew" : "shoot_out"} k ON k.shoot_id=s.id WHERE k.${p.own ? "user_id" : "out_id"}=? AND s.status<>'cancelled' ORDER BY s.date DESC,s.start DESC LIMIT 300`, p.id);
    const who = p.own && row("users", p.id); return { person: { ...line(base, t.month), fix: b && (!who || (access.manages(c.user, who) && !(who.id === c.user.id && who.level === "employee"))) }, rows: withPay(rows, c.user).map((s) => ({ ...s, pay: s.pay.filter((x) => x.key === p.key) })), pays: all(`${PAYS} AND e.${p.own ? "payee_id" : "out_id"}=? ORDER BY e.date DESC,e.id DESC`, p.id).map((e) => payRow(e, b)) };
  });

  /* ---- photographers from outside the team; the usual price of anyone ---- */
  const tell = () => { broadcast("shoots"); broadcast("money"); broadcast("settings"); };
  const outsider = (b) => ({ name: V.str(b.name, "الاسم / Name", { max: 80, req: true }), phone: V.phone(b.phone, "الهاتف / Phone"), rate: V.cents(b.rate, PRICE, { req: false }) });
  on("POST", "/api/photographers", "shoots|money", (c) => { const o = outsider(c.b); if (!can(c.user, "money")) o.rate = 0; if (one("SELECT 1 FROM outsiders WHERE active=1 AND name=? COLLATE NOCASE", o.name)) throw bad("هذا المصور موجود من قبل", "This photographer is already on the list"); const i = insert("outsiders", { ...o, created_at: iso() }); log(c.user, "create", "photographer", i, o.name); tell(); return { id: i, key: `o${i}` }; });
  on("PUT", "/api/photographers/:key", "shoots|money", (c) => tx(() => {
    const p = personOf(c.p.key);
    if (p.own) { const u = row("users", p.id); if (!can(c.user, "money") || !access.manages(c.user, u)) throw no(); if (u.id === c.user.id && u.level === "employee") throw OWN_PAY(); const n = { ...u, rate_shoot: V.cents(c.b.rate, PRICE, { req: false }) }; update("users", u.id, { rate_shoot: n.rate_shoot }); setPay(u.id, n, !!u.active, !!u.active); log(c.user, "edit", "photographer", u.id, `${u.name_en} ${one$(n.rate_shoot)}`); }
    else { const o = outsider(c.b); if (!can(c.user, "money")) delete o.rate; update("outsiders", p.id, { ...o, active: c.b.active === undefined || Number(c.b.active) ? 1 : 0 }); log(c.user, "edit", "photographer", p.id, o.name); }
    tell(); return {};
  }));
  on("PUT", "/api/shoots/:id/fees", "money", (c) => tx(() => { const s = row("shoots", V.int(c.p.id, "id", { min: 1 })); setFees(s.id, c.b.fees, c.user); log(c.user, "price", "shoot", s.id, s.title); broadcast("shoots"); broadcast("money"); return {}; }));

  /* ---- paying: an expense from whoever holds the cash, kept apart from salaries ---- */
  on("POST", "/api/photographers/:key/pay", "money", (c) => tx(() => {
    const p = personOf(c.p.key), m = money.inUsd(c.b), b = wages.book(p.key), over = m.usd - b.owed;
    // a pound amount rounds to a few cents more or less than what is owed
    if (over > 5 && !c.b.force) throw fail(409, `المبلغ أكبر من المستحق (${one$(b.owed)}). تسجيل ${one$(over)} كدفعة مقدمة؟|This is more than what is owed (${one$(b.owed)}). Record ${one$(over)} as paid ahead?`, "over");
    const i = insert("expenses", { date: date(c.b), category: "salary", ...m, via: money.viaOf(c.b.via), payee_id: p.own ? p.id : null, out_id: p.own ? null : p.id, sessions: 1, got: p.own && p.id === c.user.id ? "yes" : null, holder_id: holder(c.b.holder_id, "دُفعت من / Paid by"), note: note(c.b), created_by: c.user.id, created_at: iso() });
    if (m.currency === "SYP") money.newRate(); log(c.user, "pay", "photographer", p.id, `${p.own ? row("users", p.id).name_en : row("outsiders", p.id).name} ${one$(m.usd)}`);
    if (p.own && p.id !== c.user.id) notes.notify([p.id], { ar: ["سُجّلت لك دفعة", `${one$(m.usd)} عن جلسات التصوير`], en: ["A payment was recorded for you", `${one$(m.usd)} for photo sessions`] }, "#/sessions/pay");
    broadcast("money"); return { id: i, owed: wages.book(p.key).owed };
  }));
  /* ---- both sides say so: the person on the shoot says they are coming, the photographer says the money arrived ---- */
  on("POST", "/api/shoots/:id/coming", "staff", (c) => tx(() => {
    const s = shoot(c), v = V.one(c.b.say, ["yes", "no"], "say"), k = one("SELECT coming FROM shoot_crew WHERE shoot_id=? AND user_id=?", s.id, c.user.id); if (!k) throw nf(); if (s.status !== "planned") throw bad("هذا التصوير انتهى", "This shoot is closed"); if (k.coming === v) return {};
    run("UPDATE shoot_crew SET coming=? WHERE shoot_id=? AND user_id=?", v, s.id, c.user.id); const cl = row("clients", s.client_id).name; log(c.user, v === "yes" ? "confirm" : "decline", "shoot", s.id, cl);
    // yes is seen on the session; no needs someone to act
    if (v === "no") notes.notify(notes.who("shoots").filter((x) => x !== c.user.id), { ar: [`${c.user.name_ar} لا يستطيع الحضور`, `${cl}، ${s.date} ${s.start}`], en: [`${c.user.name_en} can't come`, `${cl}, ${s.date} ${s.start}`] }, `#/shoot/${s.id}`); broadcast("shoots"); return {};
  }));
  on("POST", "/api/expenses/:id/got", "staff", (c) => tx(() => {
    const e = row("expenses", V.int(c.p.id, "id", { min: 1 })), v = V.one(c.b.say, ["yes", "no"], "say"); if (!e.sessions || e.void || e.payee_id !== c.user.id) throw nf(); if (e.got === v) return {};
    update("expenses", e.id, { got: v }); log(c.user, v === "yes" ? "received" : "not-received", "expense", e.id, one$(e.usd));
    if (v === "no") notes.notify([...new Set([...notes.who("money"), e.holder_id])].filter((x) => x !== c.user.id), { ar: [`${c.user.name_ar}: لم تصلني الدفعة`, `${one$(e.usd)}، ${e.date}`], en: [`${c.user.name_en}: the payment didn't arrive`, `${one$(e.usd)}, ${e.date}`] }, `#/photographer/u${c.user.id}`); broadcast("money"); return {};
  }));
  // sessions of today and tomorrow where someone on the team has not said yes
  const toConfirm = () => { const t = local(); return shootsOut(all("SELECT s.* FROM shoots s WHERE s.status='planned' AND (s.date=? OR (s.date=? AND s.end>?)) AND EXISTS (SELECT 1 FROM shoot_crew k WHERE k.shoot_id=s.id AND k.coming IS NOT 'yes') ORDER BY s.date,s.start", addDays(t.date, 1), t.date, t.time)); };
  const short = () => wages.people().filter((p) => p.active).map(({ key, user_id, out_id, name, phone, rate }) => ({ key, user_id, out_id, name, phone, rate }));
  return { outIn, setOut, setFees, clash, payOf, short, toConfirm };
}
