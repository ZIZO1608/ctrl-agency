/* The client calendars (the month plan, one client at a time), and what clients say about the work through their link. */
import { V, bad, fail, iso, local, addDays, addMonths } from "./util.mjs";

export const CAL = ["post", "reel", "story", "design", "ad", "event", "meeting", "other"];
export const WORK = ["post", "reel", "story", "design", "ad"];   // these become tasks, the others are only dates
export const PICKS = ["variety", "shooting", "speed", "design", "contact"], WISHES = ["same", "new", "more", "kind", "budget"];
const avgOf = (s) => { const l = Object.values(s); return l.reduce((a, b) => a + b, 0) / l.length; };

export function calendarRoutes({ on, db, notes, broadcast, render, print, h }){
  const { all, one, run, insert, update, tx, log } = db, { id, row, client, person, nf, usedIn, portal, rateMonth, aspects, ver, sameAs } = h, itemVer = (p) => ver(p.kind, p.title, p.caption, p.ref_url, p.date, p.time);
  const month = (c) => V.month(c.p.month, "month");

  /* ---- one client's month ---- */
  const items = (cl, m) => all("SELECT p.*, t.stage, t.assignee_id who, t.work_url FROM plan_items p LEFT JOIN tasks t ON t.id=p.task_id AND t.deleted=0 WHERE p.client_id=? AND p.month=? ORDER BY p.date, COALESCE(p.time,'99'), p.id", cl, m);
  const shoots = (cl, m) => all("SELECT id,title,date,start,place,status FROM shoots WHERE client_id=? AND status<>'cancelled' AND substr(date,1,7)=? ORDER BY date,start", cl, m);
  const shared = (cl, m) => one("SELECT shared_at,seen_at,note FROM client_months WHERE client_id=? AND month=?", cl, m) || { shared_at: null, seen_at: null, note: "" };
  const loose = (cl, m) => all("SELECT id,title,kind,due,caption FROM tasks t WHERE client_id=? AND deleted=0 AND kind IN ('post','reel','story','design') AND substr(due,1,7)=? AND NOT EXISTS (SELECT 1 FROM plan_items p WHERE p.task_id=t.id) ORDER BY due,id", cl, m);
  const quota = (x) => ({ posts: x.posts, reels: x.reels, stories: x.stories * 4 });

  on("GET", "/api/cals/:month", "plan", (c) => {
    const m = month(c); return { month: m, clients: all("SELECT * FROM clients WHERE active=1 OR id IN (SELECT client_id FROM plan_items WHERE month=?) ORDER BY name", m).map((x) => ({ id: x.id, name: x.name, quota: quota(x), items: items(x.id, m).map(({ id, date, kind, task_id, stage, state, published_at }) => ({ id, date, kind, task_id, stage, state, published: !!published_at })), shoots: shoots(x.id, m).map((s) => s.date), share: shared(x.id, m) })) };
  });
  on("GET", "/api/cal/:id/:month", "plan", (c) => {
    const x = row("clients", id(c)), m = month(c); return { month: m, client: { id: x.id, name: x.name, phone: x.phone, lang: x.lang, portal: x.portal, active: x.active, quota: quota(x) }, items: items(x.id, m), shoots: shoots(x.id, m).map((s) => ({ ...s, crew: all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", s.id).map((k) => k.user_id) })), share: shared(x.id, m), loose: loose(x.id, m).length };
  });
  // the tasks already given to the team for this month come onto the calendar
  on("POST", "/api/cal/:id/:month/pull", "plan", (c) => tx(() => { const x = row("clients", id(c)), m = month(c), l = loose(x.id, m); for (const t of l) insert("plan_items", { month: m, client_id: x.id, kind: t.kind, title: t.title, caption: t.caption, date: t.due, task_id: t.id, created_at: iso() }); broadcast("plan"); return { added: l.length }; }));
  on("POST", "/api/cal/:id/:month/share", "plan", (c) => tx(() => {
    const x = row("clients", id(c)), m = month(c), off = !!c.b.off; if (!off && !items(x.id, m).length) throw bad("التقويم فارغ، أضف شيئاً أولاً", "The calendar is empty, add something first");
    run("INSERT INTO client_months(client_id,month,shared_at,note) VALUES(?1,?2,?3,?4) ON CONFLICT(client_id,month) DO UPDATE SET shared_at=?3, note=?4, seen_at=NULL", x.id, m, off ? null : iso(), V.str(c.b.note, "ملاحظة / Note", { max: 1000 }));
    log(c.user, off ? "unshare" : "share", "plan", x.id, `${x.name}: ${m}`); broadcast("plan"); return {};
  }));

  /* ---- items: the same ones the month plan makes ---- */
  const itemIn = (b, old) => { const d = V.date(b.date, "اليوم / Day"); return { month: d.slice(0, 7), client_id: old ? old.client_id : client(b.client_id), kind: old && old.task_id ? old.kind : V.one(b.kind, CAL, "النوع / Type"), title: V.str(b.title, "العنوان / Title", { max: 160, req: true }), idea: V.str(b.idea, "الفكرة / Idea", { max: 3000 }), caption: V.str(b.caption, "النص / Caption", { max: 4000 }), ref_url: V.url(b.ref_url, "الرابط / Link"), date: d, time: V.time(b.time, "الوقت / Time", { req: false }), assignee_id: old && Number(b.assignee_id) === old.assignee_id ? old.assignee_id : person(b.assignee_id, "المسؤول / Assigned to", { req: false }) }; };
  on("POST", "/api/plan/:month/items", "plan", (c) => { const i = insert("plan_items", { ...itemIn(c.b), created_at: iso() }); broadcast("plan"); return { id: i }; });
  on("PUT", "/api/plan/items/:id", "plan", (c) => tx(() => {
    const p = row("plan_items", id(c)), r = itemIn({ ...p, ...c.b }, p), seen = ["kind", "title", "caption", "date", "time", "ref_url"].some((k) => (r[k] ?? "") !== (p[k] ?? ""));
    update("plan_items", p.id, { ...r, made: 0, ...(seen ? { state: null, client_note: "" } : {}) });   // changed after the client answered: they are asked again
    const t = p.task_id && one("SELECT * FROM tasks WHERE id=? AND deleted=0", p.task_id);
    if (t && t.stage < 4) {   // the team's task follows its date and its words
      const move = Math.round((Date.parse(r.date) - Date.parse(p.date)) / 864e5), due = move ? addDays(t.due, move) : t.due, a = r.assignee_id && r.assignee_id !== p.assignee_id ? r.assignee_id : t.assignee_id;
      update("tasks", t.id, { due, assignee_id: a, ...(r.title !== p.title ? { title: r.title } : {}), ...(r.caption !== p.caption ? { caption: r.caption } : {}), ...(r.idea !== p.idea ? { notes: r.idea } : {}), ...(r.ref_url !== p.ref_url ? { ref_url: r.ref_url } : {}) });
      if (a !== t.assignee_id && a !== c.user.id) notes.notify([a], { ar: ["مهمة جديدة", r.title], en: ["New task", r.title] }, `#/task/${t.id}`); else if (move && a !== c.user.id) notes.notify([a], { ar: ["تغيّر موعد التسليم", `${r.title}، ${due}`], en: ["A due date changed", `${r.title}, ${due}`] }, `#/task/${t.id}`);
      broadcast("tasks");
    }
    broadcast("plan"); return {};
  }));
  on("DELETE", "/api/plan/items/:id", "plan", (c) => { run("DELETE FROM plan_items WHERE id=?", row("plan_items", id(c)).id); broadcast("plan"); return {}; });
  on("POST", "/api/plan/items/:id/published", "staff", (c) => { const p = row("plan_items", id(c)); h.mayPublish(c.user, p); update("plan_items", p.id, c.b.off ? { published_at: null, post_url: "" } : { published_at: p.published_at || iso(), post_url: V.url(c.b.url, "رابط المنشور / Post link") }); log(c.user, c.b.off ? "unpublish" : "publish", "plan", p.id, p.title); broadcast("plan"); return {}; });

  /* ---- a picture or a PDF of the month, made on the server so it looks the same everywhere ---- */
  const file = async (c, x, m, open) => {
    const q = c.q, lang = q.lang === "en" || q.lang === "ar" ? q.lang : x.lang, shape = q.shape === "tall" ? "tall" : "wide", png = q.as === "png" || shape === "tall", l = items(x.id, m); if (!l.length) throw nf();
    const html = render({ client: x, month: m, items: l, shoots: shoots(x.id, m), off: db.settings().off_days }, { s: db.settings(), lang, dark: q.theme === "dark", shape }), name = `CTRL-${m}-${x.id}`;
    return png ? c.image(await print.image(html, shape), `${name}.png`) : c.pdf(await print.sheet(html), `${name}.pdf`);
  };
  on("GET", "/api/cal/:id/:month/file", "plan", async (c) => file(c, row("clients", id(c)), month(c)));

  /* ---- the client's side, through the private link ---- */
  const onShare = (x, m) => { if (!shared(x.id, m).shared_at) throw nf(); return m; };
  const shownTo = (x) => all("SELECT month,note FROM client_months WHERE client_id=? AND shared_at IS NOT NULL AND month>=? ORDER BY month", x.id, addMonths(local().month, -1)).map((r) => ({ ...r, shoots: shoots(x.id, r.month).map(({ title, date, start, place, status }) => ({ title, date, start, place, status })), items: items(x.id, r.month).map(({ id, kind, title, caption, ref_url, date, time, state, client_note, published_at, post_url }) => ({ id, kind, title, caption, ref_url, date, time, state, client_note, published: !!published_at, post_url, v: itemVer({ kind, title, caption, ref_url, date, time }) })) })).filter((r) => r.items.length);
  on("POST", "/api/p/:token/cal/:month/seen", "open", (c) => { const x = portal(c), m = onShare(x, month(c)); if (!c.user && !shared(x.id, m).seen_at) { run("UPDATE client_months SET seen_at=? WHERE client_id=? AND month=?", iso(), x.id, m); broadcast("plan"); } return {}; });
  const tell = (x, m, ar, en) => notes.notify(notes.who("plan"), { ar: [ar, x.name], en: [en, x.name] }, `#/cal/${x.id}/${m}`, `cal${x.id}`);
  on("POST", "/api/p/:token/cal/:month/ok", "open", (c) => tx(() => { const x = portal(c), m = onShare(x, month(c)), wait = all("SELECT * FROM plan_items WHERE client_id=? AND month=? AND state IS NULL", x.id, m); if (Array.isArray(c.b.seen)) { const v = wait.filter((p) => !p.published_at).map(itemVer); if (v.length !== c.b.seen.length || v.some((k) => !c.b.seen.includes(k))) sameAs({ b: { v: "old" } }, "new"); }
    const n = wait.length; run("UPDATE plan_items SET state='ok' WHERE client_id=? AND month=? AND state IS NULL", x.id, m); if (!n) return { ok: 0 };
    const left = one("SELECT COUNT(*) n FROM plan_items WHERE client_id=? AND month=? AND state='change'", x.id, m).n; if (left) tell(x, m, `الزبون وافق على الباقي، وبقيت تعديلات مطلوبة: ${left}`, `The client approved the rest, changes still wanted: ${left}`); else tell(x, m, "الزبون وافق على التقويم", "The client approved the calendar"); broadcast("plan"); return { ok: n }; }));
  on("POST", "/api/p/:token/cal/items/:id", "open", (c) => tx(() => {
    const x = portal(c), p = one("SELECT * FROM plan_items WHERE id=? AND client_id=?", id(c), x.id); if (!p) throw nf(); onShare(x, p.month); if (p.published_at) throw fail(409, "هذا نُشر من قبل|This one is already published");
    const to = V.one(c.b.state, ["ok", "change"], "state"), note = to === "change" ? V.str(c.b.note, "ما المطلوب تعديله / What to change", { max: 1000, req: true }) : "";
    if (to === "ok") sameAs(c, itemVer(p));
    update("plan_items", p.id, { state: to, client_note: note }); if (to === "change") notes.notify(notes.who("plan"), { ar: [`${x.name}: تعديل على التقويم`, `${p.title}: ${note}`], en: [`${x.name}: a calendar change`, `${p.title}: ${note}`] }, `#/cal/${x.id}/${p.month}`, `calitem${p.id}`);
    else if (!one("SELECT 1 FROM plan_items WHERE client_id=? AND month=? AND (state IS NULL OR state<>'ok')", x.id, p.month)) tell(x, p.month, "الزبون وافق على التقويم", "The client approved the calendar");
    else if (p.state === "change") notes.notify(notes.who("plan"), { ar: [`${x.name}: لم يعد يريد التعديل`, p.title], en: [`${x.name}: the change is no longer needed`, p.title] }, `#/cal/${x.id}/${p.month}`, `calitem${p.id}`);
    broadcast("plan"); return {};
  }));
  on("GET", "/api/p/:token/cal/:month/file", "open", async (c) => { c.limit("calfile", 12); const x = portal(c), m = onShare(x, month(c)); return file(c, x, m); });

  /* ---- ratings ---- */
  const full = (r) => ({ month: r.month, at: r.at, scores: JSON.parse(r.scores), avg: avgOf(JSON.parse(r.scores)), comment: r.comment, name: r.name, picks: JSON.parse(r.picks), wishes: JSON.parse(r.wishes), wish_note: r.wish_note });
  on("GET", "/api/ratings", "clients", () => {
    const m = rateMonth(); return { month: m, clients: all("SELECT id,name,phone,lang,portal,active FROM clients ORDER BY name").map((x) => ({ ...x, ask: one("SELECT at,opened_at FROM rating_asks WHERE client_id=? AND month=?", x.id, m) || null, ratings: all("SELECT * FROM ratings WHERE client_id=? ORDER BY month DESC LIMIT 12", x.id).map(full) })).filter((x) => x.active || x.ratings.length) };
  });
  on("POST", "/api/ratings/ask", "clients", (c) => { const i = client(c.b.client_id); run("INSERT INTO rating_asks(client_id,month,at,by_id) VALUES(?1,?2,?3,?4) ON CONFLICT(client_id,month) DO UPDATE SET at=?3, by_id=?4", i, rateMonth(), iso(), c.user.id); broadcast("ratings"); return {}; });
  on("POST", "/api/p/:token/rate/open", "open", (c) => { const x = portal(c); if (!c.user && Number(run("UPDATE rating_asks SET opened_at=? WHERE client_id=? AND month=? AND opened_at IS NULL", iso(), x.id, rateMonth(x)).changes)) broadcast("ratings"); return {}; });
  const picks = (l, from) => JSON.stringify(from.filter((k) => Array.isArray(l) && l.includes(k)));
  on("POST", "/api/p/:token/rating", "open", (c) => tx(() => {
    const x = portal(c), m = [rateMonth(x), rateMonth()].find((k) => k === c.b.month) || rateMonth(x), s = {}, b = c.b, sc = b.scores || {}; for (const a of aspects(x)) if (a !== "flex" || sc.flex !== undefined) s[a] = V.int(sc[a], "التقييم / Rating", { min: 1, max: 5 });   // a page opened before "flex" existed doesn't send it
    run("INSERT INTO ratings(client_id,month,scores,comment,name,picks,wishes,wish_note,at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(client_id,month) DO UPDATE SET scores=excluded.scores,comment=excluded.comment,name=excluded.name,picks=excluded.picks,wishes=excluded.wishes,wish_note=excluded.wish_note,at=excluded.at", x.id, m, JSON.stringify(s), V.str(b.comment, "التعليق / Comment", { max: 2000 }), V.str(b.name, "الاسم / Name", { max: 80 }), picks(b.picks, PICKS), picks(b.wishes, WISHES), V.str(b.wish_note, "التعليق / Comment", { max: 2000 }), iso());
    const v = avgOf(s), low = v < 3 || Object.values(s).some((n) => n <= 2); notes.notify(notes.who("clients"), { ar: [low ? `${x.name} غير راضٍ عن شيء` : `تقييم من ${x.name}`, `${v.toFixed(1)} من 5`], en: [low ? `${x.name} isn't happy with something` : `Rating from ${x.name}`, `${v.toFixed(1)} out of 5`] }, `#/ratings`, `rate${x.id}`); broadcast("clients"); broadcast("ratings"); return {};
  }));
  return { shownTo, full };
}
