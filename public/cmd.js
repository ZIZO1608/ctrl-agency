/* Ctrl K: one box that finds a client, a task or a page, and starts the common actions. */
import { S, $, L, esc, can, get, icon, A, go, day, today, mark, face, tmark, people, STAGE, plain } from "/lib.js";
import { has, now } from "/out.js";
const C = { rows: [], at: 0, all: [] };
const both = (f) => { const l = S.lang; S.lang = "ar"; const a = f(); S.lang = "en"; const b = f(); S.lang = l; return [a, b]; };
const act = (ic, f, run, key) => { const [ar, en] = both(f); return { g: 0, pic: `<i class="mk n">${icon(ic, "sm")}</i>`, t: S.lang === "ar" ? ar : en, k: `${ar} ${en}`, run, key }; };
export function base(pages) {
  const go1 = (h, a, ...x) => async () => { await go(h); if (location.hash === h) await A[a](...x); };
  return [
    act("plus", () => L("مهمة جديدة", "New task"), () => A["task-new"](""), "N"),
    ...(can("shoots") ? [act("clapperboard", () => L("موعد تصوير جديد", "New shoot"), () => A["shoot-new"](""), "S")] : []),
    ...(can("shoots") ? [act("file-text", () => L("ورقة تصوير اليوم", "Today's call sheet"), () => go(`#/sheet/${today()}`))] : []),
    ...(can("money") ? [act("wallet", () => L("تسجيل دفعة", "Record payment"), go1("#/money/payments", "pay-new", ""), "P")] : []),
    ...(can("money") ? [act("receipt", () => L("فاتورة جديدة", "New invoice"), go1("#/money/invoices", "inv-new", ""), "I")] : []),
    ...(can("clients") ? [act("users", () => L("زبون جديد", "New client"), () => A["client-new"](), "C")] : []),
    ...(can("prices") ? [act("file-text", () => L("العقود", "Contracts"), () => go("#/money/contracts"))] : []),
    ...(can("clients") ? [act("link", () => L("نسخ رابط نموذج الزبون الجديد", "Copy the new client form link"), () => A.copy(`${S.boot.url || location.origin}/start`))] : []),
    ...(can("money") ? [act("camera", () => L("دفعات المصورين", "Photographer payments"), () => go("#/sessions/pay"))] : []),
    ...(can("tasks", "clients", "money") ? [act("sun", () => L("جولة الصباح", "Morning round"), () => go("#/round"))] : []),
    ...(can("money") ? [act("wallet", () => L("اكتب مصروفاً أو دفعة بجملة", "Write an expense or a payment in one sentence"), async () => { await go("#/money/expenses"); const i = $("say"); if (i) i.focus(); }, "E")] : []),
    ...(can("tasks", "shoots") ? [act("list-checks", () => L("العمل المتأخر", "Late work"), () => go("#/late"))] : []),
    act("notebook-pen", () => L("ملاحظة جديدة", "New note"), () => A["note-new"](), "M"),
    act("hand-heart", () => L("شكر زميل", "Give a shoutout"), go1("#/team", "shout")),
    act("play", () => L("ابدأ عملاً وشغّل المؤقت", "Start work with the timer"), () => A["time-new"](), S.boot.timer ? "" : "T"), act("timer", () => L("إضافة وقت نسيته", "Add time you forgot"), go1("#/time", "time-add")),
    ...(S.boot.timer ? [S.boot.timer.paused ? act("play", () => L("متابعة العمل", "Continue working"), () => A.tgo(), "T") : act("pause", () => L("استراحة", "Pause the timer"), () => A.tpause(), "T"), act("square", () => L("إيقاف المؤقت", "Stop the timer"), () => A.stop())] : []),
    act("download", () => L("تنزيل التطبيق", "Install the app"), () => go("#/install")),
    act("keyboard", () => L("اختصارات الكيبورد", "Keyboard shortcuts"), () => A.keys(), "?"),
    ...(has(...now.page()) ? [act("file-down", () => L("تصدير هذه الصفحة", "Export this page"), () => A.out(), "X")] : []),
    act("compass", () => L("جولة تعريفية", "Take the tour"), () => A.tour()),
    ...both(pages)[0].map(([k, ar, ic], i) => { const en = both(pages)[1][i][1]; return { g: 1, pic: `<i class="mk n">${icon(ic, "sm")}</i>`, t: L(ar, en), k: `${ar} ${en}`, run: () => go(`#/${k}`) }; }),
    ...(can("clients") ? S.boot.clients.map((c) => ({ g: 2, pic: mark(c.id, c.name), t: c.name, s: c.active ? "" : L("متوقف", "Stopped"), k: `${c.name} ${c.phone || ""}`, run: () => go(`#/client/${c.id}`) })) : []),
    ...people().map((u) => ({ g: 3, pic: face(u.id), t: u.name[S.lang], s: L("الصفحة الشخصية", "Profile"), k: `${u.name.ar} ${u.name.en}`, run: () => go(`#/person/${u.id}`) }))
  ];
}
const G = () => [L("إجراءات", "Actions"), L("الصفحات", "Pages"), L("الزبائن", "Clients"), L("الفريق", "Team"), L("المهام", "Tasks"), L("الملاحظات", "Notes")];
function search(q) {
  const w = plain(q).split(/\s+/).filter(Boolean); if (!w.length) return C.all.filter((x) => x.g < 2);
  const hit = C.all.map((x) => { const k = " " + x.p; if (!w.every((y) => k.includes(y))) return null; return { x, s: k.startsWith(" " + w[0]) ? 0 : k.includes(" " + w[0]) ? 1 : 2 }; }).filter(Boolean).sort((a, b) => a.s - b.s);
  const n = {}; return hit.map((h) => h.x).filter((x) => (n[x.g] = (n[x.g] || 0) + 1) <= 6).sort((a, b) => a.g - b.g);
}
function draw() {
  const l = $("cmdl"); if (!l) return; C.rows = search($("cmdq").value); C.at = Math.min(C.at, Math.max(0, C.rows.length - 1)); let g = -1;
  l.innerHTML = C.rows.map((x, i) => `${x.g !== g ? `<li class="gh" role="presentation">${G()[g = x.g]}</li>` : ""}<li role="option" id="cmd${i}" data-n="${i}" aria-selected="${i === C.at}">${x.pic}<span>${esc(x.t)}</span>${x.s ? `<small>${x.s}</small>` : ""}${x.key ? `<kbd class="kn" aria-hidden="true">${x.key}</kbd>` : ""}</li>`).join("") || `<li class="gh">${C.wait > 0 ? L("نبحث في المهام والملاحظات...", "Looking in tasks and notes...") : L("لا توجد نتيجة. جرّب اسم زبون أو مهمة.", "Nothing found. Try a client or a task.")}</li>`; mark1();
  $("cmdq").setAttribute("aria-expanded", String(!!C.rows.length)); $("cmds").textContent = !$("cmdq").value ? "" : C.rows.length ? L(`النتائج: ${C.rows.length}`, `Results: ${C.rows.length}`) : C.wait > 0 ? "" : L("لا توجد نتيجة", "Nothing found");
}
function mark1() { $("cmdl").querySelectorAll("[role=option]").forEach((e, i) => { e.setAttribute("aria-selected", i === C.at); if (i === C.at) e.scrollIntoView({ block: "nearest" }); }); $("cmdq").setAttribute("aria-activedescendant", C.rows.length ? `cmd${C.at}` : ""); }
async function run(i) { const x = C.rows[i]; if (!x) return; $("cmd").close(); await x.run(); }
export function find(pages) {
  const d = $("cmd"); if (!S.boot || d.open || $("dlg").open || $("ask").open || document.body.classList.contains("plain")) return;
  const mine = C.all = base(pages).map((x) => ({ ...x, p: plain(x.k) })); C.at = 0; C.wait = 2; const got = () => { if (C.all !== mine) return; C.wait--; if ($("cmdq") && $("cmdq").value) draw(); };
  d.innerHTML = `<div class="cq">${icon("search")}<input id="cmdq" type="text" role="combobox" aria-expanded="true" aria-controls="cmdl" aria-autocomplete="list" autocomplete="off" spellcheck="false" enterkeyhint="go" placeholder="${L("زبون، مهمة، ملاحظة أو صفحة", "A client, task, note or page")}" aria-label="${L("بحث", "Search")}"><button type="button" class="ic" id="cmdx" aria-label="${L("إغلاق", "Close")}">${icon("x")}</button></div><ul id="cmdl" role="listbox" aria-label="${L("النتائج", "Results")}"></ul><p class="sr" role="status" id="cmds"></p>`;
  d.showModal(); draw(); $("cmdq").focus();
  get("/tasks").then((r) => { if (!d.open || C.all !== mine) return; C.all.push(...[...r.open, ...r.done].map((t) => ({ g: 4, pic: tmark(t), t: t.title, s: t.stage === 4 ? STAGE()[4] : `${STAGE()[t.stage]}${L("، ", ", ")}${day(t.due)}`, p: plain(`${t.title} ${t.client || ""}`), run: () => go(`#/task/${t.id}`) }))); }).catch(() => {}).finally(got);
  get("/notes").then((r) => { if (!d.open || C.all !== mine) return; C.all.push(...r.map((n) => ({ g: 5, pic: `<i class="mk n">${icon(n.share === "me" ? "lock" : "notebook-pen", "sm")}</i>`, t: n.title || n.text.split("\n")[0].slice(0, 80) || L("ملاحظة", "Note"), s: "", p: plain(`${n.title} ${n.text} ${n.tag}`), run: () => go(`#/note/${n.id}`) }))); }).catch(() => {}).finally(got);
}
export function wire(onRun) {
  const d = $("cmd");
  d.addEventListener("input", () => { C.at = 0; draw(); }); d.addEventListener("close", () => { if (!d.open) d.innerHTML = ""; });
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("#cmdx")) return d.close(); const l = e.target.closest("[data-n]"); if (l) onRun(() => run(Number(l.dataset.n))); });
  d.addEventListener("pointermove", (e) => { const l = e.target.closest("[data-n]"); if (l && Number(l.dataset.n) !== C.at) { C.at = Number(l.dataset.n); d.querySelectorAll("[role=option]").forEach((x, i) => x.setAttribute("aria-selected", i === C.at)); $("cmdq").setAttribute("aria-activedescendant", `cmd${C.at}`); } });
  d.addEventListener("keydown", (e) => {
    if (e.isComposing) return; const n = C.rows.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (n) { C.at = (C.at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; mark1(); } }
    else if (e.key === "Enter" && e.target.id === "cmdq") { e.preventDefault(); onRun(() => run(C.at)); }
  });
}
