/*
  Next month's money, before it starts. Nothing here is guessed by a machine: it adds up what is already agreed
  (packages, monthly expenses, salaries) and the plain average of the last three full months for the rest.
*/
import { local, addMonths } from "./util.mjs";

export function aheadRoutes({ on, db, money, daily }){
  const { all, one } = db, W = money.wages, sum = (l, k = "usd") => l.reduce((a, x) => a + x[k], 0);
  function ahead(){
    const t = local(), m = addMonths(t.month, 1), rate = db.settings().syp_rate, usd = (r) => (r.currency === "USD" ? r.amount : rate ? Math.round(r.amount / rate) : 0);
    /* comes in: each active client's package, or the invoice when it is already made; and approved extras not billed yet */
    const clients = all("SELECT id,name,fee,ends FROM clients WHERE active=1 ORDER BY fee DESC,name").map((c) => {
      const inv = one("SELECT total FROM invoices WHERE client_id=? AND month=? AND status<>'void'", c.id, m), over = !inv && !!c.ends && c.ends < `${m}-01`;
      const extra = one("SELECT COALESCE(SUM(usd),0) s FROM charges WHERE client_id=? AND status='approved' AND invoice_id IS NULL", c.id).s;
      return { id: c.id, name: c.name, usd: inv ? inv.total : (over ? 0 : c.fee) + extra, extra: inv ? 0 : extra, over: over ? c.ends : null };
    }).filter((c) => c.usd || c.over);
    /* goes out */
    const repeats = daily.repeats().map((r) => ({ name: r.name, category: r.category, usd: usd(r), currency: r.currency, amount: r.amount }));
    const users = all("SELECT id FROM users WHERE active=1 ORDER BY id"), salaries = users.map((u) => ({ user_id: u.id, usd: W.rates(u.id, m).salary })).filter((x) => x.usd);
    const first = one("SELECT MIN(m) m FROM (SELECT MIN(substr(date,1,7)) m FROM expenses WHERE void=0 UNION ALL SELECT MIN(substr(date,1,7)) FROM payments WHERE void=0 UNION ALL SELECT MIN(substr(first_done,1,7)) FROM tasks WHERE deleted=0)").m;
    const past = [1, 2, 3].map((n) => addMonths(t.month, -n)).filter((x) => first && x >= first), avg = (n) => (past.length ? Math.round(n / past.length) : 0);
    // work paid by the piece or by the session, on top of salaries
    const everyone = all("SELECT id FROM users"), work = avg(past.reduce((a, x) => a + everyone.reduce((b, u) => b + W.month(u.id, x).due - W.rates(u.id, x).salary, 0) + sum(W.outside(x), "due"), 0));
    // what was usually spent on each thing, without the part that is already in the monthly list
    const spent = past.length ? all(`SELECT category, SUM(usd) usd FROM expenses WHERE void=0 AND category NOT IN ('salary','draw') AND substr(date,1,7) IN (${past.map(() => "?").join(",")}) GROUP BY category`, ...past) : [];
    const usual = spent.map((x) => ({ category: x.category, usd: Math.max(0, avg(x.usd) - sum(repeats.filter((r) => r.category === x.category))) })).filter((x) => x.usd);
    const inn = sum(clients), out = sum(repeats) + sum(salaries) + work + sum(usual);
    /* and where this month stands: what is held, what clients still owe, what we still have to pay */
    const left = daily.repeats().filter((r) => !daily.settled(r.id, t.month)), owed = sum(money.invoices("i.status IN ('issued','draft')").map((i) => ({ usd: i.status === "draft" ? i.total : i.open })).filter((x) => x.usd > 0));
    const nextDrafts = sum(all("SELECT total usd FROM invoices WHERE month=? AND status='draft'", m)), nextOpen = sum(money.invoices("i.status='issued' AND i.month=?", m), "open");
    const held = sum(money.cash()), pay = [t.month, addMonths(t.month, -1)].reduce((a, x) => a + money.report(x).unpaid, 0) + sum(left.map((r) => ({ usd: usd(r) })));
    const owe = owed - nextDrafts - nextOpen;
    return { month: m, now: t.month, clients, repeats, salaries, work, usual, past: past.length, in: inn, out, held, owed: owe, pay, end: held + owe - pay + inn - out, no_rate: !rate && repeats.some((r) => r.currency === "SYP") };
  }
  on("GET", "/api/ahead", "profit", ahead);
  return { ahead };
}
