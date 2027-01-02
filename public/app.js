/* The frame around the screens: login, menu, addresses, live updates, reminders bar. */
import { ping, badge } from "/ping.js";
import { S, $, L, esc, can, mayGo, fit, get, post, hooks, icon, btn, dlg, shut, ask, toast, closed, A, F, I, P, go, refresh, stamp, Oops, api, face, CR, workName } from "/lib.js";
import "/pick.js";
import "/when.js";
import { find, wire } from "/cmd.js";
import { keys, num } from "/keys.js";
import { has, now } from "/out.js";
import { shape, marks, slide } from "/soft.js";
import { D, door, doors, keyIn, linkIn, openLink } from "/door.js";
import "/pages/work.js";
import { controls } from "/pages/time.js";
import "/pages/late.js";
import "/pages/round.js";
import "/pages/sessions.js";
import "/pages/clients.js";
import "/pages/cal.js";
import "/pages/money.js";
import "/pages/reports.js";
import "/pages/chat.js";
import "/pages/leads.js";
import "/pages/settings.js";
import "/pages/team.js";
import "/pages/notes.js";
import "/pages/person.js";
import "/pages/helper.js";
import "/pages/account.js";
import { inApp } from "/pages/install.js";

const V = { page: null, args: [], base: "", data: null, seq: 0 };
const lang = () => { document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr"; localStorage.setItem("lang", S.lang); };
const plain = (on) => document.body.classList.toggle("plain", on);

/* ---- before login: the screens are in door.js ---- */
D.clear = () => { shut(); ready($("view")); }; D.lang = lang; D.step = () => { history.replaceState({ i: nav.i }, "", location.href); step(location.href); };
D.fail = (e) => { if (e.code === "login") return; D.at = ""; door(`<p class="dnote">${esc(e.message)}</p>${btn("reload", "", L("جرّب مرة ثانية", "Try again"), "p")}`, "CTRL"); };
hooks.login = () => { V.seq++; if (!S.boot && D.at !== "change" && document.body.classList.contains("plain")) return; P.note.leave(); P.notes.leave(); P.note.out(); S.boot = null; V.page = V.data = null; V.base = ""; S.vd = false; nav.own = nav.want = false; stopLive(); if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage("forget"); endTour(); if ($("cmd").open) $("cmd").close(); doors("login"); };
/* a running tour, or its menu, goes away with the login and with the Back button */
const touring = () => { const T = window.SiteTour; return !!(T && T.state && T.state.open); };
const endTour = () => { if (touring()) { window.SiteTour.stop(); window.SiteTour.destroy(); } S.tour = false; };
const forget = () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith("nd:")) localStorage.removeItem(k); } catch {} if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage("forget"); };
A.logout = async () => {
  if (!(await ask(L("تسجيل الخروج من هذا الجهاز؟", "Sign out on this device?"), L("خروج", "Sign out")))) return;
  let endpoint; try { const r = await navigator.serviceWorker.getRegistration(), s = r && (await r.pushManager.getSubscription()); if (s) { endpoint = s.endpoint; } } catch {}
  await P.note.leave(); await post("/logout", { endpoint }); P.note.out(); S.boot = null; endTour(); stopLive(); forget(); V.page = V.data = null; P.notes.leave(); V.base = ""; S.vd = false; history.replaceState({ i: nav.i }, "", "/"); doors("login");
};
D.enter = enter;
async function enter() {
  const key = keyIn(); if (key) return openLink(key);
  const st = await get("/state");
  if (st.setup) return doors("setup"); if (!st.user) { forget(); return doors("login"); };
  S.lang = st.user.lang; lang(); if (st.user.must_change) return doors("change");
  await refresh.boot(); D.used = true; plain(false); $("view").className = "view"; $("view").innerHTML = ""; live(); await start(); resub(); await Promise.race([route(), new Promise((ok) => setTimeout(ok, 1500))]); try { if (sessionStorage.getItem("siteTour.run")) tourOn().catch(() => {}); } catch {}
}

/* a phone that already allowed notifications keeps getting them after a new login */
async function resub() { try { if (Notification.permission !== "granted") return; const r = await navigator.serviceWorker.getRegistration(), s = r && (await r.pushManager.getSubscription()); if (s) await post("/push", { sub: s.toJSON() }); } catch {} }

/* ---- menu ---- */
const items = (u = S.boot.user, can = (...k) => k.some((x) => u.can.includes(x))) => [["today", L("اليوم", "Today"), "sun"], ["tasks", L("المهام", "Tasks"), "square-check-big"], ["calendar", L("التقويم", "Calendar"), "calendar"], ["chat", L("المحادثات", "Chat"), "message-circle"], ...(can("shoots", "money") || u.jobs.includes("photographer") ? [["sessions", L("جلسات التصوير", "Photo sessions"), "camera"]] : []), ["time", L("وقتي", "My time"), "timer"], ["notes", L("الملاحظات", "Notes"), "notebook-pen"],
  ...(can("clients") ? [["clients", L("الزبائن", "Clients"), "users"]] : []), ["refs", L("الريفرنسات", "References"), "folder"], ...(S.boot.ai || can("dev") ? [["helper", L("مساعد الكتابة", "Writing helper"), "wand-sparkles"]] : []), ["team", L("الفريق", "Team"), "trophy"], ...(can("money", "prices", "profit") ? [["money", L("المالية", "Money"), "receipt"]] : []),
  ["reports", can("team", "clients", "profit") ? L("التقارير", "Reports") : L("تقريري", "My report"), "chart-column"], ...(can("leads") ? [["leads", L("زبائن جدد", "Leads"), "search"]] : []), ...(can("settings", "users", "dev") ? [["settings", L("الإعدادات", "Settings"), "settings"]] : [])];
hooks.menu = (u) => items(u);
const parent = { client: "clients", plan: "clients", cal: "clients", calendars: "clients", ratings: "clients", me: "person", install: "person", note: "notes", person: "team", late: "tasks", round: "today", photographer: "sessions" };
/* the menu at the side: icons only, it opens when the mouse or the keyboard is on it. On a phone the same list slides in over the whole screen */
const nav1 = (it, cur, c = "nav") => it.map(([k, x, i], n) => `<a class="${c} ${c === "nav" && (["clients", "money", "settings"].includes(k) || (k === "refs" && !can("clients"))) ? "gap" : ""}" href="#/${k}" ${k === cur ? 'aria-current="page"' : ""}>${icon(i)}<span>${x}</span>${k === "chat" && S.boot.chat ? `<bdi class="bdg">${S.boot.chat}</bdi>` : ""}${c === "nav" ? num(n) : ""}</a>`).join("");
const here = () => { const mine = V.base === "me" || V.base === "install" || (V.base === "person" && (!V.args[0] || Number(V.args[0]) === S.boot.user.id)); return mine ? "person" : parent[V.base] || V.base; };
const myself = (cur, c) => `<a class="${c}" href="#/person/${S.boot.user.id}" ${cur === "person" ? 'aria-current="page"' : ""} data-tour="my-page">${face(S.boot.user.id)}<span>${esc(S.boot.user.name[S.lang])}</span></a>`;
function frame() {
  if (!S.boot) return; const cur = here(), it = items(), side = $("side");
  const html = `<a class="brand" href="#/today" aria-label="CTRL, ${L("اليوم", "Today")}"><span class="logo">CTRL</span></a><nav data-tour="menu" aria-label="${L("القائمة", "Menu")}">${nav1(it, cur)}</nav><div class="mefoot"><button type="button" class="nav" data-a="tour">${icon("compass")}<span>${L("جولة تعريفية", "Take the tour")}</span></button>${myself(cur, "nav")}</div>`;
  if (side.dataset.h !== html) { const f = side.contains(document.activeElement) && document.activeElement.getAttribute("href"); const was = marks(side); side.dataset.h = html; side.innerHTML = html; slide(side, was); const e = f && side.querySelector(`[href="${f}"]`); if (e) e.focus(); }
  const was1 = marks($("bot")); $("bot").dataset.tour = "bottom"; $("bot").innerHTML = nav1(it.slice(0, 4), cur, "") + `<button type="button" data-a="more" data-tour="more" ${it.slice(4).some((x) => x[0] === cur) || cur === "person" ? 'aria-current="page"' : ""}>${icon("menu")}<span>${L("القائمة", "Menu")}</span></button>`; slide($("bot"), was1);
}
A.more = () => { const cur = here(); dlg(`<span class="logo">CTRL</span>`, `<nav aria-label="${L("القائمة", "Menu")}">${nav1(items(), cur, "mi")}</nav><div class="mf"><button type="button" class="mi" data-a="tour">${icon("compass")}<span>${L("جولة تعريفية", "Take the tour")}</span></button>${inApp() ? "" : `<a class="mi" href="#/install">${icon("download")}<span>${L("تنزيل التطبيق", "Install the app")}</span></a>`}<a class="mi" href="#/me">${icon("shield-check")}<span>${L("حسابي والأمان", "My account and security")}</span></a>${myself(cur, "mi")}</div>`, { cls: "menu" }); };
/* the tour is a separate file, fetched when someone opens it or when it goes on after a language change */
let tourJs = null;
const tourOn = () => (tourJs ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/tour/site-tour.js"; s.onload = ok; s.onerror = () => { tourJs = null; s.remove(); no(new Oops(L("لم تُفتح الجولة، تأكد من الإنترنت", "The tour didn't open, check your internet"))); }; document.head.append(s); })).then(() => import("/tour/tours.js")).then((m) => m.ready());
A.tour = async (id) => { if ($("dlg").open) { if (!(await leave())) return; shut(); await calm(); } if (S.vd) { if (!(await sure())) return; await draw(true); } const first = S.newHere(); toured(); if (first && V.base === "today") await draw(true); const T = await tourOn(); if (!S.boot) return; id ? T.start(id) : T.menu(); };
const tkey = () => `toured:${S.boot.user.id}`, toured = () => { try { localStorage.setItem(tkey(), "1"); } catch {} const e = $("newhere"); if (e) e.remove(); };
A["tour-no"] = () => { toured(); if (V.base === "today") refresh.page(); }; S.newHere = () => { try { return !localStorage.getItem(tkey()); } catch { return false; } };
A.find = () => find(() => [...items(), ["me", L("حسابي والأمان", "My account and security"), "shield-check"]]); wire((f) => run(document.createElement("i"), f)); keys({ pages: () => items(), run: (f) => run(document.createElement("i"), f), touring });
// the letter's place on the keyboard, so it also works while typing Arabic
document.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyK" && S.boot) { e.preventDefault(); if (touring()) return; $("cmd").open ? $("cmd").close() : A.find(); } });
const KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

/* ---- the bars above a screen: no internet, running timer, still working? ---- */
let oldAt = "";
hooks.net = (ok, at) => { const n = ok ? "" : at || "?"; if (n !== oldAt) { oldAt = n; bars(); } };
function bars() {
  if (!S.boot) return; const t = S.boot.timer;
  $("bars").innerHTML = (oldAt ? `<div class="bar" role="status">${oldAt === "?" ? L("لا يوجد اتصال بالإنترنت.", "No internet connection.") : L(`الإنترنت ضعيف. هذه نسخة محفوظة، ${stamp(oldAt)}`, `Weak internet. This is a saved copy, ${stamp(oldAt)}`)} ${btn("again", "", L("تحديث", "Refresh"))}</div>` : "")
    + (t ? `<div class="bar run ${t.asked ? "asked" : ""} ${t.paused ? "off" : ""}" ${t.asked ? 'role="alert"' : ""}>${icon(t.paused ? "pause" : "timer")}<a dir="auto" href="#/${t.task_id ? `task/${t.task_id}` : "time"}"><b><bdi>${t.asked ? L("هل ما زلت تعمل؟", "Still working?") : t.paused ? L("استراحة", "Paused") : ""}</bdi></b> ${esc(workName(t))}</a><a class="tk0" href="#/time" aria-label="${L("وقتي", "My time")}"><bdi class="tick" dir="ltr"></bdi></a>${controls(t)}</div>` : "");
  tick();
}
// the clock shows today's time on this work. The browser tab shows it too, so it is seen from any other window
function tick() {
  const t = S.boot && S.boot.timer, two = (n) => String(n).padStart(2, "0"); let x = "";
  if (t) { const s = Math.max(0, Math.round((t.base + (t.paused ? 0 : Math.max(0, Date.now() - S.skew - t.start))) / 1000)), h = Math.floor(s / 3600), m = two(Math.floor(s / 60) % 60); document.querySelectorAll(".tick").forEach((e) => { e.textContent = `${h}:${m}:${two(s % 60)}`; }); if (!t.paused) x = `${h}:${m} · `; }
  badge(); const n = S.boot ? (S.boot.chat || 0) + (S.boot.unread || 0) : 0, w = (n ? `(${n}) ` : "") + x + document.title.replace(/^(\(\d+\) )?(\d+:\d\d · )?/, ""); if (w !== document.title) document.title = w;
}
S.tick = tick;
setInterval(tick, 1000);
const timed = async (u) => { S.boot.timer = (await post(u)).timer || null; bars(); if ($("dlg").open && S.pop === "task") { const [n, ...a] = parse(); if (n === "task") P.task.open(a, true); } refresh.page(); };
A.again = () => refresh.page(); A.here = () => timed("/time/here"); A.tpause = () => timed("/time/pause"); A.tgo = () => timed("/time/resume");
A.stop = async () => { await post("/time/stop"); S.boot.timer = null; bars(); toast(L("توقف المؤقت وحُفظ الوقت", "Timer stopped, time saved")); refresh.page(); };
A.start = async (v) => { S.boot.timer = (await post(`/tasks/${v}/start`)).timer; bars(); if ($("dlg").open && S.pop === "task") P.task.open([v], true); refresh.page(); };

/* ---- addresses ---- */
S.skew = 0;
refresh.boot = async () => { const b = await get("/boot"); S.boot = b; S.skew = b.ms ? Date.now() - b.ms : 0; frame(); bars(); bell(); };
const parse = () => { const p = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent); return p[0] ? p : ["today"]; };
const back = () => "#/" + [V.base, ...V.args].join("/");
const isOver = (h) => { const p = P[h.replace(/^#\/?/, "").split("/")[0]]; return !!(p && p.over); };
/*
  The Back button. Every open window (a form, a task) has its own step in the browser's history, right after the screen under it:
  Back closes the window, closing it with a button takes the step away again, and moving on from it replaces the step.
  i counts the steps, so a move we don't want (something is typed) can be undone exactly.
*/
const nav = { i: 0, own: false, pend: 0, skip: false, want: false };
const calm = async () => { for (let k = 0; nav.skip && k < 100; k++) await new Promise((r) => setTimeout(r, 10)); nav.skip = false; };
const jump = (n) => { nav.skip = true; history.go(n); };
const step = (h, dlg) => history.pushState({ i: ++nav.i, dlg }, "", h);
hooks.opened = () => {
  if (nav.own) return; nav.own = true;
  if (nav.pend) { clearTimeout(nav.pend); nav.pend = 0; history.replaceState({ i: nav.i, dlg: 1 }, "", back()); } else if (nav.skip) nav.want = true; else step(back(), 1);
};
hooks.closed = () => { if (!nav.own) return; nav.own = false; if (nav.want) { nav.want = false; return; } nav.pend = setTimeout(() => { nav.pend = 0; jump(-1); }, 0); };
const sure = () => ask(L("الخروج بدون حفظ؟", "Leave without saving?"), L("خروج", "Leave"));
hooks.go = async (h) => {
  if ($("ask").open) return; const over = isOver(h);
  if ($("dlg").open && S.dirty && !(await leave())) return;
  if (S.vd && !S.sending && !over && h !== back()) { if (!(await sure())) return; S.vd = false; }
  if ($("dlg").open) shut(); if (h === back() && nav.pend) return refresh.page();
  if (nav.pend) { clearTimeout(nav.pend); nav.pend = 0; history.replaceState({ i: nav.i }, "", h); } else { await calm(); if (location.hash !== h) step(h); }
  return route();
};
addEventListener("popstate", async () => {
  if (linkIn()) return location.reload();   // an invitation pasted into a tab that is already open
  if (!S.boot && !nav.skip) { nav.i = (history.state && history.state.i) || 0; return D.back(); }
  let to = history.state && history.state.i; if (to == null) history.replaceState({ i: to = nav.i + 1 }, "", location.hash || "#/today");
  const d = to - nav.i; if (nav.skip) { nav.i = to; nav.skip = false; if (nav.want) { nav.want = false; step(back(), 1); } return; }
  for (const k of ["ask", "cmd"]) if ($(k).open) { $(k).close(""); if (d) jump(-d); return; }
  if (d < 0 && touring()) { endTour(); jump(-d); return; }
  const open = $("dlg").open, typed = open ? S.dirty : S.vd && location.hash !== back() && !isOver(location.hash);
  if (typed && d) {
    jump(-d); if (!(await (open ? leave() : sure()))) return; await calm(); S.dirty = S.vd = false; history.go(d); return;
  }
  nav.i = to; if (open) { nav.own = false; shut(); if (location.hash === back()) return refresh.page(); }
  if (history.state.dlg) { if (d > 0) jump(-d); else if (d < 0) history.back(); return; }   // the step of a window that is closed by now
  route();
});
addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a || a.dataset.a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); const h = a.getAttribute("href"); if (isOver(h)) a.setAttribute("aria-busy", "true"); Promise.resolve(go(h)).finally(() => a.removeAttribute("aria-busy"));
});
async function route() {
  if (!S.boot || renew()) return; const [name, ...args] = parse(), pop = P[name] && P[name].over;
  if (pop) {                                  // a task or a shoot opens over the screen you were on
    const h = location.hash; if (!V.page) { V.base = pop; V.args = []; history.replaceState({ i: nav.i }, "", back()); step(h); await draw(true); if (location.hash !== h) return; }
    nav.own = true; try { await P[name].open(args); } catch (e) { if (e.code !== "login" && location.hash === h) { toast(e.message, 1); if ($("dlg").open) shut(); else hooks.closed(); } }
    return;
  }
  const pg = P[name]; if (!pg || !mayGo(location.hash)) { history.replaceState({ i: nav.i }, "", pg && args.length && mayGo(`#/${name}`) ? `#/${name}` : "#/today"); return route(); }
  if (V.page && V.page !== pg && V.page.leave) V.page.leave();
  const same = V.base === name && V.args.join() === args.join() && V.page; V.base = name; V.args = args; await draw(!same);
}
// the page you leave stays for a blink. Only a slow one shows the shape of the next
let skel = 0, half = false; const ready = (view) => { half = false; clearTimeout(skel); view.inert = false; };
async function draw(top, live = false) {
  const pg = P[V.base], seq = ++V.seq, view = $("view"), soft = top && pg.soft && V.page === pg && V.data; V.page = pg; frame();
  if (soft) top = false; else if (!top && half) top = true;   // news came while the page was still opening: this load opens it instead
  else if (top) { half = true; V.data = null; S.vd = false; clearTimeout(skel); view.inert = true; const at = V.base; skel = setTimeout(() => { view.className = "view"; view.scrollTop = 0; view.innerHTML = shape(at); }, view.childElementCount ? 180 : 0); $("top").innerHTML = `<h1>${pg.title(V.args)}</h1>`; }
  try {
    const data = await pg.load(...V.args); if (seq !== V.seq || (live && S.vd)) return; V.data = data; if (top) ready(view);
    // what you typed into a form on the page stays when something else on the page changes
    const kept = top ? [] : [...view.querySelectorAll("form[data-touched]")].filter((x) => x !== S.sending).map((x) => [x.dataset.f, x.dataset.req, [...x.elements].map((e) => [e.name, e.type === "checkbox" ? e.checked : e.value])]);
    const y = view.scrollTop, f = document.activeElement, key = !top && f && view.contains(f) && (f.id || (f.dataset && f.dataset.a && `[data-a="${f.dataset.a}"][data-v="${CSS.escape(f.dataset.v || "")}"]`));
    if (!top && pg.patch && pg.patch(data)) return head(pg, data);
    const was = marks(view); view.className = `view ${pg.cls || ""} ${top ? "in" : ""}`; view.innerHTML = pg.view(data, ...V.args); fit(view); slide(view, was); head(pg, data); tick(); if (pg.after) pg.after(data, V.args);
    for (const [n, req, l] of kept) { const x = view.querySelector(`form[data-f="${n}"]`); if (!x || x.elements.length !== l.length) continue; x.dataset.touched = 1; if (req) x.dataset.req = req; l.forEach(([k, v], i) => { const e = x.elements[i]; if (e.name !== k || e.type === "file") return; if (e.type === "checkbox") e.checked = v; else e.value = v; }); }
    if (!top) S.vd = !!view.querySelector("form[data-touched]:not([data-f=lead-find])");
    view.scrollTop = top ? 0 : y; if (top) $("top").classList.remove("sc"); const tb = view.querySelector(".tabs [aria-current]"); if (tb && tb.parentElement.scrollWidth > tb.parentElement.clientWidth) tb.scrollIntoView({ block: "nearest", inline: "center" }); if (key) { const k = key[0] === "[" ? view.querySelector(key) : $(key); if (k) k.focus({ preventScroll: true }); }
  } catch (e) { if (seq !== V.seq || e.code === "login") return; if (!(e instanceof Oops)) report(e); ready(view); if (top || !V.data) view.className = "view", view.innerHTML = `<div class="ask1"><div><b>${esc(e instanceof Oops ? e.message : L("حدث خطأ بهذه الصفحة", "Something went wrong on this page"))}</b></div>${btn("again", "", L("جرّب مرة ثانية", "Try again"), "p")}</div>`; else if (soft || e.code !== "offline") toast(e.message, 1); }
}
// the tab is behind another one: only the numbers change, the rest is loaded when someone looks
const later = (chat) => { if (!S.boot) return; if (chat) S.boot.chat = (S.boot.chat || 0) + 1; else S.boot.unread++; frame(); bell(); tick(); };
let bellN = 0;
$("view").addEventListener("scroll", () => $("top").classList.toggle("sc", $("view").scrollTop > 4), { passive: true });
now.page = () => [V.page, V.data, V.args];
function head(pg, data) { const t = pg.title(V.args, data), tools = pg.tools ? pg.tools(data, ...V.args) : ""; document.title = `${String(t).replace(/<[^>]+>/g, "")} · CTRL`; $("top").innerHTML = `${pg.up ? `<a class="ic back" href="${pg.up}" aria-label="${L("رجوع", "Back")}">${icon("chevron-left", "flip")}</a>` : ""}<h1>${t}</h1><div class="topend"><button type="button" class="find" data-a="find" data-tour="find" aria-label="${L("بحث", "Search")}">${icon("search")}<span>${L("بحث", "Search")}</span><kbd dir="ltr">${KEY}</kbd></button>${tools ? `<span class="tls" data-tour="tools">${tools}</span>` : ""}${!pg.own && has(pg, data, V.args) ? `<button type="button" class="ic outb" data-a="out" data-tour="export" aria-label="${L("تصدير Excel أو PDF أو صورة", "Export to Excel, PDF or a picture")}" title="${L("تصدير Excel أو PDF أو صورة", "Export to Excel, PDF or a picture")}">${icon("file-down")}</button>` : ""}<button type="button" class="ic" data-a="bell" id="bell" data-tour="bell" aria-label="${L("الإشعارات", "Notifications")}">${icon("bell")}<i dir="ltr"></i></button></div>`; fit($("top")); bell(); }
function bell() { bellN = S.boot.unread; const b = $("bell"); if (b) { b.classList.toggle("on", bellN > 0); b.querySelector("i").textContent = bellN > 9 ? "9+" : bellN || ""; } }
refresh.page = () => draw(false);
A.bell = async () => {
  const n = await get("/notifications"); dlg(L("الإشعارات", "Notifications"), `<ul class="list">${n.length ? n.map((x) => `<li><a class="r ${x.read ? "" : "new"}" href="${esc(x.url)}" data-a="nclose"><div><b>${esc(x.title)}</b><small class="pre">${esc(x.body)}</small></div><span class="end">${stamp(x.created_at)}</span></a></li>`).join("") : `<li class="r mute">${L("لا توجد إشعارات.", "No notifications.")}</li>`}</ul>`);
  if (S.boot.unread) { await post("/notifications/read"); S.boot.unread = 0; bell(); tick(); }
};
A.nclose = (_, el) => go(el.getAttribute("href"));

// opened again (or reloaded) while a window was open: its step has no window any more
async function start() { const s = history.state || {}; nav.i = s.i || 0; if (s.dlg) { jump(-1); await calm(); } else history.replaceState({ i: nav.i }, "", location.hash || "#/today"); }

/* ---- live updates ---- */
let es = null, wait = null; const topics = new Set();
let retry = null; function stopLive() { clearTimeout(retry); if (es) es.close(); es = null; }
function live() {
  stopLive(); let first = true; es = new EventSource("/api/events");
  es.onopen = () => { if (!first) { topics.add("*"); flush(); } first = false; };
  // while the server restarts the browser gives up; try again until it is back, then load what was missed
  const me = es; es.onerror = () => { if (me !== es || me.readyState !== 2) return; clearTimeout(retry); retry = setTimeout(() => { if (!S.boot || me !== es) return; live(); topics.add("*"); flush(); }, 7000); };
  es.addEventListener("ping", (e) => { try { ping(JSON.parse(e.data), later); } catch {} });
  es.onmessage = (e) => { topics.add(e.data); clearTimeout(wait); wait = setTimeout(flush, 250); };
}
async function flush() {
  if (!S.boot || document.hidden) return; const t = [...topics]; topics.clear(); const all = t.includes("*"), hit = (l) => all || (l || []).some((x) => t.includes(x));
  try { if (hit(["notifications", "settings", "clients", "time", "chat", "reads", "money", "people", "access"])) {
    const was = S.boot.user.can, had = String(was); await refresh.boot(); const now = S.boot.user.can;
    // your access was changed by someone: the menu follows at once, and what this device kept of a closed part goes away
    if (had !== String(now)) { frame(); if (was.some((k) => !now.includes(k))) { forget(); const h = location.hash, over = P[parse()[0]] && P[parse()[0]].over; if ($("dlg").open && !over && !S.dirty) shut(); if (!mayGo(h)) return route(); } topics.clear(); if (V.page && !S.vd) await draw(false, true); return; }
  } } catch { return; }
  if (V.page && !S.vd && hit(V.page.topics)) await draw(false, true);   // a half-filled form is never redrawn under your hands
  const [n, ...args] = parse(); if ($("dlg").open && P[n] && P[n].over && S.pop === n && !S.dirty && hit(P[n].topics)) P[n].open(args, true).catch(() => {});
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.boot) { if (!es || es.readyState === 2) live(); topics.add("*"); flush(); } });
addEventListener("online", () => { topics.add("*"); flush(); });

/* ---- one listener for every button, form and field ---- */
async function run(el, fn) {
  if (el.dataset.busy) return; el.dataset.busy = 1; el.setAttribute("aria-busy", "true");
  try { await fn(); } catch (e) { if (e.code !== "login") { toast(e instanceof Oops ? e.message : L("حدث خطأ", "Something went wrong"), 1); if (!(e instanceof Oops)) report(e); } } finally { delete el.dataset.busy; el.removeAttribute("aria-busy"); }
}
const leave = async () => !S.dirty || (await ask(L("إغلاق بدون حفظ؟", "Close without saving?"), L("إغلاق", "Close")));
A.leave = leave; A.close = async () => { if (await leave()) shut(); };
document.addEventListener("click", (e) => {
  if (e.target === $("dlg")) return void A.close();
  const b = e.target.closest("[data-a]"); if (!b || !A[b.dataset.a]) return;
  if (b.tagName === "A") e.preventDefault(); run(b, () => A[b.dataset.a](b.dataset.v, b, e));
});
// Escape works like the close button. After a few presses the browser would close the window by itself, so it never gets the key
document.addEventListener("keydown", (e) => { if (e.key !== "Escape" || !$("dlg").open) return; e.preventDefault(); if ($("ask").open) $("ask").close(""); else A.close(); });
$("dlg").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("ask").open) A.close(); });
document.addEventListener("submit", (e) => {
  const f = e.target; if (!f.dataset.f) return; e.preventDefault(); const er = f.querySelector(".err"), b = f.querySelector("button.p") || f; if (er) er.hidden = true;
  const bad = [...f.elements].find((x) => x.willValidate && !x.checkValidity());
  const show = (m, x) => { if (er) { er.textContent = m; er.hidden = false; } else toast(m, 1); if (x) { x.setAttribute("aria-invalid", "true"); x.focus({ preventScroll: true }); x.scrollIntoView({ block: "center" }); } };
  for (const x of f.querySelectorAll("[aria-invalid]")) x.removeAttribute("aria-invalid");
  if (bad) { const l = bad.labels && bad.labels[0] ? bad.labels[0].textContent : ""; return show(bad.validity.valueMissing ? L(`مطلوب: ${l}`, `Needed: ${l}`) : bad.validity.tooShort ? L(`قصير جداً: ${l}`, `Too short: ${l}`) : L(`غير صحيح: ${l}`, `Not valid: ${l}`), bad); }
  const d = {}, fd = new FormData(f); for (const k of new Set(fd.keys())) d[k.replace("[]", "")] = k.endsWith("[]") ? fd.getAll(k) : fd.get(k); for (const x of f.querySelectorAll('input[type=checkbox]')) { const k = x.name.replace("[]", ""); if (x.name.endsWith("[]")) d[k] ||= []; else if (x.name) d[k] = x.checked ? 1 : 0; }
  d._req = f.dataset.req ||= crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`; const inView = $("view").contains(f); if (inView) S.sending = f;
  if (b.dataset.busy) return; b.dataset.busy = 1; b.setAttribute("aria-busy", "true");
  Promise.resolve().then(() => F[f.dataset.f](d, f, e.submitter)).then(() => { delete f.dataset.req; if (inView) { delete f.dataset.touched; S.vd = !!$("view").querySelector("form[data-touched]:not([data-f=lead-find])"); } }).catch((x) => { if (x.code === "login") return; if (!(x instanceof Oops)) report(x); show(x instanceof Oops ? x.message : L("حدث خطأ", "Something went wrong")); }).finally(() => { if (inView) S.sending = null; delete b.dataset.busy; b.removeAttribute("aria-busy"); });
});
const field = (e) => { if ($("dlg").contains(e.target) && e.target.closest("form")) S.dirty = true; const vf = $("view").contains(e.target) && e.target.closest("form[data-f]:not([data-f=say]):not([data-keep])"); if (vf) { vf.dataset.touched = 1; if (vf.dataset.f !== "lead-find") S.vd = true; } const k = e.target.dataset.i; if (k && I[k]) I[k](e.target, e); };
// these fire both events; one is enough, or a file would go up twice
const once = "select,input[type=file],input[type=checkbox]"; document.addEventListener("input", (e) => { if (!e.target.matches(once)) field(e); }); document.addEventListener("change", (e) => { if (e.target.matches(once)) field(e); });
document.addEventListener("keydown", (e) => { if (e.target.dataset && e.target.dataset.enter && e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
/* moving a task by dragging its card */
let dg = null;
document.addEventListener("dragstart", (e) => { const c = e.target.closest && e.target.closest("[data-drag]"); if (c) { dg = c.dataset.drag; e.dataTransfer.setData("text/plain", dg); requestAnimationFrame(() => c.classList.add("drag")); } });
document.addEventListener("dragover", (e) => { const c = e.target.closest("[data-stage]"); document.querySelectorAll(".over1").forEach((x) => x !== c && x.classList.remove("over1")); if (c && dg) { e.preventDefault(); c.classList.add("over1"); } });
document.addEventListener("drop", (e) => { const c = e.target.closest("[data-stage]"); document.querySelectorAll(".over1").forEach((x) => x.classList.remove("over1")); if (c && dg) { e.preventDefault(); const v = `${dg}:${c.dataset.stage}`, k = document.querySelector(".card.drag"), h = c.querySelector(":scope>h2"), from = k && k.parentElement, next = k && k.nextSibling; if (k && h) h.after(k); run(k || c, async () => { try { await A.move(v); } catch (x) { if (from && from.isConnected) from.insertBefore(k, next && next.parentElement === from ? next : null); throw x; } finally { refresh.page(); } }); } dg = null; });
document.addEventListener("dragend", () => { dg = null; for (const x of document.querySelectorAll(".drag")) x.classList.remove("drag"); });

/* ---- problems on a screen are recorded for the developer page ---- */
const seen = new Set();
function report(e) { console.error(e); const k = String(e && e.message); if (!S.boot || seen.has(k)) return; seen.add(k); api("POST", "/client-error", { where: location.hash.slice(0, 100), message: k.slice(0, 400), stack: String((e && e.stack) || "").slice(0, 1900) }).catch(() => {}); }
addEventListener("error", (e) => report(e.error || e)); addEventListener("unhandledrejection", (e) => { if (!(e.reason instanceof Oops)) report(e.reason); });

/* a new version of the system: the page reloads by itself at a moment when nothing is open or typed */
let newer = false;
function renew() { if (!newer || S.sends || S.rec || $("dlg").open || S.dirty || S.vd || $("ask").open || $("cmd").open || S.tour || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.value)) return false; newer = false; location.reload(); return true; }
if ("serviceWorker" in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener("controllerchange", () => { if (had) { newer = true; if (document.hidden) renew(); } }); navigator.serviceWorker.register("/sw.js").catch(() => {}); setInterval(() => navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}), 30 * 60e3); navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.go) go(e.data.go); if (e.data && e.data.ping) ping(e.data.ping, later); }); }
lang(); enter().catch(D.fail).finally(() => window.opened && window.opened()); A.reload = () => location.reload();
