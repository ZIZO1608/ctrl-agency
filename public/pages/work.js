/* The daily work: today, tasks, shoots, calendar and the month plan. */
import { S, $, L, esc, boss, get, post, put, del, upload, icon, ib, btn, kv, list, opts, fld, pair, check, seg, monthNav, table, link, dlg, shut, rest, form, ask, toast, closed, A, F, I, P, go, refresh, today, addDays, addMonths, wd, fmt, day, month, stamp, m$, hrs, KIND, STAGE, user, clientOf, people, wa, site, Oops, mark, faces, face, tmark, hue, kico, count, CR } from "/lib.js";
import { steps } from "/pages/account.js";

const W = { person: "", client: "", stage: 1, view: "week", ideas: null };
const who = (l) => l.map((i) => esc(user(i))).join(L("، ", ", "));
const trow = (t, person) => `<li><a class="r" href="#/task/${t.id}">${tmark(t)}<div><b>${esc(t.title)}</b><small>${[t.client && esc(t.client), person && esc(user(t.assignee_id))].filter(Boolean).join(" · ") || KIND()[t.kind]}</small></div><span class="end ${t.due < today() ? "late" : ""}">${day(t.due)}</span></a></li>`;
const srow = (s, soon) => `<li><a class="r" href="#/shoot/${s.id}"><span class="tm" ${soon ? 'style="width:74px"' : ""}>${soon ? day(s.date) : s.start}</span>${mark(s.client_id, s.client)}<div><b>${esc(s.client)}${L("، ", ", ")}${esc(s.title)}</b><small>${[soon && `<bdi>${s.start}</bdi>`, s.leave_at && `${L("الانطلاق", "Leave at")} <bdi>${s.leave_at}</bdi>`, esc(s.place), who(s.crew)].filter(Boolean).join(" · ")}</small></div></a></li>`;
// a stopped client or someone who left stays in the list of a record that already has them
const clients = (own) => S.boot.clients.filter((c) => c.active || c.id === Number(own)).map((c) => [c.id, c.name]);
const team = (own) => S.boot.users.filter((u) => u.active || u.id === Number(own)).map((u) => [u.id, u.name[S.lang]]);
const plus = (a, v, t) => btn(a, v, `${icon("plus")}<span>${t}</span>`, "p", `aria-label="${t}"`);
const newTask = () => plus("task-new", "", L("مهمة جديدة", "New task"));

/* ---- today ---- */
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), nowMin = () => mins(new Date(Date.now() - S.skew).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Damascus" }));
/* the day in one sentence */
const said = (d, now) => { const had = d.shot || d.ask.some((s) => s.date === d.date), l = [now.length ? (had ? L("بقي ", "Still to go: ") : "") + count(now.length, "تصوير واحد", "تصويران", "جلسات تصوير", "جلسة تصوير", "shoot", "shoots") : had ? L("انتهى تصوير اليوم", "Today's shoots are over") : L("لا يوجد تصوير اليوم", "No shoots today"), d.tasks.length && count(d.tasks.length, "مهمة واحدة عليك", "مهمتان عليك", "مهام عليك", "مهمة عليك", "task for you", "tasks for you"), d.review.length && count(d.review.length, "عمل واحد بانتظار موافقتك", "عملان بانتظار موافقتك", "أعمال بانتظار موافقتك", "عملاً بانتظار موافقتك", "piece of work to approve", "pieces of work to approve")].filter(Boolean); return `${l.join(L("، ", ", "))}.`; };
/* how long until it starts, or how long it has been running */
function until(s) {
  if (s.date !== today()) return ""; const n = nowMin(), a = mins(s.start) - n, b = mins(s.end) - n; if (a <= 0 && b > 0) return `<i class="rec"></i>${L("نصوّر الآن", "Shooting now")}`; if (a <= 0) return "";
  const h = Math.floor(a / 60), m = a % 60, H = h && count(h, "ساعة", "ساعتين", "ساعات", "ساعة", "hour", "hours"), M = m && count(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة", "minute", "minutes"); return `${L("بعد ", "In ")}${[H, M].filter(Boolean).join(L(" و", " and "))}`;
}
const next = (s) => `<a class="shot ${hue(s.client_id)}" href="#/shoot/${s.id}" data-tour="next-shoot">${CR}<span class="cd" id="cd" data-v="${s.id}">${until(s) || L("التصوير القادم", "Next shoot")}</span><span class="at ${s.date === today() ? "" : "w"}">${s.date === today() ? `<bdi>${s.start}</bdi>` : day(s.date)}</span><div class="who">${mark(s.client_id, s.client)}<div><b>${esc(s.client)}</b><span>${esc(s.title)}</span></div></div><ul>${s.date === today() ? "" : `<li>${icon("timer", "sm")}<bdi>${s.start}</bdi></li>`}${s.leave_at ? `<li>${icon("compass", "sm")}${L("الانطلاق", "Leave at")} <bdi>${s.leave_at}</bdi></li>` : ""}${s.place ? `<li>${icon("map-pin", "sm")}${esc(s.place)}</li>` : ""}${s.crew.length ? `<li class="crew">${faces(s.crew)}<span class="sr">${who(s.crew)}</span></li>` : ""}</ul></a>`;
/* the working day as a strip: shoots where they fall, and a line for now. The list says the same in words */
function strip(l) {
  if (!l.length) return ""; const n = nowMin(), lo = Math.min(480, ...l.map((s) => Math.floor(mins(s.start) / 60) * 60)), hi = Math.max(1200, ...l.map((s) => Math.ceil(mins(s.end) / 60) * 60)), x = (m) => ((m - lo) / (hi - lo)) * 100, ends = [], st = hi - lo > 840 ? 3 : 2;
  const b = l.map((s) => { let k = ends.findIndex((e) => e <= mins(s.start)); if (k < 0) k = ends.length; ends[k] = mins(s.end); return `<span class="${hue(s.client_id)}" data-a="shoot-go" data-v="${s.id}" style="inset-inline-start:${x(mins(s.start))}%;width:${x(mins(s.end)) - x(mins(s.start))}%;top:${k * 34}px"><b><bdi>${s.start}</bdi></b><u> <bdi>${esc(s.client)}</bdi></u></span>`; }).join("");
  const t = []; for (let h = Math.ceil(lo / 60); h * 60 < hi; h += st) t.push(`<i style="inset-inline-start:${x(h * 60)}%">${String(h).padStart(2, "0")}</i>`);
  return `<div class="strip" aria-hidden="true"><div class="tr" style="height:${ends.length * 34 - 4}px">${b}</div><div class="tk">${t.join("")}</div>${n >= lo && n <= hi ? `<em id="nowl" data-lo="${lo}" data-hi="${hi}" style="inset-inline-start:${x(n)}%"></em>` : ""}</div>`;
}
A["shoot-go"] = (v) => go(`#/shoot/${v}`);
setInterval(() => { const l = $("nowl"), c = $("cd"); if (l) { const a = Number(l.dataset.lo), b = Number(l.dataset.hi), n = nowMin(); l.hidden = n < a || n > b; l.style.insetInlineStart = `${((n - a) / (b - a)) * 100}%`; } const s = c && W.next; if (s && s.id === Number(c.dataset.v)) { const h = until(s); if (h && c.innerHTML !== h) c.innerHTML = h; } }, 20e3);
P.today = {
  topics: ["tasks", "shoots", "money", "plan", "clients", "team"], title: () => L("اليوم", "Today"), tools: newTask, load: () => get("/today"),
  view(d) {
    const all = d.shoots.filter((s) => s.date === d.date), one = W.next = d.shoots[0] || null, now = all.slice(1), soon = d.shoots.filter((s) => s.date > d.date && s !== one);
    const flags = (x) => [x.late && L(`مهام متأخرة: ${x.late}`, `${x.late} late ${x.late === 1 ? "task" : "tasks"}`), x.owed && L(`عليه ${m$(x.owed)} متأخرة`, `Owes ${m$(x.owed)}, overdue`), x.missing && L(`بوستات وريلز بلا موعد: ${x.missing}`, `${x.missing} posts/reels not planned`), x.extras && L(`إضافات بانتظار قرارك: ${x.extras}`, `${x.extras} extras to decide`)].filter(Boolean).join(" · ");
    return `<header class="hero"><h2>${fmt(d.date, { weekday: "long" })} <span>${fmt(d.date, { day: "numeric", month: "long" })}</span></h2><p>${said(d, all)}</p></header>${S.newHere() ? `<div class="ask1" id="newhere"><div><b>${L("أول مرة هنا؟", "First time here?")}</b><p>${L("جولة من دقيقة تشرح لك النظام.", "A one-minute tour shows you around.")}</p></div>${btn("tour", "start", L("ابدأ الجولة", "Start the tour"), "p")}${btn("tour-no", "", L("لا، شكراً", "No, thanks"))}</div>` : ""}` + d.ask.map((s) => `<div class="ask1" role="alert">${mark(s.client_id, s.client)}<div><b>${L(`هل تم تصوير ${esc(s.client)}؟`, `Did the ${esc(s.client)} shoot happen?`)}</b><p>${day(s.date)} <bdi>${s.start}</bdi> - <bdi>${s.end}</bdi></p></div>${btn("shoot-done", s.id, L("نعم", "Yes"), "p")}${btn("shoot-move", s.id, L("تأجّل", "Postponed"))}</div>`).join("") + (d.steps && !S.newHere() ? steps(d.steps) : "")
      + `${one ? `<div class="day1">${next(one)}${all.length ? `<div class="rest">${strip(all)}${now.length ? list(now.map((s) => srow(s))) : ""}</div>` : ""}</div>` : ""}<div class="cols"><div><section data-tour="my-tasks"><h2>${L("مهامي", "My tasks")}</h2>${list(d.tasks.map((t) => trow(t)), L("لا توجد مهام عليك.", "Nothing on your list."))}</section>
      ${d.review.length ? `<section><h2>${L("بانتظار موافقتك", "Needs your approval")}</h2>${list(d.review.map((t) => trow(t, 1)))}</section>` : ""}</div>
      <div>${d.attention && d.attention.length ? `<section><h2>${L("زبائن بحاجة انتباه", "Clients to look at")}</h2>${list(d.attention.map((x) => `<li><a class="r" href="#/client/${x.id}">${mark(x.id, x.name)}<div><b>${esc(x.name)}</b><small>${flags(x)}</small></div></a></li>`))}</section>` : ""}
      ${soon.length || !one ? `<section><h2>${L("تصوير هذا الأسبوع", "Shoots this week")}</h2>${list(soon.map((s) => srow(s, 1)), L("لا يوجد تصوير قادم.", "No shoots coming up."))}</section>` : ""}
      ${d.winner || d.shout ? `<section><h2>${L("الفريق", "Team")}</h2><ul class="list">${d.winner ? `<li><a class="r" href="#/team/${d.winner.month}">${face(d.winner.user_id)}<div><b>${esc(user(d.winner.user_id))}</b><small>${L("موظف الشهر", "Employee of the month")}، ${month(d.winner.month)}</small></div></a></li>` : ""}${d.shout ? `<li><a class="r" href="#/team"><span class="emj">${d.shout.icon}</span><div><b>${esc(user(d.shout.from_id))} ${L("شكر", "thanked")} ${esc(user(d.shout.to_id))}</b><small>${esc(d.shout.body)}</small></div></a></li>` : ""}</ul></section>` : ""}
      ${d.waiting.length ? `<section><h2>${L("عند الزبون", "With the client")}</h2>${list(d.waiting.map((t) => trow(t)))}</section>` : ""}
      ${d.drafts || d.plan || d.late_all ? `<section><h2>${L("بانتظارك", "Waiting for you")}</h2><ul class="list">${d.late_all ? `<li><button type="button" class="r" data-a="late"><div><b>${L("مهام متأخرة عند الفريق", "Late tasks in the team")}</b></div><span class="end late">${d.late_all}</span></button></li>` : ""}${d.drafts ? `<li><a class="r" href="#/money/invoices"><div><b>${L("فواتير للموافقة", "Invoices to approve")}</b></div><span class="end">${d.drafts}</span></a></li>` : ""}${d.plan ? `<li><a class="r" href="#/plan"><div><b>${L("بنود بخطة الشهر", "Items in the month plan")}</b></div><span class="end">${d.plan}</span></a></li>` : ""}</ul></section>` : ""}</div></div>`;
  }
};

/* ---- tasks ---- */
const DONE = () => STAGE()[4];
P.tasks = {
  topics: ["tasks"], title: () => L("المهام", "Tasks"), tools: newTask, load: () => get("/tasks"),
  view(d) {
    const f = (t) => (!W.person || t.assignee_id === Number(W.person)) && (!W.client || t.client_id === Number(W.client)) && (!W.late || t.due < today() || t.stage === 4), open = d.open.filter(f), done = d.done.filter(f), n = (s) => open.filter((t) => t.stage === s).length;
    const card = (t) => `<a class="card" href="#/task/${t.id}" ${boss() || t.stage < 2 ? `draggable="true" data-drag="${t.id}:${t.stage}"` : ""}><span class="ct">${tmark(t)}<span>${t.client ? esc(t.client) : KIND()[t.kind]}</span>${boss() ? `<span class="fcs by" title="${esc(user(t.assignee_id))}"><span>${esc(user(t.assignee_id))}</span>${face(t.assignee_id)}</span>` : ""}</span><b>${esc(t.title)}</b><small><span>${kico(t.kind)} ${KIND()[t.kind]}</span><span class="${t.due < today() ? "late" : ""}">${day(t.due)}</span></small></a>`;
    return `${boss() ? `<div class="filters" data-tour="task-filters"><select data-i="tf" data-k="person" id="tfp" aria-label="${L("الشخص", "Person")}"><option value="">${L("كل الفريق", "Everyone")}</option>${opts(people().map((u) => [u.id, u.name[S.lang]]), W.person)}</select><select data-i="tf" data-k="client" id="tfc" aria-label="${L("الزبون", "Client")}"><option value="">${L("كل الزبائن", "All clients")}</option>${opts(clients(), W.client)}</select><label class="chk"><input type="checkbox" data-i="tl" id="tfl" ${W.late ? "checked" : ""}> <span>${L("المتأخرة فقط", "Late only")}</span></label></div>` : ""}
    <div class="stg" data-tour="stages">${seg("tstage", [0, 1, 2, 3].map((s) => [s, `${STAGE()[s]} ${n(s) || ""}`]), W.stage, L("المرحلة", "Stage"))}</div>
    <div class="board" data-tour="board">${[0, 1, 2, 3].map((s) => `<section class="col ${W.stage === s ? "cur" : ""}" data-stage="${s}"><h2>${STAGE()[s]} <bdi>${n(s)}</bdi></h2>${open.filter((t) => t.stage === s).map(card).join("") || `<p class="mute">${L("فارغ", "Empty")}</p>`}</section>`).join("")}</div>
    <section style="margin-top:28px" data-stage="4"><details ${W.done ? "open" : ""}><summary data-a="tdone">${L(`المنتهية آخر شهر (${done.length})`, `Done in the last month (${done.length})`)}</summary><div class="narrow">${list(done.map((t) => `<li><a class="r" href="#/task/${t.id}">${tmark(t)}<div><b>${esc(t.title)}</b><small>${[t.client && esc(t.client), boss() && esc(user(t.assignee_id))].filter(Boolean).join(" · ")}</small></div><span class="end">${day(t.done_at)}</span></a></li>`), L("لا يوجد بعد.", "None yet."))}</div></details></section>`;
  }
};
A.tdone = (_, el) => { W.done = !W.done; el.parentElement.open = W.done; }; A.tstage = (v) => { W.stage = Number(v); refresh.page(); };
I.tl = (el) => { if (W.late !== el.checked) { W.late = el.checked; refresh.page(); } }; A.late = () => { W.late = true; W.person = W.client = ""; go("#/tasks"); };
I.tf = (el) => { W[el.dataset.k] = el.value; refresh.page(); };

const openT = { id: 0, t: null };
P.task = {
  over: "tasks", topics: ["tasks", "time"],
  async open([i], quiet) {
    // an answer that arrives after you closed or left it is dropped
    const h = location.hash, on = () => (quiet ? $("dlg").open && S.pop === "task" && openT.id === Number(i) : location.hash === h);
    const t = await get(`/tasks/${Number(i) || 0}`), tm = navigator.onLine ? await get(`/tasks/${t.id}/time`).catch(() => ({ hours: 0, rows: [] })) : { hours: 0, rows: [] }; if (!on()) return; openT.id = t.id; openT.t = t;
    const y = quiet ? $("dlg").scrollTop : 0, mine = t.assignee_id === S.boot.user.id, run = S.boot.timer && S.boot.timer.task_id === t.id, b = boss();
    const mv = (to, x, c = "") => btn("move", `${t.id}:${t.stage}:${to}`, x, c), acts = [];
    if (mine && t.stage < 2) acts.push(run ? btn("stop", "", `${icon("square", "sm")} ${L("إيقاف المؤقت", "Stop the timer")}`) : btn("start", t.id, `${icon("play", "sm")} ${t.stage ? L("تشغيل المؤقت", "Start the timer") : L("ابدأ العمل", "Start work")}`, t.stage ? "" : "p"));
    if (t.stage === 0 && !mine && b) acts.push(mv(1, L("إلى قيد العمل", "Move to in progress")));
    if (t.stage === 1) acts.push(mv(2, L("أنهيت، إرسال للمراجعة", "Finished, send for review"), "p"));
    if (b && t.stage === 2) acts.push(t.client_id ? mv(3, L("موافق، إلى الزبون", "Approve, send to client"), "p") : mv(4, L("موافق، منتهي", "Approve, done"), "p"), mv(1, L("إعادة للتعديل", "Return for changes")));
    if (b && t.stage === 2 && t.client_id) acts.push(mv(4, L("منتهي بدون الزبون", "Done without the client")));
    if (b && t.stage === 3) { const c = clientOf(t.client_id) || {}; acts.push(btn("client-send", t.id, L("إرسال الرابط للزبون", "Send the client the link"), "p"), mv(4, L("الزبون وافق", "The client approved")), mv(1, L("طلب تعديلاً", "They want a change"))); }
    if (b && t.stage === 4) acts.push(mv(1, L("إعادة فتحها", "Open it again")));
    const pic = (f) => /^image\//.test(f.mime) ? `<a href="/api/files/${f.id}" target="_blank" rel="noopener"><img src="/api/files/${f.id}" alt="${esc(f.name)}" loading="lazy"></a>` : `<a href="/api/files/${f.id}" target="_blank" rel="noopener"><span class="doc">${icon(f.mime === "application/pdf" ? "file-text" : "play")}<br>${esc(f.name)}</span></a>`;
    const canFile = b || t.stage < 2, typing = $("dlg").open && S.pop === "task" && openT.shown === t.id && $("dlg").querySelector('form[data-f=comment] textarea'), typed = typing ? typing.value : "", had = typing && document.activeElement === typing; openT.shown = t.id;
    dlg(`${tmark(t)}<span>${esc(t.title)}</span>`, `<ol class="stp">${STAGE().map((x, i) => `<li class="${i < t.stage || t.stage === 4 ? "ok" : i === t.stage ? "on" : ""}" ${i === t.stage ? 'aria-current="step"' : ""}><span>${x}</span></li>`).join("")}</ol><section>${t.client ? kv(L("الزبون", "Client"), b ? `<a class="lk2" href="#/client/${t.client_id}">${esc(t.client)}</a>` : esc(t.client)) : ""}${kv(L("المسؤول", "Assigned to"), `<span class="pn">${face(t.assignee_id)}${esc(user(t.assignee_id))}</span>`)}${kv(L("النوع", "Type"), `${kico(t.kind)} ${KIND()[t.kind]}` + (t.client_id && !t.in_package ? ` · ${L("خارج الباقة", "outside the package")}` : ""))}${kv(L("موعد التسليم", "Due"), `<span class="${t.stage < 4 && t.due < today() ? "late" : ""}">${day(t.due)}</span>`)}${t.revisions ? kv(L("مرات التعديل", "Times changed"), `<bdi>${t.revisions}</bdi>`) : ""}${tm.hours > 0.01 ? kv(L("وقت العمل", "Time worked"), hrs(tm.hours)) : ""}${t.ref_url ? kv(L("الريفرنس", "Reference"), link(t.ref_url)) : ""}${t.work_url ? kv(L("العمل", "The work"), link(t.work_url)) : ""}</section>
    ${acts.length ? `<div class="acts">${acts.join("")}</div>` : ""}
    ${b && t.stage < 4 && t.due < today() ? `<div class="ask1" style="margin:18px 0 0"><div><b>${L("هذه المهمة متأخرة", "This task is late")}</b></div>${btn("late-move", `${t.id}:1`, L("إلى الغد", "To tomorrow"))}${btn("late-move", `${t.id}:7`, L("بعد أسبوع", "In a week"))}${btn("task-del", t.id, L("لم تعد مطلوبة", "Not needed"))}</div>` : ""}
    ${t.notes ? `<section><h2>${L("ملاحظات", "Notes")}</h2><p class="txt">${esc(t.notes)}</p></section>` : ""}
    ${t.caption ? `<section><div class="h2r"><h2>${L("نص المنشور", "Caption")}</h2>${ib("copycap", "", "copy", L("نسخ", "Copy"))}</div><p class="txt">${esc(t.caption)}</p></section>` : ""}
    <section><h2>${L("ملفات العمل", "Files")}</h2><div class="fl">${t.attached.map((f) => `<div style="position:relative">${pic(f)}${canFile ? `<button type="button" class="lk2" style="border:0;background:none;aspect-ratio:auto;min-height:28px;font-size:13px" data-a="file-del" data-v="${f.id}">${L("حذف", "Remove")}</button>` : ""}</div>`).join("")}</div>${canFile ? `<label class="btn" style="cursor:pointer">${icon("paperclip")} <span id="upt">${L("رفع ملفات", "Upload files")}</span><input type="file" multiple data-i="up" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,application/pdf" style="position:absolute;opacity:0;width:1px;min-height:0;height:1px;padding:0"></label>` : ""}</section>
    ${t.folders.some((f) => f.refs.length) ? `<section><details><summary>${L("ريفرنسات الزبون", "The client's references")}</summary>${t.folders.filter((f) => f.refs.length).map((f) => `<p class="lab" style="margin-top:8px">${esc(f.name)}</p>${f.refs.map((r) => `<p>${link(r.url, esc(r.title) || null)}${r.note ? ` <span class="mute">${esc(r.note)}</span>` : ""}</p>`).join("")}`).join("")}</details></section>` : ""}
    <section><h2>${L("التعليقات", "Comments")}</h2>${t.thread.map((c) => `<div class="cm">${c.user_id ? face(c.user_id) : ""}<b>${esc(c.user_id ? user(c.user_id) : c.who)}</b> <small>${stamp(c.at)}</small><p>${esc(c.body)}</p></div>`).join("")}${form("comment", fld("body", L("أضف تعليقاً", "Add a comment"), { rows: 2, req: true, ex: 'maxlength="2000"' }), L("إرسال", "Send"))}</section>
    ${b && tm.rows.length ? `<section><details><summary>${L("سجل الوقت", "Time log")}</summary>${timeRows(tm.rows)}</details></section>` : ""}`, { tools: b || t.stage < 4 ? ib("task-edit", t.id, "pencil", L("تعديل", "Edit")) : "" });
    $("dlg").scrollTop = y; S.pop = "task";
    if (typed) { const x = $("dlg").querySelector("form[data-f=comment] textarea"); x.value = typed; S.dirty = true; if (had) x.focus({ preventScroll: true }); }
  }
};
export const timeRows = (rows, task) => list(rows.map((e) => `<li class="r"><div><b>${task ? esc(e.title) : esc(user(e.user_id))}</b><small>${day(e.day)} <bdi>${new Date(e.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Damascus" })}</bdi>${e.void ? ` · ${L("محذوف", "Removed")}: ${esc(e.note)}` : ""}${e.flags.length ? ` · <span class="late">${e.flags.map((f) => ({ long: L("أكثر من 6 ساعات متواصلة", "Over 6 hours without a break"), night: L("بين منتصف الليل و6 صباحاً", "Between midnight and 6 AM"), auto: L("توقف وحده، لم يجب", "Stopped by itself, no answer") })[f]).join(L("، ", ", "))}</span>` : ""}</small></div><span class="end">${e.end ? hrs((e.end - e.start) / 3600e3) : L("يعمل الآن", "Running")}</span>${boss() && !e.void && e.end ? ib("time-void", e.id, "trash-2", L("حذف هذا الوقت", "Remove this time")) : ""}</li>`), L("لا يوجد وقت مسجل.", "No time recorded."));
A["time-void"] = async (v) => { const r = await ask(L("عدم احتساب هذا الوقت؟", "Not count this time?"), L("حذف", "Remove"), { reason: L("السبب", "Reason"), danger: true }); if (r) { await post(`/time/${v}/void`, { reason: r }); toast(L("لم يعد محسوباً", "It no longer counts")); redo(); } };
const redo = () => { if ($("dlg").open && S.pop === "task") P.task.open([openT.id], true); else refresh.page(); };
A.copycap = () => navigator.clipboard.writeText(openT.t.caption).then(() => toast(L("تم النسخ", "Copied")));
A["file-del"] = async (v) => { if (await ask(L("حذف الملف؟", "Remove this file?"), L("حذف", "Remove"), { danger: true })) { await del(`/files/${v}`); redo(); } };
I.up = async (el) => {
  const fs = [...el.files], t = $("upt"), i = openT.id; if (!fs.length) return; el.disabled = true; const was = S.dirty; S.dirty = true;
  try { for (const [k, f] of fs.entries()) await upload(`/tasks/${i}/files`, f, (p) => { t.textContent = `${fs.length > 1 ? `${k + 1}/${fs.length} ` : ""}${Math.round(p * 100)}%`; }); toast(L("تم الرفع", "Uploaded")); } catch (e) { toast(e.message); }
  if ($("dlg").open && S.pop === "task" && openT.id === i) { S.dirty = was; P.task.open([i], true); }
};
F.comment = async (b, f) => { await post(`/tasks/${openT.id}/comments`, b); const x = f.elements.body; x.value = rest(x.value, b.body); S.dirty = !!x.value; P.task.open([openT.id], true); };
A.move = async (v) => {
  const [i, from, to] = v.split(":").map(Number); if (from === to) return; let note = ""; if ($("dlg").open && S.dirty && !(await A.leave())) return;
  if (to === 1 && from >= 2) { note = await ask(L("إعادة للتعديل", "Return for changes"), L("إرسال", "Send"), { reason: L("ما المطلوب تعديله؟", "What should change?") }); if (!note) return; }
  try { await post(`/tasks/${i}/stage`, { to, from, note }); }
  catch (e) {
    if (e.code !== "proof") throw e; const other = /اكتب|write/.test(e.message);
    if (other) { note = await ask(e.message, L("إرسال", "Send"), { reason: L("ما الذي أنجزته؟", "What did you finish?") }); if (!note) return; await post(`/tasks/${i}/stage`, { to, from, note }); }
    else { toast(e.message); if (!$("dlg").open) go(`#/task/${i}`); return; }
  }
  if (S.boot.timer && S.boot.timer.task_id === i) refresh.boot(); toast(`${L("المرحلة", "Stage")}: ${STAGE()[to]}`); if ($("dlg").open) { shut(); } refresh.page();
};
A["client-send"] = async (v) => { const t = openT.t, c = await get(`/clients/${t.client_id}`), u = `${site()}/c/${c.portal}`; open(wa(c.phone, c.lang === "en" ? `Hello, "${t.title}" is ready. Please have a look and approve it, or tell us what to change:\n${u}` : `مرحبا، "${t.title}" جاهز. شوفوه ووافقوا عليه أو اكتبوا التعديل المطلوب:\n${u}`), "_blank", "noopener"); };

const taskForm = (t = {}) => { const b = boss(), full = b || !t.id, lock = !b && t.stage > 1 ? "readonly" : ""; return form("task", `<input type="hidden" name="id" value="${t.id || ""}">
  ${full ? `${fld("title", L("المهمة", "Task"), { v: t.title, req: true, ex: 'maxlength="160"' })}${pair(fld("kind", L("النوع", "Type"), { options: Object.entries(KIND()), v: t.kind || "post" }), fld("due", L("التسليم", "Due"), { type: "date", v: t.due || today(), req: true }))}${fld("client_id", L("الزبون", "Client"), { options: clients(t.client_id), v: t.client_id, blank: L("بدون زبون", "No client") })}${b ? fld("assignee_id", L("المسؤول", "Assigned to"), { options: team(t.assignee_id), v: t.assignee_id || S.boot.user.id }) : ""}<p id="quota" class="mute" style="margin:-6px 0 12px"></p>` : ["title", "kind", "due", "client_id"].map((k) => `<input type="hidden" name="${k}" value="${esc(t[k] ?? "")}">`).join("")}
  ${fld("ref_url", L("رابط الريفرنس", "Reference link"), { v: t.ref_url, ex: 'inputmode="url" dir="ltr"' })}${t.id ? fld("work_url", L("رابط العمل المنتهي", "Link to the finished work"), { v: t.work_url, ex: `inputmode="url" dir="ltr" ${lock}` }) : ""}
  ${fld("notes", L("ملاحظات", "Notes"), { v: t.notes, rows: 3 })}${t.id ? fld("caption", L("نص المنشور", "Caption"), { v: t.caption, rows: 4, ex: lock }) : ""}${b && t.id ? check("in_package", L("ضمن باقة الزبون", "Part of the client's package"), t.in_package) : ""}`, L("حفظ", "Save"), b && t.id ? btn("task-del", t.id, L("حذف المهمة", "Delete task"), "danger") : ""); };
A["task-new"] = (v, el, e, pre) => { const t = pre || (v ? { client_id: v } : {}); dlg(L("مهمة جديدة", "New task"), (S.boot.ai && !pre ? `<div class="acts" style="margin:0 0 16px">${btn("voice", "", `${icon("mic")} ${L("احكِ المهمة بصوتك", "Say the task")}`)}</div>` : "") + taskForm(t)); quota(); if (pre) S.dirty = true; };
A["task-edit"] = async () => { if (S.dirty && !(await A.leave())) return; dlg(L("تعديل المهمة", "Edit task"), taskForm(openT.t)); };
A["late-move"] = async (v) => { const [i, n] = v.split(":").map(Number); await put(`/tasks/${i}`, { due: addDays(today(), n) }); P.task.open([i], true); refresh.page(); };
A["task-del"] = async (v) => { if (await ask(L("حذف هذه المهمة؟", "Delete this task?"), L("حذف", "Delete"), { danger: true })) { await del(`/tasks/${v}`); shut(); refresh.page(); } };
F.task = async (b) => { const i = b.id; delete b.id; if (i) for (const k in b) if (k in openT.t && String(openT.t[k] ?? "") === String(b[k])) delete b[k];   // send only what changed
  const r = i ? await put(`/tasks/${i}`, b) : await post("/tasks", b), m = W.msg; shut(); toast(L("تم الحفظ", "Saved")); if (m && !i) await post(`/messages/${m}/task`, { task_id: r.id }).catch(() => {}); W.msg = 0; refresh.page(); };
export const fromMessage = (m) => { W.msg = m.id; A["task-new"]("", null, null, { title: m.body.split("\n")[0].slice(0, 160), notes: m.body.length > 160 || m.body.includes("\n") ? m.body : "", kind: "other" }); closed.fn = () => { W.msg = 0; }; };
/* tells you when the package is already full */
async function quota() {
  const q = $("quota"), f = q && q.closest("form"); if (!q || !boss()) return; const c = f.elements.client_id.value, k = { post: "posts", reel: "reels", story: "stories" }[f.elements.kind.value], due = f.elements.due.value; q.textContent = ""; if (!c || !k || !due || f.elements.id.value) return;
  const r = await get(`/quota?client=${c}&month=${due.slice(0, 7)}`).catch(() => null); if (!r || !$("quota") || !r.quota[k]) return;
  q.innerHTML = `${KIND()[f.elements.kind.value]}: <bdi dir="ltr">${r.used[k]}/${r.quota[k]}</bdi> ${L("من الباقة هذا الشهر.", "of the package this month.")} ${r.used[k] >= r.quota[k] ? `<span class="late">${L("هذه إضافية وستُسعّر عند الانتهاء.", "This one is extra and gets a price when done.")}</span>` : ""}`;
}
document.addEventListener("change", (e) => { if (e.target.form && $("quota") && ["client_id", "kind", "due"].includes(e.target.name)) quota(); });

/* ---- say a task: recorded here, turned to plain sound, filled in by the server ---- */
let rec = null;
export async function record() {
  if (!navigator.mediaDevices || !window.MediaRecorder) throw new Oops(L("هذا الجهاز لا يدعم التسجيل", "This device can't record"));
  let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { throw new Oops(L("اسمح باستخدام الميكروفون من إعدادات المتصفح", "Allow the microphone in your browser settings")); }
  const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((x) => MediaRecorder.isTypeSupported(x)), r = new MediaRecorder(st, type ? { mimeType: type } : {}), parts = []; r.ondataavailable = (e) => parts.push(e.data);
  const out = new Promise((ok) => { r.onstop = () => { st.getTracks().forEach((t) => t.stop()); ok(new Blob(parts, { type: (r.mimeType || type || "audio/webm").split(";")[0] })); }; });
  r.start(); const cap = setTimeout(() => r.state === "recording" && r.stop(), 120e3); return { stop() { clearTimeout(cap); if (r.state === "recording") r.stop(); return out; }, out };
}
async function wav(blob) {
  const c = new AudioContext(), a = await c.decodeAudioData(await blob.arrayBuffer()); c.close(); const o = new OfflineAudioContext(1, Math.ceil(a.duration * 16000), 16000), s = o.createBufferSource(); s.buffer = a; s.connect(o.destination); s.start();
  const d = (await o.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + d.length * 2)), t = (p, x) => [...x].forEach((ch, i) => v.setUint8(p + i, ch.charCodeAt(0)));
  t(0, "RIFF"); v.setUint32(4, 36 + d.length * 2, true); t(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, "data"); v.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true); return new Blob([v], { type: "audio/wav" });
}
A.voice = async () => {
  rec = await record(); const r = rec; dlg(L("احكِ المهمة", "Say the task"), `<p>${L("مثال: ريل لكافيه لمّة، التسليم الخميس، على سارة.", "For example: a reel for Lamma Cafe, due Thursday, for Sara.")}</p><p class="mute" style="margin-top:8px">${L("التسجيل شغّال...", "Recording...")}</p><div class="acts">${btn("voice-ok", "", L("انتهيت", "Done"), "p")}</div>`);
  closed.fn = () => { r.stop(); if (rec === r) rec = null; };
};
A["voice-ok"] = async (_, el) => { const r = rec; if (!r) return; el.textContent = L("نكتب المهمة...", "Writing the task..."); const b = await r.stop(); rec = null; const t = await upload("/voice", await wav(b), null, "voice.wav", "audio/wav"); closed.fn = null; A["task-new"]("", null, null, t); };

/* ---- shoots ---- */
const openS = { s: null };
P.shoot = {
  over: "calendar", topics: ["shoots"],
  async open([i], quiet) {
    const h = location.hash, s = await get(`/shoots/${Number(i) || 0}`); if (quiet ? !$("dlg").open || S.pop !== "shoot" : location.hash !== h) return; const plan = s.status === "planned"; openS.s = s;
    dlg(`${mark(s.client_id, s.client)}<span>${esc(s.client)}${L("، ", ", ")}${esc(s.title)}</span>`, `<section>${kv(L("اليوم", "Day"), `${day(s.date)}${/\d/.test(day(s.date)) ? "" : L("، ", ", ") + fmt(s.date, { day: "numeric", month: "long" })}`)}${kv(L("الوقت", "Time"), `<bdi dir="ltr">${s.start} - ${s.end}</bdi>`)}${s.leave_at ? kv(L("الانطلاق", "Leave at"), `<bdi>${s.leave_at}</bdi>`) : ""}${s.place ? kv(L("المكان", "Place"), esc(s.place)) : ""}${s.map ? kv(L("الموقع", "Map"), link(s.map, L("فتح الخريطة", "Open map"))) : ""}${kv(L("الفريق", "Crew"), `<span class="pn">${faces(s.crew)}${who(s.crew)}</span>`)}${s.reels ? kv(L("الريلز", "Reels"), `<bdi>${s.reels}</bdi>`) : ""}${s.editor_id ? kv(L("المونتاج", "Editing"), `<span class="pn">${face(s.editor_id)}${esc(user(s.editor_id))}</span>`) : ""}${plan ? "" : kv(L("الحالة", "Status"), s.status === "done" ? L("تم التصوير", "Done") : L("ملغى", "Cancelled"))}</section>
    ${plan ? `<div class="acts">${s.date <= today() ? btn("shoot-done", s.id, L("تم التصوير", "Shoot done"), "p") : ""}${btn("shoot-move", s.id, L("تغيير الموعد", "Change the time"))}${boss() ? btn("shoot-cancel", s.id, L("إلغاء التصوير", "Cancel shoot"), "danger") : ""}</div>` : ""}
    ${s.shots ? `<section><h2>${L("اللقطات المطلوبة", "Shot list")}</h2><p class="txt">${esc(s.shots)}</p></section>` : ""}
    ${s.folders.some((f) => f.refs.length) ? `<section><h2>${L("الريفرنسات", "References")}</h2>${s.folders.filter((f) => f.refs.length).map((f) => `<p class="lab" style="margin-top:8px">${esc(f.name)}</p>${f.refs.map((r) => `<p>${link(r.url, esc(r.title) || null)}${r.note ? ` <span class="mute">${esc(r.note)}</span>` : ""}</p>`).join("")}`).join("")}</section>` : ""}`, { tools: plan && boss() ? ib("shoot-edit", "", "pencil", L("تعديل", "Edit")) : "" }); S.pop = "shoot";
  }
};
const times = (s) => pair(fld("date", L("اليوم", "Day"), { type: "date", v: s.date || today(), req: true }), fld("start", L("من", "From"), { type: "time", v: s.start || "11:00", req: true }), fld("end", L("إلى", "To"), { type: "time", v: s.end || "13:00", req: true }));
const shootForm = (s = {}) => form("shoot", `<input type="hidden" name="id" value="${s.id || ""}">${fld("client_id", L("الزبون", "Client"), { options: clients(s.client_id), v: s.client_id, req: true, blank: L("اختر", "Choose") })}${fld("title", L("ماذا نصوّر", "What we shoot"), { v: s.title, req: true })}${times(s)}${pair(fld("leave_at", L("وقت الانطلاق", "Leave at"), { type: "time", v: s.leave_at }), fld("reels", L("عدد الريلز", "Reels"), { type: "num", v: s.reels || 0 }))}${fld("place", L("المكان", "Place"), { v: s.place })}${fld("map", L("رابط الموقع", "Map link"), { v: s.map, ex: 'inputmode="url" dir="ltr"' })}
  <fieldset><legend>${L("الفريق", "Crew")}</legend><div class="chks">${people().map((u) => check("crew[]", esc(u.name[S.lang]), (s.crew || []).includes(u.id) || (!s.id && u.id === S.boot.user.id && u.jobs.includes("photographer")), u.id)).join("")}</div></fieldset>
  ${fld("editor_id", L("المونتاج عند", "Editing goes to"), { options: people().map((u) => [u.id, u.name[S.lang]]), v: s.editor_id, blank: L("اختيار تلقائي", "Choose automatically") })}${fld("shots", L("اللقطات المطلوبة", "Shot list"), { v: s.shots, rows: 4 })}`, L("حفظ", "Save"));
A["shoot-new"] = (v) => dlg(L("موعد تصوير", "New shoot"), shootForm(v ? { client_id: v } : {})); A["shoot-edit"] = () => dlg(L("تعديل التصوير", "Edit shoot"), shootForm(openS.s));
/* someone is booked at that time: show who, and let the person decide */
const forced = async (send, b) => { try { return await send(b); } catch (e) { if (e.code !== "clash" || !(await ask(esc(e.message), L("احجز على كل حال", "Book anyway")))) { if (e.code === "clash") return null; throw e; } return send({ ...b, force: 1 }); } };
F.shoot = async (b) => { const i = b.id; delete b.id; const r = await forced((x) => (i ? put(`/shoots/${i}`, x) : post("/shoots", x)), b); if (!r) return; shut(); toast(L("تم الحفظ", "Saved")); refresh.page(); };
A["shoot-done"] = async (v) => { const r = await post(`/shoots/${v}/done`); if ($("dlg").open) shut(); toast(r.created ? L(`تم. مهام المونتاج عند ${user(r.editor)}: ${r.created}`, `Done. Editing tasks for ${user(r.editor)}: ${r.created}`) : r.linked ? L(`تم. الريلز المخططة أصبحت قيد العمل: ${r.linked}`, `Done. Planned reels now in progress: ${r.linked}`) : L("تم تسجيل التصوير", "Shoot recorded")); refresh.page(); };
A["shoot-move"] = async (v) => { const s = await get(`/shoots/${v}`); dlg(L("موعد جديد", "New time"), form("shoot-move", `<input type="hidden" name="id" value="${s.id}"><p style="margin-bottom:14px">${esc(s.client)}${L("، ", ", ")}${esc(s.title)}</p>${times({ ...s, date: s.date < today() ? addDays(today(), 1) : s.date })}`, L("حفظ", "Save"))); };
F["shoot-move"] = async (b) => { const i = b.id; delete b.id; if (!(await forced((x) => post(`/shoots/${i}/move`, x), b))) return; shut(); toast(L("تغيّر الموعد وعلم الفريق", "Moved, and the crew was told")); refresh.page(); };
A["shoot-cancel"] = async (v) => { if (await ask(L("إلغاء هذا التصوير؟ سيصل إشعار للفريق.", "Cancel this shoot? The crew gets a notification."), L("إلغاء التصوير", "Cancel shoot"), { danger: true })) { await post(`/shoots/${v}/cancel`); shut(); refresh.page(); } };

/* ---- calendar: weeks start on Saturday ---- */
const sat = (d) => addDays(d, -((wd(d) + 1) % 7));
P.calendar = {
  topics: ["tasks", "shoots"], title: () => L("التقويم", "Calendar"), tools: () => (boss() ? plus("shoot-new", "", L("موعد تصوير", "New shoot")) : ""),
  load(v) { W.at = /^20\d\d-\d\d-\d\d$/.test(v || "") ? v : today(); const m = W.view === "month", from = sat(m ? W.at.slice(0, 7) + "-01" : W.at); W.from = from; W.to = addDays(from, m ? 41 : 6); return get(`/calendar?from=${from}&to=${W.to}`); },
  view(d) {
    const m = W.view === "month", mo = W.at.slice(0, 7), days = Array.from({ length: m ? 42 : 7 }, (_, i) => addDays(W.from, i)).filter((x, i) => !m || i < 35 || addDays(W.from, 35).slice(0, 7) === mo), step = (n) => (m ? addMonths(mo, n) + "-01" : addDays(W.at, n * 7));
    const label = m ? month(mo) : `${fmt(W.from, { day: "numeric", month: "short" })} - ${fmt(W.to, { day: "numeric", month: "short" })}`;
    return `<div class="mnav" data-tour="calendar-nav"><a class="ic" href="#/calendar/${step(-1)}" aria-label="${L("السابق", "Previous")}">${icon("chevron-left", "flip")}</a><b>${label}</b><a class="ic" href="#/calendar/${step(1)}" aria-label="${L("التالي", "Next")}">${icon("chevron-right", "flip")}</a>${seg("cview", [["week", L("أسبوع", "Week")], ["month", L("شهر", "Month")]], W.view)}${boss() ? `<a class="btn" data-tour="month-plan" href="#/plan/${mo}">${L("خطة الشهر", "Month plan")}</a>` : ""}</div>
    <div class="${m ? "mon" : ""}"><div class="week">${days.map((x) => { const sh = d.shoots.filter((s) => s.date === x), t = d.tasks.filter((k) => k.due === x); return `<div class="day ${x === today() ? "now" : ""} ${m && x.slice(0, 7) !== mo ? "out" : ""} ${sh.length + t.length ? "" : "none"}"><h2>${m ? "" : fmt(x, { weekday: "long" })}<bdi>${Number(x.slice(8))}</bdi></h2>${sh.map((s) => `<a class="ev s ${hue(s.client_id)} ${s.status === "done" ? "ok" : ""}" href="#/shoot/${s.id}"><b><bdi>${s.start}</bdi> ${esc(s.client)}</b> ${m ? "" : esc(s.title)}</a>`).join("")}${t.map((k) => `<a class="ev ${k.stage === 4 ? "ok" : ""}" href="#/task/${k.id}"><i class="dt ${k.client_id ? hue(k.client_id) : ""}"></i>${esc(k.title)}${k.client ? ` <span class="mute">${esc(k.client)}</span>` : ""}</a>`).join("")}</div>`; }).join("")}</div>${m && !d.shoots.length && !d.tasks.length ? `<p class="mute" style="margin-top:12px">${L("لا يوجد شيء هذا الشهر.", "Nothing this month.")}</p>` : ""}</div>`;
  }
};
A.cview = (v) => { W.view = v; refresh.page(); };

/* ---- the month plan ---- */
P.plan = {
  boss: true, up: "#/calendar", topics: ["plan"], title: () => L("خطة الشهر", "Month plan"), load: (m) => { W.pm = /^20\d\d-\d\d$/.test(m || "") ? m : today().slice(0, 7); return get(`/plan/${W.pm}`); }, tools: () => plus("plan-new", "", L("إضافة بند", "Add item")),
  view(d) {
    const open = d.items.filter((x) => !x.task_id), by = new Map(); for (const x of d.items) { if (!by.has(x.client_id)) by.set(x.client_id, []); by.get(x.client_id).push(x); }
    return monthNav("plan", W.pm) + `<div class="wide1"><p class="mute">${L("النظام يوزّع بوستات وريلز كل زبون على أيام الشهر حسب باقته. عدّل ما تريد، ثم وافق لتصبح مهاماً عند الفريق.", "The system spreads each client's posts and reels over the month, based on the package. Change anything, then approve to turn them into tasks.")}</p>
    <div class="acts l" style="margin-bottom:26px">${open.length ? btn("plan-ok", "", L(`موافقة على الكل (${open.length})`, `Approve all (${open.length})`), "p") : ""}${W.pm >= today().slice(0, 7) ? btn("plan-make", "", d.items.length ? L("إضافة الناقص", "Add what's missing") : L("إنشاء مسودة الخطة", "Make a draft plan"), open.length ? "" : "p") : ""}${open.length ? btn("plan-clear", "", L("مسح المسودة", "Clear the draft")) : ""}</div>
    ${[...by].map(([c, l]) => { const o = l.filter((x) => !x.task_id); return `<section><div class="h2r"><h2 class="pn">${mark(c, l[0].client)}${esc(l[0].client)}</h2>${o.length ? btn("plan-ok", o.map((x) => x.id).join(","), L("موافقة", "Approve")) : `<span class="mute">${L("تمت الموافقة", "Approved")}</span>`}</div>${list(l.map((x) => `<li><button type="button" class="r" data-a="${x.task_id ? "plan-task" : "plan-edit"}" data-v="${x.task_id || x.id}"><span class="tm" style="width:86px">${fmt(x.date, { weekday: "short", day: "numeric" })}</span><div><b>${esc(x.title)}</b><small>${[KIND()[x.kind], x.assignee_id && esc(user(x.assignee_id)), esc(x.idea.split("\n")[0].slice(0, 90))].filter(Boolean).join(" · ")}</small></div>${x.task_id ? icon("check") : ""}</button></li>`))}</section>`; }).join("") || `<p class="mute">${L("لا يوجد بنود لهذا الشهر.", "Nothing planned for this month.")}</p>`}</div>`;
  }
};
A["plan-task"] = (v) => go(`#/task/${v}`); A["plan-make"] = async () => { const r = await post(`/plan/${W.pm}/make`); toast(r.made ? L(`أُضيف ${r.made} بنداً`, `${r.made} items added`) : L("الخطة كاملة، لا يوجد ناقص", "The plan is complete, nothing missing")); refresh.page(); };
A["plan-ok"] = async (v) => { const r = await post(`/plan/${W.pm}/approve`, v ? { ids: v.split(",") } : {}); toast(L(`أصبحت ${r.made} مهام عند الفريق`, `${r.made} tasks sent to the team`)); refresh.page(); };
A["plan-clear"] = async () => { if (await ask(L("مسح البنود التي لم توافق عليها؟", "Clear the items you haven't approved?"), L("مسح", "Clear"), { danger: true })) { await post(`/plan/${W.pm}/clear`); refresh.page(); } };
const planForm = (x = {}) => form("plan", `<input type="hidden" name="id" value="${x.id || ""}">${fld("client_id", L("الزبون", "Client"), { options: clients(), v: x.client_id, req: true, blank: L("اختر", "Choose") })}${fld("title", L("العنوان", "Title"), { v: x.title, req: true })}${pair(fld("kind", L("النوع", "Type"), { options: [["post", KIND().post], ["reel", KIND().reel]], v: x.kind || "post" }), fld("date", L("اليوم", "Day"), { type: "date", v: x.date || (W.pm === today().slice(0, 7) ? today() : W.pm + "-01"), req: true }))}${fld("assignee_id", L("المسؤول", "Assigned to"), { options: people().map((u) => [u.id, u.name[S.lang]]), v: x.assignee_id, blank: L("بدون", "Nobody yet") })}${fld("idea", L("الفكرة", "Idea"), { v: x.idea, rows: 5 })}<div id="ideas"></div>`, L("حفظ", "Save"), x.id ? (S.boot.ai ? btn("plan-ideas", x.id, L("اقترح أفكاراً", "Suggest ideas")) : "") + btn("plan-del", x.id, L("حذف", "Delete"), "danger") : "");
A["plan-new"] = () => dlg(L("بند جديد", "New item"), planForm()); A["plan-edit"] = async (v) => { const d = await get(`/plan/${W.pm}`), x = d.items.find((i) => i.id === Number(v)); if (x) dlg(L("تعديل البند", "Edit item"), planForm(x)); };
F.plan = async (b) => { const i = b.id; delete b.id; await (i ? put(`/plan/items/${i}`, b) : post(`/plan/${W.pm}/items`, b)); shut(); refresh.page(); }; A["plan-del"] = async (v) => { await del(`/plan/items/${v}`); shut(); refresh.page(); };
A["plan-ideas"] = async (v) => { const r = await post(`/plan/items/${v}/ideas`); W.ideas = r.ideas; if ($("ideas")) $("ideas").innerHTML = r.ideas.map((x, i) => `<div class="txt"><b>${esc(x.title)}</b>\n${esc(x.idea)}\n${btn("idea-use", i, L("استعمل هذه", "Use this"))}</div>`).join(""); };
A["idea-use"] = (v, el) => { const f = el.closest("form"), x = W.ideas[v]; f.elements.title.value = x.title; f.elements.idea.value = x.idea; S.dirty = true; $("ideas").innerHTML = ""; };
