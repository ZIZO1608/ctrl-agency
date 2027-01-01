/* The work timer: one running per person, pause and continue, work that is not a task, planned time, and fixing forgotten time. */
import { V, bad, local, addDays, monthDays, waited } from "./util.mjs";
const HOUR = 3600e3, NUDGE = 45 * 60e3;
// work that is not a task
export const WHAT = { meeting: ["اجتماع", "Meeting"], client: ["تواصل مع زبون", "Talking to a client"], prep: ["تجهيز وديكور", "Preparation and decor"], print: ["متابعة طباعة", "Print follow-up"], admin: ["ترتيب وإدارة", "Office work"], other: ["عمل آخر", "Other work"] };

export function timeRoutes({ on, db, notes, broadcast, stage, h }){
  const { all, one, run, insert, update, tx, log } = db, { id, row, client, can: may, no, cname, task } = h;
  const SEL = "SELECT e.*, t.title, t.kind, t.plan_min, COALESCE(t.client_id,e.client_id) cid FROM time_entries e LEFT JOIN tasks t ON t.id=e.task_id";
  const hours = (w, ...a) => one(`SELECT COALESCE(SUM(COALESCE(end,asked,${Date.now()})-start),0) s FROM time_entries WHERE void=0 AND ${w}`, ...a).s / HOUR;
  const title = (e, l = 0) => e.title || WHAT[e.what][l], link = (e) => (e.task_id ? `#/task/${e.task_id}` : "#/time");
  const say = (e, ar, en, tag = "timer") => notes.notify([e.user_id], { ar: [ar[0], ar[1](title(e, 0))], en: [en[0], en[1](title(e, 1))] }, link(e), tag);

  /* ---- running and paused. Start and end times come from this server, never from the phone ---- */
  const live = (uid) => one(`${SEL} WHERE e.user_id=? AND e.end IS NULL`, uid);
  // a pause is the last thing you did today, marked so it can go on with one tap
  const held = (uid) => { const e = one(`${SEL} WHERE e.user_id=? AND e.void=0 AND e.hand=0 ORDER BY e.start DESC, e.id DESC LIMIT 1`, uid); return e && e.paused && e.end && local(new Date(e.end)).date === local().date && can(e, uid) ? e : null; };
  const can = (e, uid) => !e.task_id || !!one("SELECT 1 x FROM tasks WHERE id=? AND deleted=0 AND hold IS NULL AND stage<2 AND assignee_id=?", e.task_id, uid);
  function running(uid){
    const e = live(uid) || held(uid); if (!e) return null;
    // the clock shows the whole day on this work, so a pause does not set it back to zero
    const same = "user_id=? AND day=? AND id<>? AND end IS NOT NULL AND task_id IS ? AND what IS ? AND client_id IS ?", past = hours(same, uid, e.day, e.id, e.task_id, e.what, e.client_id) * HOUR;
    return { id: e.id, task_id: e.task_id, what: e.what, title: e.title, client_id: e.cid, kind: e.kind, start: e.start, asked: e.asked, paused: e.end ? e.end : null, base: Math.round(past + (e.end ? e.end - e.start : 0)), plan: e.plan_min, spent: e.task_id ? hours("task_id=? AND id<>?", e.task_id, e.id) + (e.end ? (e.end - e.start) / HOUR : 0) : 0 };
  }
  const stop = (e, at = Date.now(), auto = 0, paused = 0) => { update("time_entries", e.id, { end: Math.max(e.start, at), auto, paused }); broadcast("time"); };
  // whoever taps it is there, so an open "Still working?" is answered by that tap. When someone else stops it, the unanswered time doesn't count
  const halt = (e, me = false, paused = 0) => (e.asked && !me ? stop(e, e.asked, 1) : stop(e, Date.now(), 0, paused));
  const stopTask = (tid, by = 0) => { for (const e of all("SELECT * FROM time_entries WHERE task_id=? AND end IS NULL", tid)) halt(e, e.user_id === by); run("UPDATE time_entries SET paused=0 WHERE task_id=? AND paused>0", tid); };
  const stopUser = (uid, me = false) => { const e = live(uid); if (e) halt(e, me); run("UPDATE time_entries SET paused=0 WHERE user_id=? AND paused>0", uid); };
  const begin = (uid, x) => { stopUser(uid, true); const now = Date.now(); insert("time_entries", { user_id: uid, task_id: null, what: null, client_id: null, ...x, start: now, seen: now, day: local().date }); broadcast("time"); return { timer: running(uid) }; };

  function check(now = Date.now()){
    const s = db.settings();
    for (const e of all(`${SEL} WHERE e.end IS NULL`)) {
      if (e.asked) { if (now - e.asked >= s.check_wait * 60e3) { stop(e, e.asked, 1); say(e, ["توقف المؤقت", (t) => `${t}. إذا كنت ما زلت تعمل، شغّله وصحّح الوقت من صفحة وقتي.`], ["The timer stopped", (t) => `${t}. If you were still working, start it again and fix the time in My time.`]); } }
      else if (now - e.seen >= s.check_every * 60e3) { update("time_entries", e.id, { asked: now }); say(e, ["هل ما زلت تعمل؟", (t) => t], ["Still working?", (t) => t]); broadcast("time"); }
      // the planned time is a friendly word to the person working, once
      if (e.plan_min && !e.asked && one("SELECT 1 x FROM tasks WHERE id=? AND plan_told=0", e.task_id) && (hours("task_id=? AND id<>?", e.task_id, e.id) * HOUR + now - e.start) >= e.plan_min * 60e3) { update("tasks", e.task_id, { plan_told: 1 }); say(e, ["وصلت إلى الوقت المخطط", (t) => t], ["You reached the planned time", (t) => t], "plan"); }
    }
    for (const e of all(`${SEL} WHERE e.paused=1 AND e.end IS NOT NULL AND e.end<=?`, now - NUDGE)) { update("time_entries", e.id, { paused: 2 }); const p = held(e.user_id); if (p && p.id === e.id && !live(e.user_id)) say(e, ["المؤقت متوقف مؤقتاً منذ 45 دقيقة", (t) => t], ["Paused for 45 minutes", (t) => t]); }
  }

  on("POST", "/api/tasks/:id/start", "staff", (c) => tx(() => {
    const t = task(c); if (t.assignee_id !== c.user.id) throw bad("المؤقت لصاحب المهمة فقط", "Only the person on the task can run its timer"); if (t.stage > 1) throw bad("هذه المهمة ليست قيد العمل", "This task isn't in progress");
    const r = live(c.user.id); if (r && r.task_id === t.id) return { timer: running(c.user.id) };
    if (t.stage === 0) stage(t, 1, c.user, ""); else if (t.hold) update("tasks", t.id, { due: waited(t, local().date), hold: null, hold_on: null });
    return begin(c.user.id, { task_id: t.id });
  }));
  on("POST", "/api/time/start", "staff", (c) => tx(() => begin(c.user.id, { what: V.one(c.b.what, Object.keys(WHAT), "العمل / Work"), client_id: client(c.b.client_id, { req: false }) })));
  on("POST", "/api/time/pause", "staff", (c) => tx(() => { const e = live(c.user.id); if (e) halt(e, true, 1); return { timer: running(c.user.id) }; }));
  on("POST", "/api/time/resume", "staff", (c) => tx(() => { if (live(c.user.id)) return { timer: running(c.user.id) }; const e = held(c.user.id); if (!e) throw bad("لا يوجد عمل متوقف لتتابعه", "There is nothing paused to continue"); return begin(c.user.id, { task_id: e.task_id, what: e.what, client_id: e.client_id }); }));
  on("POST", "/api/time/stop", "staff", (c) => tx(() => { stopUser(c.user.id, true); return {}; }));
  on("POST", "/api/time/here", "staff", (c) => { run("UPDATE time_entries SET seen=?, asked=NULL WHERE user_id=? AND end IS NULL", Date.now(), c.user.id); broadcast("time"); return { timer: running(c.user.id) }; });

  /* ---- the records ---- */
  const odd = (e) => { const s = local(new Date(e.start)).time, n = ((e.end || Date.now()) - e.start) / HOUR; return [...(n > 6 ? ["long"] : []), ...(s < "06:00" ? ["night"] : []), ...(e.auto ? ["auto"] : []), ...(e.hand ? ["hand"] : [])]; };
  const entries = (w, ...a) => all(`${SEL} WHERE ${w} ORDER BY e.start DESC LIMIT 1500`, ...a).map((e) => ({ id: e.id, user_id: e.user_id, task_id: e.task_id, what: e.what, title: e.title, client_id: e.cid, client: cname(e.cid), day: e.day, start: e.start, end: e.end, void: e.void, note: e.note, flags: odd(e) }));
  const SH = "(substr(s.end,1,2)*60+substr(s.end,4,2)-substr(s.start,1,2)*60-substr(s.start,4,2))/60.0", shoots = (uid, a, b) => all(`SELECT s.id,s.date day,s.start,s.end,s.title,s.client_id,${SH} hours FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE k.user_id=? AND s.status='done' AND s.date BETWEEN ? AND ? ORDER BY s.date,s.start`, uid, a, b);
  const saturday = (d) => { const n = (new Date(d + "T12:00:00Z").getUTCDay() + 1) % 7; return addDays(d, -n); };
  const byDay = (uid, a, b) => { const o = {}; for (const r of all(`SELECT day, SUM(COALESCE(end,asked,${Date.now()})-start)/3600000.0 h FROM time_entries WHERE void=0 AND user_id=? AND day BETWEEN ? AND ? GROUP BY day`, uid, a, b)) o[r.day] = r.h; for (const s of shoots(uid, a, b)) o[s.day] = (o[s.day] || 0) + s.hours; return o; };
  const team = () => all("SELECT id FROM users WHERE active=1 ORDER BY id").map((u) => u.id);

  on("GET", "/api/time/live", "team", () => ({ now: Date.now(), team: team().map((u) => ({ user_id: u, timer: running(u), today: hours("user_id=? AND day=?", u, local().date), last: (one("SELECT MAX(end) e FROM time_entries WHERE user_id=? AND void=0", u) || {}).e })) }));
  // one person's week, Saturday to Friday. Everyone sees their own, management sees anyone's
  on("GET", "/api/time/week/:id/:date", "staff", (c) => {
    const u = row("users", id(c)); if (!may(c.user, "team") && u.id !== c.user.id) throw no();
    const a = saturday(V.date(c.p.date, "التاريخ / Date")), b = addDays(a, 6);
    return { user_id: u.id, from: a, now: Date.now(), by_day: byDay(u.id, a, b), before: Object.values(byDay(u.id, addDays(a, -7), addDays(a, -1))).reduce((x, y) => x + y, 0), entries: entries("e.user_id=? AND e.day BETWEEN ? AND ?", u.id, a, b), shoots: shoots(u.id, a, b), timer: u.id === c.user.id ? running(u.id) : null, tasks: u.id === c.user.id ? mine(u.id) : [] };
  });
  // tasks you can start now, the ones returned for changes and the soonest first
  const mine = (uid) => all("SELECT t.id,t.title,t.kind,t.client_id,t.stage,t.due,t.revisions FROM tasks t WHERE t.assignee_id=? AND t.deleted=0 AND t.stage<2 AND t.hold IS NULL ORDER BY (t.stage=1 AND t.revisions>0) DESC, t.due, t.id LIMIT 40", uid).map((t) => ({ ...t, client: cname(t.client_id) }));
  on("GET", "/api/time/mine", "staff", (c) => mine(c.user.id));
  // for a time typed by hand: also work that already moved on or finished lately
  on("GET", "/api/time/recent", "staff", (c) => all("SELECT id,title,client_id FROM tasks WHERE assignee_id=? AND deleted=0 AND (stage<4 OR done_at>=?) ORDER BY stage>1, due LIMIT 80", c.user.id, addDays(local().date, -14)).map((t) => ({ id: t.id, title: t.title, client: cname(t.client_id) })));
  on("GET", "/api/time/team/:date", "team", (c) => { const a = saturday(V.date(c.p.date, "التاريخ / Date")), b = addDays(a, 6); return { from: a, team: team().map((u) => ({ user_id: u, by_day: byDay(u, a, b), hand: one("SELECT COUNT(*) n FROM time_entries WHERE user_id=? AND void=0 AND hand=1 AND day BETWEEN ? AND ?", u, a, b).n })) }; });
  // the month for a spreadsheet
  on("GET", "/api/time/sheet/:month", "team", (c) => {
    const m = V.month(c.p.month, "month"), a = `${m}-01`, b = `${m}-${String(monthDays(m)).padStart(2, "0")}`;
    return all(`${SEL} WHERE e.void=0 AND e.end IS NOT NULL AND e.day BETWEEN ? AND ? ORDER BY e.day, e.start`, a, b).map((e) => ({ user_id: e.user_id, day: e.day, start: local(new Date(e.start)).time, end: local(new Date(e.end)).time, hours: Math.round((e.end - e.start) / HOUR * 100) / 100, title: e.title, what: e.what, client: cname(e.cid), hand: e.hand, note: e.note }))
      .concat(team().flatMap((u) => shoots(u, a, b).map((s) => ({ user_id: u, day: s.day, start: s.start, end: s.end, hours: Math.round(s.hours * 100) / 100, title: s.title, what: "shoot", client: cname(s.client_id), hand: 0, note: "" })))).sort((x, y) => (x.day + x.start).localeCompare(y.day + y.start));
  });
  on("GET", "/api/tasks/:id/time", "staff", (c) => {
    const t = task(c), l = all("SELECT SUM(e.end-e.start)/3600000.0 h FROM tasks t JOIN time_entries e ON e.task_id=t.id AND e.void=0 AND e.end IS NOT NULL WHERE t.kind=? AND t.stage=4 AND t.deleted=0 AND t.done_at>=? GROUP BY t.id", t.kind, addDays(local().date, -92));
    return { hours: hours("task_id=?", t.id), usual: l.length >= 3 ? l.reduce((a, x) => a + x.h, 0) / l.length : null, rows: entries("e.task_id=?", t.id) };
  });

  /* time typed by hand, for a forgotten start or stop. The old record is switched off and stays readable, and the new one always says it was typed */
  on("POST", "/api/time/add", "staff", (c) => tx(() => {
    const old = c.b.replaces ? row("time_entries", V.int(c.b.replaces, "id", { min: 1 })) : null; if (old && (old.user_id !== c.user.id || old.void || !old.end)) throw no();
    const day = V.date(c.b.day, "اليوم / Day"), at = (t) => Date.parse(`${day}T${t}:00Z`) - off(day), today = local().date, reason = V.str(c.b.reason, "السبب / Reason", { max: 200, req: true });
    if (day > today || day < addDays(today, -14)) throw bad("يمكن إضافة وقت لآخر 14 يوماً فقط", "You can add time for the last 14 days only");
    let start = at(V.time(c.b.from, "من / From")), end = at(V.time(c.b.to, "إلى / To")); if (end < start) end += 24 * HOUR;   // work that went past midnight
    if (end - start < 60e3) throw bad("وقت البداية والنهاية متساويان", "The start and the end are the same"); if (end - start > 16 * HOUR) throw bad("تأكد من البداية والنهاية، المدة طويلة جداً", "Check the start and the end, that is too long");
    if (end > Date.now() + 60e3) throw bad("هذا الوقت لم يأتِ بعد", "That time hasn't come yet");
    const x = { task_id: null, what: null, client_id: null }; if (old && c.b.work === undefined) Object.assign(x, { task_id: old.task_id, what: old.what, client_id: old.client_id });
    else { const w = String(c.b.work || ""); if (/^\d+$/.test(w)) { const t = task(c, Number(w)); if (t.assignee_id !== c.user.id && !(old && old.task_id === t.id)) throw no(); x.task_id = t.id; } else { x.what = V.one(w, Object.keys(WHAT), "العمل / Work"); x.client_id = client(c.b.client_id, { req: false }); } }
    // the form shows minutes, the record has seconds: an unchanged time keeps its own, and a neighbour in the same minute is not an overlap
    const minute = (a, b) => Math.floor(a / 60e3) === Math.floor(b / 60e3); if (old && minute(old.start, start)) start = old.start; if (old && minute(old.end, end)) end = old.end;
    for (const n of all("SELECT start,end FROM time_entries WHERE user_id=? AND void=0 AND id<>? AND start<? AND COALESCE(end,?)>?", c.user.id, old ? old.id : 0, end, Date.now(), start)) { if (n.end && n.end - start < 60e3) start = n.end; else if (end - n.start < 60e3) end = n.start; }
    const hit = one(`${SEL} WHERE e.user_id=? AND e.void=0 AND e.id<>? AND e.start<? AND COALESCE(e.end,?)>? LIMIT 1`, c.user.id, old ? old.id : 0, end, Date.now(), start);
    if (hit) { const f = (t) => local(new Date(t)).time; throw bad(`يتداخل مع: ${title(hit, 0)}، ${f(hit.start)} - ${hit.end ? f(hit.end) : "الآن"}`, `It overlaps with: ${title(hit, 1)}, ${f(hit.start)} - ${hit.end ? f(hit.end) : "now"}`); }
    if (old) update("time_entries", old.id, { void: 1, paused: 0, note: reason });
    const i = insert("time_entries", { user_id: c.user.id, ...x, start, end, seen: end, day, hand: 1, note: reason }); log(c.user, old ? "fix" : "add", "time", i, reason); broadcast("time"); return { id: i };
  }));
  const off = (day) => { const p = local(new Date(`${day}T12:00:00Z`)).time.split(":"); return ((Number(p[0]) - 12) * 60 + Number(p[1])) * 60e3; };
  // a wrong entry is switched off with a reason, never rewritten. People can take out their own
  on("POST", "/api/time/:id/void", "staff", (c) => tx(() => { const e = row("time_entries", id(c)); if (!may(c.user, "team") && e.user_id !== c.user.id) throw no(); const why = V.str(c.b.reason, "السبب / Reason", { max: 200, req: true }); if (!e.end) stop(e); update("time_entries", e.id, { void: 1, paused: 0, note: why }); log(c.user, "void", "time", e.id, why); broadcast("time"); return {}; }));
  // what a reel or a post really takes here, from finished work
  on("GET", "/api/time/averages", "prices|team|settings", () => Object.fromEntries(["reel", "post", "design"].map((k) => { const l = all("SELECT SUM(e.end-e.start)/3600000.0 h FROM tasks t JOIN time_entries e ON e.task_id=t.id AND e.void=0 AND e.end IS NOT NULL WHERE t.kind=? AND t.stage=4 AND t.deleted=0 AND t.done_at>=? GROUP BY t.id", k, addDays(local().date, -92)).map((x) => x.h); return [k, { n: l.length, hours: l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length * 10) / 10 : 0 }]; })));
  return { running, stopTask, stopUser, check, entries, hours };
}
