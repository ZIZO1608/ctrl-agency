/* Every address of the system. Level: "staff" = logged in, a switch ("money", or "money|prices" for either) = whoever has it (access.mjs), "dev" = a system manager only, "open" = no login. */
import fs from "node:fs";
import path from "node:path";
import { KEYS, extrasOf, roleRoutes, PROFIT, OWN_PAY, stale } from "./access.mjs";
import { V, half, bad, fail, iso, local, addDays, addMonths, monthDays, weekday, token, sha, waited } from "./util.mjs";
import { hashPassword, goodPassword, noPassword } from "./auth.mjs";
import { render, pdf, sheet, image } from "./docs.mjs";
import { calendarPage } from "./calpage.mjs";
import { DEFAULTS } from "./db.mjs";
import { teamRoutes } from "./team.mjs";
import { cheerRoutes } from "./cheer.mjs";
import { noteRoutes } from "./notebook.mjs";
import { peopleRoutes } from "./people.mjs";
import { calendarRoutes, WORK } from "./calendar.mjs";
import { dailyRoutes } from "./daily.mjs";
import { roundRoutes } from "./round.mjs";
import { sheetRoutes } from "./sheet.mjs";
import { marksRoutes } from "./marks.mjs";
import { sessionRoutes } from "./sessions.mjs";
import { aheadRoutes } from "./ahead.mjs";
import { writerRoutes } from "./writer.mjs";
import { startRoutes } from "./start.mjs";
import { contractRoutes, TERMS } from "./contracts.mjs";
import { followRoutes } from "./follow.mjs";
import { exportRoutes } from "./export.mjs";

const KINDS = ["post", "reel", "story", "design", "print", "other"], JOBS = ["photographer", "editor", "designer", "social"];
const CATS = ["transport", "subscriptions", "equipment", "print", "rent", "ads", "salary", "other", "draw"];
const DAILY_WA = 15;   // more cold messages than this in a day and WhatsApp may block the number
const LEAD_ST = ["new", "contacted", "replied", "meeting", "proposal", "won", "lost", "skipped"];
// the voice note recorded with a new task. It explains the work to the team and is not the work itself
const NOTE = "(mime LIKE 'audio/%' AND name IN ('ملاحظة صوتية','Voice note'))";
export const MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "application/pdf": "pdf", "audio/webm": "weba", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav" };

export function makeApi({ db, form, auth, access, money, notes, jobs, leads, broadcast, publicUrl }){
  const R = []; const on = (method, p, level, fn) => R.push({ method, level, fn, re: new RegExp("^" + p.replace(/:(\w+)/g, "(?<$1>[\\w-]+)") + "$") });
  const { all, one, run, insert, update, tx, log } = db;
  const { can } = access, costs = (u) => can(u, "prices", "money"), phones = (u) => can(u, "tasks", "plan", "shoots", "clients", "prices", "money");
  const nf = () => fail(404, "غير موجود|Not found"), no = () => fail(403, "لا تملك صلاحية لهذا|You don't have access to this");
  const id = (c) => V.int(c.p.id, "id", { min: 1 });
  const row = (t, i) => { const r = Number.isInteger(i) && one(`SELECT * FROM ${t} WHERE id=?`, i); if (!r) throw nf(); return r; };
  const ref = (t, v, n, { req = true, active = false } = {}) => { const i = V.int(v, n, { min: 1, req }); if (i === null) return null; const r = one(`SELECT * FROM ${t} WHERE id=?`, i); if (!r || (active && !r.active)) throw bad(`اختيار غير صحيح: ${half(n, 0)}`, `Not a valid choice: ${half(n, 1)}`); return i; };
  const client = (v, o) => ref("clients", v, "الزبون / Client", o), person = (v, n = "الشخص / Person", o = {}) => ref("users", v, n, { active: true, ...o });
  const names = (u) => ({ ar: u.name_ar, en: u.name_en });
  const cname = (i) => (i ? (one("SELECT name FROM clients WHERE id=?", i) || {}).name || "" : "");
  const bool = (v) => (v ? 1 : 0);

  /* ---- login ---- */
  on("GET", "/api/state", "open", (c) => ({ setup: !one("SELECT 1 FROM users"), user: c.user ? me(c.user) : null }));
  const txt = (v) => (typeof v === "string" ? v : "");
  on("POST", "/api/setup", "open", async (c) => {
    auth.check("setup|" + c.ip, 8);
    if (one("SELECT 1 FROM users")) throw no();
    if (!c.setupOk(txt(c.b.code))) { auth.miss("setup|" + c.ip); throw bad("رمز الإعداد غير صحيح", "The setup code is wrong"); }
    const username = userName(txt(c.b.username)), pass = await hashPassword(goodPassword(c.b.password, username)); c.markDevice();
    return tx(() => { if (one("SELECT 1 FROM users")) throw no();
      const i = insert("users", { username, name_ar: V.str(c.b.name_ar, "الاسم / Name", { max: 60, req: true }), name_en: V.str(c.b.name_en, "Name", { max: 60, req: true }), level: "manager", jobs: "[]", pass, joined_at: iso(), created_at: iso() });
      const u = row("users", i); log(u, "setup", "system"); auth.record(i, 1, c.who, "setup"); c.setCookie(auth.issue(u, c.who)); return { user: me(u) }; });
  });
  // whoever was signed in on this browser before is signed out for real, not only forgotten by it
  const swap = (c, t, keep) => { auth.out(c.token); c.setCookie(t, keep); };
  on("POST", "/api/login", "open", async (c) => {
    c.markDevice(); const keep = c.b.keep === undefined || !!Number(c.b.keep), r = await auth.login({ username: txt(c.b.username), password: txt(c.b.password), code: txt(c.b.code), keep }, c.who);
    if (r.need) return { need: r.need }; swap(c, r.token, keep); log(r.user, "login", "user", r.user.id);
    if (!r.known) notes.notify([r.user.id], { ar: ["دخول من جهاز جديد", `${c.who.device || "جهاز غير معروف"}. إذا لم تكن أنت، غيّر كلمة السر فوراً.`], en: ["Signed in on a new device", `${c.who.device || "Unknown device"}. If this wasn't you, change your password now.`] }, "#/me", "login");
    if (r.how === "backup") notes.notify([r.user.id], backupNote(left(r.user.id)), "#/me", "login");
    return { user: me(r.user) };
  });
  const backupNote = (n) => ({ ar: ["استُعمل رمز احتياطي", n ? `بقي ${n === 1 ? "رمز واحد" : n === 2 ? "رمزان" : `${n} رموز`}` : "لم يبق شيء، أنشئ رموزاً جديدة"], en: ["A backup code was used", n ? `${n} left` : "None left, make new ones"] });
  const left = (i) => one("SELECT COUNT(*) n FROM backup_codes WHERE user_id=?", i).n;
  // the answer is always the same, so nobody learns which usernames exist
  on("POST", "/api/forgot", "open", (c) => {
    c.limit("forgot", 5); const u = one("SELECT * FROM users WHERE username=? AND active=1", txt(c.b.username).trim().toLowerCase()); if (!u) return {};
    const k = `forgot:${u.id}:${local().date}`, n = one("SELECT COUNT(*) n FROM sent_reminders WHERE key LIKE ?", k + ":%").n; if (n >= 3 || one("SELECT 1 FROM sent_reminders WHERE key LIKE ? AND at>?", k + ":%", new Date(Date.now() - 15 * 60e3).toISOString())) return {};
    run("INSERT OR IGNORE INTO sent_reminders(key,at) VALUES(?,?)", `${k}:${n}`, iso());
    // only a manager can help a manager. With no other one, the admins at least hear about it, and the link comes from the server (reset.mjs)
    const l = all("SELECT * FROM users WHERE active=1 AND joined_at IS NOT NULL AND id<>?", u.id).filter((x) => can(x, "users")), m = l.filter((x) => access.manages(x, u)), alone = !m.length;
    notes.notify((alone ? l : m).map((x) => x.id), { ar: [`${u.name_ar} لا يتذكر كلمة السر`, alone ? "حساب مدير النظام: رابطه يُنشأ من السيرفر فقط" : "تأكد أن الطلب منه، ثم أرسل له رابطاً جديداً"], en: [`${u.name_en} forgot the password`, alone ? "A system manager's account: its link can only be made on the server" : "Check it's really them, then send a new link"] }, `#/settings/team/${u.id}`, `forgot${u.id}`);
    return {};
  });
  // an invitation or a new password: opened with a one-time link. The key travels in the request, not in the address
  on("POST", "/api/link", "open", (c) => { c.limit("link", 60); return auth.opened(txt(c.b.token)); });
  on("POST", "/api/link/use", "open", async (c) => {
    c.limit("linkuse", 40); c.markDevice(); const r = await auth.useLink(txt(c.b.token), { password: c.b.password, code: txt(c.b.code), lang: c.b.lang }, c.who); swap(c, r.token); log(r.user, r.kind === "join" ? "join" : "password", "user", r.user.id); broadcast("settings");
    if (r.kind === "join") notes.notify(notes.who("users").filter((x) => x !== r.user.id), { ar: [`${r.user.name_ar} انضم إلى النظام`], en: [`${r.user.name_en} joined the system`] }, "#/settings/team");
    return { user: me(row("users", r.user.id)) };
  });
  on("POST", "/api/logout", "open", (c) => { if (c.user && c.b.endpoint) run("DELETE FROM push_subs WHERE endpoint=? AND user_id=?", String(c.b.endpoint), c.user.id); auth.out(c.token); c.setCookie(""); return {}; });
  const userName = (v) => { v = V.str(v, "اسم المستخدم / Username", { max: 30, req: true }).toLowerCase(); if (!/^[a-z0-9._-]{3,30}$/.test(v)) throw bad("اسم المستخدم بالأحرف الإنكليزية والأرقام فقط، 3 على الأقل", "The username takes English letters and numbers, 3 or more"); return v; };
  const me = (u) => ({ id: u.id, username: u.username, name: names(u), level: u.level, role: u.role_id, role_name: roleName(u), can: [...access.of(u)], jobs: JSON.parse(u.jobs), lang: u.lang, two: !!u.totp, must_change: !!u.must_change });
  // checking a password takes a moment. If management signed this person out or replaced the password meanwhile, nothing is changed
  const still = (c) => { const u = auth.user(c.token); if (!u || u.pass !== c.user.pass) throw fail(401, "login"); };
  on("PUT", "/api/me", "staff", async (c) => {
    if (c.b.lang) update("users", c.user.id, { lang: V.one(c.b.lang, ["ar", "en"], "lang") });
    if (c.b.password) { goodPassword(c.b.password, c.user.username); await auth.verify(c.user, c.b.current); if (c.user.must_change) auth.temp(c.user); if (c.b.current === c.b.password) throw bad("اختر كلمة سر مختلفة عن الحالية", "Choose a different password from the current one"); const pass = await hashPassword(c.b.password); tx(() => { still(c); update("users", c.user.id, { pass, must_change: 0, joined_at: c.user.joined_at || iso() }); run("DELETE FROM links WHERE user_id=?", c.user.id); auth.outAll(c.user.id, c.token); log(c.user, "password", "user", c.user.id); }); }
    return { user: me(row("users", c.user.id)) };
  });

  /* ---- my account: devices, history and two-step ---- */
  const history = (w, n, ...a) => all(`SELECT l.id,l.user_id,l.ok,l.how,l.device,l.ip,l.at FROM logins l WHERE ${w} ORDER BY l.id DESC LIMIT ${n}`, ...a);
  on("GET", "/api/me/security", "staff", (c) => ({ two: !!c.user.totp, codes: left(c.user.id), devices: auth.devices(c.user.id, c.token), logins: history("l.user_id=?", 12, c.user.id) }));
  on("POST", "/api/me/devices/out", "staff", (c) => { if (c.b.all) auth.outAll(c.user.id, c.token); else auth.outOne(c.user.id, txt(c.b.id)); log(c.user, "signout", "user", c.user.id); return {}; });
  on("POST", "/api/me/two/start", "staff", async (c) => { await auth.verify(c.user, c.b.current); still(c); if (c.user.totp) throw bad("التحقق بخطوتين مفعّل", "Two-step sign-in is already on"); return auth.twoStart(c.user); });
  on("POST", "/api/me/two/on", "staff", async (c) => { const codes = tx(() => auth.twoOn(c.user, txt(c.b.code))); log(c.user, "two-on", "user", c.user.id); return { codes }; });
  on("POST", "/api/me/two/off", "staff", async (c) => { await auth.verify(c.user, c.b.current); still(c); auth.twoOff(c.user.id); log(c.user, "two-off", "user", c.user.id); return {}; });
  on("POST", "/api/me/two/codes", "staff", async (c) => { await auth.verify(c.user, c.b.current); still(c); if (!c.user.totp) throw no(); return { codes: tx(() => auth.codes(c.user.id)) }; });

  /* ---- what every screen needs ---- */
  on("GET", "/api/boot", "staff", (c) => {
    const u = c.user, b = access.of(u).size > 0, s = db.settings(), $ = costs(u), ph = phones(u); if (!$) for (const k of COSTS) delete s[k]; c.setCookie(c.token, auth.renew(c.token));
    return { user: me(u), today: local().date, ms: Date.now(), users: all("SELECT id,name_ar,name_en,level,role_id,extra,jobs,active FROM users ORDER BY id").map((x) => ({ id: x.id, name: names(x), ...(can(u, "money") ? { cash: can(x, "money") } : {}), jobs: JSON.parse(x.jobs), active: !!x.active, photo: people.photo(x.id) })),
      clients: all("SELECT * FROM clients ORDER BY active DESC, name").map((x) => (ph ? { id: x.id, name: x.name, active: x.active, phone: x.phone, lang: x.lang } : { id: x.id, name: x.name, active: x.active })),
      ...(b ? { settings: { ...s, terms0: TERMS }, packages: all("SELECT * FROM packages ORDER BY price").map((x) => ($ ? x : { ...x, price: null })), services: $ ? all("SELECT * FROM services ORDER BY id") : [], prints: $ ? all("SELECT * FROM print_items ORDER BY id") : [] } : {}),
      templates: daily.templates(), ...(can(u, "shoots", "money") ? { photographers: sessions.short().map((p) => ({ ...p, phone: p.out_id || can(u, "team", "users") || (one("SELECT show_phone s FROM profiles WHERE user_id=?", p.user_id) || {}).s ? p.phone : "", rate: can(u, "money") ? p.rate : null })) } : {}), unread: one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0", u.id).n, vapid: notes.publicKey, ai: leads.aiOn, timer: T.running(u.id), chat: T.unread(u), mail: leads.mailOn && can(u, "leads"), url: publicUrl };
  });
  on("GET", "/api/notifications", "staff", (c) => all("SELECT id,title,body,url,read,created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50", c.user.id));
  on("POST", "/api/notifications/read", "staff", (c) => { run("UPDATE notifications SET read=1 WHERE user_id=?", c.user.id); broadcast("notifications"); return {}; });
  on("POST", "/api/push", "staff", (c) => { notes.subscribe(c.user, c.b.sub, sha(c.token)); return {}; });
  on("POST", "/api/push/test", "staff", (c) => { notes.notify([c.user.id], { ar: ["الإشعارات تعمل", "هكذا تصلك التذكيرات"], en: ["Notifications work", "This is how reminders arrive"] }, "#/today", "test"); return { devices: one("SELECT COUNT(*) n FROM push_subs WHERE user_id=?", c.user.id).n }; });

  /* ---- today ---- */
  const shootsOut = (rows) => rows.map((s) => ({ ...s, client: cname(s.client_id), crew: all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", s.id).map((x) => x.user_id), said: Object.fromEntries(all("SELECT user_id,coming FROM shoot_crew WHERE shoot_id=? AND coming IS NOT NULL", s.id).map((x) => [x.user_id, x.coming])), out: all("SELECT o.id,o.name FROM shoot_out k JOIN outsiders o ON o.id=k.out_id WHERE k.shoot_id=? ORDER BY o.id", s.id) }));
  // fixed rules, worst first: what each client needs today
  function attention(t, u){
    const day = Number(t.date.slice(8)), len = monthDays(t.month), $ = can(u, "money"), late = !$ ? [] : money.invoices("i.status='issued' AND i.due<?", t.date);
    return all("SELECT * FROM clients WHERE active=1").map((x) => {
      const tasksLate = one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND stage<4 AND hold IS NULL AND client_id=? AND due<?", x.id, t.date).n, owed = late.filter((i) => i.client_id === x.id).reduce((a, i) => a + i.open, 0), u = usedIn(x.id, t.month);
      const missing = day >= 5 && day <= len - 3 ? Math.max(0, x.posts - u.posts) + Math.max(0, x.reels - u.reels) : 0, changes = !$ ? 0 : one("SELECT COUNT(*) n FROM charges WHERE client_id=? AND status='suggested'", x.id).n;
      return { id: x.id, name: x.name, late: tasksLate, owed, missing, extras: changes, w: tasksLate * 3 + (owed ? 4 : 0) + (missing ? 2 : 0) + changes };
    }).filter((x) => x.w).sort((a, b) => b.w - a.w).slice(0, 8);
  }
  on("GET", "/api/today", "staff", (c) => {
    const u = c.user, t = local(), of = (k, fn) => (can(u, ...k.split("|")) ? fn() : {}), b = can(u, "shoots"), mine = b ? "" : ` AND EXISTS (SELECT 1 FROM shoot_crew k WHERE k.shoot_id=s.id AND k.user_id=${u.id})`;
    const ask = all(`SELECT s.* FROM shoots s WHERE s.status='planned' AND (s.date<?1 OR (s.date=?1 AND s.end<=?2))${mine} ORDER BY s.date,s.start LIMIT ${b ? 3 : 20}`, t.date, t.time);
    return { date: t.date, shot: one(`SELECT COUNT(*) n FROM shoots s WHERE s.status='done' AND s.date=?${mine}`, t.date).n, ask: shootsOut(ask), shoots: shootsOut(all(`SELECT s.* FROM shoots s WHERE s.status='planned' AND s.date>=? AND s.date<=?${mine} ORDER BY s.date,s.start`, t.date, addDays(t.date, 7))).filter((s) => !ask.some((a) => a.id === s.id)),
      tasks: tasks("t.assignee_id=? AND t.stage<2", u.id), review: can(u, "tasks") ? tasks("t.stage=2 AND t.hold IS NULL") : [], waiting: can(u, "tasks") ? tasks("t.stage=3") : [],
      paid: all("SELECT id,date,currency,amount FROM expenses WHERE sessions=1 AND void=0 AND got IS NULL AND payee_id=? ORDER BY date,id LIMIT 3", u.id), winner: cheer.winner(), shout: cheer.last(), ...(daily.social(u) ? { publish: daily.publish() } : {}), ...of("settings|users", () => ({ steps: firstSteps(u) })), ...of("clients|prices", () => ({ follow: follow.due(t.date, u) })), ...of("tasks|clients|money", () => ({ round: round.today(u) })),
      ...of("shoots", () => ({ ask_all: one("SELECT COUNT(*) n FROM shoots WHERE status='planned' AND (date<?1 OR (date=?1 AND end<=?2))", t.date, t.time).n })),
      ...of("plan", () => ({ plan: one("SELECT COUNT(*) n FROM plan_items WHERE task_id IS NULL AND month>=?", t.month).n, week: all("SELECT p.id,p.client_id,p.kind,p.title,p.date,p.published_at IS NOT NULL done FROM plan_items p JOIN clients c ON c.id=p.client_id WHERE c.active=1 AND p.date BETWEEN ? AND ? ORDER BY p.date,COALESCE(p.time,'99'),p.id", t.date, addDays(t.date, 6)) })),
      ...of("tasks", () => ({ late_all: one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND stage<4 AND hold IS NULL AND due<?", t.date).n })), ...of("clients", () => ({ attention: attention(t, u) })),
      ...of("money", () => ({ count: money.toCount(u.id, t.date), repeats: daily.repeatsDue().length, drafts: one("SELECT COUNT(*) n FROM invoices WHERE status='draft'").n, late: money.invoices("i.status='issued' AND i.due<?", t.date).filter((i) => i.open > 0).map((i) => ({ id: i.id, client: i.client, open: i.open, due: i.due })) })) };
  });

  /* ---- tasks: 0 reference, 1 in progress, 2 review, 3 with the client, 4 done ---- */
  const tasks = (w, ...a) => all(`SELECT t.*, c.name client, (SELECT COUNT(*) FROM files f WHERE f.task_id=t.id AND f.old=0) files, (SELECT COUNT(*) FROM comments m WHERE m.task_id=t.id) comments, (SELECT COUNT(*) FROM task_items i WHERE i.task_id=t.id) steps, (SELECT COUNT(*) FROM task_items i WHERE i.task_id=t.id AND i.done=1) steps_done FROM tasks t LEFT JOIN clients c ON c.id=t.client_id WHERE t.deleted=0 AND ${w} ORDER BY t.due,t.id LIMIT 2000`, ...a);
  const task = (c, i = id(c)) => { const t = row("tasks", i); if (t.deleted || (!can(c.user, "tasks") && t.assignee_id !== c.user.id)) throw nf(); return t; };
  const say = (t, u, body) => insert("comments", { task_id: t.id, user_id: u ? u.id : null, who: u ? u.name_en : cname(t.client_id), body, at: iso() });
  on("GET", "/api/tasks", "staff", (c) => { const w = can(c.user, "tasks") ? "1=1" : `t.assignee_id=${c.user.id}`; return { open: tasks(`${w} AND t.stage<4`), done: tasks(`${w} AND t.stage=4 AND t.done_at>=?`, addDays(local().date, -31)).reverse() }; });
  const marks = marksRoutes({ on, db, broadcast, h: { row, id, task, can, no } });
  on("GET", "/api/tasks/:id", "staff", (c) => { const t = taskOut(task(c)); return can(c.user, "tasks") && t.client_id ? { ...t, portal: row("clients", t.client_id).portal } : t; });
  const taskOut = (t) => ({ ...tasks("t.id=?", t.id)[0], plan_h: t.plan_min ? Math.round(t.plan_min / 60 * 100) / 100 : null, items: all("SELECT id,text,done,done_by FROM task_items WHERE task_id=? ORDER BY id", t.id), marks: marks.list(t.id), thread: all("SELECT id,user_id,who,body,at FROM comments WHERE task_id=? ORDER BY id", t.id), attached: all("SELECT id,name,mime,size,at,user_id,COALESCE(first_id,id) first,ver,old FROM files WHERE task_id=? ORDER BY COALESCE(first_id,id),ver", t.id), folders: t.client_id ? folders(t.client_id) : [], shoot: (t.shoot_id && one("SELECT id,title,date,place,shots FROM shoots WHERE id=?", t.shoot_id)) || null });
  const taskIn = (b, u, t = null) => ({ title: V.str(b.title, "المهمة / Task", { max: 160, req: true }), kind: V.one(b.kind, KINDS, "النوع / Type", "other"), client_id: client(b.client_id, { req: false }), due: V.date(b.due, "التاريخ / Date"), notes: V.str(b.notes, "ملاحظات / Notes", { max: 4000 }), caption: V.str(b.caption, "النص / Caption", { max: 4000 }), ref_url: V.url(b.ref_url, "رابط الريفرنس / Reference link"), work_url: V.url(b.work_url, "رابط العمل / Work link"),
    ...(can(u, "tasks") ? { assignee_id: t && Number(b.assignee_id) === t.assignee_id ? t.assignee_id : person(b.assignee_id, "المسؤول / Assigned to"), in_package: b.in_package === undefined ? 1 : bool(b.in_package), ...(b.plan_h === undefined ? {} : planned(b.plan_h, t)) } : {}) });
  // hours typed in the form, minutes in the database. A new plan may remind the person again
  const planned = (v, t) => { const n = V.num(v, "الوقت المخطط / Planned time", { max: 200, req: false }), m = n ? Math.max(1, Math.round(n * 60)) : null; return t && t.plan_min === m ? {} : { plan_min: m, plan_told: 0 }; };
  on("POST", "/api/tasks", "staff", (c) => tx(() => {
    const t = { ...taskIn(c.b, c.user), ...(c.b.in_package === undefined || !can(c.user, "tasks") ? { in_package: fits(c.b) } : {}), created_by: c.user.id, created_at: iso() }; t.assignee_id ??= c.user.id;
    const i = insert("tasks", t); if (c.b.steps) steps(i, c.b.steps); log(c.user, "create", "task", i, t.title);
    if (t.assignee_id !== c.user.id) notes.notify([t.assignee_id], { ar: ["مهمة جديدة", `${t.title}${t.client_id ? "، " + cname(t.client_id) : ""}`], en: ["New task", `${t.title}${t.client_id ? ", " + cname(t.client_id) : ""}`] }, `#/task/${i}`);
    broadcast("tasks"); return { id: i };
  }));
  on("PUT", "/api/tasks/:id", "staff", (c) => tx(() => {
    const t = task(c); let r = taskIn({ ...t, ...c.b }, c.user, t);   // only what was sent changes, the rest may have been edited by someone else meanwhile
    if (!can(c.user, "tasks")) r = { notes: r.notes, caption: r.caption, ref_url: r.ref_url, work_url: r.work_url };
    if (t.stage === 4 && !can(c.user, "tasks")) throw no();
    // after it was sent for review, what the client will see is locked for employees
    if (!can(c.user, "tasks") && t.stage > 1 && (r.caption !== t.caption || r.work_url !== t.work_url)) throw bad("العمل عند المراجعة. اطلب إعادته لتعديل النص أو الرابط.", "This is in review. Ask to have it returned before changing the caption or the link.");
    update("tasks", t.id, r); log(c.user, "edit", "task", t.id, t.title);
    const but = (x) => (x !== c.user.id ? [x] : []);
    if (r.assignee_id && r.assignee_id !== t.assignee_id) {
      T.stopTask(t.id, c.user.id); notes.notify(but(r.assignee_id), { ar: ["مهمة جديدة", r.title], en: ["New task", r.title] }, `#/task/${t.id}`);
      if (t.stage < 4) notes.notify(but(t.assignee_id), { ar: ["انتقلت المهمة إلى شخص آخر", r.title], en: ["This task went to someone else", r.title] }, "#/tasks");
    } else if (r.due && r.due !== t.due && t.stage < 3) notes.notify(but(t.assignee_id), { ar: ["تغيّر موعد التسليم", `${r.title}، ${r.due}`], en: ["A due date changed", `${r.title}, ${r.due}`] }, `#/task/${t.id}`);
    broadcast("tasks"); return {};
  }));
  /* on hold: waiting for something outside the team, so it is not late. Starting it again gives back the days it waited */
  on("POST", "/api/tasks/:id/hold", "staff", (c) => tx(() => {
    const t = task(c), why = V.str(c.b.reason, "السبب / Reason", { max: 200, req: true }); if (t.stage > 3) throw bad("هذه المهمة منتهية", "This task is finished"); T.stopTask(t.id);
    update("tasks", t.id, { hold: why, hold_on: t.hold_on || local().date }); say(t, c.user, c.user.lang === "ar" ? `معلّقة: ${why}` : `On hold: ${why}`); log(c.user, "hold", "task", t.id, `${t.title}: ${why}`);
    notes.notify((can(c.user, "tasks") ? [t.assignee_id] : notes.who("tasks")).filter((x) => x !== c.user.id), { ar: ["مهمة معلّقة", `${t.title}: ${why}`], en: ["A task is on hold", `${t.title}: ${why}`] }, `#/task/${t.id}`); broadcast("tasks"); return {};
  }));
  on("POST", "/api/tasks/:id/resume", "staff", (c) => tx(() => {
    const t = task(c), d = local().date; if (!t.hold) return { due: t.due }; const due = waited(t, d);
    update("tasks", t.id, { hold: null, hold_on: null, due }); log(c.user, "resume", "task", t.id, t.title); if (t.assignee_id !== c.user.id) notes.notify([t.assignee_id], { ar: ["عادت المهمة إلى العمل", t.title], en: ["Back to work on a task", t.title] }, `#/task/${t.id}`); broadcast("tasks"); return { due };
  }));
  /* a list of steps inside a task: one line is one step */
  const stepLines = (text) => { const l = String(text || "").split("\n").map((x) => x.trim()).filter(Boolean).map((x) => V.str(x, "الخطوة / Step", { max: 200, req: true })); if (l.length > 60) throw bad("القائمة طويلة جداً (60 خطوة)", "The list is too long (60 steps)"); return l; };
  const steps = (i, text) => { const l = stepLines(text); if (!l.length) throw bad("اكتب خطوة واحدة على الأقل", "Write at least one step"); if (one("SELECT COUNT(*) n FROM task_items WHERE task_id=?", i).n + l.length > 60) throw bad("القائمة طويلة جداً (60 خطوة)", "The list is too long (60 steps)"); for (const x of l) insert("task_items", { task_id: i, text: x }); };
  const stepOf = (c) => { const i = row("task_items", id(c)); task(c, i.task_id); return i; };
  on("POST", "/api/tasks/:id/steps", "staff", (c) => tx(() => { steps(task(c).id, c.b.text); broadcast("tasks"); return {}; }));
  on("PUT", "/api/steps/:id", "staff", (c) => { const i = stepOf(c), on = bool(c.b.done); update("task_items", i.id, { done: on, done_by: on ? c.user.id : null }); broadcast("tasks"); return {}; });
  on("DELETE", "/api/steps/:id", "staff", (c) => { run("DELETE FROM task_items WHERE id=?", stepOf(c).id); broadcast("tasks"); return {}; });
  // one more than the package has: it starts as an extra
  // work the package does not cover at all (a logo, a print, a kind with no quota) is an extra from the start
  const fits = (b) => { const k = { post: "posts", reel: "reels", story: "stories" }[b.kind], x = b.client_id && k && one("SELECT * FROM clients WHERE id=?", Number(b.client_id)); return !b.client_id || (x && x[k] && usedIn(x.id, String(b.due).slice(0, 7))[k] < (k === "stories" ? x[k] * 5 : x[k])) ? 1 : 0; };
  function stage(t, to, u, note, via){
    if (t.stage === to) return;
    if (to === 3 && !t.client_id) throw bad("هذه المهمة بلا زبون، انقلها إلى منتهي مباشرة", "This task has no client, move it straight to done");
    const back = to === 1 && t.stage >= 2;
    // finishing needs something to look at: a file, a link, or for other work a written note
    if (to === 2 && u && u.id === t.assignee_id && !t.work_url && !one(`SELECT 1 FROM files WHERE task_id=? AND NOT ${NOTE}`, t.id) && !(t.kind === "other" && note)) throw fail(400, t.kind === "other" ? "أضف ملفاً أو رابطاً أو اكتب ما أنجزته|Add a file, a link, or write what you finished" : "أضف ملف العمل أو رابطه قبل الإرسال|Add the finished file or its link before sending", "proof");
    // moved to done by mistake: undone the same day, or put back to the start, it was never finished
    const slip = t.stage === 4 && (to === 0 || t.first_done === local().date);
    if (to !== 1) T.stopTask(t.id, u ? u.id : 0);
    update("tasks", t.id, { stage: to, ...(to < 2 ? { due: waited(t, local().date) } : {}), hold: null, hold_on: null, client_sent_at: null, done_at: to === 4 ? local().date : null, ...(to === 4 && !t.first_done ? { first_done: local().date, done_by: t.assignee_id } : slip ? { first_done: null, done_by: null } : {}), approved_via: to === 4 ? via || "admin" : null, revisions: t.revisions + (back ? 1 : 0), client_changes: t.client_changes + (back && t.stage === 3 ? 1 : 0) });
    T.charge(t, to, back);
    if (note) say(t, u, note);
    if (u) log(u, "move", "task", t.id, `${t.title}: ${t.stage} > ${to}`); else insert("activity", { user_id: null, who: cname(t.client_id), action: to === 4 ? "approve" : "change", entity: "task", entity_id: t.id, detail: t.title, at: iso() });
    const url = `#/task/${t.id}`, ids = (l) => l.filter((x) => !u || x !== u.id);
    if (to === 2) notes.notify(ids(notes.who("tasks")), { ar: ["بانتظار موافقتك", t.title], en: ["Needs your approval", t.title] }, url);
    if (back) notes.notify(ids(u ? [t.assignee_id] : [t.assignee_id, ...notes.who("tasks")]), { ar: [u ? "أُعيدت للتعديل" : "الزبون طلب تعديلاً", `${t.title}${note ? ": " + note : ""}`], en: [u ? "Returned for changes" : "The client wants a change", `${t.title}${note ? ": " + note : ""}`] }, url);
    if (u && to >= 3 && t.stage < to && t.assignee_id !== u.id) notes.notify([t.assignee_id], to === 3 ? { ar: ["تمت الموافقة على عملك", `${t.title}، وهو الآن عند الزبون`], en: ["Your work was approved", `${t.title}, now with the client`] } : { ar: ["تمت الموافقة، والعمل منتهٍ", t.title], en: ["Approved and done", t.title] }, url);
    if (to === 4 && !u) notes.notify([t.assignee_id, ...notes.who("tasks")], { ar: ["الزبون وافق", t.title], en: ["The client approved", t.title] }, url);
    broadcast("tasks");
  }
  on("POST", "/api/tasks/:id/stage", "staff", (c) => tx(() => {
    const t = task(c), to = V.int(c.b.to, "المرحلة / Stage", { max: 4 }), note = V.str(c.b.note, "ملاحظة / Note", { max: 2000 });
    if (c.b.from !== undefined && Number(c.b.from) !== t.stage) throw fail(409, "تغيّرت المهمة قبل قليل، حدّثنا الصفحة|This task just changed, the page is refreshed");
    if (!can(c.user, "tasks") && !((t.stage === 0 && to === 1) || (t.stage === 1 && (to === 2 || to === 0)))) throw no();
    stage(t, to, c.user, note, t.stage === 3 ? "whatsapp" : "admin"); return {};
  }));
  on("POST", "/api/tasks/:id/sent", "tasks", (c) => { const t = task(c); if (t.stage === 3) { update("tasks", t.id, { client_sent_at: iso() }); log(c.user, "send", "task", t.id, t.title); broadcast("tasks"); } return {}; });
  on("POST", "/api/tasks/:id/comments", "staff", (c) => tx(() => { const t = task(c), body = V.str(c.b.body, "التعليق / Comment", { max: 2000, req: true }); say(t, c.user, body); notes.notify([t.assignee_id, ...notes.who("tasks")].filter((x) => x !== c.user.id), { ar: [`تعليق من ${c.user.name_ar}`, `${t.title}: ${body}`.slice(0, 200)], en: [`Comment from ${c.user.name_en}`, `${t.title}: ${body}`.slice(0, 200)] }, `#/task/${t.id}`); broadcast("tasks"); return {}; }));
  on("DELETE", "/api/tasks/:id", "tasks", (c) => tx(() => {
    const t = task(c); T.stopTask(t.id, c.user.id); update("tasks", t.id, { deleted: 1 }); log(c.user, "delete", "task", t.id, t.title);
    if (t.stage < 4 && t.assignee_id !== c.user.id) notes.notify([t.assignee_id], { ar: ["حُذفت مهمة كانت عندك", t.title], en: ["A task of yours was deleted", t.title] }, "#/tasks");
    // a piece of the month's plan goes back to the plan, where it can be given to the team again or removed
    if (Number(run("UPDATE plan_items SET task_id=NULL WHERE task_id=? AND published_at IS NULL", t.id).changes)) broadcast("plan"); broadcast("tasks"); return {};
  }));
  // files arrive as the raw request body, straight to disk
  on("UPLOAD", "/api/tasks/:id/files", "staff", async (c) => {
    const t = task(c), open = (x) => { if (!can(c.user, "tasks") && x.stage > 1) throw bad("العمل عند المراجعة. اطلب إعادته لإضافة ملفات.", "This is in review. Ask to have it returned before adding files."); }; open(t); const mime = String(c.req.headers["content-type"] || "").split(";")[0]; if (!MIME[mime]) throw bad("النوع غير مدعوم. ارفع صورة أو فيديو أو PDF.", "Not a supported file. Upload an image, a video or a PDF.");
    // ?of=12 makes it the next version of that file: the client sees the new one, the old ones stay
    const base = () => { if (!c.q.of) { if (one("SELECT COUNT(*) n FROM files WHERE task_id=? AND old=0", t.id).n >= 20) throw bad("20 ملفاً كحد أقصى للمهمة", "20 files at most per task"); return null; } const f = one("SELECT * FROM files WHERE id=? AND task_id=?", V.int(c.q.of, "file", { min: 1 }), t.id); if (!f) throw nf(); const g = f.first_id || f.id, v = one("SELECT COUNT(*) n,MAX(ver) v FROM files WHERE id=?1 OR first_id=?1", g); if (v.n >= 20) throw bad("20 نسخة كحد أقصى للملف", "20 versions at most per file"); return { first_id: g, ver: v.v + 1 }; }; base();
    let name = "file"; try { name = decodeURIComponent(String(c.req.headers["x-name"] || "file")); } catch {}
    const rel = `${token(18)}.${MIME[mime]}`, size = await c.save(rel);
    try { return tx(() => { open(task(c)); const g = base(); if (g) run("UPDATE files SET old=1 WHERE id=?1 OR first_id=?1", g.first_id); const i = insert("files", { ...g, task_id: t.id, name: name.replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 160), mime, size, path: rel, user_id: c.user.id, at: iso() }); log(c.user, "upload", "task", t.id, g ? `${t.title} V${g.ver}` : t.title); broadcast("tasks"); return { id: i, ver: g ? g.ver : 1 }; }); }
    catch (e) { fs.rmSync(path.join(db.dir, "files", rel), { force: true }); throw e; }
  });
  on("POST", "/api/files/:id/use", "staff", (c) => tx(() => { const f = row("files", id(c)); if (!f.task_id) throw no(); const t = task(c, f.task_id); if (!can(c.user, "tasks") && t.stage > 1) throw bad("العمل عند المراجعة. اطلب إعادته لتغيير النسخة.", "This is in review. Ask to have it returned before changing the version."); run("UPDATE files SET old=(id<>?2) WHERE id=?1 OR first_id=?1", f.first_id || f.id, f.id); log(c.user, "version", "task", t.id, `${t.title} V${f.ver}`); broadcast("tasks"); return {}; }));
  on("GET", "/api/files/:id", "staff", (c) => { const f = row("files", id(c)); if (f.message_id) T.message(c.user, f.message_id); else if (f.note_id) notebook.file(c.user, f); else if (f.profile_id) people.file(c.user, f); else if (f.shoot_id) call.file(c.user, f); else if (!daily.mayOpen(c.user, f.task_id)) task(c, f.task_id); return c.file(f); });
  on("DELETE", "/api/files/:id", "staff", (c) => { const f = row("files", id(c)), gone = (k) => { run("DELETE FROM files WHERE id=?", f.id); fs.rmSync(path.join(db.dir, "files", f.path), { force: true }); broadcast(k); return {}; }; if (f.note_id) { notebook.dropFile(c.user, f); return gone("notes"); } if (f.profile_id) { if (f.profile_id !== c.user.id) throw no(); return gone("people"); } if (f.shoot_id) { const after = call.dropFile(c, f); gone("shoots"); after(); return {}; } if (!f.task_id) throw no(); const t = task(c, f.task_id); if (!can(c.user, "tasks") && (t.stage > 1 || f.user_id !== c.user.id)) throw no(); run("UPDATE marks SET file_id=NULL WHERE file_id=?", f.id); run("DELETE FROM files WHERE id=?", f.id); if (!f.old) run("UPDATE files SET old=0 WHERE id=(SELECT id FROM files WHERE id=?1 OR first_id=?1 ORDER BY ver DESC LIMIT 1)", f.first_id || f.id); fs.rmSync(path.join(db.dir, "files", f.path), { force: true }); broadcast("tasks"); return {}; });

  /* ---- shoots and calendar ---- */
  on("GET", "/api/calendar", "staff", (c) => {
    const from = V.date(c.q.from, "from"), to = V.date(c.q.to, "to"), u = c.user; if (Date.parse(to) - Date.parse(from) > 100 * 864e5) throw bad("فترة طويلة", "Too long");
    return { shoots: shootsOut(all(`SELECT * FROM shoots s WHERE status<>'cancelled' AND date BETWEEN ? AND ? ${can(u, "shoots") ? "" : `AND EXISTS (SELECT 1 FROM shoot_crew k WHERE k.shoot_id=s.id AND k.user_id=${u.id})`} ORDER BY date,start`, from, to)), tasks: tasks(`t.due BETWEEN ? AND ?${can(u, "tasks") ? "" : ` AND t.assignee_id=${u.id}`}`, from, to), notes: notebook.days(u, from, to) };
  });
  const shoot = (c) => { const s = row("shoots", id(c)); if (!can(c.user, "shoots") && !one("SELECT 1 FROM shoot_crew WHERE shoot_id=? AND user_id=?", s.id, c.user.id)) throw nf(); return s; };
  const shootIn = (b) => { const r = { client_id: client(b.client_id), title: V.str(b.title, "العنوان / Title", { max: 160, req: true }), date: V.date(b.date, "اليوم / Day"), start: V.time(b.start, "من / From"), end: V.time(b.end, "إلى / To"), leave_at: V.time(b.leave_at, "وقت الانطلاق / Leave at", { req: false }), place: V.str(b.place, "المكان / Place", { max: 200 }), map: V.url(b.map, "رابط الموقع / Map link"), shots: V.str(b.shots, "لقطات / Shots", { max: 4000 }), reels: V.int(b.reels, "الريلز / Reels", { max: 50, req: false, def: 0 }), editor_id: person(b.editor_id, "المونتير / Editor", { req: false }) }; if (r.end <= r.start) throw bad("وقت الانتهاء يجب أن يكون بعد البداية", "The end must be after the start"); if (r.leave_at && r.leave_at > r.start) throw bad("وقت الانطلاق يجب أن يكون قبل التصوير", "The leaving time must be before the shoot"); return r; };
  const crewIn = (b) => { const l = [...new Set((Array.isArray(b.crew) ? b.crew : []).map((x) => person(x)))]; if (!l.length && !sessions.outIn(b).length) throw bad("اختر شخصاً واحداً على الأقل للتصوير", "Choose at least one person for the shoot"); return l; };
  // the same person can't be in two places at once
  function clash(s, crew, skip = 0){ const x = one(`SELECT s.start,s.end,c.name client,u.name_ar,u.name_en FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id JOIN users u ON u.id=k.user_id JOIN clients c ON c.id=s.client_id WHERE s.status='planned' AND s.date=? AND s.id<>? AND s.start<? AND s.end>? AND k.user_id IN (${crew.map(() => "?").join(",")}) LIMIT 1`, s.date, skip, s.end, s.start, ...crew); return x ? { ar: `${x.name_ar} عنده تصوير ${x.client} من ${x.start} إلى ${x.end}`, en: `${x.name_en} is at the ${x.client} shoot from ${x.start} to ${x.end}` } : null; }
  // the price of someone who stays on the shoot is kept, unless a new one was typed
  const setCrew = (i, crew, b, me, fresh) => { const had = new Map(all("SELECT user_id,fee,coming,arrive,seen_at FROM shoot_crew WHERE shoot_id=?", i).map((x) => [x.user_id, x])); run("DELETE FROM shoot_crew WHERE shoot_id=?", i); for (const x of crew) insert("shoot_crew", { shoot_id: i, user_id: x, fee: had.get(x)?.fee ?? null, coming: x === me.id && (fresh || !had.has(x)) ? "yes" : fresh ? null : had.get(x)?.coming ?? null, arrive: had.get(x)?.arrive ?? null, seen_at: had.get(x)?.seen_at ?? null });   // a new time has to be confirmed again
    sessions.setOut(i, b); if (b.fees && can(me, "money")) sessions.setFees(i, b.fees, me); };
  const clashErr = (x) => fail(409, `${x.ar}|${x.en}`, "clash");
  on("GET", "/api/shoots/:id", "staff", (c) => { const s = shootsOut([can(c.user, "money") ? row("shoots", id(c)) : shoot(c)])[0]; return { ...s, ...call.more(s, c.user), pay: sessions.payOf(s, c.user), folders: folders(s.client_id) }; });
  on("POST", "/api/shoots", "shoots", (c) => tx(() => { const s = shootIn(c.b), crew = crewIn(c.b), x = clash(s, crew) || sessions.clash(s, sessions.outIn(c.b)); if (x && !c.b.force) throw clashErr(x); const i = insert("shoots", { ...s, created_at: iso() }); setCrew(i, crew, c.b, c.user); log(c.user, "create", "shoot", i, `${cname(s.client_id)} ${s.date}`); notes.notify(crew.filter((p) => p !== c.user.id), { ar: ["موعد تصوير جديد", `${cname(s.client_id)}، ${s.date} ${s.start}`], en: ["New shoot", `${cname(s.client_id)}, ${s.date} ${s.start}`] }, `#/shoot/${i}`); broadcast("shoots"); return { id: i }; }));
  on("PUT", "/api/shoots/:id", "shoots", (c) => tx(() => { const o = shoot(c), s = shootIn(c.b), crew = crewIn(c.b); if (o.status !== "planned") throw bad("هذا التصوير انتهى", "This shoot is closed"); const x = clash(s, crew, o.id) || sessions.clash(s, sessions.outIn(c.b), o.id); if (x && !c.b.force) throw clashErr(x); const had = all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", o.id).map((k) => k.user_id); update("shoots", o.id, s); setCrew(o.id, crew, c.b, c.user, o.date !== s.date || o.start !== s.start); call.moved(o.id, o, s); if (o.shots !== s.shots) call.touched(o.id); log(c.user, "edit", "shoot", o.id, `${cname(s.client_id)} ${s.date}`); const but = (l) => l.filter((p) => p !== c.user.id), url = `#/shoot/${o.id}`, when = `${cname(s.client_id)}، ${s.date} ${s.start}`, whenE = `${cname(s.client_id)}, ${s.date} ${s.start}`;
    notes.notify(but(crew.filter((p) => !had.includes(p))), { ar: ["موعد تصوير جديد", when], en: ["New shoot", whenE] }, url); notes.notify(but(had.filter((p) => !crew.includes(p))), { ar: ["لم تعد ضمن فريق هذا التصوير", `${cname(o.client_id)}، ${o.date}`], en: ["You're no longer on this shoot", `${cname(o.client_id)}, ${o.date}`] }, "#/calendar");
    const stay = but(crew.filter((p) => had.includes(p))), v = (x) => x || ""; if (o.date !== s.date || o.start !== s.start) notes.notify(stay, moved(s), url); else if (["end", "leave_at", "place", "map"].some((k) => v(o[k]) !== v(s[k]))) notes.notify(stay, { ar: ["تغيّرت تفاصيل التصوير", `${when}${s.leave_at ? `، الانطلاق ${s.leave_at}` : ""}${s.place ? `، ${s.place}` : ""}`], en: ["Shoot details changed", `${whenE}${s.leave_at ? `, leave at ${s.leave_at}` : ""}${s.place ? `, ${s.place}` : ""}`] }, url);
    broadcast("shoots"); return {}; }));
  const moved = (s) => ({ ar: ["تغيّر موعد التصوير", `${cname(s.client_id)}، ${s.date} ${s.start}`], en: ["The shoot was moved", `${cname(s.client_id)}, ${s.date} ${s.start}`] });
  on("POST", "/api/shoots/:id/done", "staff", (c) => tx(() => {
    const s = shoot(c); if (s.status !== "planned") throw bad("تم تسجيل هذا التصوير من قبل", "This shoot is already recorded");
    const crew = all("SELECT u.id,u.jobs FROM shoot_crew k JOIN users u ON u.id=k.user_id WHERE k.shoot_id=? AND u.active=1", s.id);
    const ed = (s.editor_id && one("SELECT id FROM users WHERE id=? AND active=1", s.editor_id)) || crew.find((x) => x.jobs.includes("editor")) || one("SELECT id FROM users WHERE active=1 AND jobs LIKE '%editor%' ORDER BY id") || c.user;
    update("shoots", s.id, { status: "done", reels: c.b.reels === undefined || s.reels ? s.reels : V.int(c.b.reels, "الريلز / Reels", { max: 50, req: false, def: 0 }) });
    // reels already planned for this client are used first, only the missing ones are added
    const ar = cname(s.client_id), n = c.b.reels === undefined || s.reels ? s.reels : V.int(c.b.reels, "الريلز / Reels", { max: 50, req: false, def: 0 }), have = all("SELECT * FROM tasks WHERE shoot_id=? AND deleted=0", s.id).length;
    const planned = n && !have ? all("SELECT * FROM tasks WHERE client_id=? AND kind='reel' AND deleted=0 AND stage<2 AND shoot_id IS NULL AND due BETWEEN ? AND ? ORDER BY due,id LIMIT ?", s.client_id, s.date.slice(0, 7) + "-01", addDays(s.date, 31), n) : [];
    // the editor chosen for the shoot takes the planned reels nobody has started
    const own = s.editor_id === ed.id; for (const t of planned) { if (own && t.stage === 0) t.assignee_id = ed.id; update("tasks", t.id, { shoot_id: s.id, stage: 1, assignee_id: t.assignee_id }); }
    const make = have ? 0 : n - planned.length;
    for (let i = 1; i <= make; i++) { const t = { kind: "reel", client_id: s.client_id, due: addDays(local().date, 1 + i) }; insert("tasks", { ...t, in_package: fits(t), title: `مونتاج ريل ${make > 1 ? `${i} من ${make}` : ""}`.trim() + `، ${s.title}`, assignee_id: ed.id, stage: 1, shoot_id: s.id, created_by: c.user.id, created_at: iso() }); }
    const photo = c.b.photos && !have ? insert("tasks", { kind: "design", client_id: s.client_id, due: addDays(local().date, 2), in_package: 1, title: `تعديل صور، ${s.title}`, assignee_id: (crew.find((x) => x.jobs.includes("designer")) || one("SELECT id FROM users WHERE active=1 AND jobs LIKE '%designer%' ORDER BY id") || ed).id, stage: 1, shoot_id: s.id, created_by: c.user.id, created_at: iso() }) : 0, pid = photo && row("tasks", photo).assignee_id;
    if (pid && pid !== c.user.id) notes.notify([pid], { ar: ["صور للتعديل", `${ar}: تم التصوير`], en: ["Photos to edit", `${ar}: the shoot is done`] }, `#/task/${photo}`);
    // one shoot more than the package has: suggested as an extra, a person decides
    const cl = row("clients", s.client_id), m = s.date.slice(0, 7); const extra = `${cl.lang === "en" ? "Extra shoot" : "تصوير إضافي خارج الباقة"}: ${s.title}, ${s.date}`.slice(0, 300); if (cl.shoots && doneIn(cl.id, m).shoots > cl.shoots && !one("SELECT 1 FROM charges WHERE client_id=? AND kind='extra' AND task_id IS NULL AND descr=?", cl.id, extra)) { const sv = one("SELECT price FROM services WHERE active=1 AND (name_en LIKE '%shoot%' OR name_en LIKE '%photo%') ORDER BY id"); insert("charges", { client_id: cl.id, kind: "extra", descr: extra, usd: sv ? sv.price : 0, created_at: iso() }); broadcast("money"); }
    log(c.user, "done", "shoot", s.id, ar);
    if (n && !have) notes.notify([...(make ? [ed.id] : []), ...planned.map((t) => t.assignee_id)].filter((x) => x !== c.user.id), { ar: ["مونتاج جديد", `${ar}: تم التصوير`], en: ["New editing work", `${ar}: the shoot is done`] }, "#/tasks");
    broadcast("shoots"); broadcast("tasks"); return { created: make, linked: planned.length, editor: ed.id, photos: photo ? 1 : 0 };
  }));
  // tapped by mistake: back to planned. Editing tasks nobody has touched go away, planned reels return to the plan
  on("POST", "/api/shoots/:id/undo", "shoots", (c) => tx(() => {
    const s = shoot(c); if (s.status !== "done") throw bad("هذا التصوير غير مسجل كمنتهٍ", "This shoot isn't recorded as done"); update("shoots", s.id, { status: "planned" });
    for (const t of all("SELECT * FROM tasks t WHERE shoot_id=? AND deleted=0 AND stage<2 AND work_url='' AND NOT EXISTS (SELECT 1 FROM files f WHERE f.task_id=t.id) AND NOT EXISTS (SELECT 1 FROM time_entries e WHERE e.task_id=t.id) AND NOT EXISTS (SELECT 1 FROM comments m WHERE m.task_id=t.id)", s.id)) update("tasks", t.id, /^(مونتاج ريل|تعديل صور)/.test(t.title) ? { deleted: 1 } : { shoot_id: null, stage: 0 });
    run("DELETE FROM charges WHERE client_id=? AND status IN ('suggested','approved') AND invoice_id IS NULL AND task_id IS NULL AND kind='extra' AND descr LIKE ?", s.client_id, `%: ${s.title}, ${s.date}`); log(c.user, "undo", "shoot", s.id, cname(s.client_id)); for (const k of ["shoots", "tasks", "money"]) broadcast(k); return {};
  }));
  on("POST", "/api/shoots/:id/move", "staff", (c) => tx(() => { const s = shoot(c); if (s.status !== "planned") throw bad("هذا التصوير انتهى", "This shoot is closed"); const n = { ...s, date: V.date(c.b.date, "اليوم / Day"), start: V.time(c.b.start, "من / From"), end: V.time(c.b.end, "إلى / To") }; if (n.end <= n.start) throw bad("وقت الانتهاء يجب أن يكون بعد البداية", "The end must be after the start"); if (n.date < local().date) throw bad("اختر يوماً قادماً", "Choose a day that hasn't passed"); const crew = all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", s.id).map((x) => x.user_id), x = clash(n, crew, s.id) || sessions.clash(n, all("SELECT out_id id FROM shoot_out WHERE shoot_id=?", s.id), s.id); if (x && !c.b.force) throw clashErr(x); const M = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)), at = s.leave_at ? Math.max(0, M(n.start) - (M(s.start) - M(s.leave_at))) : 0; n.leave_at = s.leave_at ? `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}` : null;   // leaving stays as long before the start as it was
    update("shoots", s.id, { date: n.date, start: n.start, end: n.end, leave_at: n.leave_at }); if (n.date !== s.date || n.start !== s.start) run("UPDATE shoot_crew SET coming=CASE WHEN user_id=? THEN 'yes' END WHERE shoot_id=?", c.user.id, s.id); call.moved(s.id, s, n); log(c.user, "move", "shoot", s.id, `${s.date} > ${n.date}`); notes.notify([...crew, ...notes.who("shoots")].filter((p) => p !== c.user.id), moved(n), `#/shoot/${s.id}`); broadcast("shoots"); return {}; }));
  on("POST", "/api/shoots/:id/cancel", "shoots", (c) => tx(() => { const s = shoot(c); if (s.status !== "planned") throw bad("هذا التصوير انتهى", "This shoot is closed"); update("shoots", s.id, { status: "cancelled" }); log(c.user, "cancel", "shoot", s.id, cname(s.client_id)); notes.notify(all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", s.id).map((x) => x.user_id).filter((p) => p !== c.user.id), { ar: ["أُلغي التصوير", `${cname(s.client_id)}، ${s.date}`], en: ["Shoot cancelled", `${cname(s.client_id)}, ${s.date}`] }, "#/calendar"); broadcast("shoots"); return {}; }));

  /* ---- the monthly plan: a draft from the packages, spread over the month, then approved into tasks ---- */
  on("GET", "/api/plan/:month", "plan", (c) => ({ month: V.month(c.p.month, "month"), items: all("SELECT p.*, c.name client FROM plan_items p JOIN clients c ON c.id=p.client_id WHERE month=? ORDER BY date,id", c.p.month) }));
  function makePlan(u, m, only = null){
    const t = local(); if (m < t.month) throw bad("هذا الشهر انتهى", "That month is over");
    const s = db.settings(), cs = all("SELECT * FROM clients WHERE active=1 AND posts+reels>0 ORDER BY id").filter((x) => !only || x.id === only); if (!cs.length) throw bad("لا يوجد زبائن بباقات شهرية", "No clients with a monthly package");
    const days = Array.from({ length: monthDays(m) }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`).filter((d) => !s.off_days.includes(weekday(d)) && d > t.date); if (!days.length) throw bad("لم يبقَ أيام عمل بهذا الشهر", "No working days left in this month");
    const load = new Map(days.map((d) => [d, 0])), used = new Set(), work = new Map();
    for (const x of all("SELECT date,client_id FROM plan_items WHERE month=?", m)) if (load.has(x.date)) { load.set(x.date, load.get(x.date) + 1); used.add(x.client_id + x.date); }
    const team = all("SELECT id,jobs FROM users WHERE active=1"), pick = (job) => { const l = team.filter((u) => u.jobs.includes(job)); return l.length ? l.sort((a, b) => (work.get(a.id) || 0) - (work.get(b.id) || 0) || a.id - b.id)[0].id : null; };
    let n = 0;
    cs.forEach((cl, ci) => {
      const have = (k) => one("SELECT (SELECT COUNT(*) FROM plan_items WHERE client_id=?1 AND month=?2 AND kind=?3) + (SELECT COUNT(*) FROM tasks t WHERE t.client_id=?1 AND t.kind=?3 AND t.deleted=0 AND t.in_package=1 AND substr(t.due,1,7)=?2 AND NOT EXISTS (SELECT 1 FROM plan_items p WHERE p.task_id=t.id)) n", cl.id, m, k).n;
      const list = [], hp = have("post"), hr = have("reel"), P = Math.max(0, cl.posts - hp), Q = Math.max(0, cl.reels - hr), total = P + Q;
      for (let i = 0, p = 0, r = 0; i < total; i++) { if (r < Q && (p >= P || (r + 0.5) / Q <= (i + 0.5) / total)) list.push(["reel", hr + ++r]); else list.push(["post", hp + ++p]); }
      list.forEach(([kind, no], i) => {
        const want = ((i + (ci + 0.5) / cs.length) / total) * days.length;
        const day = days.map((d, k) => ({ d, cost: Math.abs(k - want) + load.get(d) * 1.5 + (used.has(cl.id + d) ? 50 : 0) })).sort((a, b) => a.cost - b.cost)[0].d;
        const who = pick(kind === "reel" ? "editor" : "designer"); if (who) work.set(who, (work.get(who) || 0) + (kind === "reel" ? 3 : 1));
        load.set(day, load.get(day) + 1); used.add(cl.id + day);
        insert("plan_items", { month: m, client_id: cl.id, kind, title: `${kind === "reel" ? "ريل" : "بوست"} ${no}`, date: day, assignee_id: who, made: 1, created_at: iso() }); n++;
      });
    });
    if (u) log(u, "make", "plan", null, `${m}: ${n}`); else insert("activity", { user_id: null, who: "CTRL", action: "make", entity: "plan", entity_id: null, detail: `${m}: ${n}`, at: iso() }); if (n) notes.notify(notes.who("plan").filter((x) => !u || x !== u.id), { ar: ["خطة الشهر جاهزة للموافقة", m], en: ["The month plan is ready to approve", m] }, `#/plan/${m}`); broadcast("plan"); return { made: n };
  }
  on("POST", "/api/plan/:month/make", "plan", (c) => tx(() => makePlan(c.user, V.month(c.p.month, "month"), client(c.b.client_id, { req: false }))));
  const planRow = (c) => { const p = row("plan_items", id(c)); if (p.task_id) throw bad("تمت الموافقة على هذا البند، عدّله من المهام", "This one is approved, edit it in Tasks"); return p; };
  on("POST", "/api/plan/:month/clear", "plan", (c) => { const n = Number(run("DELETE FROM plan_items WHERE month=? AND task_id IS NULL AND made=1 AND state IS NULL", V.month(c.p.month, "month")).changes); log(c.user, "clear", "plan", null, `${c.p.month}: ${n}`); broadcast("plan"); return { removed: n }; });
  on("POST", "/api/plan/:month/approve", "plan", (c) => tx(() => {
    const m = V.month(c.p.month, "month"), ids = Array.isArray(c.b.ids) ? c.b.ids.map(Number) : null, items = all("SELECT * FROM plan_items WHERE month=? AND task_id IS NULL", m).filter((x) => WORK.includes(x.kind) && (!ids || ids.includes(x.id))), who = new Set();
    for (const p of items) { const a = p.assignee_id && one("SELECT 1 FROM users WHERE id=? AND active=1", p.assignee_id) ? p.assignee_id : c.user.id; const kind = p.kind === "ad" ? "other" : p.kind, t = insert("tasks", { title: p.title, kind, client_id: p.client_id, assignee_id: a, due: p.date, in_package: fits({ kind, client_id: p.client_id, due: p.date }), notes: p.idea, caption: p.caption, ref_url: p.ref_url, created_by: c.user.id, created_at: iso() }); update("plan_items", p.id, { task_id: t }); who.add(a); }
    log(c.user, "approve", "plan", null, `${m}: ${items.length}`); if (items.length) notes.notify([...who].filter((x) => x !== c.user.id), { ar: ["وصلتك مهام الشهر", m], en: ["Your tasks for the month are in", m] }, "#/tasks"); broadcast("plan"); broadcast("tasks"); return { made: items.length };
  }));
  on("POST", "/api/plan/items/:id/ideas", "plan", async (c) => {
    const p = planRow(c), cl = row("clients", p.client_id);
    const r = await leads.ai(leads.ABOUT, `Suggest 3 different ideas for one ${p.kind === "reel" ? "Instagram reel (hook, what we see, ending)" : "social media post (headline and what it shows)"} for this client, to publish on ${p.date}. Use nothing invented about the client.\n<data>${JSON.stringify({ name: cl.name, instagram: cl.instagram, notes: can(c.user, "clients") ? cl.notes.slice(0, 1500) : "" })}</data>\nWrite in ${c.user.lang === "ar" ? "Syrian Arabic" : "English"}, at most 50 words each.`, { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "idea"], properties: { title: { type: "string" }, idea: { type: "string" } } } } } });
    return { ideas: r.ideas.slice(0, 3).map((x) => ({ title: String(x.title).slice(0, 150), idea: String(x.idea).slice(0, 1500) })) };
  });

  /* ---- clients ---- */
  const doneIn = (i, m) => { const r = one("SELECT COALESCE(SUM(kind='post'),0) posts, COALESCE(SUM(kind='reel'),0) reels, COALESCE(SUM(kind='story'),0) stories FROM tasks WHERE deleted=0 AND in_package=1 AND stage=4 AND client_id=? AND substr(due,1,7)=?", i, m); return { ...r, shoots: one("SELECT COUNT(*) n FROM shoots WHERE client_id=? AND status='done' AND substr(date,1,7)=?", i, m).n }; };
  // used = everything of the package already planned this month, finished or not
  const usedIn = (i, m) => one("SELECT COALESCE(SUM(kind='post'),0) posts, COALESCE(SUM(kind='reel'),0) reels, COALESCE(SUM(kind='story'),0) stories FROM tasks WHERE deleted=0 AND in_package=1 AND client_id=? AND substr(due,1,7)=?", i, m);
  const folders = (i) => all("SELECT id,name FROM folders WHERE client_id=? ORDER BY id", i).map((f) => ({ ...f, refs: all("SELECT id,url,title,note,user_id FROM refs WHERE folder_id=? ORDER BY id DESC", f.id) }));
  const rate = (r) => { const s = Object.values(JSON.parse(r.scores)); return s.reduce((a, b) => a + b, 0) / s.length; };
  // a client's fee is a price, and their account link shows what they owe
  const show = ({ money_token, fee, ...x }, u) => ({ ...x, fee: costs(u) ? fee : null, ...(can(u, "money") ? { money_token } : {}) });
  on("GET", "/api/clients", "clients", (q) => { const m = local().month, u = q.user; return all("SELECT c.*, p.name package FROM clients c LEFT JOIN packages p ON p.id=c.package_id ORDER BY c.active DESC, c.name").map((c) => { const l = one("SELECT * FROM ratings WHERE client_id=? ORDER BY month DESC LIMIT 1", c.id); return { ...show(c, u), done: doneIn(c.id, m), planned: usedIn(c.id, m), balance: can(u, "money") ? money.balance(c.id) : null, rating: l ? rate(l) : null, pulse: c.active ? pulse(c, u) : null }; }); });
  on("GET", "/api/clients/:id", "clients", (c) => { const x = row("clients", id(c)), m = local().month, u = c.user, $ = can(u, "money"); return { ...show(x, u), package: (one("SELECT name FROM packages WHERE id=?", x.package_id) || {}).name || "", done: doneIn(x.id, m), planned: usedIn(x.id, m), balance: $ ? money.balance(x.id) : null, charges: !$ ? [] : all("SELECT * FROM charges WHERE client_id=? AND status<>'dismissed' AND invoice_id IS NULL ORDER BY id DESC", x.id), tasks: tasks("t.client_id=? AND t.stage<4", x.id), coming: shootsOut(all("SELECT * FROM shoots WHERE client_id=? AND status='planned' ORDER BY date,start", x.id)), invoices: $ ? money.invoices("i.client_id=?", x.id) : [], payments: !$ ? [] : all("SELECT id,number,date,usd,currency,amount,void,token FROM payments WHERE client_id=? ORDER BY id DESC", x.id), folders: folders(x.id), ratings: all("SELECT * FROM ratings WHERE client_id=? ORDER BY month DESC", x.id).map(cal.full), pulse: x.active ? pulse(x, u) : null, next: x.active ? round.next(x, u) : null, asked: start.of(x.id), contracts: can(u, "prices") ? deals.of(x.id) : [], hours: x.active ? T.hoursFor(u, T.clientHours(m, x.id))[0] : null, growth: all("SELECT month,followers,reach,engagement FROM report_notes WHERE client_id=? AND followers IS NOT NULL ORDER BY month DESC LIMIT 12", x.id).reverse() }; });
  const clientIn = (b) => ({ name: V.str(b.name, "الاسم / Name", { max: 120, req: true }), contact: V.str(b.contact, "الشخص المسؤول / Contact", { max: 120 }), phone: V.phone(b.phone, "الهاتف / Phone"), email: V.email(b.email, "الإيميل / Email"), instagram: V.str(b.instagram, "Instagram", { max: 200 }), package_id: ref("packages", b.package_id, "الباقة / Package", { req: false }), fee: V.cents(b.fee, "الاشتراك / Monthly fee", { req: false }), posts: V.int(b.posts, "بوستات / Posts", { max: 200, req: false, def: 0 }), reels: V.int(b.reels, "ريلز / Reels", { max: 200, req: false, def: 0 }), stories: V.int(b.stories, "ستوريز / Stories", { max: 60, req: false, def: 0 }), shoots: V.int(b.shoots, "تصوير / Shoots", { max: 60, req: false, def: 0 }), notes: V.str(b.notes, "ملاحظات / Notes", { max: 4000 }), lang: V.one(b.lang, ["ar", "en"], "اللغة / Language", "ar"), active: b.active === undefined ? 1 : bool(b.active), starts: V.date(b.starts, "بداية الاتفاق / Agreement start", { req: false }), ends: V.date(b.ends, "نهاية الاتفاق / Agreement end", { req: false }), ...(b.hours_month === undefined ? {} : { hours_month: V.num(b.hours_month, "ساعات الباقة / Package hours", { max: 2000, req: false }) || null }) });
  // someone who doesn't see prices never types one: the fee stays, or is the price of the package they chose
  const usualFee = (p) => (p && (one("SELECT price FROM packages WHERE id=?", p) || {}).price) || 0;
  const dates = (r) => { if (r.starts && r.ends && r.ends <= r.starts) throw bad("نهاية الاتفاق يجب أن تكون بعد بدايته", "The agreement must end after it starts"); return r; };
  /* how things are with a client, from what the system already knows. 2 = fine, 1 = look at it, 0 = act now */
  const pulse = (x, u) => {
    const t = local(), $ = can(u, "money"), late = one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND stage<4 AND hold IS NULL AND due<? AND client_id=?", t.date, x.id).n, owed = !$ ? 0 : money.invoices("i.status='issued' AND i.due<? AND i.client_id=?", t.date, x.id).reduce((n, i) => n + Math.max(0, i.open), 0);
    const r = one("SELECT * FROM ratings WHERE client_id=? AND month>=? ORDER BY month DESC LIMIT 1", x.id, addMonths(t.month, -2)), v = r ? rate(r) : null, redo = one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND stage<4 AND revisions>=2 AND client_id=?", x.id).n, change = one("SELECT COUNT(*) n FROM plan_items WHERE client_id=? AND state='change' AND month>=?", x.id, t.month).n, left = x.ends ? Math.round((Date.parse(x.ends) - Date.parse(t.date)) / 864e5) : null;
    const why = { ...(late && { late }), ...(owed && { owed }), ...(v !== null && v < 3.5 && { low: v }), ...(redo && { redo }), ...(change && { change }), ...(left !== null && left <= 30 && { left }) }, k = (late > 2 ? 2 : late ? 1 : 0) + (owed ? 1 : 0) + (v !== null && v < 2.5 ? 2 : v !== null && v < 3.5 ? 1 : 0) + (redo ? 1 : 0) + (change ? 1 : 0) + (left !== null && left <= 14 ? 1 : 0);
    return { level: k > 1 ? 0 : k ? 1 : 2, why };
  };
  const newClient = (u, r) => { const i = insert("clients", { ...r, portal: db.newClientToken(), money_token: db.newClientToken(), created_at: iso() }); for (const f of ["ريلز", "تصوير", "تصاميم"]) insert("folders", { client_id: i, name: f, created_at: iso() }); log(u, "create", "client", i, r.name); broadcast("clients"); return i; };
  // everything a new client needs, in one task
  const starter = (u, i, name) => {
      const ar = u.lang === "ar", t = insert("tasks", { title: ar ? `بداية العمل مع ${name}`.slice(0, 160) : `Getting started with ${name}`.slice(0, 160), kind: "other", client_id: i, assignee_id: u.id, due: addDays(local().date, 7), in_package: 0, created_by: u.id, created_at: iso() });
      steps(t, (ar ? ["توقيع الاتفاق وتحديد يوم الدفع", "استلام اللوغو والألوان والخطوط", "استلام حسابات السوشال ميديا", "كتابة أسلوب الكلام والممنوعات", "جمع 5 ريفرنسات يحبها الزبون", "تحديد أول جلسة تصوير", "إرسال تقويم أول شهر"] : ["Sign the agreement and set the payment day", "Get the logo, colours and fonts", "Get access to the social media accounts", "Write down the tone of voice and what to avoid", "Collect 5 references the client likes", "Book the first shoot", "Send the first month's calendar"]).join("\n")); broadcast("tasks");
  };
  on("POST", "/api/clients", "clients", (c) => tx(() => {
    const r = dates(clientIn(c.b)); if (!costs(c.user)) r.fee = usualFee(r.package_id); const i = newClient(c.user, r);
    if (c.b.steps) starter(c.user, i, r.name);
    return { id: i };
  }));
  on("PUT", "/api/clients/:id", "clients", (c) => { const x = row("clients", id(c)), r = dates(clientIn({ starts: x.starts, ends: x.ends, ...c.b })); if (!costs(c.user)) r.fee = r.package_id && r.package_id !== x.package_id ? usualFee(r.package_id) : x.fee; update("clients", x.id, r); log(c.user, "edit", "client", x.id, x.name); broadcast("clients"); return {}; });
  on("POST", "/api/clients/:id/link", "clients", (c) => { const x = row("clients", id(c)); update("clients", x.id, { portal: db.newClientToken(), money_token: db.newClientToken() }); log(c.user, "newlink", "client", x.id, x.name); broadcast("clients"); return {}; });

  /* ---- references: open to the whole team ---- */
  on("GET", "/api/refs", "staff", () => all("SELECT id,name FROM clients WHERE active=1 ORDER BY name").map((c) => ({ ...c, folders: folders(c.id) })));
  on("POST", "/api/folders", "staff", (c) => { const i = insert("folders", { client_id: client(c.b.client_id), name: V.str(c.b.name, "المجلد / Folder", { max: 80, req: true }), created_at: iso() }); broadcast("refs"); return { id: i }; });
  on("PUT", "/api/folders/:id", "clients", (c) => { update("folders", row("folders", id(c)).id, { name: V.str(c.b.name, "المجلد / Folder", { max: 80, req: true }) }); broadcast("refs"); return {}; });
  on("DELETE", "/api/folders/:id", "clients", (c) => { const f = row("folders", id(c)); if (one("SELECT 1 FROM refs WHERE folder_id=?", f.id)) throw bad("المجلد غير فارغ", "The folder is not empty"); run("DELETE FROM folders WHERE id=?", f.id); broadcast("refs"); return {}; });
  on("POST", "/api/refs", "staff", (c) => { const i = insert("refs", { folder_id: ref("folders", c.b.folder_id, "المجلد / Folder"), url: V.url(c.b.url, "الرابط / Link", { req: true }), title: V.str(c.b.title, "العنوان / Title", { max: 160 }), note: V.str(c.b.note, "ملاحظة / Note", { max: 1000 }), user_id: c.user.id, created_at: iso() }); broadcast("refs"); return { id: i }; });
  on("DELETE", "/api/refs/:id", "staff", (c) => { const r = row("refs", id(c)); if (!can(c.user, "clients") && r.user_id !== c.user.id) throw no(); run("DELETE FROM refs WHERE id=?", r.id); broadcast("refs"); return {}; });

  /* ---- the client's own page (private link, no login) ---- */
  const portal = (c) => { const x = one("SELECT * FROM clients WHERE portal=? AND active=1", c.p.token); if (!x) throw nf(); return x; };
  const prevMonth = () => addMonths(local().month, -1);
  // in the first days of a month people rate the month that just ended
  const rateMonth = (x = null) => {
    const m = Number(local().date.slice(8)) <= 7 ? prevMonth() : local().month, a = x && one("SELECT MAX(month) m FROM rating_asks WHERE client_id=?", x.id).m;
    return a && a >= prevMonth() && a < m ? a : m;   // a link sent for last month still asks about last month when it is opened later
  };
  // what the client has in front of them. An approval carries it back, so nobody approves what they haven't seen
  const ver = (...x) => sha(JSON.stringify(x)).slice(0, 12), sameAs = (c, v) => { if (c.b.v !== undefined && c.b.v !== v) throw fail(409, "تغيّر هذا قبل قليل، انظروا إليه من جديد|This just changed, please have another look"); };
  // a voice note said when the task was made is for the team
  const files4 = (t) => all(`SELECT id,name,mime,ver FROM files WHERE task_id=? AND old=0 AND NOT ${NOTE} ORDER BY COALESCE(first_id,id)`, t.id), itemVer = (t, f = files4(t)) => ver(t.title, t.caption, t.work_url, f.map((x) => x.id));
  const aspects = (x) => ["communication", "timing", ...(x.posts ? ["posts"] : []), ...(x.reels ? ["reels"] : []), ...(x.shoots ? ["shooting"] : []), "flex"];
  on("GET", "/api/p/:token", "open", (c) => { const x = portal(c), m = rateMonth(x), r = one("SELECT * FROM ratings WHERE client_id=? AND month=?", x.id, m);
    return { name: x.name, lang: x.lang, hue: x.id % 9, month: m, aspects: aspects(x), quota: { posts: x.posts, reels: x.reels }, done: (({ posts, reels }) => ({ posts, reels }))(doneIn(x.id, local().month)), rating: r ? cal.full(r) : null, calendars: cal.shownTo(x), story: T.story(x, prevMonth()) ? prevMonth() : null,
      items: all("SELECT id,title,kind,caption,work_url FROM tasks WHERE client_id=? AND stage=3 AND deleted=0 ORDER BY due,id", x.id).map((t) => { const files = files4(t); return { ...t, files, marks: marks.list(t.id, true), v: itemVer(t, files) }; }), boards: call.boards(x) }; });
  const portalTask = (c, x) => { const t = one("SELECT * FROM tasks WHERE id=? AND client_id=? AND stage=3 AND deleted=0", id(c), x.id); if (!t) throw fail(409, "تم الرد على هذا العمل من قبل|This one was already answered"); return t; };
  on("POST", "/api/p/:token/items/:id/approve", "open", (c) => tx(() => { const t = portalTask(c, portal(c)); sameAs(c, itemVer(t)); stage(t, 4, null, "", "link"); return {}; }));
  on("POST", "/api/p/:token/items/:id/change", "open", (c) => tx(() => { const t = portalTask(c, portal(c)); sameAs(c, itemVer(t)); stage(t, 1, null, marks.fromClient(t, c.b)); return {}; }));
  on("GET", "/api/p/:token/files/:id", "open", (c) => { const x = portal(c), f = row("files", id(c)); if (!call.forClient(x, f) && (f.old || one(`SELECT 1 FROM files WHERE id=? AND ${NOTE}`, f.id) || !one("SELECT 1 FROM tasks WHERE id=? AND client_id=? AND stage>=3 AND deleted=0", f.task_id, x.id))) throw nf(); return c.file(f); });

  /* ---- money ---- */
  const date = (b) => V.date(b.date, "التاريخ / Date"), note = (b) => V.str(b.note, "ملاحظة / Note", { max: 500 }), why = (b) => V.str(b.reason, "السبب / Reason", { max: 300, req: true });
  // someone who left can still hand over what they hold
  const holder = (v, n = "عند مين / Held by", giving = false) => { if (giving && money.cash().some((x) => x.user_id === Number(v) && (x.USD || x.SYP || x.sham_usd || x.sham_syp))) return Number(v); const i = person(v, n); if (!can(row("users", i), "money")) throw bad("المبالغ فقط عند من يدير المالية", "Only someone who works with the money can hold it"); return i; };
  on("GET", "/api/invoices", "money", () => money.invoices());
  const invIn = (b) => ({ client_id: client(b.client_id), lines: money.lines(b.lines, true), discount: V.cents(b.discount, "الحسم / Discount", { req: false }), due: V.date(b.due, "الاستحقاق / Due"), notes: V.str(b.notes, "ملاحظات / Notes", { max: 1000 }) });
  const draftVer = (i) => { const x = one("SELECT client_id,discount,due,notes FROM invoices WHERE id=?", i); return ver(x, all("SELECT descr,qty,price,charge_id FROM invoice_lines WHERE invoice_id=? ORDER BY pos", i)); };
  on("GET", "/api/invoices/:id", "money", (c) => { const i = money.invoices("i.id=?", id(c))[0]; if (!i) throw nf(); return { ...i, v: draftVer(i.id), lines: all("SELECT descr,qty,price,charge_id FROM invoice_lines WHERE invoice_id=? ORDER BY pos", i.id), payments: all("SELECT p.id,p.number,p.date,p.currency,p.amount,p.token,a.usd FROM allocations a JOIN payments p ON p.id=a.payment_id WHERE a.invoice_id=? AND p.void=0", i.id) }; });
  on("POST", "/api/invoices", "money", (c) => tx(() => { const i = money.saveInvoice(c.user, null, invIn(c.b)); log(c.user, "create", "invoice", i); if (c.b.issue) money.issue(c.user, i); broadcast("money"); return { id: i }; }));
  on("PUT", "/api/invoices/:id", "money", (c) => tx(() => { if (c.b.v && row("invoices", id(c)).status === "draft" && c.b.v !== draftVer(id(c))) throw fail(409, "عدّل شخص آخر هذه المسودة وأنت تكتب. أغلقها وافتحها من جديد حتى لا يضيع تعديله.|Someone else changed this draft while you were typing. Close it and open it again so their change isn't lost."); const i = money.saveInvoice(c.user, id(c), invIn(c.b)); if (c.b.issue) money.issue(c.user, i); broadcast("money"); return { id: i }; }));
  on("POST", "/api/invoices/:id/issue", "money", (c) => { const i = money.issue(c.user, id(c)); broadcast("money"); return { number: i.number }; });
  on("POST", "/api/invoices/:id/void", "money", (c) => { money.voidInvoice(c.user, id(c), why(c.b)); broadcast("money"); return {}; });
  on("POST", "/api/invoices/:id/correct", "money", (c) => { const i = money.correct(c.user, id(c), why(c.b)); broadcast("money"); return { id: i }; });
  on("DELETE", "/api/invoices/:id", "money", (c) => { money.dropDraft(c.user, id(c)); broadcast("money"); return {}; });
  on("POST", "/api/invoices/monthly", "money", (c) => { const n = money.monthly(local().month, c.user); broadcast("money"); return { made: n }; });
  on("GET", "/api/payments", "money", () => all("SELECT p.*, c.name client, c.phone FROM payments p JOIN clients c ON c.id=p.client_id ORDER BY p.id DESC LIMIT 1000"));
  on("POST", "/api/payments", "money", (c) => { const p = money.pay(c.user, { client_id: client(c.b.client_id), invoice_id: V.int(c.b.invoice_id, "الفاتورة / Invoice", { req: false }), holder_id: holder(c.b.holder_id, "استلمها / Received by"), date: date(c.b), note: note(c.b), amount: c.b.amount, currency: c.b.currency, rate: c.b.rate, via: c.b.via }); broadcast("money"); return { id: p.id, number: p.number, token: p.token }; });
  on("POST", "/api/payments/:id/void", "money", (c) => { money.voidPayment(c.user, id(c), why(c.b)); broadcast("money"); return {}; });
  on("GET", "/api/expenses/:month", "money", (c) => ({ cash: money.cash(), checks: daily.checks(V.month(c.p.month, "month")), repeats: daily.repeats(), due: daily.repeatsDue(), rows: all("SELECT e.*, c.name client, o.name outside FROM expenses e LEFT JOIN clients c ON c.id=e.client_id LEFT JOIN outsiders o ON o.id=e.out_id WHERE e.date LIKE ? ORDER BY e.date DESC,e.id DESC", V.month(c.p.month, "month") + "-%"), transfers: all("SELECT * FROM transfers WHERE date LIKE ? ORDER BY date DESC,id DESC", c.p.month + "-%") }));
  on("POST", "/api/expenses", "money", (c) => tx(() => { const cat = V.one(c.b.category, CATS, "النوع / Type"), people = cat === "salary" || cat === "draw"; const m = money.inUsd(c.b), i = insert("expenses", { date: date(c.b), category: cat, ...m, via: money.viaOf(c.b.via), client_id: people ? null : client(c.b.client_id, { req: false }), payee_id: people ? person(c.b.payee_id, "لمين / Paid to") : null, for_month: cat === "salary" && c.b.for_month ? V.month(c.b.for_month, "الشهر / Month") : c.b.repeat_id && c.b.repeat_month ? V.month(c.b.repeat_month, "الشهر / Month") : null, holder_id: holder(c.b.holder_id, "دُفعت من / Paid by"), note: note(c.b), created_by: c.user.id, created_at: iso() }); if (c.b.repeat_id) daily.recorded(c.b.repeat_id, c.b.repeat_month, i); if (m.currency === "SYP") money.newRate(); log(c.user, "create", "expense", i, `${cat} $${(m.usd / 100).toFixed(2)}`); broadcast("money"); return { id: i }; }));
  on("POST", "/api/expenses/:id/void", "money", (c) => { const e = row("expenses", id(c)); update("expenses", e.id, { void: 1 }); money.newRate(); log(c.user, "void", "expense", e.id, `$${(e.usd / 100).toFixed(2)}`); broadcast("money"); return {}; });
  on("POST", "/api/transfers", "money", (c) => { const from = holder(c.b.from_id, "من / From", true), to = holder(c.b.to_id, "إلى / To"); const via = money.viaOf(c.b.via), via_to = c.b.via_to ? money.viaOf(c.b.via_to) : via; if (from === to && via === via_to) throw bad("اختر شخصين مختلفين", "Choose two different people"); const i = insert("transfers", { date: date(c.b), from_id: from, to_id: to, via, via_to, ...money.inUsd(c.b), note: note(c.b), created_by: c.user.id, created_at: iso() }); log(c.user, "create", "transfer", i); broadcast("money"); return { id: i }; });
  on("POST", "/api/transfers/:id/void", "money", (c) => { const t = row("transfers", id(c)); update("transfers", t.id, { void: 1 }); log(c.user, "void", "transfer", t.id); broadcast("money"); return {}; });
  on("GET", "/api/report/:month", "profit", (c) => money.report(V.month(c.p.month, "month")));

  /* ---- proposals ---- */
  const prop = (i) => { const p = row("proposals", i); return { ...p, details: (one("SELECT details FROM packages WHERE id=?", p.package_id) || {}).details || "", client: cname(p.client_id), contract: deals.forOffer(p.id), lines: all("SELECT descr,qty,price,kind,once FROM proposal_lines WHERE proposal_id=? ORDER BY pos", p.id) }; };
  on("GET", "/api/proposals", "prices", () => all("SELECT * FROM proposals ORDER BY id DESC LIMIT 500"));
  on("GET", "/api/proposals/:id", "prices", (c) => prop(id(c)));
  function saveProp(c, i){
    const b = c.b, ls = money.lines(b.lines), discount = V.cents(b.discount, "الحسم / Discount", { req: false }), cid = client(b.client_id, { req: false });
    const r = { client_id: cid, to_name: V.str(b.to_name || cname(cid), "لمين العرض / For whom", { max: 120, req: true }), phone: V.phone(b.phone, "الهاتف / Phone"), lang: V.one(b.lang, ["ar", "en"], "lang", "ar"), need: V.str(b.need, "الاحتياج / Need", { max: 3000 }), idea: V.str(b.idea, "الفكرة / Idea", { max: 3000 }), work: V.str(b.work, "الأعمال / Work", { max: 2000 }), discount, total: money.totalOf(ls, discount), valid_until: V.date(b.valid_until, "صالح حتى / Valid until"), monthly: bool(b.monthly), package_id: ref("packages", b.package_id, "الباقة / Package", { req: false }) };
    if (i) { if (row("proposals", i).status !== "draft") throw bad("العرض أُرسل. انسخه لتعديله.", "This proposal was sent. Copy it to change it."); update("proposals", i, r); run("DELETE FROM proposal_lines WHERE proposal_id=?", i); }
    else { const ask = ref("asks", b.ask_id, "الطلب / Request", { req: false }); i = insert("proposals", { ...r, ask_id: ask, token: token(18), user_id: c.user.id, created_at: iso() }); if (ask) { run("UPDATE asks SET status='offer' WHERE id=? AND status IN ('new','no')", ask); broadcast("asks"); } }
    ls.forEach((l, k) => insert("proposal_lines", { proposal_id: i, ...l, kind: V.one(b.lines[k].kind, KINDS, "kind", "other"), once: r.monthly && Number(b.lines[k].once) ? 1 : 0 })); broadcast("proposals"); return { id: i };
  }
  on("POST", "/api/proposals", "prices", (c) => tx(() => saveProp(c, null)));
  on("PUT", "/api/proposals/:id", "prices", (c) => tx(() => saveProp(c, id(c))));
  on("DELETE", "/api/proposals/:id", "prices", (c) => { const p = row("proposals", id(c)); if (p.status !== "draft") throw bad("تُحذف المسودات فقط", "Only drafts can be deleted"); run("DELETE FROM proposals WHERE id=?", p.id); if (p.ask_id && !one("SELECT 1 FROM proposals WHERE ask_id=?", p.ask_id)) { run("UPDATE asks SET status='new' WHERE id=? AND status='offer'", p.ask_id); broadcast("asks"); } broadcast("proposals"); return {}; });
  on("POST", "/api/proposals/:id/send", "prices", (c) => tx(() => { const p = row("proposals", id(c)); if (p.total <= 0) throw bad("المجموع صفر", "The total is zero"); if (p.status === "draft") { update("proposals", p.id, { status: "sent", number: money.number("PRO"), sent_at: iso() }); log(c.user, "send", "proposal", p.id, p.to_name); broadcast("proposals"); } return prop(p.id); }));
  on("POST", "/api/proposals/:id/reject", "prices", (c) => { const p = row("proposals", id(c)); if (p.status !== "sent") throw bad("العرض ليس بانتظار جواب", "This proposal isn't waiting for an answer");
    const k = deals.forOffer(p.id); if (k && k.status === "signed") throw bad("الزبون وقّع عقد هذا العرض. ابدأ العمل، أو ألغِ العقد أولاً.", "The client signed the contract of this offer. Start the work, or cancel the contract first."); if (k && k.status === "sent") deals.cancel(c.user, k.id);
    update("proposals", p.id, { status: "rejected" }); log(c.user, "reject", "proposal", p.id, p.to_name); broadcast("proposals"); return {}; });
  // accepted: the client, the first invoice (as a draft) and the tasks are made from the same lines
  const accept = (u, i, from = null) => tx(() => {
    const p = prop(i), t = local(), m0 = from && from.slice(0, 7) > t.month ? from.slice(0, 7) : t.month, due0 = addDays(m0 > t.month ? from : t.date, db.settings().due_days);   // a contract that starts later is billed from its own month
    if (p.status !== "sent") throw bad("العرض ليس بانتظار جواب", "This proposal isn't waiting for an answer");
    const single = p.monthly ? p.lines.filter((l) => l.once) : [], fee = Math.max(0, p.total - single.reduce((a, l) => a + l.qty * l.price, 0));   // work paid once is not part of the monthly fee
    let cid = p.client_id || (p.ask_id && (one("SELECT client_id c FROM asks WHERE id=?", p.ask_id) || {}).c) || null; const count = (k) => p.lines.filter((l) => l.kind === k && !l.once).reduce((a, l) => a + l.qty, 0), pk = p.package_id && one("SELECT * FROM packages WHERE id=?", p.package_id);
    if (!cid) cid = newClient(u, { name: p.to_name, phone: p.phone, lang: p.lang });
    // the draft of this month: only its package line is replaced, what was added by hand stays
    const now = p.monthly && one("SELECT * FROM invoices WHERE client_id=? AND month=? AND status<>'void'", cid, m0), old = now && now.status === "draft" ? all("SELECT descr,qty,price,charge_id FROM invoice_lines WHERE invoice_id=? ORDER BY pos", now.id) : [];
    const was = row("clients", cid), pack = old.findIndex((l) => !l.charge_id && l.descr === money.packLine(was, m0)), at = pack >= 0 ? pack : old.findIndex((l) => !l.charge_id && l.qty === 1 && l.price === was.fee);
    if (p.monthly) update("clients", cid, { fee, package_id: p.package_id, active: 1, ...(pk ? { posts: pk.posts, reels: pk.reels, stories: pk.stories, shoots: pk.shoots } : { posts: count("post"), reels: count("reel"), stories: Math.ceil(count("story") / 4) }) });   // stories are counted per week
    // a month is billed once: a draft of this month takes the new price, an issued one stays and the new price starts next month
    const ls = p.lines.map(({ descr, qty, price }) => ({ descr, qty, price, charge_id: null }));
    let inv = null;
    if (!now) inv = money.saveInvoice(u, null, { client_id: cid, lines: ls, discount: p.discount, due: due0, month: p.monthly ? m0 : null });
    else if (at >= 0) inv = money.saveInvoice(u, now.id, { client_id: cid, lines: [...ls, ...old.filter((_, k) => k !== at)], discount: p.discount + now.discount, due: now.due, notes: now.notes });
    // this month was already issued: work paid once still needs its own invoice
    else if (single.length) inv = money.saveInvoice(u, null, { client_id: cid, lines: single.map(({ descr, qty, price }) => ({ descr, qty, price, charge_id: null })), due: due0 });
    const check = now && now.status === "draft" && at < 0 ? now.id : null;   // changed by hand beyond recognition: a person has to look
    let made = 0; for (const l of p.monthly ? single : p.lines) if (["post", "reel", "story", "design", "print"].includes(l.kind)) for (let i = 1; i <= Math.min(l.qty, l.kind === "print" ? 1 : 30); i++) { const tid = insert("tasks", { title: l.qty > 1 && l.kind !== "print" ? `${l.descr} ${i}`.slice(0, 160) : l.descr.slice(0, 160), kind: l.kind, client_id: cid, assignee_id: u.id, due: addDays(t.date, 7), in_package: 0, created_by: u.id, created_at: iso() }); log(u, "from-proposal", "task", tid); made++; }
    // a monthly package starts with its plan: this month if enough of it is left, otherwise the next
    let plan = ""; if (p.monthly) { const m = m0 > t.month ? m0 : Number(t.date.slice(8)) <= monthDays(t.month) - 8 ? t.month : addMonths(t.month, 1); try { if (makePlan(u, m, cid).made) plan = m; } catch (e) { if (!e.status) throw e; } }
    update("proposals", p.id, { status: "accepted", client_id: cid, invoice_id: inv }); run("UPDATE leads SET status='won', client_id=? WHERE status='proposal' AND name=?", cid, p.to_name);
    run("UPDATE contracts SET client_id=? WHERE proposal_id=?", cid, p.id); if (p.ask_id) run("UPDATE asks SET status='client', client_id=? WHERE id=?", cid, p.ask_id);
    log(u, "accept", "proposal", p.id, p.to_name); for (const x of ["proposals", "money", "tasks", "clients", "asks"]) broadcast(x); return { client_id: cid, invoice_id: inv, tasks: made, check, plan };
  });
  on("POST", "/api/proposals/:id/accept", "prices", (c) => tx(() => { const k = deals.signed(id(c)), r = accept(c.user, id(c), k && k.starts); if (k) deals.dates(k, r.client_id); return r; }));

  /* ---- documents ---- */
  function doc(kind, x){
    if (kind === "proposal") { const p = prop(x.id); return { data: { kind, ...p }, lang: p.lang }; }
    if (kind === "contract") return { data: { kind, ...x }, lang: x.lang };
    if (kind === "invoice") { const i = money.invoices("i.id=?", x.id)[0]; if (!i) throw nf(); return { data: { kind, ...i, lines: all("SELECT descr,qty,price FROM invoice_lines WHERE invoice_id=? ORDER BY pos", i.id) }, lang: row("clients", i.client_id).lang }; }
    if (kind === "receipt") { const p = row("payments", x.id), h = row("users", p.holder_id); return { data: { kind, ...p, client: cname(p.client_id), holder_ar: h.name_ar, holder_en: h.name_en, invoices: all("SELECT i.number FROM allocations a JOIN invoices i ON i.id=a.invoice_id WHERE a.payment_id=? AND i.number IS NOT NULL", p.id).map((r) => r.number) }, lang: row("clients", p.client_id).lang }; }
    const cl = row("clients", x.id); return { data: { kind: "statement", client: cl.name, date: local().date, ...money.statement(cl.id) }, lang: cl.lang };
  }
  const pick = (l, d) => (["ar", "en"].includes(l) ? l : d);
  on("GET", "/api/doc/:kind/:id", "money|prices", async (c) => { const kind = V.one(c.p.kind, ["proposal", "invoice", "receipt", "statement", "contract"], "doc"); if (!can(c.user, ["proposal", "contract"].includes(kind) ? "prices" : "money")) throw no(); const d = doc(kind, kind === "contract" ? row("contracts", id(c)) : { id: id(c) }); return c.pdf(await pdf(render(d.data, { s: db.settings(), lang: pick(c.q.lang, d.lang) })), `CTRL-${d.data.number || kind}.pdf`); });
  const pub = (tk) => { for (const [k, t] of [["proposal", "proposals"], ["invoice", "invoices"], ["receipt", "payments"]]) { const r = one(`SELECT * FROM ${t} WHERE token=?`, tk); if (r && !(k !== "receipt" && r.status === "draft")) return { kind: k, r }; } const r = one("SELECT id FROM clients WHERE money_token=?", tk); if (r) return { kind: "statement", r }; const k = deals.pub(tk); if (k) return { kind: "contract", r: k }; throw nf(); };
  on("GET", "/d/:token", "open", (c) => { const { kind, r } = pub(c.p.token), d = doc(kind, r), lang = kind === "contract" ? d.lang : pick(c.q.lang, d.lang); return c.html(render(d.data, { s: db.settings(), lang, screen: true, pdfUrl: `/d/${c.p.token}/pdf?lang=${lang}`, accept: kind === "proposal" && r.status === "sent" && !r.client_ok_at && r.valid_until >= local().date, sign: kind === "contract" && r.status === "sent" })); });
  on("GET", "/d/:token/pdf", "open", async (c) => { const { kind, r } = pub(c.p.token), d = doc(kind, r); c.limit("pdf", 30); return c.pdf(await pdf(render(d.data, { s: db.settings(), lang: pick(c.q.lang, d.lang) })), `CTRL-${d.data.number || kind}.pdf`); });
  on("POST", "/api/d/:token/accept", "open", (c) => tx(() => { const { kind, r } = pub(c.p.token); if (kind !== "proposal" || r.status !== "sent") throw nf(); if (r.valid_until < local().date) throw bad("انتهت صلاحية العرض", "This proposal has expired"); if (!r.client_ok_at) { update("proposals", r.id, { client_ok_at: iso() }); notes.notify(notes.who("prices"), { ar: ["الزبون وافق على العرض", r.to_name], en: ["The client accepted the proposal", r.to_name] }, `#/money/proposals`); broadcast("proposals"); } return {}; }));

  /* ---- settings ---- */
  const COSTS = ["hour_rate", "fixed_month", "shoot_cost", "margin", "edit_pct", "syp_rate"];
  function saveSettings(u, b){
    if (!can(u, "prices") && COSTS.some((k) => k in b)) throw no(); const o = {}, S = (k, max) => { if (k in b) o[k] = V.str(b[k], k, { max }); };
    S("agency_ar", 60); S("agency_en", 60); S("address", 200); S("instagram", 100); S("work_examples", 2000); for (const l of ["ar", "en"]) { S(`terms_${l}`, 12000); if (o[`terms_${l}`] === TERMS[l]) o[`terms_${l}`] = ""; } if ("start_open" in b) o.start_open = bool(b.start_open); if ("phone" in b) o.phone = V.phone(b.phone, "الهاتف / Phone"); if ("email" in b) o.email = V.email(b.email, "الإيميل / Email");
    if ("hour_rate" in b) o.hour_rate = V.cents(b.hour_rate, "أجر الساعة / Hourly pay"); if ("fixed_month" in b) o.fixed_month = V.cents(b.fixed_month, "المصاريف الثابتة / Fixed costs"); if ("shoot_cost" in b) o.shoot_cost = V.cents(b.shoot_cost, "مواصلات التصوير / Transport for a shoot", { req: false });
    for (const [k, lo, hi] of [["reels_month", 1, 1000], ["reels_shoot", 1, 50], ["margin", 0, 1000], ["rounds", 0, 20], ["valid_days", 1, 365], ["follow_days", 0, 30], ["due_days", 0, 365], ["day_hours", 1, 16], ["check_every", 15, 480], ["check_wait", 2, 60], ["edit_pct", 0, 300], ["before", 5, 240], ["after", 0, 240]]) if (k in b) o[k] = V.int(b[k], k, { min: lo, max: hi });
    if ("syp_rate" in b) { const x = V.num(b.syp_rate, "سعر الصرف / Exchange rate", { max: 1e7 }); if (x !== db.settings().syp_rate) money.typeRate(x); } if ("auto_plan" in b) o.auto_plan = bool(b.auto_plan); if ("evening" in b) o.evening = V.time(b.evening, "تذكير المساء / Evening reminder", { req: false }) || ""; if ("morning" in b) o.morning = V.time(b.morning, "وقت الصباح / Morning time");
    if ("off_days" in b) { if (!Array.isArray(b.off_days) || b.off_days.length > 6) throw bad("أيام العطلة غير صحيحة", "Days off are not valid"); o.off_days = [...new Set(b.off_days.map((x) => V.int(x, "day", { max: 6 })))]; }
    if ("levels" in b) o.levels = Object.fromEntries(Object.keys(DEFAULTS.levels).map((k) => [k, { shoot: V.num((b.levels[k] || {}).shoot, "ساعات التصوير / Shooting hours", { max: 200 }), edit: V.num((b.levels[k] || {}).edit, "ساعات المونتاج / Editing hours", { max: 200 }) }]));
    for (const [k, v] of Object.entries(o)) db.setKv(k, v); log(u, "edit", "settings", null, Object.keys(o).join(", ")); broadcast("settings"); const n = db.settings(); if (!can(u, "prices")) for (const k of COSTS) delete n[k]; return n;
  }
  on("PUT", "/api/settings", "settings", (c) => tx(() => saveSettings(c.user, c.b)));
  const LISTS = { packages: (b) => ({ name: V.str(b.name, "الاسم / Name", { max: 80, req: true }), price: V.cents(b.price, "السعر / Price"), posts: V.int(b.posts, "posts", { max: 200, req: false, def: 0 }), reels: V.int(b.reels, "reels", { max: 200, req: false, def: 0 }), stories: V.int(b.stories, "stories", { max: 400, req: false, def: 0 }), shoots: V.int(b.shoots, "shoots", { max: 60, req: false, def: 0 }), details: V.str(b.details, "التفاصيل / Details", { max: 2000 }) }),
    services: (b) => ({ name_ar: V.str(b.name_ar, "الاسم / Name", { max: 120, req: true }), name_en: V.str(b.name_en, "English name", { max: 120, req: true }), price: V.cents(b.price, "السعر / Price") }),
    prints: (b) => ({ name: V.str(b.name, "الاسم / Name", { max: 120, req: true }), unit: V.str(b.unit, "الوحدة / Unit", { max: 40, req: true }), cost: V.cents(b.cost, "سعر المطبعة / Print shop price"), design: V.cents(b.design, "التصميم / Design", { req: false }) }) };
  const priced = (c) => { if (!can(c.user, "prices")) throw no(); };
  const tableOf = (l) => { if (!Object.hasOwn(LISTS, l)) throw nf(); return l === "prints" ? "print_items" : l; };
  on("POST", "/api/lists/:list", "settings", (c) => { priced(c); const t = tableOf(c.p.list), i = insert(t, LISTS[c.p.list](c.b)); log(c.user, "create", c.p.list, i); broadcast("settings"); return { id: i }; });
  // a price file: rows with a known name are updated, the rest are added. It can also carry how the calculators count
  const CALC = ["hour_rate", "fixed_month", "reels_month", "reels_shoot", "shoot_cost", "margin", "rounds", "edit_pct", "levels"];
  on("POST", "/api/prices/load", "settings", (c) => tx(() => { priced(c); let n = 0; for (const [l, key] of [["packages", "name"], ["services", "name_en"], ["prints", "name"]]) for (const x of (Array.isArray(c.b[l]) ? c.b[l] : []).slice(0, 300)) { const r = LISTS[l](x || {}), t = tableOf(l), o = one(`SELECT id FROM ${t} WHERE ${key}=?`, r[key]); if (o) update(t, o.id, { ...r, active: 1 }); else insert(t, r); n++; } const k = c.b.settings && typeof c.b.settings === "object" ? CALC.filter((x) => x in c.b.settings) : []; if (k.length) { saveSettings(c.user, Object.fromEntries(k.map((x) => [x, c.b.settings[x]]))); n += k.length; } if (!n) throw bad("لا توجد أسعار بهذا الملف", "No prices in this file"); log(c.user, "load", "prices", null, String(n)); broadcast("settings"); return { loaded: n }; }));
  on("PUT", "/api/lists/:list/:id", "settings", (c) => { priced(c); const t = tableOf(c.p.list); row(t, id(c)); update(t, id(c), { ...LISTS[c.p.list](c.b), active: c.b.active === undefined ? 1 : bool(c.b.active) }); log(c.user, "edit", c.p.list, id(c)); broadcast("settings"); return {}; });

  /* ---- team ---- */
  const roles = roleRoutes({ on, db, access, broadcast, lost: (i, k) => lost(i, k), h: { id, row, no } }), roleName = (u) => { const r = u.level === "employee" && u.role_id && one("SELECT name_ar,name_en FROM roles WHERE id=?", u.role_id); return r ? names(r) : null; };
  const PAY = ["salary", "rate_post", "rate_reel", "rate_shoot"];
  const mark = (u) => [u.level, u.role_id || "", extraText(u), [...access.of(u)].join()].join("|");
  const card = (u, by) => ({ ...me(u), mark: mark(u), rings: !!one("SELECT 1 FROM push_subs WHERE user_id=?", u.id), extra: extrasOf(u), manage: access.manages(by, u), active: !!u.active, phone: u.phone, ...(can(by, "money") ? Object.fromEntries(PAY.map((k) => [k, u[k]])) : {}), tasks: one("SELECT COUNT(*) n FROM tasks WHERE assignee_id=? AND deleted=0 AND stage<4", u.id).n, shoots: one("SELECT COUNT(*) n FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id WHERE k.user_id=? AND s.status='planned' AND s.date>=?", u.id, local().date).n,
    status: !u.active ? "off" : u.joined_at ? "active" : "invited", link: linkOf(u), seen: one("SELECT MAX(seen) s FROM sessions WHERE user_id=?", u.id).s || one("SELECT MAX(at) s FROM logins WHERE user_id=? AND ok=1", u.id).s });
  const linkOf = (u) => { const l = one("SELECT expires,created_by FROM links WHERE user_id=? AND expires>?", u.id, Date.now()); return l && access.trust(l.created_by, u) ? l.expires : null; };
  // someone lost a part: the messages they got about it go too. Losing the accounts also ends the links they made and signs them out
  const ABOUT = { money: ["#/money/invoices", "#/money/expenses", "#/money/payments", "#/sessions/pay", "#/photographer/"], prices: ["#/money/proposals", "#/money/contracts"], clients: ["#/client", "#/ratings"], plan: ["#/plan", "#/cal/"], leads: ["#/leads"] };
  // a profit switch that has nothing to stand on any more is removed, so it can't come back by itself later
  const without = (s) => { const { profit, ...x } = extrasOf({ extra: s }); return JSON.stringify(x); };
  function lost(i, had){
    const v = row("users", i); if (extrasOf(v).profit && !access.of(v).has("profit")) update("users", i, { extra: without(v.extra) });
    const now = access.of(row("users", i)), gone = [...had].filter((k) => !now.has(k)); for (const x of gone.flatMap((k) => ABOUT[k] || [])) run("DELETE FROM notifications WHERE user_id=? AND substr(url,1,?)=?", i, x.length, x);
    if (gone.includes("users")) { auth.outAll(i); auth.dropLinks(i); }
  }
  on("GET", "/api/users", "users", (c) => ({ users: all("SELECT * FROM users ORDER BY active DESC,id").map((u) => card(u, c.user)), roles: roles.roles(c.user), keys: KEYS }));
  // one person: their devices, sign-ins, and what was changed on the account. Only for whoever may manage them
  on("GET", "/api/users/:id", "users", (c) => { const u = row("users", id(c)), ok = access.manages(c.user, u); return { ...card(u, c.user), devices: ok ? auth.devices(u.id, c.token) : [], logins: ok ? history("l.user_id=?", 8, u.id) : [], changes: ok ? all("SELECT id,user_id,who,action,detail,at FROM activity WHERE entity='user' AND entity_id=? AND action NOT IN ('login','award') ORDER BY id DESC LIMIT 12", u.id) : [] }; });
  // only what was sent changes. Someone who doesn't see the money doesn't see or change anyone's pay
  const teamIn = (b, by, u = {}) => ({ username: userName(b.username), name_ar: V.str(b.name_ar, "الاسم بالعربي / Arabic name", { max: 60, req: true }), name_en: V.str(b.name_en, "الاسم بالإنكليزي / English name", { max: 60, req: true }), jobs: JSON.stringify([...new Set((Array.isArray(b.jobs) ? b.jobs : []).filter((j) => JOBS.includes(j)))]), phone: V.phone(b.phone, "الهاتف / Phone"),
    ...(can(by, "money") ? { salary: V.cents(b.salary, "الراتب / Salary", { req: false }), rate_post: V.cents(b.rate_post, "أجر البوست / Per post", { req: false }), rate_reel: V.cents(b.rate_reel, "أجر الريل / Per reel", { req: false }), rate_shoot: V.cents(b.rate_shoot, "أجر التصوير / Per shoot", { req: false }) } : Object.fromEntries(PAY.map((k) => [k, u[k] || 0]))) });
  /* the access a person will have: a role, and the switches changed for them alone. Nobody gives more than they have */
  function accessIn(b, by, u = { level: "employee", role_id: null, extra: "{}" }){
    const level = V.one(b.level === undefined ? u.level : b.level, ["admin", "manager", "employee"], "الدور / Role"), same = level === u.level, rid = level !== "employee" ? null : b.role_id === undefined ? (same ? u.role_id : null) : ref("roles", b.role_id, "الدور / Role", { req: false });
    const x = b.extra === undefined ? (same && rid === u.role_id ? extrasOf(u) : {}) : extrasOf({ extra: JSON.stringify(b.extra && typeof b.extra === "object" ? b.extra : {}) }), n = { level, role_id: rid }, base = access.base(n);
    n.extra = JSON.stringify(level === "manager" ? {} : Object.fromEntries(KEYS.filter((k) => k in x && !!x[k] !== base.includes(k)).map((k) => [k, x[k]])));
    if (level === "manager" ? by.level !== "manager" : !access.covers(by, access.of(n))) throw no(); if (x.profit && !access.of(n).has("profit") && level !== "manager") { if (b.extra !== undefined) throw PROFIT(); n.extra = without(n.extra); } return n;
  }
  const said = (u, was) => { const now = access.of(u), r = roleName(u); return [r ? r.en : u.level, ...[...now].filter((k) => !was.has(k)).map((k) => `+${k}`), ...[...was].filter((k) => !now.has(k)).map((k) => `-${k}`)].join(" "); };
  // pay is kept with the month it starts from, so old reports don't change after a raise or when someone leaves
  // pay counts from this month on. Someone who leaves gets this month's salary and none after it; finished pieces are always paid
  function setPay(uid, r, active = true, was = true){
    const m = local().month, left = !was && !one("SELECT 1 FROM pay_rates WHERE user_id=? AND month>?", uid, m); if (left && !active) return;
    run("DELETE FROM pay_rates WHERE user_id=? AND month>?", uid, m); const put = (month, v) => run("INSERT OR REPLACE INTO pay_rates(user_id,month,salary,rate_post,rate_reel,rate_shoot) VALUES(?,?,?,?,?,?)", uid, month, ...v), v = PAY.map((k) => r[k]);
    const last = one("SELECT * FROM pay_rates WHERE user_id=? ORDER BY month DESC LIMIT 1", uid); if (!last || PAY.some((k, i) => last[k] !== v[i])) put(m, v);
    if (!active) put(addMonths(m, 1), [0, ...v.slice(1)]);
  }
  const uniq = (fn) => { try { return fn(); } catch (e) { if (/UNIQUE/.test(e.message)) throw bad("اسم المستخدم مستعمل", "That username is taken"); throw e; } };
  // a system manager's account is only for another one; everyone else can be managed by whoever has at least the same access
  const other = (c) => { const u = row("users", id(c)); if (!access.manages(c.user, u)) throw no(); if (u.id === c.user.id) throw bad("هذا حسابك، غيّره من صفحة حسابي", "This is your account, change it on My account"); return u; };
  // a new person gets a one-time link and chooses the password alone. Nobody else ever knows it
  // a page left open since before invitations expects a password in the answer: it has to reload first
  const old = () => fail(409, "تحدّث النظام. أعد تحميل الصفحة ثم جرّب مرة ثانية.|The system was updated. Reload the page and try again.");
  on("POST", "/api/users/:id/reset", "users", () => { throw old(); });
  // async, although nothing waits: the answer holds a link, so it must not be stored for repeats (see once() in index.mjs)
  on("POST", "/api/users", "users", async (c) => { if (!c.b.invite) throw old(); const r = { ...teamIn(c.b, c.user), ...accessIn(c.b, c.user) }, pass = noPassword(); return uniq(() => tx(() => { const i = insert("users", { ...r, pass, lang: V.one(c.b.lang, ["ar", "en"], "lang", "ar"), created_at: iso() }); setPay(i, r); log(c.user, "create", "user", i, r.name_en); broadcast("settings"); return { id: i, link: auth.link(row("users", i), c.user) }; })); });
  on("PUT", "/api/users/:id", "users", (c) => tx(() => {
    const u = row("users", id(c)), was = new Set(access.of(u)), $ = (k) => (u[k] || 0) / 100; if (!access.manages(c.user, u)) throw no(); if (c.b.mark !== undefined && c.b.mark !== mark(u)) throw stale();
    const r = { ...teamIn({ ...u, jobs: JSON.parse(u.jobs), ...Object.fromEntries(PAY.map((k) => [k, $(k)])), ...c.b }, c.user, u), ...accessIn(c.b, c.user, u) }, active = c.b.active === undefined ? u.active : bool(c.b.active), moved = r.level !== u.level || r.role_id !== u.role_id || r.extra !== extraText(u);
    if (u.id === c.user.id && (moved || !active)) throw bad("لا يمكنك تغيير صلاحيتك أو إيقاف حسابك", "You can't change your own access or switch yourself off");
    if (u.id === c.user.id && u.level === "employee" && PAY.some((k) => r[k] !== u[k])) throw OWN_PAY();
    uniq(() => update("users", u.id, { ...r, active })); setPay(u.id, r, !!active, !!u.active); const n = row("users", u.id);
    // checked again on every request, so a change counts at once. A different level also signs them out
    lost(u.id, was); if (!active || r.level !== u.level) { auth.outAll(u.id); auth.dropLinks(u.id); } if (!active) run("DELETE FROM push_subs WHERE user_id=?", u.id);
    if (moved) { log(c.user, "access", "user", u.id, said(n, was)); if (active) notes.notify([u.id], { ar: ["تغيّرت صلاحياتك", `غيّرها ${c.user.name_ar}`], en: ["Your access changed", `Changed by ${c.user.name_en}`] }, "#/me", "access"); }
    if (!!active !== !!u.active) log(c.user, active ? "restore" : "remove", "user", u.id, u.name_en); else if (!moved) log(c.user, "edit", "user", u.id, r.name_en);
    broadcast("settings"); broadcast("access"); return {};
  }));
  const extraText = (u) => JSON.stringify(extrasOf(u));
  // leaving: the account stops and the work stays under their name. An invitation nobody used goes away completely
  on("DELETE", "/api/users/:id", "users", (c) => tx(() => {
    const u = other(c), used = u.joined_at || one("SELECT 1 FROM logins WHERE user_id=?", u.id) || ["tasks WHERE assignee_id", "shoot_crew WHERE user_id", "plan_items WHERE assignee_id", "templates WHERE assignee_id", "channel_members WHERE user_id", "expenses WHERE payee_id", "shoots WHERE editor_id", "shoutouts WHERE to_id"].some((t) => one(`SELECT 1 FROM ${t}=?`, u.id));
    if (!used) { let ok = true; run("SAVEPOINT gone"); try { run("DELETE FROM pay_rates WHERE user_id=?", u.id); run("DELETE FROM links WHERE user_id=?", u.id); run("DELETE FROM users WHERE id=?", u.id); } catch { run("ROLLBACK TO gone"); ok = false; } run("RELEASE gone"); if (ok) { log(c.user, "delete", "user", null, u.name_en); broadcast("settings"); return { gone: true }; } }
    if (u.active) { update("users", u.id, { active: 0 }); setPay(u.id, u, false, true); auth.outAll(u.id); auth.dropLinks(u.id); run("DELETE FROM push_subs WHERE user_id=?", u.id); T.stopUser(u.id); log(c.user, "remove", "user", u.id, u.name_en); broadcast("settings"); } return { gone: false };
  }));
  // a password typed for someone. It opens the account once: the first thing they do is choose their own
  on("POST", "/api/users/:id/password", "users", async (c) => {
    const u = other(c); if (!u.active) throw bad("الحساب متوقف. شغّله أولاً.", "This account is off. Turn it on first."); const pass = await hashPassword(goodPassword(c.b.password, u.username));
    return tx(() => { const n = other(c); if (!n.active || !can(row("users", c.user.id), "users")) throw no(); update("users", n.id, { pass, must_change: 1, pass_by: c.user.id }); auth.outAll(n.id); auth.dropLinks(n.id); log(c.user, "newpass", "user", n.id, n.name_en); broadcast("settings"); return {}; });
  });
  // a new link: the invitation again, or a new password. The old password and every signed-in device stop at once. (async: the answer holds a key, so it is never kept in the requests table)
  on("POST", "/api/users/:id/link", "users", async (c) => { const u = other(c); if (!u.active) throw bad("الحساب متوقف. شغّله أولاً.", "This account is off. Turn it on first."); return tx(() => { const l = auth.link(u, c.user); if (l.kind === "reset" || u.must_change) { update("users", u.id, { pass: noPassword(), must_change: 0 }); auth.outAll(u.id); } log(c.user, l.kind === "reset" ? "reset" : "invite", "user", u.id, u.name_en); broadcast("settings"); return l; }); });
  on("POST", "/api/users/:id/out", "users", (c) => { const u = other(c); if (c.b.id) auth.outOne(u.id, txt(c.b.id)); else auth.outAll(u.id); log(c.user, "signout", "user", u.id, u.name_en); broadcast("settings"); return {}; });
  on("POST", "/api/users/:id/two-off", "users", (c) => { const u = other(c); auth.twoOff(u.id); log(c.user, "two-off", "user", u.id, u.name_en); notes.notify([u.id], { ar: ["أُوقف التحقق بخطوتين لحسابك", `أوقفه ${c.user.name_ar}`], en: ["Two-step sign-in was turned off for your account", `By ${c.user.name_en}`] }, "#/me"); broadcast("settings"); return {}; });
  // sign-ins and changes. Changes in a part someone can't open stay out of their list
  const PART = { money: ["invoice", "payment", "expense", "transfer", "cash", "repeat", "charge", "photographer"], prices: ["proposal", "contract", "offer", "prices", "packages", "services", "prints"], clients: ["ask", "client"], leads: ["lead"], dev: ["form", "backup", "system"] };
  const hidden = (u) => { const l = Object.entries(PART).filter(([k]) => !can(u, k)).flatMap(([, x]) => x); return l.length ? `AND entity NOT IN (${l.map((x) => `'${x}'`).join(",")})` : ""; };
  on("GET", "/api/security", "users", (c) => {
    // agency management sees everyone. Someone else who only looks after accounts sees the ones they manage
    const l = c.user.level !== "employee" ? null : all("SELECT * FROM users").filter((u) => u.id === c.user.id || access.manages(c.user, u)).map((u) => u.id).join();
    return { logins: history(l === null ? "1=1" : `l.user_id IN (${l})`, 150), activity: all(`SELECT id,user_id,who,action,entity,entity_id,detail,at FROM activity WHERE action<>'login' ${hidden(c.user)} ${l === null ? "" : `AND (entity<>'user' OR entity_id IN (${l}))`} ORDER BY id DESC LIMIT 200`) }; });
  // the first steps of a new system. Shown on Today until all are done or closed
  on("POST", "/api/start/close", "staff", (c) => { db.setKv(`start_off:${c.user.id}`, 1); return {}; });
  const firstSteps = (u) => {
    if (db.getKv(`start_off:${u.id}`)) return null; const s = db.settings(), any = (q, ...a) => !!one(q, ...a);
    const has = { agency: "settings", team: "users", client: "clients" }, l = [["agency", !!(s.phone || s.email)], ["prices", any("SELECT 1 FROM packages WHERE active=1 AND price>0") || any("SELECT 1 FROM services WHERE active=1 AND price>0")], ["team", any("SELECT 1 FROM users WHERE id<>? AND active=1", u.id)], ["client", any("SELECT 1 FROM clients")], ["push", any("SELECT 1 FROM push_subs WHERE user_id=?", u.id)], ["two", !!u.totp]].filter(([k]) => (k === "prices" ? can(u, "settings") && can(u, "prices") : !has[k] || can(u, has[k])));
    return l.every((x) => x[1]) ? null : l.map(([k, done]) => ({ k, done }));
  };

  /* ---- leads: manager only ---- */
  const waToday = (skip = 0) => all("SELECT id,contacted_at FROM leads WHERE via='whatsapp' AND contacted_at>=? AND id<>?", new Date(Date.now() - 2 * 864e5).toISOString(), skip).filter((x) => local(new Date(x.contacted_at)).date === local().date).length;
  on("GET", "/api/leads", "leads", () => ({ wa: waToday(), wa_max: DAILY_WA, rows: all("SELECT id,name,category,address,country,website,social,phone,email,map,score,why,status,via,contacted_at,follow_on,notes,lang,subject,message,offer,client_id FROM leads ORDER BY (status='new') DESC, score DESC, id DESC LIMIT 3000"), suggestions: leads.suggestions, searches: one("SELECT COUNT(*) n FROM lead_searches WHERE date=?", local().date).n }));
  on("POST", "/api/leads/search", "leads", async (c) => { const r = await leads.search(V.str(c.b.what, "نوع النشاط / Business type", { max: 80, req: true }), V.str(c.b.place, "المكان / Place", { max: 120, req: true }), V.int(c.b.radius, "radius", { min: 300, max: 15000, req: false })); broadcast("leads"); return r; });
  on("POST", "/api/leads/paste", "leads", (c) => { const r = leads.paste(V.str(c.b.text, "القائمة / List", { max: 40000, req: true })); broadcast("leads"); return r; });
  on("PUT", "/api/leads/:id", "leads", (c) => { const l = row("leads", id(c)), b = c.b, o = {}; if ("status" in b && !(b.status === "contacted" && b.via && ["replied", "meeting", "proposal", "won"].includes(l.status))) { o.status = V.one(b.status, LEAD_ST, "الحالة / Status");   /* writing again to someone who already answered changes nothing */ if (o.status === "contacted" && b.via) { o.via = V.one(b.via, ["whatsapp", "instagram", "email", "phone"], "via"); if (o.via === "whatsapp" && waToday(l.id) >= DAILY_WA) throw fail(429, `وصلت إلى ${DAILY_WA} رسالة واتساب جديدة اليوم. أكمل غداً حتى لا يُحظر رقمك.|That's ${DAILY_WA} new WhatsApp messages today. Continue tomorrow so your number isn't blocked.`); o.contacted_at = iso(); o.follow_on = addDays(local().date, 4); } if (o.status !== "contacted") o.follow_on = null; } if ("notes" in b) o.notes = V.str(b.notes, "ملاحظات / Notes", { max: 3000 }); if ("message" in b) { o.message = V.str(b.message, "الرسالة / Message", { max: 4000 }); o.offer = l.offer || "own"; } if ("subject" in b) o.subject = V.str(b.subject, "العنوان / Subject", { max: 200 }); if ("email" in b) o.email = V.email(b.email, "الإيميل / Email"); if ("phone" in b) o.phone = V.phone(b.phone, "الهاتف / Phone"); if ("lang" in b) o.lang = V.one(b.lang, ["ar", "en"], "lang"); update("leads", l.id, o); broadcast("leads"); return {}; });
  on("POST", "/api/leads/:id/write", "leads", async (c) => { const r = await leads.write(id(c), V.str(c.b.hint, "hint", { max: 500 })); broadcast("leads"); return { subject: r.subject, message: r.message, score: r.score, why: r.why }; });
  on("POST", "/api/leads/:id/email", "leads", async (c) => { await leads.email(c.user, id(c)); broadcast("leads"); return {}; });

  /* ---- developer page: manager only ---- */
  const bdir = path.join(db.dir, "backups"), size = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).reduce((a, f) => a + (f.isFile() ? fs.statSync(path.join(d, f.name)).size : 0), 0); } catch { return 0; } };
  /* the questions form: answered at /questions */
  on("POST", "/api/form", "dev", (c) => { if (c.b.first) form.reset(); else form.load(c.b); log(c.user, "load", "form"); broadcast("settings"); return {}; });
  on("DELETE", "/api/form", "dev", (c) => tx(() => { form.close(); log(c.user, "delete", "form"); broadcast("settings"); return {}; }));
  on("GET", "/api/dev", "dev", () => { let disk = null; try { const s = fs.statfsSync(db.dir); disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch {} return { errors: all("SELECT * FROM errors ORDER BY id DESC LIMIT 100"), backups: fs.existsSync(bdir) ? fs.readdirSync(bdir).filter((x) => x.endsWith(".db")).sort().reverse().map((n) => ({ name: n, size: fs.statSync(path.join(bdir, n)).size })) : [], disk, data: size(db.dir), files: size(path.join(db.dir, "files")), uptime: Math.round(process.uptime()), node: process.version, devices: all("SELECT u.name_en name, COUNT(s.endpoint) n FROM users u LEFT JOIN push_subs s ON s.user_id=u.id WHERE u.active=1 GROUP BY u.id"), form: form.get() && { title: form.get().title, n: form.get().questions.length }, answers: form.answers(), url: publicUrl, ai: leads.aiOn, mail: leads.mailOn }; });
  on("POST", "/api/dev/backup", "dev", (c) => { jobs.backup(); log(c.user, "backup", "system"); return {}; });
  on("GET", "/api/dev/backup/:name", "dev", (c) => { const n = decodeURIComponent(c.p.name); if (!/^ctrl-\d{4}-\d\d-\d\d$/.test(n) || !fs.existsSync(path.join(bdir, n + ".db"))) throw nf(); log(c.user, "download", "backup", null, n); return c.download(path.join(bdir, n + ".db"), n + ".db"); });
  on("POST", "/api/dev/errors/clear", "dev", () => { run("DELETE FROM errors"); return {}; });
  on("POST", "/api/client-error", "staff", (c) => { c.limit("err" + c.user.id, 20); db.error("screen: " + V.str(c.b.where, "where", { max: 150 }), { message: V.str(c.b.message, "message", { max: 400 }), stack: V.str(c.b.stack, "stack", { max: 2000 }) }); return {}; });
  const T = teamRoutes({ on, db, money, notes, leads, broadcast, pdf, render, stage, h: { id, row, client, person, can, nf, no, cname, names, task, tasks, taskIn, usedIn, doneIn, rate, bdate: date, portal, MIME } });
  const cheer = cheerRoutes({ on, db, notes, broadcast, T, h: { id, row, person, can, no } });
  const notebook = noteRoutes({ on, db, notes, broadcast, h: { id, row, person, can, nf, no, MIME } });
  const people = peopleRoutes({ on, db, broadcast, cheer, notebook, h: { id, row, can, nf, names, MIME, roleName } });
  const cal = calendarRoutes({ on, db, notes, broadcast, render: calendarPage, print: { sheet, image }, h: { id, row, client, person, nf, usedIn, portal, rateMonth, aspects, ver, sameAs, mayPublish: (...a) => daily.mayPublish(...a) } });
  const sessions = sessionRoutes({ on, db, money, notes, access, broadcast, h: { row, can, no, nf, shoot, shootsOut, holder, date, note, setPay } });
  const daily = dailyRoutes({ on, db, money, broadcast, h: { id, row, can, no, tasks, shootsOut, stepLines, person, KINDS, CATS } });
  aheadRoutes({ on, db, money, daily }); writerRoutes({ on, db, leads, h: { row, can, client } });
  const start = startRoutes({ on, db, notes, broadcast, h: { row, id, newClient, starter } });
  exportRoutes({ on, db });
  const call = sheetRoutes({ on, db, notes, broadcast, h: { row, id, can, no, nf, shoot, portal, cname, ver, sameAs } });
  const deals = contractRoutes({ on, db, money, notes, broadcast, h: { row, id, client, newClient, accept, who: access.who } }), follow = followRoutes({ on, db, broadcast, h: { row, id, can, no } });
  const round = roundRoutes({ on, db, money, broadcast, h: { row, tasks, shootsOut, usedIn, doneIn, rate, repeatsDue: () => daily.repeatsDue(), can, lateCount: (u) => daily.lateCount(u), toConfirm: () => sessions.toConfirm() } });
  return Object.assign(R, { team: T, plan: makePlan, daily, start, follow });
}
