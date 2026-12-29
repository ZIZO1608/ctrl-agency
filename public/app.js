/* The frame around the screens: login, menu, addresses, live updates, reminders bar. */
import { S, $, L, esc, boss, dev, get, post, put, hooks, icon, ib, btn, fld, form, dlg, shut, ask, toast, closed, A, F, I, P, go, refresh, stamp, clock, two, Oops, api, JOB, pair } from "/lib.js";
import "/pages/work.js";
import "/pages/clients.js";
import "/pages/money.js";
import "/pages/reports.js";
import "/pages/chat.js";
import "/pages/leads.js";
import "/pages/settings.js";
import "/pages/team.js";

const V = { page: null, args: [], base: "", data: null, seq: 0 };
const lang = () => { document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr"; localStorage.setItem("lang", S.lang); };
const plain = (on) => document.body.classList.toggle("plain", on);

/* ---- before login ---- */
function door(html, title) { plain(true); shut(); $("side").innerHTML = $("top").innerHTML = $("bot").innerHTML = $("bars").innerHTML = ""; $("view").innerHTML = `<div class="door"><div class="logo">CTRL</div><h1>${title}</h1>${html}<p><button type="button" class="lk2" data-a="door-lang">${L("English", "العربية")}</button></p></div>`; }
const pass = (name, label, ac) => fld(name, label, { type: "password", req: true, ex: `autocomplete="${ac}" minlength="8" maxlength="200"` });
let where = "login";
function doors(w) {
  where = w;
  if (w === "setup") door(form("setup", `<p class="mute">${L("أول مرة: أنشئ حسابك. بعدها تضيف الفريق من الإعدادات.", "First time: make your account. You add the team later in Settings.")}</p>${fld("code", L("رمز الإعداد", "Setup code"), { req: true, ex: 'autocomplete="off" dir="ltr"' })}${pair(fld("name_ar", L("اسمك بالعربي", "Your name in Arabic"), { req: true }), fld("name_en", L("اسمك بالإنكليزي", "Your name in English"), { req: true }))}${fld("username", L("اسم المستخدم", "Username"), { req: true, ex: 'autocomplete="username" autocapitalize="none"' })}${pass("password", L("كلمة السر (8 أحرف على الأقل)", "Password (8 characters or more)"), "new-password")}`, L("ابدأ", "Start")), L("تجهيز النظام", "Set up the system"));
  else if (w === "change") door(form("newpass", `<p class="mute">${L("دخلت بكلمة سر مؤقتة. اختر كلمة سر خاصة بك.", "You used a temporary password. Choose your own.")}</p>${pass("current", L("كلمة السر المؤقتة", "Temporary password"), "current-password")}${pass("password", L("كلمة السر الجديدة", "New password"), "new-password")}`, L("حفظ", "Save")), L("كلمة سر جديدة", "New password"));
  else door(form("login", `${fld("username", L("اسم المستخدم", "Username"), { req: true, ex: 'autocomplete="username" autocapitalize="none" spellcheck="false"' })}${pass("password", L("كلمة السر", "Password"), "current-password")}`, L("دخول", "Log in")), L("تسجيل الدخول", "Log in"));
}
A["door-lang"] = () => { S.lang = S.lang === "ar" ? "en" : "ar"; lang(); doors(where); };
F.setup = async (b) => { await post("/setup", b); await enter(); };
F.login = async (b) => { await post("/login", b); await enter(); };
F.newpass = async (b) => { await put("/me", b); await enter(); };
hooks.login = () => { if (!S.boot && where === "login" && document.body.classList.contains("plain")) return; S.boot = null; stopLive(); forget(); doors("login"); };
const forget = () => { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage("forget"); };
A.logout = async () => {
  if (!(await ask(L("تسجيل الخروج من هذا الجهاز؟", "Log out on this device?"), L("خروج", "Log out")))) return;
  let endpoint; try { const r = await navigator.serviceWorker.getRegistration(), s = r && (await r.pushManager.getSubscription()); if (s) { endpoint = s.endpoint; } } catch {}
  await post("/logout", { endpoint }); S.boot = null; stopLive(); forget(); V.page = null; history.replaceState(null, "", "/"); doors("login");
};
async function enter() {
  const st = await get("/state");
  if (st.setup) return doors("setup"); if (!st.user) return doors("login");
  S.lang = st.user.lang; lang(); if (st.user.must_change) return doors("change");
  await refresh.boot(); plain(false); live(); route();
}

/* ---- menu ---- */
const items = () => [["today", L("اليوم", "Today"), "sun"], ["tasks", L("المهام", "Tasks"), "square-check-big"], ["calendar", L("التقويم", "Calendar"), "calendar"], ["chat", L("المحادثات", "Chat"), "message-circle"],
  ...(boss() ? [["clients", L("الزبائن", "Clients"), "users"]] : []), ["refs", L("الريفرنسات", "References"), "folder"], ["team", L("الفريق", "Team"), "trophy"], ...(boss() ? [["money", L("المالية", "Money"), "receipt"]] : []),
  ["reports", boss() ? L("التقارير", "Reports") : L("تقريري", "My report"), "chart-column"], ...(dev() ? [["leads", L("زبائن جدد", "Leads"), "search"]] : []), ...(boss() ? [["settings", L("الإعدادات", "Settings"), "settings"]] : [])];
const parent = { client: "clients", plan: "calendar", me: "me" };
function frame() {
  if (!S.boot) return; const cur = parent[V.base] || V.base, it = items(), badge = (k) => (k === "chat" && S.boot.chat ? `<bdi class="bdg">${S.boot.chat}</bdi>` : "");
  const a = ([k, x, i], c) => `<a class="${c}" href="#/${k}" ${k === cur ? 'aria-current="page"' : ""}>${icon(i)}<span>${x}</span>${badge(k)}</a>`;
  $("side").innerHTML = `<div class="logo">CTRL</div><nav>${it.map((x) => a(x, "nav")).join("")}</nav><div class="mefoot"><a class="nav" href="#/me" ${cur === "me" ? 'aria-current="page"' : ""}>${icon("user")}<span>${esc(S.boot.user.name[S.lang])}</span></a></div>`;
  $("bot").innerHTML = it.slice(0, 4).map((x) => a(x, "")).join("") + `<button type="button" data-a="more" ${it.slice(4).some((x) => x[0] === cur) || cur === "me" ? 'aria-current="page"' : ""}>${icon("menu")}<span>${L("المزيد", "More")}</span></button>`;
}
A.more = () => dlg(L("المزيد", "More"), `<ul class="list">${[...items().slice(4), ["me", L("حسابي", "My account"), "user"]].map(([k, x, i]) => `<li><a class="r" href="#/${k}">${icon(i)}<div><b>${x}</b></div></a></li>`).join("")}</ul>`);

/* ---- the bars above a screen: no internet, running timer, still working? ---- */
let oldAt = "";
hooks.net = (ok, at) => { const n = ok ? "" : at || "?"; if (n !== oldAt) { oldAt = n; bars(); } };
function bars() {
  if (!S.boot) return; const t = S.boot.timer;
  $("bars").innerHTML = (oldAt ? `<div class="bar" role="status">${oldAt === "?" ? L("لا يوجد اتصال بالإنترنت.", "No internet connection.") : L(`الإنترنت ضعيف. هذه نسخة محفوظة، ${stamp(oldAt)}`, `Weak internet. This is a saved copy, ${stamp(oldAt)}`)} ${btn("again", "", L("تحديث", "Refresh"))}</div>` : "")
    + (t ? `<div class="bar run ${t.asked ? "asked" : ""}" ${t.asked ? 'role="alert"' : ""}>${icon("timer")}<a href="#/task/${t.task_id}"><b>${t.asked ? L("هل ما زلت تعمل؟", "Still working?") : ""}</b> ${esc(t.title)}</a><bdi id="tick" dir="ltr"></bdi>${t.asked ? btn("here", "", L("نعم، متابعة", "Yes, continue"), "p") : ""}${btn("stop", "", `${icon("square", "sm")} ${L("إيقاف", "Stop")}`)}</div>` : "");
  tick();
}
function tick() { const e = $("tick"), t = S.boot && S.boot.timer; if (e && t) { const s = Math.max(0, Math.round((Date.now() - S.skew - t.start) / 1000)); e.textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; } }
setInterval(tick, 1000);
A.again = () => refresh.page(); A.here = async () => { S.boot.timer = (await post("/time/here")).timer; bars(); };
A.stop = async () => { await post("/time/stop"); S.boot.timer = null; bars(); toast(L("توقف المؤقت وحُفظ الوقت", "Timer stopped, time saved")); refresh.page(); };
A.start = async (v) => { S.boot.timer = (await post(`/tasks/${v}/start`)).timer; bars(); if ($("dlg").open) route(); refresh.page(); };

/* ---- addresses ---- */
S.skew = 0;
refresh.boot = async () => { const b = await get("/boot"); S.boot = b; S.skew = b.ms ? Date.now() - b.ms : 0; frame(); bars(); bell(); };
const parse = () => { const p = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent); return p[0] ? p : ["today"]; };
async function route() {
  if (!S.boot) return; const [name, ...args] = parse(), pop = P[name] && P[name].over;
  if (pop) {                                  // a task or a shoot opens over the screen you were on
    if (!V.page) { V.base = pop; V.args = []; await draw(true); }
    try { await P[name].open(args, () => history.replaceState(null, "", back())); } catch (e) { if (e.code !== "login") { history.replaceState(null, "", back()); shut(); toast(e.message); } }
    return;
  }
  if ($("dlg").open) shut(); const pg = P[name];
  if (!pg || (pg.boss && !boss()) || (pg.dev && !dev())) return go("#/today");
  const same = V.base === name && V.args.join() === args.join() && V.page; V.base = name; V.args = args; await draw(!same);
}
const back = () => "#/" + [V.base, ...V.args].join("/");
async function draw(top) {
  const pg = P[V.base], seq = ++V.seq, view = $("view"); V.page = pg; frame();
  if (top) { view.innerHTML = `<p class="mute wait">${L("لحظة...", "Loading...")}</p>`; $("top").innerHTML = `<h1>${pg.title(V.args)}</h1>`; }
  try {
    const data = await pg.load(...V.args); if (seq !== V.seq) return; V.data = data;
    const y = view.scrollTop, f = document.activeElement, key = !top && f && view.contains(f) && (f.id || (f.dataset && f.dataset.a && `[data-a="${f.dataset.a}"][data-v="${CSS.escape(f.dataset.v || "")}"]`));
    if (!top && pg.patch && pg.patch(data)) return head(pg, data);
    view.className = "view " + (pg.cls || ""); view.innerHTML = pg.view(data, ...V.args); head(pg, data); if (pg.after) pg.after(data, top);
    view.scrollTop = top ? 0 : y; if (key) { const k = key[0] === "[" ? view.querySelector(key) : $(key); if (k) k.focus({ preventScroll: true }); }
  } catch (e) { if (seq !== V.seq || e.code === "login") return; if (!(e instanceof Oops)) report(e); if (top || !V.data) view.innerHTML = `<div class="ask1"><div><b>${esc(e instanceof Oops ? e.message : L("حدث خطأ بهذه الصفحة", "Something went wrong on this page"))}</b></div>${btn("again", "", L("جرّب مرة ثانية", "Try again"), "p")}</div>`; else if (e.code !== "offline") toast(e.message); }
}
let bellN = 0;
function head(pg, data) { const t = pg.title(V.args, data); document.title = `${String(t).replace(/<[^>]+>/g, "")} · CTRL`; $("top").innerHTML = `${pg.up ? `<a class="ic back" href="${pg.up}" aria-label="${L("رجوع", "Back")}">${icon("chevron-left", "flip")}</a>` : ""}<h1>${t}</h1><div class="topend">${pg.tools ? pg.tools(data, ...V.args) : ""}<button type="button" class="ic" data-a="bell" id="bell" aria-label="${L("الإشعارات", "Notifications")}">${icon("bell")}<i></i></button></div>`; bell(); }
function bell() { bellN = S.boot.unread; const b = $("bell"); if (b) { b.classList.toggle("on", bellN > 0); b.querySelector("i").textContent = bellN > 9 ? "9+" : bellN || ""; } }
refresh.page = () => draw(false);
addEventListener("hashchange", route);
A.bell = async () => {
  const n = await get("/notifications"); dlg(L("الإشعارات", "Notifications"), `<ul class="list">${n.length ? n.map((x) => `<li><a class="r ${x.read ? "" : "new"}" href="${esc(x.url)}" data-a="nclose"><div><b>${esc(x.title)}</b><small class="pre">${esc(x.body)}</small></div><span class="end">${stamp(x.created_at)}</span></a></li>`).join("") : `<li class="r mute">${L("لا توجد إشعارات.", "No notifications.")}</li>`}</ul>`);
  if (S.boot.unread) { await post("/notifications/read"); S.boot.unread = 0; bell(); }
};
A.nclose = (_, el) => { const h = el.getAttribute("href"); shut(); go(h); };

/* ---- live updates ---- */
let es = null, wait = null; const topics = new Set();
function stopLive() { if (es) es.close(); es = null; }
function live() {
  stopLive(); let first = true; es = new EventSource("/api/events");
  es.onopen = () => { if (!first) { topics.add("*"); flush(); } first = false; };
  es.onmessage = (e) => { topics.add(e.data); clearTimeout(wait); wait = setTimeout(flush, 250); };
}
async function flush() {
  if (!S.boot || document.hidden) return; const t = [...topics]; topics.clear(); const all = t.includes("*"), hit = (l) => all || (l || []).some((x) => t.includes(x));
  try { if (hit(["notifications", "settings", "clients", "time", "chat", "reads", "money"])) await refresh.boot(); } catch { return; }
  if (V.page && hit(V.page.topics)) await draw(false);
  const [n, ...args] = parse(); if ($("dlg").open && P[n] && P[n].over && S.pop === n && !S.dirty && hit(P[n].topics)) P[n].open(args, () => history.replaceState(null, "", back()), true).catch(() => {});
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.boot) { if (!es || es.readyState === 2) live(); topics.add("*"); flush(); } });
addEventListener("online", () => { topics.add("*"); flush(); });

/* ---- one listener for every button, form and field ---- */
async function run(el, fn) {
  if (el.dataset.busy) return; el.dataset.busy = 1; el.setAttribute("aria-busy", "true");
  try { await fn(); } catch (e) { if (e.code !== "login") { toast(e instanceof Oops ? e.message : L("حدث خطأ", "Something went wrong")); if (!(e instanceof Oops)) report(e); } } finally { delete el.dataset.busy; el.removeAttribute("aria-busy"); }
}
const leave = async () => !S.dirty || (await ask(L("إغلاق بدون حفظ؟", "Close without saving?"), L("إغلاق", "Close")));
A.close = async () => { if (await leave()) shut(); };
document.addEventListener("click", (e) => {
  if (e.target === $("dlg")) return void A.close();
  const here = e.target.closest("#dlg a[href^='#/']"); if (here && !here.dataset.a && here.getAttribute("href") === back()) { e.preventDefault(); return shut(); }
  const b = e.target.closest("[data-a]"); if (!b || !A[b.dataset.a]) return;
  if (b.tagName === "A") e.preventDefault(); run(b, () => A[b.dataset.a](b.dataset.v, b, e));
});
$("dlg").addEventListener("cancel", (e) => { e.preventDefault(); A.close(); });
document.addEventListener("submit", (e) => {
  const f = e.target; if (!f.dataset.f) return; e.preventDefault(); const er = f.querySelector(".err"), b = f.querySelector("button.p") || f; if (er) er.hidden = true;
  const bad = [...f.elements].find((x) => x.willValidate && !x.checkValidity());
  const show = (m, x) => { if (er) { er.textContent = m; er.hidden = false; } else toast(m); if (x) { x.setAttribute("aria-invalid", "true"); x.focus(); } };
  for (const x of f.querySelectorAll("[aria-invalid]")) x.removeAttribute("aria-invalid");
  if (bad) { const l = bad.labels && bad.labels[0] ? bad.labels[0].textContent : ""; return show(bad.validity.valueMissing ? L(`مطلوب: ${l}`, `Needed: ${l}`) : bad.validity.tooShort ? L(`قصير جداً: ${l}`, `Too short: ${l}`) : L(`غير صحيح: ${l}`, `Not valid: ${l}`), bad); }
  const d = {}, fd = new FormData(f); for (const k of new Set(fd.keys())) d[k.replace("[]", "")] = k.endsWith("[]") ? fd.getAll(k) : fd.get(k); for (const x of f.querySelectorAll('input[type=checkbox]')) { const k = x.name.replace("[]", ""); if (x.name.endsWith("[]")) d[k] ||= []; else if (x.name) d[k] = x.checked ? 1 : 0; }
  if (b.dataset.busy) return; b.dataset.busy = 1; b.setAttribute("aria-busy", "true");
  Promise.resolve().then(() => F[f.dataset.f](d, f, e.submitter)).catch((x) => { if (x.code === "login") return; if (!(x instanceof Oops)) report(x); show(x instanceof Oops ? x.message : L("حدث خطأ", "Something went wrong")); }).finally(() => { delete b.dataset.busy; b.removeAttribute("aria-busy"); });
});
const field = (e) => { if ($("dlg").contains(e.target) && e.target.closest("form")) S.dirty = true; const k = e.target.dataset.i; if (k && I[k]) I[k](e.target, e); };
document.addEventListener("input", field); document.addEventListener("change", (e) => { if (e.target.matches("select,input[type=file],input[type=checkbox]")) field(e); });
document.addEventListener("keydown", (e) => { if (e.target.dataset && e.target.dataset.enter && e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
/* moving a task by dragging its card */
let dg = null;
document.addEventListener("dragstart", (e) => { const c = e.target.closest && e.target.closest("[data-drag]"); if (c) { dg = c.dataset.drag; e.dataTransfer.setData("text/plain", dg); } });
document.addEventListener("dragover", (e) => { const c = e.target.closest("[data-stage]"); document.querySelectorAll(".over1").forEach((x) => x !== c && x.classList.remove("over1")); if (c && dg) { e.preventDefault(); c.classList.add("over1"); } });
document.addEventListener("drop", (e) => { const c = e.target.closest("[data-stage]"); document.querySelectorAll(".over1").forEach((x) => x.classList.remove("over1")); if (c && dg) { e.preventDefault(); const v = `${dg}:${c.dataset.stage}`; run(c, () => A.move(v)); } dg = null; });
document.addEventListener("dragend", () => { dg = null; });

/* ---- problems on a screen are recorded for the developer page ---- */
const seen = new Set();
function report(e) { console.error(e); const k = String(e && e.message); if (!S.boot || seen.has(k)) return; seen.add(k); api("POST", "/client-error", { where: location.hash.slice(0, 100), message: k.slice(0, 400), stack: String((e && e.stack) || "").slice(0, 1900) }).catch(() => {}); }
addEventListener("error", (e) => report(e.error || e)); addEventListener("unhandledrejection", (e) => { if (!(e.reason instanceof Oops)) report(e.reason); });

if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js").catch(() => {}); navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.go) go(e.data.go); }); }
lang(); enter().catch((e) => { door(`<p>${esc(e.message)}</p>${btn("reload", "", L("جرّب مرة ثانية", "Try again"), "p")}`, "CTRL"); }); A.reload = () => location.reload();
