/* How to put CTRL on a computer, an Android phone or an iPhone, step by step with a small drawing of where to press. The tour reads the same steps. */
import { S, $, L, esc, A, P, btn, seg, icon, toast, refresh } from "/lib.js";

const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;   // an iPad says it is a Mac
export const isIos = /iPhone|iPad|iPod/.test(ua) || touchMac;
export const inApp = () => matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const mine = isIos ? "ios" : /Android/.test(ua) ? "android" : "pc", mac = /Macintosh/.test(ua) && !touchMac;
const browser = /Edg/.test(ua) ? "edge" : /Chrome|Chromium|CriOS/.test(ua) ? "chrome" : mac && /Safari/.test(ua) && !/Firefox/.test(ua) ? "safari" : "other";
const N = { at: mine, pc: mac && browser === "safari" ? "safari" : browser === "edge" ? "edge" : "chrome", ask: null };
const mem = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
if (inApp()) mem("installed", "1");
const again = () => { if (/^#\/(install|today)/.test(location.hash) && S.boot && !S.tour && !document.querySelector("dialog[open]")) refresh.page(); };
// the browser says here that it can install with one press. It is kept until the person presses our button
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); N.ask = e; if (mem("installed")) { try { localStorage.removeItem("installed"); } catch {} } if (/^#\/install/.test(location.hash)) again(); });
addEventListener("appinstalled", () => { N.ask = null; mem("installed", "1"); if (S.boot) toast(L("صار كنترول على جهازك", "CTRL is on your device")); again(); });

/* ---- the drawings ---- */
const host = () => `<bdi dir="ltr">${esc(location.host)}</bdi>`, X = {
  share: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>', dots: '<g fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></g>', dotv: '<g fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></g>',
  add: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>', get: '<path d="M4 7a2 2 0 0 1 2-2h6M20 13v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7M9 21h6M17 3v7M14 7l3 3 3-3"/>', dock: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 16h.01M12 16h.01M17 16h.01"/>'
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${X[k]}</svg>`, hit = (x, c = "") => `<b class="hit1 ${c}">${x}</b>`;
const row = (k, t, on) => `<div class="dr ${on ? "on" : ""}">${X[k] ? ic(k) : icon(k)}<span>${t}</span></div>`, bar = (end, u = host()) => `<div class="dbr"><span>${u}</span>${end}</div>`;
const grey = (n) => "<i></i>".repeat(n), home = `<div class="dh"><i></i><i></i><i></i><i></i><i></i><b class="hit1"><img src="/icon-192.png" alt=""></b><i></i><i></i></div>`;
const phone = (x, low) => `<div class="dp ${low ? "low" : ""}" aria-hidden="true">${x}</div>`, win = (x) => `<div class="dp dw" aria-hidden="true">${x}</div>`;

/* ---- the steps: title, text, drawing ---- */
const last = (open) => [L("افتحه من الأيقونة", "Open it from the icon"), `${open} ${L("قد يطلب منك تسجيل الدخول مرة واحدة.", "It may ask you to sign in once.")}`, phone(home)];
const bells = () => [L("فعّل الإشعارات", "Turn on notifications"), L("من داخل التطبيق افتح حسابي، ثم اضغط تفعيل الإشعارات. هكذا تصلك الرسائل ومواعيد التصوير حتى وهو مغلق.", "Inside the app, open My account and press Turn on notifications. Messages and shoot times then reach you even when it is closed."), phone(`${row("bell", L("الإشعارات على هذا الجهاز", "Notifications on this device"))}<div class="dbt">${hit(L("تفعيل الإشعارات", "Turn on notifications"), "pl")}</div>`)];
const KINDS = {
  ios: () => [
    [L("افتح الموقع في Safari", "Open the site in Safari"), L("اكتب العنوان كما في الصورة. إذا فتحته من واتساب أو إنستغرام، انسخ الرابط وافتحه في Safari.", "Type the address you see here. If you came from WhatsApp or Instagram, copy the link and open it in Safari."), phone(bar(""), 1)],
    [L("اضغط زر المشاركة", "Press Share"), L("المربع الذي يخرج منه سهم. إن لم تره، اضغط الزر الذي بجانب العنوان (مثل النقاط الثلاث)، ثم اختر مشاركة (Share).", "The square with an arrow coming out. If you don't see it, press the button beside the address, such as the three dots, then choose Share."), phone(`${row("share", L("مشاركة", "Share"), 1)}${bar(hit(ic("dots"), "rd"))}`, 1)],
    [L("إضافة إلى الشاشة الرئيسية", "Add to Home Screen"), L("انزل في القائمة حتى تجدها (Add to Home Screen). إن لم تظهر، انزل إلى آخر القائمة واضغط تعديل الإجراءات (Edit Actions) لتضيفها.", "Scroll down the list until you find it. If it isn't there, scroll to the end, press Edit Actions and add it."), phone(`${grey(1)}${row("add", L("إضافة إلى الشاشة الرئيسية", "Add to Home Screen"), 1)}${grey(1)}`)],
    [L("اضغط إضافة", "Press Add"), L("إذا ظهر خيار فتح كتطبيق ويب (Open as Web App) فاتركه مفعّلاً، ثم اضغط إضافة (Add).", "If you see Open as Web App, leave it on. Then press Add."), phone(`<div class="dtp">${hit(L("إضافة", "Add"), "pl")}</div><div class="dr"><img src="/icon-192.png" alt=""><span>CTRL</span></div><div class="dr"><span>${L("فتح كتطبيق ويب", "Open as Web App")}</span><em></em></div>`)],
    last(L("أغلق Safari واضغط أيقونة CTRL على شاشة الآيفون.", "Close Safari and press the CTRL icon on your Home Screen.")), bells()
  ],
  android: () => [
    [L("افتح الموقع في Chrome", "Open the site in Chrome"), L("اكتب العنوان كما في الصورة. إذا فتحته من واتساب أو إنستغرام، انسخ الرابط وافتحه في Chrome.", "Type the address you see here. If you came from WhatsApp or Instagram, copy the link and open it in Chrome."), phone(bar(""))],
    [L("اضغط النقاط الثلاث", "Press the three dots"), L("بجانب العنوان في أعلى الشاشة.", "Beside the address, at the top of the screen."), phone(bar(hit(ic("dotv"), "rd")) + grey(2))],
    [L("اختر التثبيت", "Choose Install"), L("اسمه في القائمة Install and create shortcut، وفي الهواتف الأقدم: إضافة إلى الشاشة الرئيسية. ثم اضغط تثبيت (Install).", "In the menu it is called Install and create shortcut, or Add to Home screen on older phones. Then press Install."), phone(`${grey(1)}${row("get", L("تثبيت", "Install"), 1)}${grey(1)}`)],
    last(L("تجد أيقونة CTRL على الشاشة الرئيسية أو بين التطبيقات.", "The CTRL icon is on your Home screen or among your apps.")), bells()
  ],
  chrome: () => [
    [L("افتح الموقع في Chrome", "Open the site in Chrome"), L("على ويندوز أو ماك، اكتب العنوان كما في الصورة وسجّل الدخول.", "On Windows or Mac, type the address you see here and sign in."), win(bar("") + grey(1))],
    [L("اضغط أيقونة التثبيت", "Press the install icon"), L("تظهر في آخر شريط العنوان، شاشة صغيرة مع سهم. إن لم تظهر: النقاط الثلاث، ثم Cast, save, and share، ثم Install page as app.", "It sits at the end of the address bar, a small screen with an arrow. If it isn't there: the three dots, then Cast, save, and share, then Install page as app."), win(bar(hit(ic("get"), "rd")) + grey(1))],
    [L("اضغط تثبيت", "Press Install"), L("يسألك المتصفح مرة واحدة، ثم يفتح كنترول في نافذة وحده.", "The browser asks once, then CTRL opens in its own window."), win(`<div class="dr"><img src="/icon-192.png" alt=""><span>CTRL</span></div><div class="dbt">${hit(L("تثبيت", "Install"), "pl")}</div>`)],
    pin(), bells()
  ],
  edge: () => [
    [L("افتح الموقع في Edge", "Open the site in Edge"), L("اكتب العنوان كما في الصورة وسجّل الدخول.", "Type the address you see here and sign in."), win(bar("") + grey(1))],
    [L("افتح قائمة المتصفح", "Open the browser's menu"), L("النقاط الثلاث في زاوية المتصفح، ثم More tools، ثم Apps. وأحياناً تظهر أيقونة التثبيت في شريط العنوان مباشرة.", "The three dots in the corner, then More tools, then Apps. Sometimes an install icon shows in the address bar itself."), win(bar(hit(ic("dots"), "rd")) + row("layers", "<bdi>More tools, Apps</bdi>"))],
    [L("ثبّت الموقع كتطبيق", "Install the site as an app"), L("اختر Install this site as an app ثم اضغط تثبيت (Install).", "Choose Install this site as an app, then press Install."), win(`${grey(1)}${row("get", "<bdi>Install this site as an app</bdi>", 1)}`)],
    pin(), bells()
  ],
  safari: () => [
    [L("افتح الموقع في Safari", "Open the site in Safari"), L("يحتاج macOS Sonoma أو أحدث. على الأقدم استعمل Chrome.", "It needs macOS Sonoma or later. On an older Mac, use Chrome."), win(bar("") + grey(1))],
    [L("اضغط زر المشاركة", "Press Share"), L("في شريط الأدوات أعلى النافذة، مربع يخرج منه سهم.", "In the toolbar at the top, the square with an arrow coming out."), win(bar(hit(ic("share"), "rd")) + grey(1))],
    [L("الإضافة إلى شريط الأيقونات", "Add to Dock"), L("اخترها من القائمة (Add to Dock)، ثم اضغط إضافة (Add).", "Choose it from the list, then press Add."), win(`${grey(1)}${row("dock", L("الإضافة إلى شريط الأيقونات", "Add to Dock"), 1)}`)],
    [L("افتحه من شريط الأيقونات", "Open it from the Dock"), L("تجد أيقونة CTRL في أسفل الشاشة. قد يطلب منك تسجيل الدخول مرة واحدة.", "The CTRL icon is at the bottom of the screen. It may ask you to sign in once."), win(`${grey(2)}<div class="dtk"><i></i><i></i>${hit('<img src="/icon-192.png" alt="">')}<i></i></div>`)], bells()
  ]
};
function pin() { return [L("ثبّته على شريط المهام", "Keep it on the taskbar"), L("والتطبيق مفتوح، اضغط أيقونته في أسفل الشاشة بالزر الأيمن واختر التثبيت على الشريط. يصير أمامك كل صباح.", "While it is open, right-click its icon at the bottom of the screen and choose to pin or keep it there. It waits for you every morning."), win(`${grey(2)}<div class="dtk"><i></i><i></i>${hit('<img src="/icon-192.png" alt="">')}<i></i></div>`)]; }
// English words inside an Arabic sentence stay in one piece, in their own order
const iso = (s) => (S.lang === "ar" ? s.replace(/[A-Za-z][A-Za-z ,]*[A-Za-z]/g, "\u2068$&\u2069") : s);
const now = () => (N.at === "pc" ? N.pc : N.at);
/* the tour goes through the steps of the device the person is holding */
export const guide = () => KINDS[mine === "pc" ? N.pc : mine]().map((x) => x.slice(0, 2).map(iso));
export const showMine = () => { if (N.at !== mine && /^#\/install/.test(location.hash)) { N.at = mine; refresh.page(); } N.at = mine; };
export const doorOpen = () => inApp() || !!mem("installed");

P.install = {
  title: () => L("تنزيل التطبيق", "Install the app"), load: async () => 1, view() {
    const done = inApp(), names = { chrome: "Chrome", edge: "Edge", safari: L("Safari على الماك", "Safari on a Mac") };
    return `<div class="nxt ins ${done ? "ok" : ""}"><div class="insh"><img src="/icon-192.png" alt="" width="72" height="72"><div><h2>${done ? L("أنت داخل التطبيق الآن", "You're in the app now") : L("كنترول على جهازك، بأيقونة وحده", "CTRL on your device, with its own icon")}</h2><p>${done ? L("لتنزيله على جهاز آخر، اختر الجهاز واتبع الخطوات.", "To install it on another device, choose the device and follow the steps.") : L("يفتح بضغطة، وتصلك إشعاراته. بدون متجر، ولا يأخذ مساحة تُذكر.", "It opens with one press and can notify you. No store, and it takes almost no space.")}</p></div></div>${N.ask && !done ? `<div class="acts">${btn("ins-now", "", `${icon("download")} ${L("تنزيل الآن", "Install now")}`, "p")}</div>` : ""}</div>
    <div class="insd" data-tour="ins-device">${seg("ins-at", [["pc", L("كمبيوتر", "Computer")], ["android", L("أندرويد", "Android")], ["ios", L("آيفون", "iPhone")]], N.at, L("الجهاز", "Device"))}${N.at === "pc" ? `<div class="chips" role="group" aria-label="${L("المتصفح", "Browser")}">${Object.entries(names).map(([k, x]) => `<button type="button" data-a="ins-pc" data-v="${k}" aria-pressed="${k === N.pc}">${x}</button>`).join("")}</div>` : ""}</div>
    <ol class="insl">${KINDS[now()]().map(([t, x, d], i) => `<li data-tour="ins-${i + 1}">${d}<div><b class="insn">${i + 1}</b><h3>${iso(t)}</h3><p>${iso(x)}</p></div></li>`).join("")}</ol>
    <p class="mute insf">${L("الأسماء بين قوسين هي نفسها إذا كان هاتفك بالإنكليزية. إذا اختلفت القائمة عندك قليلاً، ابحث عن كلمة تثبيت أو إضافة.", "Menus differ a little between versions. If yours looks different, look for the word Install or Add.")}</p>`;
  }
};
A["ins-at"] = (v) => { N.at = v; refresh.page(); }; A["ins-pc"] = (v) => { N.pc = v; refresh.page(); };
A["ins-now"] = async () => { const e = N.ask; if (!e) return refresh.page(); N.ask = null; e.prompt(); try { await e.userChoice; } catch {} refresh.page(); };
A["ins-no"] = () => { mem("install-later", Date.now() + 30 * 864e5); const e = $("inscard"); if (e) e.remove(); };
/* once on Today, for a device that does not have it yet */
export const installCard = () => (doorOpen() || Number(mem("install-later")) > Date.now() ? "" : `<div class="ask1" id="inscard"><img src="/icon-192.png" alt="" width="44" height="44"><div><b>${L("نزّل كنترول على جهازك", "Put CTRL on your device")}</b><p>${L("أيقونة وحده مثل أي تطبيق. الخطوات مع الصور.", "Its own icon, like any app. The steps have pictures.")}</p></div><a class="btn p" href="#/install">${L("كيف؟", "Show me")}</a>${btn("ins-no", "", L("ليس الآن", "Not now"))}</div>`);
