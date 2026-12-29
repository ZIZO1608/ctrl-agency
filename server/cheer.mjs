/* Leaderboard, employee of the month and shoutouts. Points are always counted from approved work, never stored, so they can't drift or be typed in. */
import { V, bad, iso, local, addDays, addMonths, monthDays, weekday } from "./util.mjs";
export const POINTS = { early: 15, ontime: 10, late: 3, shoot: 10, shout: 5, shoutsAWeek: 3 };
const ICONS = ["👏", "🔥", "🎯", "💡", "🤝", "🏆"];

export function cheerRoutes({ on, db, notes, broadcast, T, h }){
  const { all, one, run, insert, tx, log } = db, { id, row, person, boss, no } = h;
  // the day it was first sent for review counts, not how long the client took to answer
  const work = all.bind(null, `SELECT t.id, t.assignee_id u, t.due, t.done_at, t.revisions, (SELECT a.at FROM activity a WHERE a.entity='task' AND a.entity_id=t.id AND a.action='move' AND a.detail LIKE '%> 2' ORDER BY a.id LIMIT 1) sent FROM tasks t WHERE t.deleted=0 AND t.stage=4 AND t.done_at BETWEEN ? AND ?`);
  function tally(from, to){
    const m = new Map(), of = (u) => { if (!m.has(u)) m.set(u, { early: 0, ontime: 0, late: 0, shoots: 0, shouts: 0, revisions: 0, points: 0 }); return m.get(u); };
    for (const t of work(from, to)) { const d = t.sent ? local(new Date(t.sent)).date : t.done_at, r = of(t.u); r[d < t.due ? "early" : d === t.due ? "ontime" : "late"]++; r.revisions += t.revisions; }
    for (const s of all("SELECT k.user_id u FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE s.status='done' AND s.date BETWEEN ? AND ?", from, to)) of(s.u).shoots++;
    const wk = new Map(); for (const s of all("SELECT to_id u, day FROM shoutouts WHERE day BETWEEN ? AND ?", from, to)) { const k = `${s.u}:${addDays(s.day, -((weekday(s.day) + 1) % 7))}`; wk.set(k, (wk.get(k) || 0) + 1); of(s.u).shouts++; if (wk.get(k) <= POINTS.shoutsAWeek) of(s.u).points += POINTS.shout; }
    for (const r of m.values()) r.points += r.early * POINTS.early + r.ontime * POINTS.ontime + r.late * POINTS.late + r.shoots * POINTS.shoot; return m;
  }
  const range = (m) => [`${m}-01`, `${m}-${String(monthDays(m)).padStart(2, "0")}`], blank = { early: 0, ontime: 0, late: 0, shoots: 0, shouts: 0, revisions: 0, points: 0 };
  // working days in a row with real work; days off don't break it, and today only counts once there is something
  function streak(u){
    const off = db.settings().off_days, t = local().date, days = new Set([...all("SELECT DISTINCT day d FROM time_entries WHERE user_id=? AND void=0 AND end IS NOT NULL AND day>=?", u, addDays(t, -120)).map((x) => x.d), ...all("SELECT s.date d FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE k.user_id=? AND s.status='done' AND s.date>=?", u, addDays(t, -120)).map((x) => x.d), ...all("SELECT at FROM activity WHERE user_id=? AND action IN ('move','upload') AND at>=?", u, addDays(t, -121)).map((x) => local(new Date(x.at)).date)]);
    let n = 0; for (let d = t, i = 0; i < 120; i++, d = addDays(d, -1)) { if (days.has(d)) n++; else if (!off.includes(weekday(d)) && d !== t) break; } return n;
  }
  /* out of 100: 40 on time, 30 approved without changes, 30 amount of work compared with that person's own usual month, so different jobs compete fairly */
  function board(m){
    const now = tally(...range(m)), past = [1, 2, 3].map((i) => tally(...range(addMonths(m, -i)))), ever = tally("2000-01-01", "2999-12-31");
    const team = all("SELECT id FROM users WHERE active=1"), did = team.map((u) => (now.get(u.id) || blank).points).filter(Boolean), avg = did.length ? did.reduce((a, b) => a + b, 0) / did.length : 0;
    const rows = team.map(({ id: u }) => {
      const r = now.get(u) || blank, tasks = r.early + r.ontime + r.late, n = tasks + r.shoots, own = past.map((p) => (p.get(u) || blank).points).filter(Boolean), base = own.length ? own.reduce((a, b) => a + b, 0) / own.length : avg, e = ever.get(u) || blank, st = streak(u);
      const score = n ? Math.round(40 * (n - r.late) / n + 30 * Math.max(0, 1 - (tasks ? r.revisions / tasks : 0) / 3) + 30 * Math.min(1, base ? r.points / base : 1)) : 0;
      return { user_id: u, ...r, done: n, score, streak: st, badges: [...(st >= 7 ? ["streak"] : []), ...(e.early >= 5 ? ["early"] : []), ...(e.shouts >= 5 ? ["loved"] : []), ...(e.points >= 100 ? ["hundred"] : []), ...(e.early + e.ontime + e.late >= 50 ? ["fifty"] : [])] };
    }).sort((a, b) => b.score - a.score || b.points - a.points || a.user_id - b.user_id);
    return rows;
  }
  const winner = () => one("SELECT month,user_id,note FROM awards ORDER BY month DESC LIMIT 1") || null, shouts = (n) => all("SELECT id,from_id,to_id,icon,body,at FROM shoutouts ORDER BY id DESC LIMIT ?", n);
  on("GET", "/api/team/:month", "staff", (c) => { const m = V.month(c.p.month, "month"), rows = board(m); return { month: m, rows, award: one("SELECT * FROM awards WHERE month=?", m) || null, suggest: (rows.find((r) => r.done >= 3) || {}).user_id || null, awards: all("SELECT month,user_id,note FROM awards ORDER BY month DESC LIMIT 12"), shouts: shouts(30), rules: POINTS }; });
  const post = (kind, u, body) => { const ch = one("SELECT id FROM channels WHERE kind=? AND closed=0 ORDER BY id LIMIT 1", kind); if (ch) { insert("messages", { channel_id: ch.id, user_id: u, body, at: iso() }); broadcast("chat"); } };
  on("POST", "/api/shoutouts", "staff", (c) => tx(() => {
    const to = person(c.b.to_id), body = V.str(c.b.body, "الرسالة / Message", { max: 300, req: true }), icon = V.one(c.b.icon, ICONS, "icon", ICONS[0]), day = local().date; if (to === c.user.id) throw bad("اختر شخصاً غيرك", "Choose someone else");
    if (one("SELECT COUNT(*) n FROM shoutouts WHERE from_id=? AND day=?", c.user.id, day).n >= 5) throw bad("5 شكر باليوم كحد أقصى", "5 shoutouts a day at most");
    const i = insert("shoutouts", { from_id: c.user.id, to_id: to, icon, body, day, at: iso() }), p = row("users", to); post("team", c.user.id, `${icon} @${p.name_ar} ${body}`);
    notes.notify([to], { ar: [`${icon} شكر من ${c.user.name_ar}`, body], en: [`${icon} Shoutout from ${c.user.name_en}`, body] }, "#/team"); log(c.user, "shoutout", "user", to, body); broadcast("team"); return { id: i };
  }));
  on("DELETE", "/api/shoutouts/:id", "staff", (c) => { const s = row("shoutouts", id(c)); if (!boss(c.user) && s.from_id !== c.user.id) throw no(); run("DELETE FROM shoutouts WHERE id=?", s.id); broadcast("team"); return {}; });
  // the score only suggests; a person in charge decides
  on("POST", "/api/awards", "mgmt", (c) => tx(() => {
    const m = V.month(c.b.month, "month"), u = person(c.b.user_id), note = V.str(c.b.note, "السبب / Why", { max: 300 }); if (m > local().month) throw bad("هذا الشهر لم يبدأ", "That month hasn't started");
    const old = one("SELECT user_id FROM awards WHERE month=?", m); run("INSERT INTO awards(month,user_id,note,by_id,at) VALUES(?,?,?,?,?) ON CONFLICT(month) DO UPDATE SET user_id=excluded.user_id,note=excluded.note,by_id=excluded.by_id,at=excluded.at", m, u, note, c.user.id, iso());
    const p = row("users", u); if (!old || old.user_id !== u) { post("news", c.user.id, `🏆 موظف الشهر ${m}: ${p.name_ar}${note ? `\n${note}` : ""}`); notes.notify(all("SELECT id FROM users WHERE active=1").map((x) => x.id), { ar: ["🏆 موظف الشهر", `${p.name_ar}${note ? `. ${note}` : ""}`], en: ["🏆 Employee of the month", `${p.name_en}${note ? `. ${note}` : ""}`] }, "#/team"); }
    log(c.user, "award", "user", u, m); broadcast("team"); return {};
  }));
  return { winner, last: () => shouts(1)[0] || null };
}
