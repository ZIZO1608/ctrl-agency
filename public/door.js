/* Before the system opens: sign in, the code from a phone app, a forgotten password, joining with an invitation, and the first setup. */
import { S, $, L, esc, get, post, put, btn, fld, form, pair, check, icon, A, F, I, CR } from "/lib.js";
import { easy } from "/easy.js";
export const D = { at: "", enter() {}, clear() {}, lang() {}, step() {}, back() {}, fail() {} };
const T = { creds: null, link: null, key: "" };
// the key of an open link: survives a refresh of this tab, and is gone once it was used
const keep = (k) => { try { k ? sessionStorage.setItem("link", k) : ["link", "link-lang"].forEach((x) => sessionStorage.removeItem(x)); } catch {} };
const now = () => new Date(), tz = "Asia/Damascus", loc = () => (S.lang === "ar" ? "ar-SY-u-nu-latn" : "en-GB");
const time = () => now().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }), date = () => now().toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "long", timeZone: tz });
setInterval(() => { const c = $("dclk"); if (c && c.textContent !== time()) { c.textContent = time(); $("ddate").textContent = date(); } }, 5000);

/* the frame: the form on one side, the viewfinder on the other */
export function door(html, title, sub = "") {
  D.clear(); document.body.classList.add("plain"); for (const k of ["side", "top", "bot", "bars"]) $(k).innerHTML = ""; $("view").className = "view doorv";
  $("view").innerHTML = `<div class="door"><div class="dform"><div class="dtop"><span class="logo">CTRL</span><button type="button" class="btn" data-a="door-lang" lang="${L("en", "ar")}">${L("English", "العربية")}</button></div><div class="dbox"><h1 tabindex="-1" id="dh">${title}</h1>${sub ? `<p class="dsub">${sub}</p>` : ""}${html}</div><p class="dfoot">${L("كنترول، نظام إدارة الوكالة", "CTRL, agency management system")}</p></div><div class="dside" aria-hidden="true"><div class="vf">${CR}<span class="vt"><span><i class="rec"></i>${L("حلب", "Aleppo")}</span><bdi id="dclk">${time()}</bdi></span><b class="logo">CTRL</b><span class="vt"><span id="ddate">${date()}</span></span></div></div></div>`;
  document.title = `${$("dh").textContent} · CTRL`; if (D.shown) $("dh").focus({ preventScroll: true }); D.shown = true;   // a new screen is read out, the first one is not a surprise
}
/* a password field that can be shown, with a hint of how strong a new one is */
export function pass(name, label, ac, { fresh = false, hint = "" } = {}) {
  const h = fld(name, label, { type: "password", req: true, hint: fresh ? hint || L("8 أحرف على الأقل. ثلاث كلمات لا علاقة بينها أسهل للحفظ وأصعب للتخمين.", "8 characters or more. Three unrelated words are easy to remember and hard to guess.") : hint, ex: `autocomplete="${ac}" maxlength="200" ${fresh ? 'minlength="8" data-i="strong"' : ""}` });
  return h.replace(/(<input [^>]*>)/, `<span class="pw">$1<button type="button" class="ic" data-a="pw-show" aria-pressed="false" aria-label="${L("إظهار كلمة السر", "Show the password")}">${icon("eye")}</button></span>${fresh ? '<span class="str" data-n="0" role="status"><i></i><i></i><i></i><i></i><em></em></span>' : ""}`);
}
A["pw-show"] = (_, b) => { const i = b.parentElement.querySelector("input"), on = i.type === "password"; i.type = on ? "text" : "password"; b.setAttribute("aria-pressed", String(on)); b.innerHTML = icon(on ? "eye-off" : "eye"); i.focus(); };
I.strong = (el) => {
  const v = el.value, k = new Set(v.toLowerCase()).size, kinds = [/\p{L}/u, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(v)).length, n = !v ? 0 : v.length < 8 || k < 5 || easy(v, (el.form.elements.username || {}).value) ? 1 : v.length < 11 ? 2 + (kinds > 2 ? 1 : 0) : v.length < 15 && kinds < 2 ? 3 : 4;
  const s = el.closest(".fld").querySelector(".str"); s.dataset.n = n; const t = ["", L("قصيرة أو سهلة", "Too short or simple"), L("مقبولة", "Fair"), L("جيدة", "Good"), L("قوية", "Strong")][n]; if (s.lastElementChild.textContent !== t) s.lastElementChild.textContent = t;
};
const user = (v = "", ro = false) => fld("username", L("اسم المستخدم", "Username"), { v, req: true, ex: `autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" ${ro ? "readonly" : ""}` });
const codeBox = () => fld("code", L("الرمز", "Code"), { req: true, hint: L("6 أرقام من تطبيق الرموز. إن لم يكن الهاتف معك، اكتب أحد الرموز الاحتياطية.", "6 digits from your authenticator app. Without your phone, type one of your backup codes."), ex: 'autocomplete="one-time-code" inputmode="text" autocapitalize="none" spellcheck="false" dir="ltr" maxlength="12" class="code"' });
const home = (x) => `<p class="dback">${btn("door-home", "", x || L("الرجوع لتسجيل الدخول", "Back to sign in"), "txt1")}</p>`;

const SCREENS = {
  login: () => door(form("login", `${user(T.name || "")}${pass("password", L("كلمة السر", "Password"), "current-password")}<div class="drow">${check("keep", L("ابقَ مسجلاً على هذا الجهاز", "Keep me signed in"), T.keep !== 0)}${btn("door", "forgot", L("نسيت كلمة السر؟", "Forgot your password?"), "txt1")}</div>`, L("تسجيل الدخول", "Sign in")) + `<p class="dnote">${icon("shield-check", "sm")} ${L("الحسابات تفتحها إدارة الوكالة فقط.", "Accounts are opened by the agency's management.")}</p>`, L("تسجيل الدخول", "Sign in"), L("أدخل بيانات حسابك للمتابعة.", "Enter your account details to continue.")),
  code: () => { door(form("code", codeBox(), L("متابعة", "Continue")) + home(), L("التحقق بخطوتين", "Two-step sign-in"), L("كلمة السر صحيحة. بقيت خطوة واحدة.", "Your password is right. One more step.")); $("view").querySelector("[name=code]").focus(); },
  forgot: () => door(form("forgot", user(T.name || ""), L("إرسال الطلب", "Send request")) + home(), L("نسيت كلمة السر", "Forgot your password"), L("يصل طلبك إلى إدارة الوكالة، فترسل لك رابطاً لاختيار كلمة سر جديدة.", "Your request goes to the agency's management. They send you a link to choose a new one.")),
  sent: () => door(`<div class="dok">${icon("circle-check")}<p>${L("إن كان الحساب موجوداً، وصل الطلب إلى الإدارة. تابع واتساب، سيصلك الرابط من هناك.", "If the account exists, management has your request. Watch WhatsApp, the link comes from there.")}</p></div><p class="dnote">${L("لمدير النظام: إن لم يكن هناك مدير آخر، يُنشأ الرابط من السيرفر، والخطوات في ملف README.", "For the system manager: if there is no other one, the link is made on the server. The steps are in the README.")}</p>${home()}`, L("أُرسل الطلب", "Request sent")),
  link: () => { const u = T.link, j = u.kind === "join", ok = j ? L("بدء العمل", "Start") : L("حفظ والدخول", "Save and sign in"); door(form("link", `${user(u.username, true)}${pass("password", j ? L("اختر كلمة سر", "Choose a password") : L("كلمة السر الجديدة", "New password"), "new-password", { fresh: true })}${u.code ? codeBox() : ""}`, ok) + `<p class="dnote">${icon("shield-check", "sm")} ${L("كلمة السر لك وحدك، لا تراها الإدارة.", "Your password is yours alone. Management can't see it.")}</p>${home()}`, j ? L(`أهلاً ${esc(u.name.ar)}`, `Welcome, ${esc(u.name.en)}`) : L("كلمة سر جديدة", "New password"), j ? L("حسابك في كنترول جاهز. اختر كلمة سر وابدأ.", "Your CTRL account is ready. Choose a password and start.") : L("اختر كلمة سر جديدة. ستخرج باقي أجهزتك.", "Choose a new password. Your other devices get signed out.")); },
  dead: () => door(`<p class="dnote">${L("انتهت صلاحيته أو استُعمل من قبل. إن كنت اخترت كلمة سر، ادخل بها. وإلا اطلب رابطاً جديداً من الإدارة.", "It expired or was already used. If you chose a password, sign in with it. If not, ask management for a new link.")}</p>${home(L("الذهاب لتسجيل الدخول", "Go to sign in"))}`, L("الرابط لم يعد يعمل", "This link no longer works")),
  change: () => door(form("newpass", `${pass("current", L("كلمة السر المؤقتة", "Temporary password"), "current-password")}${pass("password", L("كلمة السر الجديدة", "New password"), "new-password", { fresh: true })}`, L("حفظ", "Save")), L("كلمة سر جديدة", "New password"), L("دخلت بكلمة سر مؤقتة. اختر كلمة سر خاصة بك.", "You used a temporary password. Choose your own.")),
  setup: () => door(form("setup", `${fld("code", L("رمز الإعداد", "Setup code"), { req: true, hint: L("الرمز الذي وضعته في إعدادات السيرفر.", "The one you set on the server."), ex: 'autocomplete="off" dir="ltr"' })}${pair(fld("name_ar", L("اسمك بالعربي", "Your name in Arabic"), { req: true }), fld("name_en", L("اسمك بالإنكليزي", "Your name in English"), { req: true }))}${user()}${pass("password", L("كلمة السر", "Password"), "new-password", { fresh: true })}`, L("إنشاء الحساب", "Create the account")), L("تجهيز النظام", "Set up the system"), L("هذا أول حساب، وهو مدير النظام. بعده تدعو الفريق.", "This first account is the system manager. After it you invite the team."))
};
export function doors(w) { D.at = w; SCREENS[w](); }
A.door = (w) => { const u = $("view").querySelector("[name=username]"); if (u) T.name = u.value.trim(); next(w); };
/* the screens after sign-in get their own step in the browser history, so Back returns to it instead of leaving the site */
const next = (w) => { T.step = 1; D.step(); doors(w); };
D.back = () => { T.step = 0; if (["forgot", "sent", "code"].includes(D.at)) { T.creds = null; doors("login"); } };
A["door-home"] = () => { if (T.step) return void history.back(); T.creds = T.link = null; T.key = ""; keep(""); if (location.hash) history.replaceState(history.state, "", "/"); return D.enter().catch(() => doors("login")); };
A["door-lang"] = () => {
  const old = {}; for (const e of $("view").querySelectorAll("form [name]")) old[e.name] = e.type === "checkbox" ? e.checked : e.value;
  S.lang = S.lang === "ar" ? "en" : "ar"; T.picked = 1; try { if (T.key) sessionStorage.setItem("link-lang", "1"); } catch {} D.lang(); if (!D.at) return location.reload(); doors(D.at); for (const e of $("view").querySelectorAll("form [name]")) if (e.name in old) { if (e.type === "checkbox") e.checked = old[e.name]; else { e.value = old[e.name]; if (e.dataset.i) I[e.dataset.i](e); } }
  $("view").querySelector("[data-a=door-lang]").focus();
};
// what the phone saved for weak internet belongs to whoever used it before
const into = async () => { T.creds = T.link = null; T.key = T.name = ""; T.step = 0; keep(""); try { await caches.delete("data"); } catch {}
  if (D.used) return location.reload();   // someone was here before: nothing of theirs stays in this page
  try { await D.enter(); } catch (e) { D.fail(e); } };   // already signed in: only opening failed, so trying again is a reload
F.login = async (b) => { T.name = b.username; T.keep = b.keep; const r = await post("/login", b); if (r.need) { T.creds = b; next("code"); return; } await into(); };
F.code = async (b) => { if (!T.creds) return doors("login"); await post("/login", { ...T.creds, code: b.code }); await into(); };
F.forgot = async (b) => { await post("/forgot", { username: b.username }); T.name = b.username; doors("sent"); };
F.setup = async (b) => { await post("/setup", b); await into(); };
F.newpass = async (b) => {
  try { await put("/me", b); } catch (e) {
    if (!e.status || e.status >= 500) { T.lost = 1; throw e; } if (!T.lost || e.code === "login") throw e;
    T.lost = 0; try { await get("/boot"); } catch { throw e; }   // the answer to the first try was lost: the new password is already saved
  }
  await into();
};
F.link = async (b) => {
  try { await post("/link/use", { token: T.key, password: b.password, code: b.code, ...(T.link.kind === "join" || T.picked ? { lang: S.lang } : {}) }); }
  catch (e) {
    if (e.code !== "link") { if (!e.status || e.status >= 500) T.lost = 1; throw e; }
    // the answer to an earlier try was lost on the way: the password may already be saved
    if (T.lost) { T.lost = 0; try { return await F.login({ username: T.link.username, password: b.password, keep: 1 }); } catch (x) { if (!x.status) { T.lost = 1; throw x; } } }
    return dead();
  }
  await into();
};
const dead = () => { T.key = ""; keep(""); doors("dead"); };
/* an invitation or a new-password link. Once the server has answered, the key leaves the address bar, so it isn't kept in the browser's history */
export const linkIn = () => { const m = /^#\/(join|reset)\/([\w-]{20,60})$/.exec(location.hash); return m && m[2]; };
export const keyIn = () => { try { return linkIn() || sessionStorage.getItem("link"); } catch { return linkIn(); } };
export async function openLink(key) {
  const clean = () => { if (linkIn()) history.replaceState(history.state, "", "/"); };
  try { T.link = await post("/link", { token: key }); } catch (e) { if (e.code !== "link") throw e; clean(); return dead(); }
  T.key = key; try { T.picked ||= sessionStorage.getItem("link-lang"); } catch {} keep(key); clean(); if (T.link.kind === "reset" && !T.picked) { S.lang = T.link.lang; D.lang(); } doors("link");
}
