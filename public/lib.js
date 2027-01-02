/* Shared pieces of every screen: language, dates, money, forms, dialogs and calls to the server. */
import { icon } from "/icons.js";
export { icon };
export const S = { boot: null, lang: localStorage.getItem("lang") === "en" ? "en" : "ar", old: "", dirty: false };
export const $ = (id) => document.getElementById(id);
export const L = (ar, en) => (S.lang === "ar" ? ar : en);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/* what this person may open: one of these switches is enough. The server checks the same on every request */
export const can = (...k) => !!S.boot && k.some((x) => S.boot.user.can.includes(x));
export const dev = () => can("dev");
const all1 = (s) => s.split("+").every((k) => can(...k.split("|")));
export const mayGo = (h) => { const [n, ...a] = h.replace(/^#\/?/, "").split("/"), p = P[n]; return !p || ((!p.need || can(...p.need.split("|"))) && (!p.may || p.may(...a))); };
/* a button that leads to a part this person can't open is taken out, and a link to it becomes plain text */
// tasks and shoots open for whoever works on them or has their switch. In lists that show other people's, the row stays without a link
const OPENS = { task: ["tasks"], shoot: ["shoots", "money"] };
export const to = (k, i, mine) => (mine || can(...OPENS[k]) ? `href="#/${k}/${i}"` : "");
const DOES = { money: "inv inv-new inv-monthly pay-new exp-new tr-new rep-edit charge-ok charge-no charge-inv ph-pay ses-fee sess-undo", prices: "lead-prop prop prop-new con con-new ask-offer calc-prop print-prop", shoots: "shoot-new shoot-on shoot-edit shoot-cancel shoot-undo board-send board-off sheet-out sheet-edit", plan: "wr-cal ci-new", clients: "client-new client-edit ask-open rate-ask link-new", tasks: "client-send task-del", team: "award ch-new ch-edit", settings: "task-tpl tpl-new", "settings+prices": "item" };
const NEED = Object.fromEntries(Object.entries(DOES).flatMap(([k, l]) => l.split(" ").map((a) => [a, k])));
export function fit(el) {
  if (!S.boot || !el) return; for (const e of el.querySelectorAll("[data-a]")) { const n = NEED[e.dataset.a]; if (n && !all1(n)) { if (e.matches(".lk,.lk2,button.r")) { const s = document.createElement("span"); s.className = e.className.replace(/\blk2?\b/, ""); s.innerHTML = e.innerHTML; e.replaceWith(s); } else e.remove(); } }
  for (const e of el.querySelectorAll('a[href^="#/"]')) if (!mayGo(e.getAttribute("href"))) { if (e.classList.contains("btn")) e.remove(); else e.removeAttribute("href"); }
}
export const two = (s) => { const p = String(s || "").split("|"); return p.length > 1 ? p[S.lang === "ar" ? 0 : 1] : p[0]; };

/* ---- server ---- */
export class Oops extends Error { constructor(m, code, status) { super(m); this.code = code; this.status = status; } }
const offline = () => new Oops(L("انقطع الإنترنت قبل أن يصل الجواب. جرّب مرة ثانية.", "The internet dropped before the answer came. Try again."), "offline", 0);
export const hooks = { login() {}, net() {}, opened() {}, closed() {}, go() {} };
async function read(r) {
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 && j.error === "login") { hooks.login(); throw new Oops(L("سجّل الدخول من جديد", "Sign in again"), "login", 401); }
  throw new Oops(two(j.error) || L("حدث خطأ", "Something went wrong"), j.code, r.status);
}
export async function api(method, url, body) {
  let r;
  try { r = await fetch("/api" + url, { method, headers: method === "GET" ? {} : { "x-ctrl": "1", "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body || {}) }); }
  catch { if (method === "GET") hooks.net(false); throw method === "GET" ? new Oops(L("لا يوجد اتصال بالإنترنت", "No internet connection"), "offline", 0) : offline(); }
  if (method === "GET") hooks.net(!r.headers.get("x-old"), r.headers.get("x-saved"));
  return read(r);
}
export const get = (u) => api("GET", u), post = (u, b) => api("POST", u, b), put = (u, b) => api("PUT", u, b), del = (u) => api("DELETE", u);
S.sends = 0;   // files on their way: the page must not reload itself meanwhile
export function upload(url, file, onPart, name = file.name || "file", type = file.type) {
  S.sends++; return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open("POST", "/api" + url); x.setRequestHeader("x-ctrl", "1"); x.setRequestHeader("x-name", encodeURIComponent(name)); x.setRequestHeader("Content-Type", type || "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable && onPart) onPart(e.loaded / e.total); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} if (x.status === 401) hooks.login(); x.status < 300 ? ok(j) : no(new Oops(two(j.error) || L("لم يُرفع الملف", "The file wasn't uploaded"), j.code, x.status)); };
    x.onerror = () => no(offline()); x.send(file);
  }).finally(() => { S.sends--; });
}

/* photos are made smaller on the phone before they travel: quick on weak internet, and the place they were taken is left out */
export async function shrink(file, max, square = false) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return file;
  try {
    const b = await createImageBitmap(file), side = Math.min(b.width, b.height), w = square ? side : b.width, h = square ? side : b.height, k = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, (b.width - w) / 2, (b.height - h) / 2, w, h, 0, 0, c.width, c.height); b.close();
    return (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86))) || file;
  } catch { return file; }
}
/* pictures, videos and documents as small squares. `del` adds a remove button to the ones you may remove */
export const tiles = (l, del) => `<div class="fl">${l.map((f) => `<div class="tile"><a href="/api/files/${f.id}" target="_blank" rel="noopener" aria-label="${esc(f.name)}">${f.mime.startsWith("image/") ? `<img src="/api/files/${f.id}" alt="" loading="lazy">` : f.mime.startsWith("video/") ? `<video src="/api/files/${f.id}#t=0.1" preload="metadata" muted playsinline></video>` : `<span class="doc">${icon("file-text")}<bdi>${esc(f.name)}</bdi></span>`}</a>${del && del(f) ? `<button type="button" class="tdel" data-a="tile-del" data-v="${f.id}" aria-label="${esc(`${L("حذف", "Remove")} ${f.name}`)}">${icon("x", "sm")}</button>` : ""}</div>`).join("")}</div>`;
export const picker = (i, label, ic, accept, many = true, c = "") => `<label class="btn pick ${c}">${icon(ic)}<span>${label}</span><input type="file" ${many ? "multiple" : ""} data-i="${i}" accept="${accept}"></label>`;

/* ---- dates and numbers ---- */
const loc = () => (S.lang === "ar" ? "ar-SY-u-nu-latn" : "en-GB");
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Damascus" });
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const addMonths = (m, n) => { const x = new Date(m + "-15T12:00:00Z"); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 7); };
export const wd = (d) => new Date(d + "T12:00:00Z").getUTCDay();
export const fmt = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString(loc(), { timeZone: "UTC", ...o });
export const day = (d) => {
  if (!d) return ""; const n = Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
  if (n === 0) return L("اليوم", "Today"); if (n === 1) return L("غداً", "Tomorrow"); if (n === -1) return L("أمس", "Yesterday");
  if (n > 1 && n < 7) return fmt(d, { weekday: "long" });
  return fmt(d, { day: "numeric", month: "short", ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: "numeric" } : {}) });
};
export const month = (m) => fmt(m + "-15", { month: "long", year: "numeric" });
export const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Damascus" });
export const stamp = (t) => { const d = new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Damascus" }); return `${d === today() ? "" : day(d) + " "}<bdi>${clock(t)}</bdi>`; };
export const usd = (c) => (c < 0 ? "-$" : "$") + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const m$ = (c) => `<bdi>${usd(c)}</bdi>`;
export const cash = (cur, a) => `<bdi dir="ltr">${cur === "USD" ? usd(a) : (a / 100).toLocaleString("en-US")}</bdi>${cur === "USD" ? "" : "\u00a0" + L("ل.س", "SYP")}`;
export const hrs = (h) => { const m = Math.round(h * 60); return `<bdi dir="ltr">${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}</bdi>`; };

/* ---- names ---- */
export const KIND = () => ({ post: L("بوست", "Post"), reel: L("ريل", "Reel"), story: L("ستوري", "Story"), design: L("تصميم", "Design"), print: L("مطبوعات", "Print"), other: L("عمل آخر", "Other") });
/* work that is not a task, and the name of any piece of work */
export const WHAT = () => ({ meeting: L("اجتماع", "Meeting"), client: L("تواصل مع زبون", "Talking to a client"), prep: L("تجهيز وديكور", "Preparation and decor"), print: L("متابعة طباعة", "Print follow-up"), admin: L("ترتيب وإدارة", "Office work"), other: L("عمل آخر", "Other work") });
export const workName = (e) => e.title || WHAT()[e.what] || "";
export const STAGE = () => [L("ريفرنس", "Reference"), L("قيد العمل", "In progress"), L("مراجعة", "Review"), L("عند الزبون", "With client"), L("منتهي", "Done")];
export const JOB = () => ({ photographer: L("تصوير", "Photography"), editor: L("مونتاج", "Editing"), designer: L("تصميم", "Design"), social: L("سوشال ميديا", "Social media") });
export const user = (i) => { const u = S.boot.users.find((x) => x.id === i); return u ? u.name[S.lang] : ""; };
export const clients = (own) => S.boot.clients.filter((c) => c.active || c.id === Number(own)).map((c) => [c.id, c.name]);
export const clientOf = (i) => S.boot.clients.find((x) => x.id === i);
/* n days from today, moved off the agency's days off (only management has the list) */
export const workday = (n) => { const off = (S.boot.settings && S.boot.settings.off_days) || [5]; let d = addDays(today(), n); for (let k = 0; k < 7 && off.includes(wd(d)); k++) d = addDays(d, 1); return d; };
/* past its day, and not waiting for something from outside */
export const isLate = (t) => (t.stage ?? 0) < 4 && !t.hold && t.due < today();
export const people = () => S.boot.users.filter((u) => u.active);

/* ---- faces: every client keeps one colour and letter on all screens, every person a round one ---- */
const COMMON = /^(كافيه|كافي|مطعم|مقهى|عيادة|بوتيك|صالون|محل|محلات|شركة|مكتب|مركز|معرض|متجر|دكتور|دكتورة|د\.|cafe|restaurant|clinic|boutique|salon|shop|the|dr\.?)\s+/i;
const letter = (n) => { const t = String(n || "").trim().replace(COMMON, "").replace(/^ال(?=\S{2})/, ""); const l = Array.from((t || String(n || "?")).replace(/[\u064B-\u065F\u0670]/g, "").split(/\s+/)[0]); return esc((l[0] || "?").toUpperCase() + (l[1] || "")); };
export const hue = (i) => `h${(Number(i) || 0) % 9}`;
export const mark = (i, name, c = "") => `<i class="mk ${hue(i)} ${c}" aria-hidden="true">${letter(name ?? (clientOf(i) || {}).name)}</i>`;
const shot = (i) => { const u = S.boot.users.find((x) => x.id === i); return u && u.photo ? `<img src="/api/people/${u.id}/photo?v=${u.photo}" alt="" draggable="false">` : ""; };
export const face = (i, c = "") => `<i class="mk p ${hue(i)} ${c}" aria-hidden="true">${letter(user(i))}${shot(i)}</i>`;
export const faces = (l) => `<span class="fcs">${l.map((i) => face(i)).join("")}</span>`;
const KI = { post: "image", reel: "clapperboard", story: "smartphone", design: "pen-tool", print: "printer", other: "layers" };
export const kico = (k, c = "sm") => icon(KI[k] || "layers", c);
export const tmark = (t) => (t.client_id ? mark(t.client_id, t.client) : `<i class="mk n" aria-hidden="true">${kico(t.kind)}</i>`);
/* camera corners around the one thing that matters on a screen */
export const CR = '<i class="cr" aria-hidden="true"></i>';
/* a package as film frames: one frame for each piece, filled when used */
export const frames = (a, n) => `<span class="frs ${a > n ? "over" : ""}" aria-hidden="true">${Array.from({ length: Math.max(n, Math.min(a, 24)) }, (_, i) => `<i class="${i < a ? "on" : ""} ${i >= n ? "x" : ""}"></i>`).join("")}</span>`;
/* Arabic counts have their own words for one, two and a few */
export const count = (n, one, two, few, many, en, ens) => L(n === 1 ? one : n === 2 ? two : `<bdi>${n}</bdi> ${n % 100 > 2 && n % 100 < 11 ? few : n % 100 < 3 ? many.replace(/اً/g, "") : many}`, `<bdi>${n}</bdi> ${n === 1 ? en : ens}`);

/* ---- building blocks ---- */
export const btn = (a, v, x, c = "", ex = "") => `<button type="button" class="btn ${c}" data-a="${a}" data-v="${esc(v)}" ${ex}>${x}</button>`;
export const ib = (a, v, ic, label, c = "") => `<button type="button" class="ic ${c}" data-a="${a}" data-v="${esc(v)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(ic)}</button>`;
export const kv = (a, b) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`;
/* a whole page with nothing on it yet: what it is for, and the one thing to do */
export const blank = (ic, title, text, act = "") => `<div class="blk"><span class="bp">${icon(ic)}</span><b>${title}</b><p>${text}</p>${act}</div>`;
export const none = (t) => `<li class="r mute">${t}</li>`;
export const list = (rows, empty) => `<ul class="list">${rows.length ? rows.join("") : none(empty)}</ul>`;
export const opts = (a, v) => a.map(([k, x]) => `<option value="${esc(k)}"${String(k) === String(v ?? "") ? " selected" : ""}>${esc(x)}</option>`).join("");
/* a dropdown: the browser's own <select> holds the value, pick.js opens the list in CTRL's look */
export const sel = (at, html, c = "") => `<span class="dd ${c}"><select ${at}>${html}</select>${icon("chevron-down", "sm")}</span>`;
// أ إ آ are typed as ا, and ة as ه; marks over the letters don't count
export const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u064B-\u065F\u0670\u0300-\u036f\u0640]/g, "").replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064a");
let nid = 0;
export function fld(name, label, { v = "", type = "text", req = false, hint = "", ex = "", rows = 0, options = null, blank = null } = {}) {
  const id = `f${++nid}`, at = `id="${id}" name="${name}" ${req ? "required" : ""} ${hint ? `aria-describedby="${id}h"` : ""} ${ex}`;
  const num = type === "money" || type === "num";
  const input = options ? sel(at, `${blank === null ? "" : `<option value="">${esc(blank)}</option>`}${opts(options, v)}`)
    : rows ? `<textarea ${at} rows="${rows}">${esc(v)}</textarea>`
      : `<input ${at} type="${num ? "number" : type}" ${num ? `inputmode="decimal" min="0" step="any"` : ""} ${["url", "email", "tel", "password"].includes(type) || name === "username" ? 'dir="ltr"' : ""} value="${esc(v ?? "")}">`, shown = type === "date" || type === "time" ? `<span class="wn">${input}<output aria-hidden="true"></output>${icon(type === "date" ? "calendar" : "timer", "sm")}</span>` : input;
  return `<div class="fld"><label for="${id}">${label}</label>${shown}${hint ? `<small id="${id}h">${hint}</small>` : ""}</div>`;
}
export const pair = (...x) => `<div class="pair">${x.join("")}</div>`;
export const check = (name, label, on, value = "1") => `<label class="chk"><input type="checkbox" name="${name}" value="${value}" ${on ? "checked" : ""}> <span>${label}</span></label>`;
export const seg = (a, items, cur, label = "") => `<div class="seg" role="group" ${label ? `aria-label="${esc(label)}"` : ""}>${items.map(([v, x]) => `<button type="button" data-a="${a}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${x}</button>`).join("")}</div>`;
export const tabs = (base, items, cur) => `<nav class="tabs">${items.filter(([v]) => mayGo(`#/${base}/${v}`)).map(([v, x]) => `<a href="#/${base}/${v}" data-tour="tab-${v}" ${v === cur ? 'aria-current="page"' : ""}>${x}</a>`).join("")}</nav>`;
export const monthNav = (base, m, ex = "") => `<div class="mnav"><a class="ic" href="#/${base}/${addMonths(m, -1)}" aria-label="${L("الشهر السابق", "Previous month")}">${icon("chevron-left", "flip")}</a><b>${month(m)}</b><a class="ic" href="#/${base}/${addMonths(m, 1)}" aria-label="${L("الشهر التالي", "Next month")}">${icon("chevron-right", "flip")}</a>${ex}</div>`;
export const bar = (a, b) => `<div class="pg"><bdi dir="ltr">${b ? `${a}/${b}` : a}</bdi>${b && b <= 16 ? frames(a, b) : b ? `<i style="--w:${Math.min(100, (a / b) * 100)}%" class="${a > b ? "over" : ""}"></i>` : ""}</div>`;
export const table = (heads, rows, empty) => rows.length ? `<div class="tw"><table><thead><tr>${heads.map((h) => (Array.isArray(h) ? `<th class="${h[1]}">${h[0]}</th>` : `<th>${h}</th>`)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>` : `<p class="mute">${empty}</p>`;
export const link = (url, t) => (/^https?:\/\//.test(url || "") ? `<a class="lk2" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t || `<bdi>${esc(url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60))}</bdi>`} ${icon("external-link", "sm")}</a>` : "");
/* text people typed, with its links made tappable */
export const rich = (s) => esc(s).replace(/https?:\/\/(?:&#38;|[^\s&])+/g, (u) => { const x = u.match(/[.,،;:!?)\]]+$/), h = x ? u.slice(0, -x[0].length) : u; return `<a class="lk2" href="${h}" target="_blank" rel="noopener noreferrer"><bdi>${h.replace(/^https?:\/\/(www\.)?/, "")}</bdi></a>${x ? x[0] : ""}`; });
export const wa = (phone, text) => { let p = String(phone || "").replace(/[^\d+]/g, ""); if (p.startsWith("+")) p = p.slice(1); else if (p.startsWith("00")) p = p.slice(2); else if (p.startsWith("09")) p = "963" + p.slice(1); return `https://wa.me/${p}?text=${encodeURIComponent(text)}`; };
export const site = () => (S.boot && S.boot.url) || location.origin;

/* ---- messages and dialogs ---- */
let tt; export const toast = (m, bad) => { const t = $("toast"); t.innerHTML = `<i class="${bad ? "no" : ""}">${icon(bad ? "x" : "check", "sm")}</i>${esc(m)}`; t.classList.add("on"); if (t.showPopover) { if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); } /* above an open dialog */ clearTimeout(tt); tt = setTimeout(() => { t.classList.remove("on"); if (t.hidePopover && t.matches(":popover-open")) t.hidePopover(); }, 4500); };
let lastFocus = null;
export function dlg(title, html, { wide = false, tools = "", cls = "" } = {}) {
  const d = $("dlg"), next = d.open; if (!next) lastFocus = document.activeElement;
  d.className = cls || (wide ? "wide" : ""); d.innerHTML = `<div class="hd"><h2 id="dt" tabindex="-1" autofocus>${title}</h2><span class="tools">${tools}${ib("close", "", "x", L("إغلاق", "Close"))}</span></div><div class="bd">${html}</div>`;
  fit(d); S.dirty = false; S.pop = ""; if (!d.open) d.showModal(); hooks.opened(); d.scrollTop = 0; if (next) $("dt").focus({ preventScroll: true });   // the next step of an open window is read out too
}
export const closed = { fn: null };
export function shut() { const d = $("dlg"), was = d.open; if (was) { d.close(); // it slides away, and nothing in it answers any more
    for (const e of d.querySelectorAll("[id]:not(#ping,#ping *)")) e.removeAttribute("id"); for (const v of d.querySelectorAll("video,audio")) v.pause(); const old = d.firstChild; setTimeout(() => { if (!d.open && d.firstChild === old) d.innerHTML = ""; }, 200); } else d.innerHTML = ""; S.dirty = false; if (was) hooks.closed(); if (closed.fn) { const f = closed.fn; closed.fn = null; f(); } if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }
export const form = (name, html, ok, more = "") => `<form data-f="${name}" novalidate>${html}<p class="err" role="alert" hidden></p><div class="acts"><button class="btn p">${ok}</button>${more}</div></form>`;
/* yes/no question; with `reason` it also asks for a sentence and returns it */
export function ask(text, ok, { reason = "", danger = false, max = 300, v = "", keep = null } = {}) {
  return new Promise((done) => {
    const d = $("ask"); d.innerHTML = `<form method="dialog"><h2 id="at">${text}</h2>${reason ? `<div class="fld"><label for="ar">${reason}</label><textarea id="ar" rows="${max > 300 ? 4 : 2}" maxlength="${max}" dir="auto" required>${esc(v)}</textarea></div>` : ""}<div class="acts"><button value="y" class="btn ${danger ? "danger" : "p"}">${ok}</button><button value="" class="btn" formnovalidate>${L("رجوع", "Back")}</button></div></form>`;
    d.onclose = () => { const r = reason && $("ar") ? $("ar").value.trim() : true; const y = d.returnValue === "y", old = d.firstChild; for (const e of d.querySelectorAll("[id]")) e.removeAttribute("id"); setTimeout(() => { if (!d.open && d.firstChild === old) d.innerHTML = ""; }, 200); done(y ? r : false); };
    d.returnValue = ""; d.showModal(); if (keep && $("ar")) $("ar").oninput = (e) => keep(e.target.value);
  });
}
export async function copy(t) { try { await navigator.clipboard.writeText(t); toast(L("تم النسخ", "Copied")); } catch { await ask(`<bdi class="sel">${esc(t)}</bdi>`, L("تم", "Done")); } }

/* ---- registry: pages add their buttons, forms and live fields here ---- */
export const A = {}, F = {}, I = {}, P = {};
// what was typed after pressing send, while the answer was on its way
export const rest = (now, sent) => (now === sent ? "" : now.startsWith(sent) ? now.slice(sent.length).trimStart() : now);
export const go = (h) => hooks.go(h);
export const refresh = { page() {}, boot() {} };
