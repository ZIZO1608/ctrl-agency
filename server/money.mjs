/*
  The money core. Rules that never bend:
   - totals are worked out here from the lines, never taken from the screen
   - a draft can change; an issued invoice cannot. A mistake is cancelled (void) with a reason and stays in the record
   - numbers are given only when an invoice is issued, from a counter, so there are no gaps or doubles
   - a client's balance is always counted from invoices and payments, never stored
   - each payment keeps its own exchange rate
*/
import { bad, iso, local, addDays, token, V } from "./util.mjs";

export function makeMoney(db){
  const settings = () => db.settings();
  const number = (p) => { const y = local().date.slice(0, 4); return `${p}-${y}-${String(db.next(`${p}-${y}`)).padStart(4, "0")}`; };
  const paid = (id) => db.one("SELECT COALESCE(SUM(a.usd),0) s FROM allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=? AND p.void=0", id).s;
  const openOf = (inv) => (inv.status === "issued" ? inv.total - paid(inv.id) : 0);
  const freeOf = (p) => (p.void ? 0 : p.usd - db.one("SELECT COALESCE(SUM(usd),0) s FROM allocations WHERE payment_id=?", p.id).s);
  const invoice = (id) => { const i = db.one("SELECT * FROM invoices WHERE id=?", id); if (!i) throw bad("الفاتورة غير موجودة", "Invoice not found"); return i; };

  function lines(list, withCharges = false){
    if (!Array.isArray(list) || !list.length || list.length > 60) throw bad("أضف بنداً واحداً على الأقل", "Add at least one line");
    return list.map((l, i) => ({ pos: i, descr: V.str(l && l.descr, "البند / Item", { max: 300, req: true }), qty: V.int(l.qty, "العدد / Quantity", { min: 1, max: 100000 }), price: V.cents(l.price, "السعر / Price"), ...(withCharges ? { charge_id: V.int(l.charge_id, "charge", { min: 1, req: false }) } : {}) }));
  }
  const totalOf = (ls, discount) => { const t = ls.reduce((a, l) => a + l.qty * l.price, 0) - discount; if (t < 0) throw bad("الحسم أكبر من المجموع", "The discount is larger than the total"); return t; };

  function saveInvoice(u, id, { client_id, lines: ls, discount = 0, due, notes = "", month = null }){
    return db.tx(() => {
      const row = { client_id, discount, total: totalOf(ls, discount), due, notes }; let loose = [];
      if (id) {
        const o = invoice(id); if (o.status !== "draft") throw bad("الفاتورة صادرة ولا تُعدّل. استعمل: إلغاء وتصحيح.", "An issued invoice can't be edited. Use Cancel and correct.");
        loose = looseOf(id);
        // for another client it is no longer the first client's month, and their money goes back to them
        if (o.client_id !== client_id) { row.month = null; loose = []; db.run("DELETE FROM allocations WHERE invoice_id=?", id); }
        db.update("invoices", id, row); if (o.client_id !== client_id) useCredit(o.client_id); db.run("DELETE FROM invoice_lines WHERE invoice_id=?", id);
      } else id = db.insert("invoices", { ...row, month, token: token(18), created_by: u ? u.id : null, created_at: iso() });
      // an extra belongs to an invoice only while its line is there; when the line is removed it waits for the next invoice
      const used = new Set(); db.run("UPDATE charges SET invoice_id=NULL WHERE invoice_id=?", id);
      ls.forEach((l, pos) => {
        const ch = l.charge_id && !used.has(l.charge_id) && db.one("SELECT id FROM charges WHERE id=? AND client_id=? AND status='approved' AND invoice_id IS NULL", l.charge_id, client_id);
        if (ch) { used.add(ch.id); db.run("UPDATE charges SET invoice_id=? WHERE id=?", id, ch.id); }
        db.insert("invoice_lines", { invoice_id: id, pos, descr: l.descr, qty: l.qty, price: l.price, charge_id: ch ? ch.id : null });
      });
      for (const c of loose) db.run("UPDATE charges SET invoice_id=? WHERE id=?", id, c);
      return id;
    });
  }
  // extras billed on this invoice whose line was reworded: they stay billed
  const looseOf = (id) => db.all("SELECT id FROM charges WHERE invoice_id=?1 AND id NOT IN (SELECT charge_id FROM invoice_lines WHERE invoice_id=?1 AND charge_id IS NOT NULL)", id).map((x) => x.id);
  // money a client paid ahead goes to their open invoices, oldest first
  function useCredit(clientId){
    const pays = db.all("SELECT * FROM payments WHERE client_id=? AND void=0 ORDER BY date,id", clientId);
    const invs = db.all("SELECT * FROM invoices WHERE client_id=? AND status='issued' ORDER BY due,id", clientId).map((i) => ({ id: i.id, open: openOf(i) })).filter((i) => i.open > 0);
    for (const p of pays) {
      let free = freeOf(p);
      for (const i of invs) { if (free <= 0) break; if (i.open <= 0) continue; const x = Math.min(free, i.open); db.insert("allocations", { payment_id: p.id, invoice_id: i.id, usd: x }); free -= x; i.open -= x; }
    }
  }
  // a corrected invoice keeps the money of the one it replaces; what is over the new total goes back to the client's credit
  function trim(id, total){
    let over = db.one("SELECT COALESCE(SUM(usd),0) s FROM allocations WHERE invoice_id=?", id).s - total;
    for (const a of db.all("SELECT * FROM allocations WHERE invoice_id=? ORDER BY id DESC", id)) { if (over <= 0) break; if (a.usd <= over) db.run("DELETE FROM allocations WHERE id=?", a.id); else db.run("UPDATE allocations SET usd=? WHERE id=?", a.usd - over, a.id); over -= a.usd; }
  }
  function issue(u, id){
    return db.tx(() => {
      const i = invoice(id);
      if (i.status !== "draft") throw bad("الفاتورة صادرة من قبل", "This invoice is already issued");
      if (i.total <= 0) throw bad("المجموع صفر", "The total is zero");
      const no = number("INV"), today = local().date;
      db.run("UPDATE invoices SET status='issued', number=?, issued_on=?, due=MAX(due,?) WHERE id=?", no, today, today, id);
      trim(id, i.total); useCredit(i.client_id); db.log(u, "issue", "invoice", id, no);
      return invoice(id);
    });
  }
  function voidInvoice(u, id, reason, credit = true){
    return db.tx(() => {
      const i = invoice(id);
      if (i.status !== "issued") throw bad("تُلغى الفواتير الصادرة فقط", "Only issued invoices can be cancelled");
      db.run("DELETE FROM allocations WHERE invoice_id=?", id);       // what was paid becomes the client's credit
      db.run("UPDATE invoices SET status='void', void_reason=? WHERE id=?", reason, id);
      db.run("UPDATE proposals SET invoice_id=NULL WHERE invoice_id=?", id); db.run("UPDATE charges SET invoice_id=NULL WHERE invoice_id=?", id);
      if (credit) useCredit(i.client_id); db.log(u, "void", "invoice", id, `${i.number}: ${reason}`);
    });
  }
  // a mistake on an issued invoice: it is cancelled and a draft with the same lines, month and extras takes its place
  function correct(u, id, reason){
    return db.tx(() => {
      const i = invoice(id), ls = db.all("SELECT descr,qty,price,charge_id FROM invoice_lines WHERE invoice_id=? ORDER BY pos", id), pr = db.all("SELECT id FROM proposals WHERE invoice_id=?", id), loose = looseOf(id), money = db.all("SELECT payment_id,usd FROM allocations WHERE invoice_id=? ORDER BY id", id);
      voidInvoice(u, id, reason, false);
      const n = saveInvoice(u, null, { client_id: i.client_id, lines: ls, discount: i.discount, due: i.due, notes: i.notes, month: i.month });
      for (const p of pr) db.run("UPDATE proposals SET invoice_id=? WHERE id=?", n, p.id);
      for (const c of loose) db.run("UPDATE charges SET invoice_id=? WHERE id=?", n, c); for (const a of money) db.insert("allocations", { ...a, invoice_id: n }); return n;
    });
  }
  function dropDraft(u, id){ return db.tx(() => { const i = invoice(id); if (i.status !== "draft") throw bad("تُحذف المسودات فقط", "Only drafts can be deleted"); db.run("DELETE FROM allocations WHERE invoice_id=?", id); db.run("UPDATE proposals SET invoice_id=NULL WHERE invoice_id=?", id); db.run("DELETE FROM invoices WHERE id=?", id); useCredit(i.client_id); db.log(u, "delete", "invoice", id, "draft"); }); }

  /* typed amount + currency → cents of dollars, with that day's rate kept beside it */
  function inUsd({ amount, currency, rate }){
    const cur = V.one(currency, ["USD", "SYP"], "العملة / Currency", "USD"), a = V.cents(amount, "المبلغ / Amount", { min: 0.01, max: 1e11 });
    if (cur === "USD") return { currency: cur, amount: a, rate: 1, usd: a };
    const r = V.num(rate, "سعر الصرف / Exchange rate", { min: 0.0001, max: 1e7 }), usd = Math.round(a / r);
    if (usd < 1) throw bad("المبلغ صغير جداً", "The amount is too small");
    return { currency: cur, amount: a, rate: r, usd };
  }
  // the rate used everywhere: the newest of the last pound payment or expense and the last rate typed in Settings. A cancelled entry no longer counts
  function newRate(){
    const e = db.one("SELECT date, created_at at, rate FROM (SELECT date,created_at,rate FROM payments WHERE void=0 AND currency='SYP' UNION ALL SELECT date,created_at,rate FROM expenses WHERE void=0 AND currency='SYP') ORDER BY date DESC, created_at DESC LIMIT 1"), t = db.getKv("syp_typed");
    const x = e && t ? (e.date > t.date || (e.date === t.date && e.at > t.at) ? e : t) : e || t; db.setKv("syp_rate", x ? x.rate : 0);
  }
  function typeRate(rate){ db.setKv("syp_typed", { rate, date: local().date, at: iso() }); db.setKv("syp_rate", rate); }
  function pay(u, { client_id, invoice_id, holder_id, date, note, ...m }){
    return db.tx(() => {
      const c = inUsd(m), inv = invoice_id ? invoice(invoice_id) : null;
      if (inv && (inv.status !== "issued" || inv.client_id !== client_id)) throw bad("هذه الفاتورة لا تقبل دفعات", "This invoice can't take payments");
      const id = db.insert("payments", { number: number("REC"), client_id, ...c, holder_id, date, note, token: token(18), created_by: u.id, created_at: iso() });
      if (inv) { const x = Math.min(c.usd, openOf(inv)); if (x > 0) db.insert("allocations", { payment_id: id, invoice_id: inv.id, usd: x }); }
      useCredit(client_id);
      if (c.currency === "SYP") newRate();
      const p = db.one("SELECT * FROM payments WHERE id=?", id); db.log(u, "pay", "payment", id, `${p.number} $${(c.usd / 100).toFixed(2)}`);
      return p;
    });
  }
  function voidPayment(u, id, reason){
    return db.tx(() => {
      const p = db.one("SELECT * FROM payments WHERE id=?", id);
      if (!p || p.void) throw bad("الدفعة ملغاة من قبل", "This payment is already cancelled");
      db.run("UPDATE payments SET void=1, void_reason=? WHERE id=?", reason, id); db.run("DELETE FROM allocations WHERE payment_id=?", id); if (p.currency === "SYP") newRate();
      useCredit(p.client_id); db.log(u, "void", "payment", id, `${p.number}: ${reason}`);
    });
  }
  const balance = (clientId) => db.one("SELECT (SELECT COALESCE(SUM(total),0) FROM invoices WHERE client_id=?1 AND status='issued') - (SELECT COALESCE(SUM(usd),0) FROM payments WHERE client_id=?1 AND void=0) b", clientId).b;
  function statement(clientId){
    const rows = [...db.all("SELECT issued_on date, number, total usd, 'invoice' kind, id, token, created_at FROM invoices WHERE client_id=? AND status='issued'", clientId), ...db.all("SELECT date, number, -usd usd, 'payment' kind, id, token, created_at FROM payments WHERE client_id=? AND void=0", clientId)]
      .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? a.id - b.id : a.kind === "invoice" ? -1 : 1));
    let b = 0; for (const r of rows) { b += r.usd; r.balance = b; }
    return { rows, balance: b };
  }
  const invoices = (where = "1=1", ...a) => db.all(`SELECT i.*, c.name client, c.phone, COALESCE((SELECT SUM(x.usd) FROM allocations x JOIN payments p ON p.id=x.payment_id AND p.void=0 WHERE x.invoice_id=i.id),0) paid FROM invoices i JOIN clients c ON c.id=i.client_id WHERE ${where} ORDER BY i.id DESC LIMIT 1000`, ...a).map((i) => ({ ...i, open: i.status === "issued" ? i.total - i.paid : 0 }));

  /* approved extras (more pieces than the package, more edits than agreed) wait here for the next invoice */
  const chargeLines = (cid) => db.all("SELECT * FROM charges WHERE client_id=? AND status='approved' AND invoice_id IS NULL AND usd>0 ORDER BY id", cid).map((c) => ({ descr: c.descr, qty: 1, price: c.usd, charge_id: c.id }));

  /* the monthly invoice waits as a draft until someone approves it */
  const packLine = (c, month) => { const pk = c.package_id && (db.one("SELECT name FROM packages WHERE id=?", c.package_id) || {}).name; return c.lang === "en" ? `${pk ? pk + " package" : "Monthly package"}, ${month}` : `${pk ? "باقة " + pk : "الباقة الشهرية"}، ${month}`; };
  function monthly(month, u = null){
    let n = 0; const s = settings();
    for (const c of db.all("SELECT c.* FROM clients c WHERE c.active=1 AND c.fee>0")) {
      if (db.one("SELECT 1 FROM invoices WHERE client_id=? AND month=? AND status<>'void'", c.id, month)) continue;
      if (local(new Date(c.created_at)).month > month) continue;
      saveInvoice(u, null, { client_id: c.id, lines: [{ descr: packLine(c, month), qty: 1, price: c.fee }, ...chargeLines(c.id)], due: addDays(local().date, s.due_days), month }); n++;
    }
    return n;
  }
  function cash(){
    const m = new Map(), add = (id, usd, cur, amt) => { const r = m.get(id) || { user_id: id, usd: 0, USD: 0, SYP: 0 }; r.usd += usd; r[cur] += amt; m.set(id, r); };
    for (const p of db.all("SELECT holder_id,usd,currency,amount FROM payments WHERE void=0")) add(p.holder_id, p.usd, p.currency, p.amount);
    for (const e of db.all("SELECT holder_id,usd,currency,amount FROM expenses WHERE void=0")) add(e.holder_id, -e.usd, e.currency, -e.amount);
    for (const t of db.all("SELECT * FROM transfers WHERE void=0")) { add(t.from_id, -t.usd, t.currency, -t.amount); add(t.to_id, t.usd, t.currency, t.amount); }
    // what people counted by hand: the difference was found (or missing) that day
    for (const k of db.all("SELECT user_id, SUM(usd_now-usd_was) usd, SUM(syp_now-syp_was) syp FROM cash_checks WHERE void=0 GROUP BY user_id")) { add(k.user_id, k.usd, "USD", k.usd); add(k.user_id, 0, "SYP", k.syp); }
    // the total is what is really held, with pounds at the latest rate
    const rate = settings().syp_rate; for (const r of m.values()) if (rate) r.usd = r.USD + Math.round(r.SYP / rate);
    return [...m.values()];
  }
  /* profit counts invoices of the month as income; partner withdrawals are not a cost */
  const heldBy = (id) => cash().find((x) => x.user_id === id) || { user_id: id, usd: 0, USD: 0, SYP: 0 };
  // a week after the last count (or after the first money they held), it is time to count again
  function toCount(id, day){
    const h = heldBy(id); if (!h.USD && !h.SYP) return null;
    const last = db.one("SELECT MAX(date) d FROM cash_checks WHERE void=0 AND user_id=?", id).d, first = last || db.one("SELECT MIN(date) d FROM (SELECT date FROM payments WHERE void=0 AND holder_id=?1 UNION ALL SELECT date FROM expenses WHERE void=0 AND holder_id=?1 UNION ALL SELECT date FROM transfers WHERE void=0 AND ?1 IN (from_id,to_id))", id).d;
    return first && first <= addDays(day, -7) ? { usd: h.USD, syp: h.SYP, last } : null;
  }
  function report(month){
    const like = month + "-%", s = settings();
    const inc = db.all("SELECT client_id, SUM(total) usd FROM invoices WHERE status='issued' AND COALESCE(month, substr(issued_on,1,7))=? GROUP BY client_id", month);
    const exp = db.all("SELECT client_id, category, SUM(usd) usd FROM expenses WHERE void=0 AND COALESCE(for_month, substr(date,1,7))=? GROUP BY client_id, category", month);
    const got = db.one("SELECT COALESCE(SUM(usd),0) s FROM payments WHERE void=0 AND date LIKE ?", like).s;
    const work = db.all("SELECT client_id, SUM(kind='post') posts, SUM(kind='reel') reels, SUM(revisions) revisions, COUNT(*) n FROM tasks WHERE deleted=0 AND stage=4 AND client_id IS NOT NULL AND substr(first_done,1,7)=? GROUP BY client_id", month);
    // measured hours only: timers on tasks, plus the length of each finished shoot for each person there
    const real = db.all(`SELECT client_id, SUM(h) h FROM (
      SELECT t.client_id, SUM(e.end-e.start)/3600000.0 h FROM time_entries e JOIN tasks t ON t.id=e.task_id WHERE e.void=0 AND e.end IS NOT NULL AND e.day LIKE ?1 GROUP BY t.client_id
      UNION ALL SELECT s.client_id, SUM((substr(s.end,1,2)*60+substr(s.end,4,2)-substr(s.start,1,2)*60-substr(s.start,4,2))/60.0) h FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE s.status='done' AND s.date LIKE ?1 GROUP BY s.client_id) GROUP BY client_id`, like);
    const clients = db.all("SELECT id,name FROM clients ORDER BY name").map((c) => {
      const w = work.find((x) => x.client_id === c.id) || {}, income = (inc.find((x) => x.client_id === c.id) || {}).usd || 0;
      const costs = exp.filter((x) => x.client_id === c.id && x.category !== "draw").reduce((a, x) => a + x.usd, 0);
      const hours = (real.find((x) => x.client_id === c.id) || {}).h || 0;
      return { id: c.id, name: c.name, income, costs, profit: income - costs, posts: w.posts || 0, reels: w.reels || 0, revisions: w.revisions || 0, hours: Math.round(hours * 10) / 10, per_hour: hours >= 1 ? Math.round((income - costs) / hours) : null };
    }).filter((c) => c.income || c.costs || c.posts || c.reels);
    const income = inc.reduce((a, x) => a + x.usd, 0), costs = exp.filter((x) => x.category !== "draw").reduce((a, x) => a + x.usd, 0);
    const cats = {}; for (const e of exp) cats[e.category] = (cats[e.category] || 0) + e.usd;
    const team = db.all("SELECT * FROM users ORDER BY id").map((x) => {
      const r = db.one("SELECT * FROM pay_rates WHERE user_id=? AND month<=? ORDER BY month DESC LIMIT 1", x.id, month) || { salary: 0, rate_post: 0, rate_reel: 0, rate_shoot: 0 };
      const t = db.one("SELECT COALESCE(SUM(kind IN ('post','design')),0) posts, COALESCE(SUM(kind='reel'),0) reels FROM tasks WHERE deleted=0 AND done_by=? AND substr(first_done,1,7)=?", x.id, month);
      const sh = db.one("SELECT COUNT(*) n FROM shoot_crew k JOIN shoots s ON s.id=k.shoot_id WHERE k.user_id=? AND s.status='done' AND s.date LIKE ?", x.id, like).n;
      const due = r.salary + t.posts * r.rate_post + t.reels * r.rate_reel + sh * r.rate_shoot;
      return { user_id: x.id, active: x.active, posts: t.posts, reels: t.reels, shoots: sh, due, paid: db.one("SELECT COALESCE(SUM(usd),0) s FROM expenses WHERE void=0 AND category='salary' AND payee_id=? AND COALESCE(for_month, substr(date,1,7))=?", x.id, month).s };
    }).filter((x) => x.active || x.due || x.paid);
    return { month, income, costs, profit: income - costs, unpaid: team.reduce((a, x) => a + Math.max(0, x.due - x.paid), 0), received: got, draws: cats.draw || 0, cats, clients, team, cash: cash() };
  }
  return { lines, totalOf, saveInvoice, issue, voidInvoice, dropDraft, pay, voidPayment, balance, statement, invoices, invoice, openOf, inUsd, monthly, report, number, chargeLines, correct, cash, heldBy, toCount, newRate, typeRate, packLine };
}
