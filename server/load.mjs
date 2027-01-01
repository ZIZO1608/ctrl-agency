/* Two questions about hours: who is full and who is free this week, and which client uses more hours than the package pays for. */
import { V, local, addDays, addMonths, weekday } from "./util.mjs";
const HOUR = 3600e3, r1 = (x) => Math.round(x * 10) / 10;
const SHOOT = "(substr(s.end,1,2)*60+substr(s.end,4,2)-substr(s.start,1,2)*60-substr(s.start,4,2))/60.0";

export function loadRoutes({ on, db, h }){
  const { all, one } = db, { cname, can } = h;
  const saturday = (d) => addDays(d, -((weekday(d) + 1) % 7));
  // how long a piece takes here: the real average of the last three months, or a careful guess until there are three finished ones
  function usual(){
    const s = db.settings(), guess = { reel: s.levels.simple.edit, post: 1.5, story: 0.5, design: 2, print: 1, other: 1 };
    for (const x of all("SELECT kind, COUNT(*) n, AVG(h) h FROM (SELECT t.kind, SUM(e.end-e.start)/3600000.0 h FROM tasks t JOIN time_entries e ON e.task_id=t.id AND e.void=0 AND e.end IS NOT NULL WHERE t.stage=4 AND t.deleted=0 AND t.done_at>=? GROUP BY t.id) GROUP BY kind", addDays(local().date, -92))) if (x.n >= 3) guess[x.kind] = x.h;
    return guess;
  }
  function week(date){
    const a = saturday(date), b = addDays(a, 6), t = local().date, s = db.settings(), g = usual(), now = Date.now();
    const days = Array.from({ length: 7 }, (_, i) => addDays(a, i)), cap = Object.fromEntries(days.map((d) => [d, d < t || s.off_days.includes(weekday(d)) ? 0 : s.day_hours]));
    const team = all("SELECT id,jobs FROM users WHERE active=1 ORDER BY id").map((u) => {
      const items = [], add = (day, hours, x) => { if (day >= a && day <= b) items.push({ day, hours: r1(hours), ...x }); };
      // something late still has to be done, so it sits on today
      for (const k of all("SELECT id,title,kind,client_id,due,plan_min,(SELECT COALESCE(SUM(COALESCE(end,asked,?)-start),0) FROM time_entries e WHERE e.task_id=tasks.id AND e.void=0) spent FROM tasks WHERE assignee_id=? AND deleted=0 AND stage<2 AND hold IS NULL AND due<=? ORDER BY due,id", now, u.id, b)) add(k.due < t ? t : k.due, Math.max(0.25, (k.plan_min ? k.plan_min / 60 : g[k.kind]) - k.spent / HOUR), { type: "task", id: k.id, title: k.title, client_id: k.client_id, client: cname(k.client_id), late: k.due < t });
      for (const k of all(`SELECT s.id,s.title,s.date,s.start,s.client_id,${SHOOT} hours FROM shoots s JOIN shoot_crew c ON c.shoot_id=s.id WHERE c.user_id=? AND s.status='planned' AND s.date BETWEEN ? AND ?`, u.id, t > a ? t : a, b)) add(k.date, k.hours, { type: "shoot", id: k.id, title: k.title, client_id: k.client_id, client: cname(k.client_id), start: k.start });
      for (const k of all("SELECT p.id,p.title,p.kind,p.date,p.month,p.client_id FROM plan_items p JOIN clients c ON c.id=p.client_id WHERE p.assignee_id=? AND p.task_id IS NULL AND c.active=1 AND p.date BETWEEN ? AND ?", u.id, t > a ? t : a, b)) if (g[k.kind]) add(k.date, g[k.kind], { type: "plan", id: k.id, title: k.title, client_id: k.client_id, client: cname(k.client_id), month: k.month });
      const load = r1(items.reduce((x, i) => x + i.hours, 0)), total = Object.values(cap).reduce((x, y) => x + y, 0);
      return { user_id: u.id, jobs: JSON.parse(u.jobs), items: items.sort((x, y) => x.day.localeCompare(y.day)), load, cap: total, free: r1(total - load) };
    });
    return { from: a, cap, day_hours: s.day_hours, team };
  }
  on("GET", "/api/time/load/:date", "team", (c) => week(V.date(c.p.date, "التاريخ / Date")));

  /* can we take one more client? What is promised every month to the clients we have, and the hours of the people who do it. The page does the sum (public/fit.js) */
  on("GET", "/api/time/fit", "clients|team", (c) => {
    const s = db.settings(), g = usual(), from = addDays(local().date, -92), next = addMonths(local().month, 1), $ = can(c.user, "prices"), sh = one(`SELECT COUNT(*) n, AVG(${SHOOT}) h FROM shoots s WHERE s.status='done' AND s.date>=?`, from);
    const sum = one("SELECT COUNT(*) n, COALESCE(SUM(reels),0) reels, COALESCE(SUM(posts),0) posts, COALESCE(SUM(stories),0) stories, COALESCE(SUM(shoots),0) shoots FROM clients WHERE active=1 AND reels+posts+stories+shoots>0 AND (ends IS NULL OR ends>=?) AND (starts IS NULL OR starts<=?)", `${next}-01`, `${next}-31`);
    const t = local().date, out = one("SELECT COUNT(*) n, COALESCE(SUM(reels),0) reels, COALESCE(SUM(posts),0) posts, COALESCE(SUM(stories),0) stories, COALESCE(SUM(shoots),0) shoots FROM clients WHERE active=1 AND reels+posts+stories+shoots>0 AND ((ends>=?1 AND ends<?2) OR (starts>?3 AND (ends IS NULL OR ends>=?2)))", t, `${next}-01`, `${next}-31`);   // still clients, but next month is not agreed yet
    const real = (k) => one("SELECT COUNT(DISTINCT t.id) n FROM tasks t JOIN time_entries e ON e.task_id=t.id AND e.void=0 AND e.end IS NOT NULL WHERE t.kind=? AND t.stage=4 AND t.deleted=0 AND t.done_at>=?", k, from).n >= 3, { n, ...now } = sum;
    return { hours: { reel: g.reel, post: g.post, story: g.story, shoot: sh.n >= 3 ? sh.h : 2 }, real: { reel: real("reel"), post: real("post"), shoot: sh.n >= 3 }, cap: Math.round(s.day_hours * (7 - s.off_days.length) * 52 / 12), clients: n, now, out,
      people: all("SELECT id,jobs FROM users WHERE active=1 ORDER BY id").map((u) => ({ user_id: u.id, jobs: JSON.parse(u.jobs) })).filter((u) => u.jobs.some((j) => ["editor", "designer", "photographer"].includes(j))),
      packages: all("SELECT id,name,posts,reels,stories,shoots FROM packages WHERE active=1 AND posts+reels+stories+shoots>0 ORDER BY id"), cost: $ ? { hour: s.hour_rate, shoot: s.shoot_cost } : null };
  });

  /* the hours a package pays for: typed for the client, or the fee divided by what one hour costs us. Work charged on its own is not counted */
  function clientHours(month, only = 0){
    const s = db.settings(), used = new Map();
    for (const x of all(`SELECT client_id, SUM(h) h FROM (
      SELECT COALESCE(t.client_id,e.client_id) client_id, (COALESCE(e.end,e.asked,?2)-e.start)/3600000.0 h FROM time_entries e LEFT JOIN tasks t ON t.id=e.task_id WHERE e.void=0 AND e.day LIKE ?1 AND COALESCE(t.in_package,1)=1
      UNION ALL SELECT s.client_id, ${SHOOT} h FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE s.status='done' AND s.date LIKE ?1) WHERE client_id IS NOT NULL GROUP BY client_id`, month + "-%", Date.now())) used.set(x.client_id, x.h);
    return all(`SELECT id,name,fee,hours_month FROM clients WHERE active=1 ${only ? "AND id=?" : ""} ORDER BY name`, ...(only ? [only] : [])).map((c) => { const own = !!c.hours_month, limit = own ? c.hours_month : s.hour_rate && c.fee ? c.fee / s.hour_rate : null, u = used.get(c.id) || 0; return { client_id: c.id, name: c.name, used: r1(u), limit: limit ? r1(limit) : null, own, part: limit ? u / limit : null }; });
  }
  // a limit that comes from the fee would give the price away, so it is only for people who see prices
  const hoursFor = (u, l) => (can(u, "prices", "money") ? l : l.map((x) => (x.own ? x : { ...x, limit: null, part: null })));
  on("GET", "/api/time/clients/:month", "clients|team", (c) => ({ month: V.month(c.p.month, "month"), rate: can(c.user, "prices", "money") ? db.settings().hour_rate : null, clients: hoursFor(c.user, clientHours(c.p.month)).sort((a, b) => (b.part ?? -1) - (a.part ?? -1) || b.used - a.used) }));
  // said once at 80%, and once when they are used up
  function alarms(once, tell){
    const m = local().month; for (const c of clientHours(m)) if (c.part >= 0.8) {
      const over = c.part >= 1; once(`hours${over ? 100 : 80}:${c.client_id}:${m}`, () => { if (over) once(`hours80:${c.client_id}:${m}`, () => {}); tell(over ? { ar: [`انتهت ساعات ${c.name}`, `عملنا ${c.used} ساعة، والباقة تغطي ${c.limit}`], en: [`${c.name}: hours used up`, `${c.used} hours worked, the package covers ${c.limit}`] } : { ar: [`ساعات ${c.name} قاربت على الانتهاء`, `عملنا ${c.used} من ${c.limit} ساعة هذا الشهر`], en: [`${c.name}: hours almost used`, `${c.used} of ${c.limit} hours this month`] }, `#/client/${c.client_id}`); });
    }
  }
  return { clientHours, hoursFor, alarms };
}
