/* The everyday helpers: late work in one place, what goes out today, task templates, and counting the cash once a week. */
import { V, bad, fail, iso, local, addDays, addMonths } from "./util.mjs";
import { WORK } from "./calendar.mjs";

export function dailyRoutes({ on, db, money, broadcast, h }){
  const { all, one, insert, update, tx, log } = db, { id, row, can, no, tasks, shootsOut, stepLines, person, KINDS, CATS } = h;

  /* ---- late work: shoots nobody answered about, then tasks past their day ---- */
  const lateShoots = () => { const t = local(); return all("SELECT * FROM shoots WHERE status='planned' AND (date<?1 OR (date=?1 AND end<=?2)) ORDER BY date,start LIMIT 200", t.date, t.time); };
  on("GET", "/api/late", "tasks|shoots", (c) => ({ shoots: can(c.user, "shoots") ? shootsOut(lateShoots()) : [], tasks: can(c.user, "tasks") ? tasks("t.stage<4 AND t.hold IS NULL AND t.due<?", local().date) : [] }));

  /* ---- going out: whoever runs the accounts sees what to publish today, and what was missed in the last 3 days ---- */
  const social = (u) => JSON.parse(u.jobs).includes("social"), from = () => addDays(local().date, -3);
  const publish = () => all(`SELECT p.id,p.client_id,c.name client,p.kind,p.title,p.date,p.time,p.task_id,COALESCE(NULLIF(t.caption,''),p.caption) caption,COALESCE(t.work_url,'') work_url,COALESCE(t.stage=4,0) ready FROM plan_items p JOIN clients c ON c.id=p.client_id LEFT JOIN tasks t ON t.id=p.task_id AND t.deleted=0
    WHERE c.active=1 AND p.published_at IS NULL AND p.kind IN (${WORK.map((k) => `'${k}'`).join(",")}) AND p.date BETWEEN ? AND ? ORDER BY p.date,COALESCE(p.time,'99'),p.id`, from(), local().date)
    .map((p) => ({ ...p, files: p.ready ? all("SELECT id,name,mime FROM files WHERE task_id=? AND old=0 ORDER BY COALESCE(first_id,id)", p.task_id) : [] }));
  const mayPublish = (u, p) => { if (!can(u, "plan") && !(social(u) && p.date <= local().date && p.date >= from())) throw no(); };
  const mayOpen = (u, taskId) => social(u) && !!one("SELECT 1 FROM plan_items p JOIN tasks t ON t.id=p.task_id WHERE t.id=? AND t.stage=4 AND t.deleted=0 AND p.date BETWEEN ? AND ?", taskId, from(), local().date);

  /* ---- task templates ---- */
  const tplIn = (b) => ({ name: V.str(b.name, "اسم القالب / Template name", { max: 80, req: true }), kind: V.one(b.kind, KINDS, "النوع / Type", "other"), title: V.str(b.title, "العنوان / Title", { max: 160 }), notes: V.str(b.notes, "ملاحظات / Notes", { max: 4000 }), steps: b.steps ? stepLines(b.steps).join("\n") : "", days: V.int(b.days, "أيام العمل / Days", { max: 60, req: false, def: 3 }), assignee_id: person(b.assignee_id, "المسؤول / Assigned to", { req: false, active: true }) });
  const templates = () => all("SELECT id,name,kind,title,notes,steps,days,assignee_id FROM templates ORDER BY id");
  on("POST", "/api/templates", "settings", (c) => { const r = tplIn(c.b); if (one("SELECT COUNT(*) n FROM templates").n >= 40) throw bad("40 قالباً كحد أقصى", "40 templates at most"); const i = insert("templates", r); log(c.user, "create", "template", i, r.name); broadcast("settings"); return { id: i }; });
  on("PUT", "/api/templates/:id", "settings", (c) => { const t = row("templates", id(c)), b = { ...c.b }; if (Number(b.assignee_id) === t.assignee_id) delete b.assignee_id; const r = tplIn(b); if (!("assignee_id" in b)) delete r.assignee_id; update("templates", t.id, r); log(c.user, "edit", "template", t.id, r.name); broadcast("settings"); return {}; });
  on("DELETE", "/api/templates/:id", "settings", (c) => { const t = row("templates", id(c)); db.run("DELETE FROM templates WHERE id=?", t.id); log(c.user, "delete", "template", t.id, t.name); broadcast("settings"); return {}; });

  /* ---- counting the cash: each person confirms what they really hold; the difference is recorded, never counted as profit or loss ---- */
  const amt = (v, n) => V.cents(v, n, { min: -1e11, max: 1e11 });
  on("GET", "/api/cash/mine", "money", (c) => { const h = money.heldBy(c.user.id); return { cash: { usd: h.USD, syp: h.SYP }, sham: { usd: h.sham_usd, syp: h.sham_syp } }; });
  on("POST", "/api/cash/check", "money", (c) => tx(() => {
    const u = c.user, b = c.b, via = money.viaOf(b.via), all1 = money.heldBy(u.id), has = via === "sham" ? { USD: all1.sham_usd, SYP: all1.sham_syp } : all1, now = { USD: amt(b.usd, "دولار / Dollars"), SYP: amt(b.syp, "ليرة / Pounds") };
    if (amt(b.was_usd, "was") !== has.USD || amt(b.was_syp, "was") !== has.SYP) throw fail(409, "تغيّر الرصيد قبل قليل. راجع المبلغ ثم أكّد.|The balance just changed. Check the amount, then confirm.");
    const i = insert("cash_checks", { user_id: u.id, via, date: local().date, usd_was: has.USD, usd_now: now.USD, syp_was: has.SYP, syp_now: now.SYP, note: V.str(b.note, "ملاحظة / Note", { max: 300 }), at: iso() });
    log(u, "count", "cash", i, `${via === "sham" ? "Sham Cash " : ""}USD ${(now.USD - has.USD) / 100}, SYP ${(now.SYP - has.SYP) / 100}`); broadcast("money"); return { id: i, usd: now.USD - has.USD, syp: now.SYP - has.SYP };
  }));
  // only the last count of a person can be taken back, the ones before it are what it was built on
  on("POST", "/api/cash/check/:id/void", "money", (c) => { const x = row("cash_checks", id(c)); if (x.void || one("SELECT 1 FROM cash_checks WHERE user_id=? AND via=? AND void=0 AND id>?", x.user_id, x.via, x.id)) throw bad("يمكن التراجع عن آخر جرد فقط", "Only the latest count can be undone"); update("cash_checks", x.id, { void: 1 }); log(c.user, "void", "cash", x.id); broadcast("money"); return {}; });
  const checks = (m) => all("SELECT k.*, NOT EXISTS (SELECT 1 FROM cash_checks n WHERE n.user_id=k.user_id AND n.via=k.via AND n.void=0 AND n.id>k.id) last FROM cash_checks k WHERE void=0 AND substr(date,1,7)=? ORDER BY id DESC", m);

  /* ---- expenses that come back every month: rent, internet... They are recorded only when a person says they were paid ---- */
  const PEOPLE = ["salary", "draw"], repeats = () => all("SELECT id,name,category,currency,amount,day FROM repeats WHERE active=1 ORDER BY day,id");
  const settled = (id, m) => one("SELECT 1 FROM repeat_marks k LEFT JOIN expenses e ON e.id=k.expense_id WHERE k.repeat_id=? AND k.month=? AND (k.expense_id IS NULL OR e.void=0)", id, m);
  // this month's from their day on, and last month's if nobody answered
  const repeatsDue = () => { const t = local(), last = addMonths(t.month, -1); return all("SELECT * FROM repeats WHERE active=1 ORDER BY day,id").flatMap((r) => [last, t.month].filter((m) => (m < t.month ? local(new Date(r.created_at)).month <= m : r.day <= Number(t.date.slice(8))) && !settled(r.id, m)).map((m) => ({ id: r.id, name: r.name, category: r.category, currency: r.currency, amount: r.amount, month: m }))); };
  const recorded = (id, m, expense) => { const r = row("repeats", V.int(id, "id", { min: 1 })); m = V.month(m, "الشهر / Month"); if (settled(r.id, m)) throw bad("هذا المصروف مسجّل لهذا الشهر", "This one is already recorded for that month"); db.run("INSERT INTO repeat_marks(repeat_id,month,expense_id) VALUES(?,?,?) ON CONFLICT(repeat_id,month) DO UPDATE SET expense_id=excluded.expense_id", r.id, m, expense); return r; };
  const repIn = (b) => { const category = V.one(b.category, CATS, "النوع / Type"); if (PEOPLE.includes(category)) throw bad("الأجور والسحب تُسجّل لكل شخص من المصاريف", "Pay and withdrawals are recorded for each person under expenses"); return { name: V.str(b.name, "الاسم / Name", { max: 80, req: true }), category, currency: V.one(b.currency, ["USD", "SYP"], "العملة / Currency", "USD"), amount: V.cents(b.amount, "المبلغ / Amount", { min: 0.01, max: 1e11 }), day: V.int(b.day, "يوم الشهر / Day of the month", { min: 1, max: 28, req: false, def: 1 }) }; };
  on("POST", "/api/repeats", "money", (c) => { const r = repIn(c.b); if (repeats().length >= 40) throw bad("40 مصروفاً كحد أقصى", "40 at most"); const i = insert("repeats", { ...r, created_by: c.user.id, created_at: iso() }); log(c.user, "create", "repeat", i, r.name); broadcast("money"); return { id: i }; });
  on("PUT", "/api/repeats/:id", "money", (c) => { const r = row("repeats", id(c)), n = repIn(c.b); update("repeats", r.id, n); log(c.user, "edit", "repeat", r.id, n.name); broadcast("money"); return {}; });
  on("DELETE", "/api/repeats/:id", "money", (c) => { const r = row("repeats", id(c)); update("repeats", r.id, { active: 0 }); log(c.user, "delete", "repeat", r.id, r.name); broadcast("money"); return {}; });
  on("POST", "/api/repeats/:id/skip", "money", (c) => { const r = recorded(id(c), c.b.month, null); log(c.user, "skip", "repeat", r.id, `${r.name} ${c.b.month}`); broadcast("money"); return {}; });

  return { social, publish, mayPublish, mayOpen, templates, checks, // what is late in the parts this person works on
    lateCount: (u) => (!u || can(u, "shoots") ? lateShoots().length : 0) + (!u || can(u, "tasks") ? one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND stage<4 AND hold IS NULL AND due<?", local().date).n : 0), repeats, repeatsDue, settled, recorded };
}
