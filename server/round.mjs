/*
  The morning round: late work, clients one by one, money, the team, then your own day. What you finished is remembered until midnight.
  "What next" for a client comes from fixed rules over what the system already knows, worst first. Nothing here is guessed.
*/
import { V, local, iso, addDays, monthDays, weekday } from "./util.mjs";
export const STEPS = ["late", "clients", "money", "team", "me"];

export function roundRoutes({ on, db, money, broadcast, h }){
  const { all, one, run } = db, { tasks, shootsOut, usedIn, doneIn, rate, repeatsDue, lateCount, toConfirm, can } = h;
  // each part of the round is for whoever works on it
  const NEED = { late: ["tasks", "shoots"], clients: ["clients"], money: ["money"], team: ["team"], me: null }, stepsOf = (u) => STEPS.filter((k) => !NEED[k] || can(u, ...NEED[k]));

  /* everything a client needs, the first one is the next step */
  function next(x, u, t = local()){
    const $ = can(u, "money"), out = [], add = (k, more = {}) => out.push({ k, ...more }), open = tasks("t.client_id=? AND t.stage<4", x.id), run = open.filter((y) => !y.hold), n = (l) => ({ n: l.length, id: l[0].id, title: l[0].title, open: can(u, "tasks") || l[0].assignee_id === u.id });
    const ask = all("SELECT id,date FROM shoots WHERE client_id=? AND status='planned' AND (date<? OR (date=? AND end<=?)) ORDER BY date,start", x.id, t.date, t.date, t.time); if (ask.length) add("shoot", { n: ask.length, id: ask[0].id, date: ask[0].date });
    const late = run.filter((y) => y.due < t.date); if (late.length) add("late", n(late));
    const change = one("SELECT COUNT(*) n, MIN(month) month FROM plan_items WHERE client_id=? AND state='change' AND month>=?", x.id, t.month); if (change.n) add("change", { n: change.n, month: change.month });
    const review = run.filter((y) => y.stage === 2); if (review.length) add("review", n(review));
    const bills = !$ ? [] : money.invoices("i.status='issued' AND i.due<? AND i.client_id=?", t.date, x.id).filter((i) => i.open > 0); if (bills.length) add("owed", { usd: bills.reduce((a, i) => a + i.open, 0), days: Math.round((Date.parse(t.date) - Math.min(...bills.map((i) => Date.parse(i.due)))) / 864e5) });
    const there = run.filter((y) => y.stage === 3), send = there.filter((y) => !y.client_sent_at), wait = there.filter((y) => y.client_sent_at && Date.now() - Date.parse(y.client_sent_at) > 2 * 864e5);
    if (send.length) add("send", n(send)); if (wait.length) add("wait", n(wait));
    const extras = !$ ? 0 : one("SELECT COUNT(*) n FROM charges WHERE client_id=? AND status='suggested'", x.id).n; if (extras) add("extras", { n: extras });
    const left = x.ends ? Math.round((Date.parse(x.ends) - Date.parse(t.date)) / 864e5) : null; if (left !== null && left <= 30) add("ends", { left });
    const r = one("SELECT * FROM ratings WHERE client_id=? ORDER BY month DESC LIMIT 1", x.id), v = r && r.month >= addDays(t.month + "-01", -62).slice(0, 7) ? rate(r) : null; if (v !== null && v < 3.5) add("low", { v });
    const d = Number(t.date.slice(8)), len = monthDays(t.month), n1 = usedIn(x.id, t.month), missing = Math.max(0, x.posts - n1.posts) + Math.max(0, x.reels - n1.reels); if (missing && d >= 5 && d <= len - 3) add("plan", { n: missing, month: t.month });
    const booked = one("SELECT COUNT(*) n FROM shoots WHERE client_id=? AND status='planned' AND date BETWEEN ? AND ?", x.id, t.date, `${t.month}-${len}`).n, shoots = x.shoots - doneIn(x.id, t.month).shoots - booked; if (shoots > 0 && d <= len - 5) add("book", { n: shoots });
    const held = open.filter((y) => y.hold); if (held.length) add("hold", { ...n(held), why: held[0].hold });
    return out;
  }
  const client = (x, t, marks, u) => {
    const shoot = one("SELECT id,date,start,title FROM shoots WHERE client_id=? AND status='planned' AND (date>? OR (date=? AND end>?)) ORDER BY date,start LIMIT 1", x.id, t.date, t.date, t.time) || null, post = one("SELECT title,date,kind FROM plan_items WHERE client_id=? AND published_at IS NULL AND kind IN ('post','reel','story') AND date>=? ORDER BY date LIMIT 1", x.id, t.date) || null;
    return { id: x.id, name: x.name, phone: x.phone, lang: x.lang, next: next(x, u, t), planned: usedIn(x.id, t.month), quota: { posts: x.posts, reels: x.reels }, balance: can(u, "money") ? money.balance(x.id) : null, shoot, post, seen: marks.has(`c${x.id}`) };
  };
  const marksOf = (u, day) => new Set(all("SELECT key FROM rounds WHERE user_id=? AND date=?", u.id, day).map((r) => r.key));
  on("GET", "/api/round", "tasks|clients|money", (c) => {
    const t = local(), u = c.user, marks = marksOf(u, t.date), steps = stepsOf(u), has = (k) => steps.includes(k);
    return {
      date: t.date, steps, done: steps.filter((k) => marks.has(k)), late: lateCount(u), held: can(u, "tasks") ? tasks("t.hold IS NOT NULL AND t.stage<4").length : 0,
      clients: has("clients") ? all("SELECT * FROM clients WHERE active=1 ORDER BY name COLLATE NOCASE, id").map((x) => client(x, t, marks, u)) : [],
      money: !has("money") ? null : { overdue: money.invoices("i.status='issued' AND i.due<?", t.date).filter((i) => i.open > 0).map((i) => ({ id: i.id, number: i.number, client_id: i.client_id, client: i.client, open: i.open, due: i.due })), drafts: one("SELECT COUNT(*) n FROM invoices WHERE status='draft'").n, photo: money.wages.owed(), repeats: repeatsDue(), count: money.toCount(c.user.id, t.date) },
      team: !has("team") ? [] : all("SELECT id FROM users WHERE active=1 ORDER BY id").map((u) => { const l = tasks("t.assignee_id=? AND t.stage<2", u.id), on = l.filter((x) => !x.hold); return { user_id: u.id, open: on.length, late: on.filter((x) => x.due < t.date).length, today: on.filter((x) => x.due === t.date).length, held: l.length - on.length, next: on[0] ? { id: on[0].id, title: on[0].title, due: on[0].due } : null, shoots: one("SELECT COUNT(*) n FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE s.status='planned' AND s.date=? AND k.user_id=?", t.date, u.id).n }; }),
      unsure: can(u, "shoots") ? toConfirm() : [], me: { tasks: tasks("t.assignee_id=? AND t.stage<2 AND t.hold IS NULL AND t.due<=?", c.user.id, t.date), review: can(u, "tasks") ? tasks("t.stage=2 AND t.hold IS NULL") : [], shoots: shootsOut(all("SELECT s.* FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE s.status='planned' AND s.date=? AND k.user_id=? ORDER BY s.start", t.date, c.user.id)) }
    };
  });
  on("POST", "/api/round", "tasks|clients|money", (c) => {
    const key = V.str(c.b.key, "key", { max: 20, req: true }), day = local().date; if (!stepsOf(c.user).includes(key)) { const m = /^c(\d{1,12})$/.exec(key); h.row("clients", m ? Number(m[1]) : 0); }
    if (c.b.on === undefined || Number(c.b.on)) run("INSERT OR IGNORE INTO rounds(user_id,date,key,at) VALUES(?,?,?,?)", c.user.id, day, key, iso()); else run("DELETE FROM rounds WHERE user_id=? AND date=? AND key=?", c.user.id, day, key);
    run("DELETE FROM rounds WHERE date<?", addDays(day, -60)); broadcast("round"); return {};
  });
  // for the Today page: how far you are, or nothing when it is finished or it is a day off
  const today = (u) => { const t = local(), steps = stepsOf(u); if (!can(u, "tasks", "clients", "money")) return null; if (db.settings().off_days.includes(weekday(t.date)) || !one("SELECT 1 FROM clients WHERE active=1")) return null; const m = marksOf(u, t.date), n = steps.filter((k) => m.has(k)).length; return n === steps.length ? null : { n, of: steps.length, begun: m.size > 0 }; };
  return { next, today };
}
