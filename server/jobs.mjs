/* Runs once a minute on the agency's clock. Each reminder has a key, so it goes out once even after a restart. */
import fs from "node:fs";
import path from "node:path";
import { local, addDays, addMonths, mins, iso, weekday } from "./util.mjs";

export function makeJobs(db, { notify, who }, money, broadcast){
  // marked and sent together: if the work fails, the mark is undone and it is tried again on the next round
  const once = (key, fn) => { if (db.one("SELECT 1 FROM sent_reminders WHERE key=?", key)) return; try { db.tx(() => { db.run("INSERT INTO sent_reminders(key,at) VALUES(?,?)", key, iso()); fn(); }); } catch (e) { db.error(`reminder ${key}`, e); } };
  function backup(name = `ctrl-${local().date}.db`){
    const dir = path.join(db.dir, "backups"); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name), tmp = file + ".tmp"; for (const f of fs.readdirSync(dir)) if (f.endsWith(".tmp")) fs.rmSync(path.join(dir, f), { force: true });
    try { db.run("VACUUM INTO ?", tmp); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    for (const f of fs.readdirSync(dir).filter((x) => /^ctrl-\d{4}-\d\d-\d\d\.db$/.test(x)).sort().slice(0, -14)) fs.rmSync(path.join(dir, f));
    return file;
  }
  const api = {};
  let backedUp = "", again = 0;
  function tick(now = new Date()){
    if (api.team) api.team.check(now.getTime());
    const s = db.settings(), t = local(now), m = mins(t.time), open = mins(s.morning);
    // when only a photographer from outside goes, whoever plans the shoots gets the reminder
    const going = (id) => db.all("SELECT k.user_id, k.arrive FROM shoot_crew k JOIN users u ON u.id=k.user_id WHERE k.shoot_id=? AND u.active=1", id), crew = (id) => { const l = going(id).map((x) => x.user_id); return l.length ? l : who("shoots"); };
    if (m >= open && m < open + 180) for (const u of db.all("SELECT id FROM users WHERE active=1")) once(`day:${t.date}:${u.id}`, () => {
      const sh = db.all("SELECT s.*, k.arrive, c.name client FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id JOIN clients c ON c.id=s.client_id WHERE k.user_id=? AND s.date=? AND s.status='planned' ORDER BY s.start", u.id, t.date);
      const n = db.one("SELECT COUNT(*) n FROM tasks WHERE deleted=0 AND assignee_id=? AND stage<2 AND hold IS NULL AND due<=?", u.id, t.date).n;
      if (!sh.length && !n) return;
      const list = (at) => sh.map((x) => `${x.start} ${x.client}${x.arrive && x.arrive !== x.start ? ` (${at} ${x.arrive})` : ""}`).join(" · ");
      notify([u.id], { ar: ["برنامج اليوم", [sh.length && `تصوير: ${list("الحضور")}`, n && `مهام اليوم: ${n}`].filter(Boolean).join("\n")], en: ["Your day", [sh.length && `Shoots: ${list("be there at")}`, n && `Tasks for today: ${n}`].filter(Boolean).join("\n")] }, "#/today", "day");
    });
    for (const x of db.all("SELECT s.*, c.name client FROM shoots s JOIN clients c ON c.id=s.client_id WHERE s.status='planned' AND s.date=?", t.date)) {
      const b = mins(x.end);
      if (m >= b + s.after) once(`after:${x.id}:${x.date}:${x.end}`, () => notify(crew(x.id), { ar: [`هل تم تصوير ${x.client}؟`, "افتح وأجب بنعم أو تأجّل"], en: [`Did the ${x.client} shoot happen?`, "Open and answer yes or postponed"] }, `#/shoot/${x.id}`, `shoot${x.id}`));
    }
    // before a shoot, everyone by their own time: when they arrive, or when the team leaves. Tomorrow is read too, for a shoot around midnight
    const tom = addDays(t.date, 1);
    for (const x of db.all("SELECT s.*, c.name client FROM shoots s JOIN clients c ON c.id=s.client_id WHERE s.status='planned' AND s.date IN (?,?)", t.date, tom)) {
      const go = going(x.id); for (const k of go.length ? go : who("shoots").map((user_id) => ({ user_id }))) {
        const own = k.arrive && k.arrive !== x.start ? k.arrive : "", at = [own || x.start, ...(x.leave_at && !(own > x.start) ? [x.leave_at] : [])].sort()[0], a = mins(at) + (x.date === tom ? 1440 : 0);
        if (m >= a - s.before && m < a) once(`before:${x.id}:${x.date}:${at}:${k.user_id}`, () => notify([k.user_id], { ar: [`تصوير ${x.client} الساعة ${x.start}`, [own && `حضورك ${own}`, x.leave_at && `الانطلاق ${x.leave_at}`, x.place].filter(Boolean).join("، ")], en: [`${x.client} shoot at ${x.start}`, [own && `Be there at ${own}`, x.leave_at && `Leave at ${x.leave_at}`, x.place].filter(Boolean).join(", ")] }, `#/shoot/${x.id}`, `shoot${x.id}`));
      }
    }
    // Saturday opens the week: what is late, and who should count the cash they hold
    if (weekday(t.date) === 6 && m >= open && m < open + 180) {
      once(`week:${t.date}`, () => { for (const u of who("tasks", "shoots")) { const n = api.late ? api.late(db.one("SELECT * FROM users WHERE id=?", u)) : 0; if (n) notify([u], { ar: ["نظّفوا المتأخر قبل بداية الأسبوع", `${n} بانتظار قرار: تم، تأجيل، أو لم يعد مطلوباً`], en: ["Clear what is late before the week starts", `${n} to decide: done, later, or not needed`] }, "#/late", "late"); } });
      once(`photo:${t.date}`, () => { const o = money.wages.owed(), d = `$${(o.usd / 100).toLocaleString("en-US")}`; if (o.usd > 0) notify(who("money"), { ar: ["مستحقات المصورين", `${d} عن ${o.n} جلسات لم تُدفع`], en: ["Photographers to pay", `${d} for ${o.n} unpaid sessions`] }, "#/sessions/pay", "photo"); });
      for (const u of who("money")) once(`cash:${t.date}:${u}`, () => { if (money.toCount(u, t.date)) notify([u], { ar: ["جرد الصندوق", "تأكد أن المبلغ عندك مطابق للنظام"], en: ["Count the cash", "Check that what you hold matches the system"] }, "#/today", "cash"); });
    }
    // the evening before: who shoots tomorrow, when and where
    const eve = s.evening ? mins(s.evening) : -1;
    if (eve >= 0 && m >= eve && m < eve + 120) for (const u of db.all("SELECT DISTINCT k.user_id id FROM shoot_crew k JOIN shoots s ON s.id=k.shoot_id JOIN users u ON u.id=k.user_id WHERE u.active=1 AND s.status='planned' AND s.date=?", tom)) once(`eve:${tom}:${u.id}`, () => {
      const l = db.all("SELECT s.id,s.start,s.leave_at,s.place,k.arrive,c.name client FROM shoots s JOIN shoot_crew k ON k.shoot_id=s.id JOIN clients c ON c.id=s.client_id WHERE k.user_id=? AND s.date=? AND s.status='planned' ORDER BY s.start", u.id, tom), text = (go, at) => l.map((x) => [`${x.start} ${x.client}`, x.arrive && x.arrive !== x.start && `${at} ${x.arrive}`, x.place, x.leave_at && `${go} ${x.leave_at}`].filter(Boolean).join("، ")).join("\n");
      notify([u.id], { ar: ["تصوير الغد", text("الانطلاق", "حضورك")], en: ["Tomorrow's shoots", text("leave at", "be there at").replaceAll("،", ",")] }, `#/sheet/${tom}`, "eve");
    });
    if (m >= open) {
      // a shoot that ended too late for "after" on its own day is asked about the next morning
      for (const x of db.all("SELECT s.*, c.name client FROM shoots s JOIN clients c ON c.id=s.client_id WHERE s.status='planned' AND s.date<? AND s.date>=?", t.date, addDays(t.date, -7))) if (!db.one("SELECT 1 FROM sent_reminders WHERE key=?", `after:${x.id}:${x.date}:${x.end}`)) once(`after:${x.id}:${x.date}:${x.end}`, () => notify(crew(x.id), { ar: [`هل تم تصوير ${x.client}؟`, x.date], en: [`Did the ${x.client} shoot happen?`, x.date] }, `#/shoot/${x.id}`));
      once(`invoices:${t.month}`, () => { const n = money.monthly(t.month); if (n) notify(who("money"), { ar: ["فواتير الشهر جاهزة للموافقة", `${n} مسودة`], en: ["This month's invoices are ready to approve", `${n} drafts`] }, "#/money/invoices"); });
      for (const r of api.repeats ? api.repeats() : []) once(`repeat:${r.id}:${r.month}`, () => notify(who("money"), { ar: [`${r.name}: هل دُفع هذا الشهر؟`, "سجّله بضغطة، أو تخطَّ هذا الشهر"], en: [`${r.name}: was it paid this month?`, "Record it in one tap, or skip this month"] }, "#/money/expenses", "repeat"));
      // from the 25th next month's plan makes itself, ready for management to read and approve
      if (Number(t.date.slice(8)) >= 25) once(`plan:${addMonths(t.month, 1)}`, () => { if (s.auto_plan && api.plan) { if (db.one("SELECT 1 FROM clients WHERE active=1 AND posts+reels>0")) try { api.plan(null, addMonths(t.month, 1)); } catch (e) { if (!e.status) throw e; } return; } if (!db.one("SELECT 1 FROM plan_items WHERE month=?", addMonths(t.month, 1))) notify(who("plan"), { ar: ["حان وقت خطة الشهر القادم", "أنشئ المسودة من التقويم"], en: ["Time to plan next month", "Make the draft from the calendar"] }, "#/plan"); });
      if (Number(t.date.slice(8)) <= 7) once(`award:${addMonths(t.month, -1)}`, () => { const m = addMonths(t.month, -1); if (!db.one("SELECT 1 FROM awards WHERE month=?", m) && db.one("SELECT 1 FROM tasks WHERE stage=4 AND substr(first_done,1,7)=?", m)) notify(who("team"), { ar: ["اختاروا موظف الشهر", m], en: ["Choose the employee of the month", m] }, `#/team/${m}`); });
      if (Number(t.date.slice(8)) <= 3) once(`rate:${addMonths(t.month, -1)}`, () => { if (db.one("SELECT 1 FROM clients WHERE active=1")) notify(who("clients"), { ar: ["اسألوا الزبائن عن رأيهم", "أرسلوا رابط التقييم عن الشهر الماضي"], en: ["Ask your clients for a rating", "Send the rating link for last month"] }, "#/ratings"); });
      for (const [n, from] of [[14, 4], [3, 0]]) for (const x of db.all("SELECT id,name,ends FROM clients WHERE active=1 AND ends BETWEEN ? AND ?", addDays(t.date, from), addDays(t.date, n))) once(`ends:${x.id}:${x.ends}:${n}`, () => notify(who("clients"), { ar: [`اتفاق ${x.name} ينتهي بتاريخ ${x.ends}`, "حان وقت الحديث عن التجديد"], en: [`${x.name}'s agreement ends on ${x.ends}`, "Time to talk about renewing"] }, `#/client/${x.id}`));
      once(`late:${t.date}`, () => { const l = money.invoices("i.status='issued' AND i.due<?", t.date).filter((i) => i.open > 0 && [1, 7, 14, 30].includes(Math.round((Date.parse(t.date) - Date.parse(i.due)) / 864e5))); if (l.length) notify(who("money"), { ar: ["فواتير متأخرة", l.map((i) => i.client).join("، ")], en: ["Late invoices", l.map((i) => i.client).join(", ")] }, "#/money/invoices"); });
      once(`nudge:${t.date}`, () => { for (const u of api.follow && !s.off_days.includes(weekday(t.date)) ? who("clients", "prices") : []) { const l = api.follow(t.date, db.one("SELECT * FROM users WHERE id=?", u)); if (l.length) { const names = l.slice(0, 4).map((x) => x.name); notify([u], { ar: [l.length === 1 ? "زبون بانتظار متابعة" : `${l.length} بانتظار متابعة`, `${names.join("، ")}. الرسالة جاهزة للإرسال.`], en: [l.length === 1 ? "One client to follow up" : `${l.length} to follow up`, `${names.join(", ")}. The message is ready to send.`] }, "#/today", "nudge"); } } });
      once(`follow:${t.date}`, () => { const n = db.one("SELECT COUNT(*) n FROM leads WHERE status='contacted' AND follow_on<=?", t.date).n; if (n) notify(who("leads"), { ar: ["متابعة زبائن جدد", `${n} بانتظار رسالة متابعة`], en: ["Follow up with leads", `${n} to follow up`] }, "#/leads"); });
    }
    if (api.team && m % 10 === 0) api.team.alarms(once, (text, url) => notify(who("prices", "money").filter((x) => who("clients").includes(x)), text, url, "hours"));
    if (backedUp !== t.date && now.getTime() >= again) {
      try { if (!fs.existsSync(path.join(db.dir, "backups", `ctrl-${t.date}.db`))) backup(`ctrl-${t.date}.db`); backedUp = t.date; }
      catch (e) { again = now.getTime() + 30 * 60e3; db.error("backup", e); once(`backup:${t.date}`, () => notify(db.all("SELECT id FROM users WHERE active=1 AND level='manager'").map((x) => x.id), { ar: ["لم تُحفظ النسخة الاحتياطية", "سنحاول كل نصف ساعة. راجع مساحة السيرفر."], en: ["Today's backup failed", "It tries again every half hour. Check the server's free space."] }, "#/settings/dev")); }
    }
    db.run("DELETE FROM requests WHERE at<?", new Date(now.getTime() - 3 * 864e5).toISOString());
    db.run("DELETE FROM sent_reminders WHERE at<? AND key NOT LIKE 'invoices:%' AND key NOT LIKE 'plan:%' AND key NOT LIKE 'repeat:%'", new Date(now.getTime() - 60 * 864e5).toISOString());
  }
  let timer;
  return Object.assign(api, { tick, backup, start(){ const go = () => { try { tick(); } catch (e) { db.error("reminders", e); } }; go(); timer = setInterval(go, 30000); }, stop(){ clearInterval(timer); } });
}
