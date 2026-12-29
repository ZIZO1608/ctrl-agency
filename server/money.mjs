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

  function lines(list){
    if (!Array.isArray(list) || !list.length || list.length > 60) throw bad("أضف بنداً واحداً على الأقل", "Add at least one line");
    return list.map((l, i) => ({ pos: i, descr: V.str(l && l.descr, "البند / Item", { max: 300, req: true }), qty: V.int(l.qty, "العدد / Quantity", { min: 1, max: 100000 }), price: V.cents(l.price, "السعر / Price") }));
  }
  const totalOf = (ls, discount) => { const t = ls.reduce((a, l) => a + l.qty * l.price, 0) - discount; if (t < 0) throw bad("الحسم أكبر من المجموع", "The discount is larger than the total"); return t; };

  function saveInvoice(u, id, { client_id, lines: ls, discount = 0, due, notes = "", month = null }){
    return db.tx(() => {
      const row = { client_id, discount, total: totalOf(ls, discount), due, notes };
      if (id) {
        if (invoice(id).status !== "draft") throw bad("الفاتورة صادرة ولا تُعدّل. ألغها وأنشئ واحدة جديدة.", "An issued invoice can't be edited. Cancel it and make a new one.");
        db.update("invoices", id, row); db.run("DELETE FROM invoice_lines WHERE invoice_id=?", id);
      } else id = db.insert("invoices", { ...row, month, token: token(18), created_by: u ? u.id : null, created_at: iso() });
      for (const l of ls) db.insert("invoice_lines", { invoice_id: id, ...l });
      return id;
    });
  }
  // money a client paid ahead goes to their open invoices, oldest first
  function useCredit(clientId){
    const pays = db.all("SELECT * FROM payments WHERE client_id=? AND void=0 ORDER BY date,id", clientId);
    const invs = db.all("SELECT * FROM invoices WHERE client_id=? AND status='issued' ORDER BY due,id", clientId).map((i) => ({ id: i.id, open: openOf(i) })).filter((i) => i.open > 0);
    for (const p of pays) {
      let free = freeOf(p);
      for (const i of invs) { if (free <= 0) break; if (i.open <= 0) continue; const x = Math.min(free, i.open); db.insert("allocations", { payment_id: p.id, invoice_id: i.id, usd: x }); free -= x; i.open -= x; }
    }
  }
  function issue(u, id){
    return db.tx(() => {
      const i = invoice(id);
      if (i.status !== "draft") throw bad("الفاتورة صادرة من قبل", "This invoice is already issued");
      if (i.total <= 0) throw bad("المجموع صفر", "The total is zero");
      const no = number("INV"), today = local().date;
      db.run("UPDATE invoices SET status='issued', number=?, issued_on=?, due=MAX(due,?) WHERE id=?", no, today, today, id);
      useCredit(i.client_id); db.log(u, "issue", "invoice", id, no);
      return invoice(id);
    });
  }
  function voidInvoice(u, id, reason){
    return db.tx(() => {
      const i = invoice(id);
      if (i.status !== "issued") throw bad("تُلغى الفواتير الصادرة فقط", "Only issued invoices can be cancelled");
      db.run("DELETE FROM allocations WHERE invoice_id=?", id);       // what was paid becomes the client's credit
      db.run("UPDATE invoices SET status='void', void_reason=? WHERE id=?", reason, id);
      db.run("UPDATE proposals SET invoice_id=NULL WHERE invoice_id=?", id); db.run("UPDATE charges SET invoice_id=NULL WHERE invoice_id=?", id);
      useCredit(i.client_id); db.log(u, "void", "invoice", id, `${i.number}: ${reason}`);
    });
  }
  function dropDraft(u, id){ return db.tx(() => { if (invoice(id).status !== "draft") throw bad("تُحذف المسودات فقط", "Only drafts can be deleted"); db.run("UPDATE proposals SET invoice_id=NULL WHERE invoice_id=?", id); db.run("DELETE FROM invoices WHERE id=?", id); db.log(u, "delete", "invoice", id, "draft"); }); }

  /* typed amount + currency → cents of dollars, with that day's rate kept beside it */
  function inUsd({ amount, currency, rate }){
    const cur = V.one(currency, ["USD", "SYP"], "العملة / Currency", "USD"), a = V.cents(amount, "المبلغ / Amount", { min: 0.01, max: 1e11 });
    if (cur === "USD") return { currency: cur, amount: a, rate: 1, usd: a };
    const r = V.num(rate, "سعر الصرف / Exchange rate", { min: 0.0001, max: 1e7 }), usd = Math.round(a / r);
    if (usd < 1) throw bad("المبلغ صغير جداً", "The amount is too small");
    return { currency: cur, amount: a, rate: r, usd };
  }
  function pay(u, { client_id, invoice_id, holder_id, date, note, ...m }){
    return db.tx(() => {
      const c = inUsd(m), inv = invoice_id ? invoice(invoice_id) : null;
      if (inv && (inv.status !== "issued" || inv.client_id !== client_id)) throw bad("هذه الفاتورة لا تقبل دفعات", "This invoice can't take payments");
      const id = db.insert("payments", { number: number("REC"), client_id, ...c, holder_id, date, note, token: token(18), created_by: u.id, created_at: iso() });
      if (inv) { const x = Math.min(c.usd, openOf(inv)); if (x > 0) db.insert("allocations", { payment_id: id, invoice_id: inv.id, usd: x }); }
      useCredit(client_id);
      if (c.currency === "SYP") db.setKv("syp_rate", c.rate);
      const p = db.one("SELECT * FROM payments WHERE id=?", id); db.log(u, "pay", "payment", id, `${p.number} $${(c.usd / 100).toFixed(2)}`);
      return p;
    });
  }
  function voidPayment(u, id, reason){
    return db.tx(() => {
      const p = db.one("SELECT * FROM payments WHERE id=?", id);
      if (!p || p.void) throw bad("الدفعة ملغاة من قبل", "This payment is already cancelled");
      db.run("UPDATE payments SET void=1, void_reason=? WHERE id=?", reason, id); db.run("DELETE FROM allocations WHERE payment_id=?", id);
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
  const chargeLines = (cid, from = 0) => db.all("SELECT * FROM charges WHERE client_id=? AND status='approved' AND invoice_id IS NULL AND usd>0 ORDER BY id", cid).map((c, i) => ({ pos: from + i, descr: c.descr, qty: 1, price: c.usd }));
  const useCharges = (cid, inv) => db.run("UPDATE charges SET invoice_id=? WHERE client_id=? AND status='approved' AND invoice_id IS NULL AND usd>0", inv, cid);

  /* the monthly invoice waits as a draft until someone approves it */
  function monthly(month, u = null){
    let n = 0; const s = settings();
    for (const c of db.all("SELECT c.*, p.name pk FROM clients c LEFT JOIN packages p ON p.id=c.package_id WHERE c.active=1 AND c.fee>0")) {
      if (db.one("SELECT 1 FROM invoices WHERE client_id=? AND month=? AND status<>'void'", c.id, month)) continue;
      if (local(new Date(c.created_at)).month > month) continue;
      const descr = c.lang === "en" ? `${c.pk ? c.pk + " package" : "Monthly package"}, ${month}` : `${c.pk ? "باقة " + c.pk : "الباقة الشهرية"}، ${month}`;
      const id = saveInvoice(u, null, { client_id: c.id, lines: [{ pos: 0, descr, qty: 1, price: c.fee }, ...chargeLines(c.id, 1)], due: addDays(local().date, s.due_days), month }); useCharges(c.id, id); n++;
    }
    return n;
  }
  function cash(){
    const m = new Map(), add = (id, usd, cur, amt) => { const r = m.get(id) || { user_id: id, usd: 0, USD: 0, SYP: 0 }; r.usd += usd; r[cur] += amt; m.set(id, r); };
    for (const p of db.all("SELECT holder_id,usd,currency,amount FROM payments WHERE void=0")) add(p.holder_id, p.usd, p.currency, p.amount);
    for (const e of db.all("SELECT holder_id,usd,currency,amount FROM expenses WHERE void=0")) add(e.holder_id, -e.usd, e.currency, -e.amount);
    for (const t of db.all("SELECT * FROM transfers WHERE void=0")) { add(t.from_id, -t.usd, t.currency, -t.amount); add(t.to_id, t.usd, t.currency, t.amount); }
    return [...m.values()];
  }
  /* profit counts invoices of the month as income; partner withdrawals are not a cost */
  function report(month){
    const like = month + "-%", s = settings();
    const inc = db.all("SELECT client_id, SUM(total) usd FROM invoices WHERE status='issued' AND COALESCE(month, substr(issued_on,1,7))=? GROUP BY client_id", month);
    const exp = db.all("SELECT client_id, category, SUM(usd) usd FROM expenses WHERE void=0 AND date LIKE ? GROUP BY client_id, category", like);
    const got = db.one("SELECT COALESCE(SUM(usd),0) s FROM payments WHERE void=0 AND date LIKE ?", like).s;
    const work = db.all("SELECT client_id, SUM(kind='post') posts, SUM(kind='reel') reels, SUM(revisions) revisions, COUNT(*) n FROM tasks WHERE deleted=0 AND stage=4 AND client_id IS NOT NULL AND substr(done_at,1,7)=? GROUP BY client_id", month);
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
    const team = db.all("SELECT * FROM users WHERE active=1").map((x) => {
      const t = db.one("SELECT COALESCE(SUM(kind IN ('post','design')),0) posts, COALESCE(SUM(kind='reel'),0) reels FROM tasks WHERE deleted=0 AND stage=4 AND assignee_id=? AND substr(done_at,1,7)=?", x.id, month);
      const sh = db.one("SELECT COUNT(*) n FROM shoot_crew k JOIN shoots s ON s.id=k.shoot_id WHERE k.user_id=? AND s.status='done' AND s.date LIKE ?", x.id, like).n;
      const due = x.salary + t.posts * x.rate_post + t.reels * x.rate_reel + sh * x.rate_shoot;
      return { user_id: x.id, posts: t.posts, reels: t.reels, shoots: sh, due, paid: db.one("SELECT COALESCE(SUM(usd),0) s FROM expenses WHERE void=0 AND category='salary' AND payee_id=? AND date LIKE ?", x.id, like).s };
    });
    return { month, income, costs, profit: income - costs, received: got, draws: cats.draw || 0, cats, clients, team, cash: cash() };
  }
  return { lines, totalOf, saveInvoice, issue, voidInvoice, dropDraft, pay, voidPayment, balance, statement, invoices, invoice, openOf, inUsd, monthly, report, number, chargeLines, useCharges };
}
