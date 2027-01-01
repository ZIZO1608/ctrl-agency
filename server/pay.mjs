/*
  What people earn, and what photographers are owed for each session.
   - a session counts once it is done. Its price is the one typed on it, or the person's usual price that month
   - team pay given for a month covers salary and pieces first; what is left of it covers that month's sessions
   - payments for sessions cover the oldest unpaid ones first. Nothing here is stored: it is always counted again
  A photographer is "u5" (someone on the team) or "o5" (someone from outside, with no account).
*/
export function makePay(db){
  const NO = { salary: 0, rate_post: 0, rate_reel: 0, rate_shoot: 0 };
  const rates = (uid, month) => db.one("SELECT * FROM pay_rates WHERE user_id=? AND month<=? ORDER BY month DESC LIMIT 1", uid, month) || NO;
  const team = (uid, month) => db.one("SELECT COALESCE(SUM(usd),0) s FROM expenses WHERE void=0 AND category='salary' AND sessions=0 AND payee_id=? AND COALESCE(for_month, substr(date,1,7))=?", uid, month).s;
  // salary and finished pieces, without the sessions
  function pieces(uid, month){
    const r = rates(uid, month), t = db.one("SELECT COALESCE(SUM(kind IN ('post','design')),0) posts, COALESCE(SUM(kind='reel'),0) reels FROM tasks WHERE deleted=0 AND done_by=? AND substr(first_done,1,7)=?", uid, month);
    return { posts: t.posts, reels: t.reels, usd: r.salary + t.posts * r.rate_post + t.reels * r.rate_reel };
  }
  const split = (key) => { const m = /^([uo])(\d{1,12})$/.exec(String(key)); return m ? { own: m[1] === "u", id: Number(m[2]) } : null; };
  /* every finished session of one person, oldest first, with what was paid of each */
  function book(key){
    const { own, id } = split(key);
    const rows = db.all(`SELECT s.id, s.date, k.fee FROM shoots s JOIN ${own ? "shoot_crew" : "shoot_out"} k ON k.shoot_id=s.id WHERE k.${own ? "user_id" : "out_id"}=? AND s.status='done' ORDER BY s.date, s.start, s.id`, id);
    const put = (r, sum) => { const n = Math.min(sum, r.fee - r.paid); r.paid += n; return n; };
    for (const r of rows) { r.month = r.date.slice(0, 7); r.usual = r.fee === null; if (r.usual) r.fee = rates(id, r.month).rate_shoot; r.paid = 0; r.direct = 0; }
    if (own) for (const m of new Set(rows.map((r) => r.month))) { let over = Math.max(0, team(id, m) - pieces(id, m).usd); for (const r of rows) if (r.month === m) over -= put(r, over); }
    let pool = db.one(`SELECT COALESCE(SUM(usd),0) s FROM expenses WHERE void=0 AND sessions=1 AND ${own ? "payee_id" : "out_id"}=?`, id).s;
    for (const r of rows) { r.direct = put(r, pool); pool -= r.direct; }
    const earned = rows.reduce((a, r) => a + r.fee, 0), paid = rows.reduce((a, r) => a + r.paid, 0);
    return { key, rows, n: rows.length, earned, paid: paid + pool, owed: earned - paid, ahead: pool, waiting: rows.filter((r) => r.fee > r.paid).length };
  }
  /* one person's month, for the reports */
  function month(uid, m){
    const p = pieces(uid, m), l = book(`u${uid}`).rows.filter((r) => r.month === m);
    return { posts: p.posts, reels: p.reels, shoots: l.length, due: p.usd + l.reduce((a, r) => a + r.fee, 0), paid: team(uid, m) + l.reduce((a, r) => a + r.direct, 0) };
  }
  const outside = (m) => db.all("SELECT * FROM outsiders ORDER BY id").map((o) => { const l = book(`o${o.id}`).rows.filter((r) => r.month === m); return { out_id: o.id, name: o.name, shoots: l.length, due: l.reduce((a, r) => a + r.fee, 0), paid: l.reduce((a, r) => a + r.paid, 0) }; }).filter((x) => x.due);
  // everyone with a price, a session price, a payment for sessions, or photography as a job
  const people = () => [
    ...db.all("SELECT * FROM users ORDER BY active DESC, id").filter((u) => u.rate_shoot || (u.active && u.jobs.includes("photographer")) || db.one("SELECT 1 FROM shoot_crew WHERE user_id=?1 AND fee>0 UNION SELECT 1 FROM expenses WHERE sessions=1 AND void=0 AND payee_id=?1", u.id)).map((u) => ({ key: `u${u.id}`, user_id: u.id, name: "", phone: u.phone, rate: u.rate_shoot, active: u.active })),
    ...db.all("SELECT * FROM outsiders ORDER BY active DESC, id").map((o) => ({ key: `o${o.id}`, out_id: o.id, name: o.name, phone: o.phone, rate: o.rate, active: o.active }))];
  const owed = () => { let usd = 0, n = 0; for (const p of people()) { const b = book(p.key); usd += b.owed; n += b.waiting; } return { usd, n }; };
  // sessions from before a month that are still not paid
  const before = (m) => people().reduce((a, p) => a + book(p.key).rows.reduce((n, r) => n + (r.month < m ? r.fee - r.paid : 0), 0), 0);
  return { rates, split, book, month, outside, people, owed, before };
}
