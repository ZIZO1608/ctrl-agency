/* Days, hours and suggestions in CTRL's look. The browser's own field stays underneath and keeps the value, so forms work as before. */
import { S, L, esc, icon, fmt, today, addDays, addMonths, month, wd, plain } from "/lib.js";
const HOLD = "HTMLElement" in window && !!HTMLElement.prototype.showPopover, $1 = (s, e = document) => e.querySelector(s);
const fine = () => matchMedia("(pointer:fine)").matches, sheet = () => matchMedia("(max-width:820px)").matches, two = (n) => String(n).padStart(2, "0");
let now = null, swallow = false;
const text = (i, w) => (!i.value ? "" : i.type === "time" ? i.value : fmt(i.value, { ...(w > 185 ? { weekday: "short" } : {}), day: "numeric", month: w > 185 ? "long" : "short", ...(i.value.slice(0, 4) !== today().slice(0, 4) ? { year: "numeric" } : {}) }));
const paint = (i) => { const o = i.parentElement.querySelector("output"); const w = i.parentElement.clientWidth, k = `${i.value}|${S.lang}|${w > 185}`; if (o && o.dataset.k !== k) { o.dataset.k = k; o.innerHTML = "<span></span>"; o.firstChild.textContent = text(i, w) || (i.type === "time" ? "--:--" : L("اختر اليوم", "Choose a day")); o.classList.toggle("mute", !i.value); o.dir = i.type === "time" ? "ltr" : ""; } };
const all = () => document.querySelectorAll(".wn>input").forEach(paint);
// some fields are filled by the page itself (a template, another field), without an event
if (HOLD) { new MutationObserver(all).observe(document.documentElement, { childList: true, subtree: true }); setInterval(all, 400); addEventListener("input", all, true); }

const box = (home, cls, html, at, label) => { const el = document.createElement("div"), sh = sheet() && cls !== "sug"; el.className = `pk ${cls} ${sh ? "sheet" : ""}`; el.popover = cls === "sug" ? "manual" : "auto"; el.innerHTML = (sh ? `<div class="pkh"><b>${esc(label)}</b><button type="button" class="ic" data-w="x" aria-label="${L("إغلاق", "Close")}">${icon("x")}</button></div>` : "") + `<div class="wb">${html}</div>`; home.append(el); now = { el, at, sh, cls }; el.addEventListener("beforetoggle", (e) => { if (e.newState === "closed" && now && now.el === el) shutIt(); }); el.showPopover(); place(); return el; };
function place() {
  const n = now; if (!n) return; if (!n.at.isConnected) return shutIt(); const e = n.el, v = window.visualViewport;
  if (n.sh) { e.style.bottom = `${v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0}px`; e.style.maxHeight = `${Math.round((v ? v.height : innerHeight) * 0.85)}px`; return; }
  if (n.cls !== "sug") e.style.maxHeight = "";
  const r = n.at.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return shutIt(); const under = innerHeight - r.bottom - 14, over = r.top - 14, up = under < Math.min(e.scrollHeight, 420) && over > under;
  if (n.cls === "sug") e.style.width = `${r.width}px`; e.style.maxHeight = `${Math.min(n.cls === "sug" ? 260 : 420, up ? over : under)}px`; e.style.top = up ? "auto" : `${r.bottom + 5}px`; e.style.bottom = up ? `${innerHeight - r.top + 5}px` : "auto";
  const w = e.offsetWidth, x = document.documentElement.dir === "rtl" ? r.right - w : r.left; e.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, x))}px`;
}
function shutIt(back) { const n = now; if (!n) return; now = null; n.at.classList.remove("on"); try { n.el.hidePopover(); } catch { /* gone already */ } n.el.remove(); if (back && n.i && n.i.isConnected && fine()) n.i.focus({ preventScroll: true }); }
const put = (i, v, stay) => { if (i.value !== v) { i.value = v; for (const k of ["input", "change"]) i.dispatchEvent(new Event(k, { bubbles: true })); } paint(i); if (!stay) shutIt(true); };
const nameOf = (i) => (i.labels && i.labels[0] ? i.labels[0].textContent : i.getAttribute("aria-label") || "").trim();

/* ---- a month, Saturday first ---- */
function cal() {
  const n = now, i = n.i, a = `${n.m}-01`, from = addDays(a, -((wd(a) + 1) % 7)), t = today(), out = (d) => (i.min && d < i.min) || (i.max && d > i.max), rows = [];
  for (let k = 0; k < 42; k++) { const d = addDays(from, k); if (k >= 35 && d.slice(0, 7) !== n.m && k % 7 === 0) break; rows.push(`<button type="button" data-w="d" data-v="${d}" tabindex="${d === n.d ? 0 : -1}" class="${d.slice(0, 7) !== n.m ? "o" : ""} ${d === t ? "t" : ""}" ${d === i.value ? 'aria-current="date"' : ""} ${out(d) ? "disabled" : ""} aria-label="${fmt(d, { weekday: "long", day: "numeric", month: "long" })}">${Number(d.slice(8))}</button>`); }
  $1(".wb", n.el).innerHTML = `<div class="wh"><button type="button" class="ic" data-w="m" data-v="-1" aria-label="${L("الشهر السابق", "Previous month")}">${icon("chevron-left", "flip")}</button><b aria-live="polite">${month(n.m)}</b><button type="button" class="ic" data-w="m" data-v="1" aria-label="${L("الشهر التالي", "Next month")}">${icon("chevron-right", "flip")}</button></div>
    <div class="wd" aria-hidden="true">${Array.from({ length: 7 }, (_, k) => `<span>${fmt(addDays(from, k), { weekday: S.lang === "ar" ? "short" : "short" }).replace(/^ال/, "")}</span>`).join("")}</div><div class="wg">${rows.join("")}</div>
    <div class="wf">${[[0, L("اليوم", "Today")], [1, L("غداً", "Tomorrow")]].filter(([k]) => !out(addDays(t, k))).map(([k, x]) => `<button type="button" class="btn" data-w="d" data-v="${addDays(t, k)}">${x}</button>`).join("")}${!i.required && i.value ? `<button type="button" class="btn" data-w="c">${L("بدون يوم", "No day")}</button>` : ""}</div>`;
  if (n.go && fine()) { const b = $1(`.wg [data-v="${n.d}"]`, n.el); if (b) b.focus({ preventScroll: true }); } place();
}
/* ---- hours and minutes ---- */
function clockBox() {
  const n = now, [h, m] = n.t, ms = Array.from({ length: 12 }, (_, k) => k * 5); if (m !== null && m % 5) { ms.push(m); ms.sort((a, b) => a - b); }
  const col = (l, k, at, name) => `<div class="wc" role="group" aria-label="${name}">${l.map((x) => `<button type="button" data-w="${k}" data-v="${x}" aria-pressed="${x === at}">${two(x)}</button>`).join("")}</div>`;
  $1(".wb", n.el).innerHTML = `<div class="wq"><input type="text" inputmode="numeric" dir="ltr" maxlength="5" autocomplete="off" aria-label="${L("اكتب الوقت", "Type the time")}" placeholder="09:30" value="${h === null ? "" : `${two(h)}:${two(m || 0)}`}"><button type="button" class="btn p" data-w="ok">${L("تم", "Done")}</button></div><div class="wt" dir="ltr">${col(Array.from({ length: 24 }, (_, k) => k), "h", h, L("الساعة", "Hour"))}${col(ms, "n", m, L("الدقيقة", "Minute"))}</div>${!n.i.required && n.i.value ? `<div class="wf"><button type="button" class="btn" data-w="c">${L("بدون وقت", "No time")}</button></div>` : ""}`;
  n.el.querySelectorAll(".wc").forEach((c, k) => { const b = $1("[aria-pressed=true]", c) || (k ? null : $1('[data-v="9"]', c)); if (b) c.scrollTop = b.offsetTop - c.clientHeight / 2 + b.offsetHeight / 2; });
}
// 9, 930, 9:30 and 0930 are all understood
export const typed = (s) => { const d = String(s).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).trim(), m = d.match(/^(\d{1,2})[:.,\s](\d{1,2})$/) || d.match(/^(\d{1,2})(\d\d)$/) || d.match(/^(\d{1,2})()$/); if (!m) return null; const h = Number(m[1]), n = Number(m[2] || 0); return h < 24 && n < 60 ? `${two(h)}:${two(n)}` : null; };
function openIt(i) {
  if (now) shutIt(); if (i.disabled || i.readOnly) return; const w = i.parentElement, home = i.closest("dialog") || document.body, d = i.type === "date";
  box(home, d ? "wdt" : "wtm", "", w, nameOf(i)); w.classList.add("on"); now.i = i; now.go = true;
  if (d) { now.d = i.value || (i.min && i.min > today() ? i.min : today()); now.m = now.d.slice(0, 7); cal(); } else { const v = i.value.split(":"); now.t = i.value ? [Number(v[0]), Number(v[1])] : [null, null]; clockBox(); place(); if (fine()) $1("input", now.el).select(); }
}
const done = () => { const n = now, v = typed($1(".wq input", n.el).value); if (v) return put(n.i, v); if (!$1(".wq input", n.el).value && !n.i.required) return put(n.i, ""); $1(".wq input", n.el).setAttribute("aria-invalid", "true"); };
function press(b) {
  const n = now, k = b.dataset.w, v = b.dataset.v;
  if (k === "x") return shutIt(true); if (k === "d") return put(n.i, v); if (k === "c") return put(n.i, ""); if (k === "ok") return done();
  if (k === "m") { n.m = addMonths(n.m, Number(v)); n.d = `${n.m}-01`; n.go = false; cal(); const x = $1(`.wh [data-v="${v}"]`, n.el); if (x && fine()) x.focus(); return; }
  if (k === "s") { n.at.value = v; n.at.dispatchEvent(new Event("input", { bubbles: true })); return shutIt(); }
  // choosing the hour waits for the minutes, choosing the minutes ends it
  if (k === "h") { n.t = [Number(v), n.t[1] ?? 0]; put(n.i, n.t.map(two).join(":"), true); const y = [...n.el.querySelectorAll(".wc")].map((c) => c.scrollTop); clockBox(); n.el.querySelectorAll(".wc").forEach((c, j) => { if (!j) c.scrollTop = y[0]; }); return; }
  if (k === "n") return put(n.i, `${two(n.t[0] ?? 9)}:${two(Number(v))}`);
}

/* ---- suggestions under a text field you can also type in freely ---- */
function sug(i) {
  const l = document.getElementById(i.dataset.sug), q = plain(i.value), o = l ? [...l.options].map((x) => x.value).filter((x) => x && plain(x).includes(q) && x !== i.value).slice(0, 8) : [];
  if (!o.length) { if (now && now.cls === "sug") shutIt(); return; } const h = `<ul>${o.map((x) => `<li data-w="s" data-v="${esc(x)}"><span>${esc(x)}</span></li>`).join("")}</ul>`;
  if (now && now.at === i) { $1(".wb", now.el).innerHTML = h; return place(); } if (now) shutIt(); box(i.closest("dialog") || document.body, "sug", h, i, "");
}

if (HOLD) {
  addEventListener("pointerdown", (e) => { swallow = !!now && now.cls !== "sug" && !now.el.contains(e.target); if (now && now.cls === "sug" && now.el.contains(e.target)) e.preventDefault(); }, true);
  addEventListener("click", (e) => {
    if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); return shutIt(); } const t = e.target; if (!t.closest) return;
    if (now && now.el.contains(t)) { const b = t.closest("[data-w]"); if (b) { e.preventDefault(); e.stopImmediatePropagation(); press(b); } return; }
    const l = t.closest("label"), c = l && l.control; if (c && c.matches(".wn>input")) { e.preventDefault(); if (fine()) c.focus(); return; }
    const w = t.closest(".wn"); if (w) { e.preventDefault(); openIt($1("input", w)); }
  }, true);
  addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches("[data-sug]")) sug(e.target); }); addEventListener("focusout", (e) => { if (now && now.at === e.target) shutIt(); });
  addEventListener("input", (e) => { if (e.target.matches && e.target.matches("[data-sug]") && document.activeElement === e.target && e.isTrusted) sug(e.target); });
  addEventListener("keydown", (e) => {
    swallow = false; const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); }, k = e.key;
    if (!now) { if (e.target.matches && e.target.matches(".wn>input") && ["ArrowDown", "Enter", " ", "F4"].includes(k)) { stop(); openIt(e.target); } return; }
    if (now.cls === "sug") {
      const l = [...now.el.querySelectorAll("li")], a = l.findIndex((x) => x.classList.contains("at"));
      if (k === "Escape") { stop(); shutIt(); } else if (k === "ArrowDown" || k === "ArrowUp") { stop(); if (a >= 0) l[a].classList.remove("at"); const x = l[(a + (k === "ArrowDown" ? 1 : -1) + l.length + (a < 0 && k === "ArrowUp" ? 1 : 0)) % l.length]; x.classList.add("at"); x.scrollIntoView({ block: "nearest" }); } else if (k === "Enter" && a >= 0) { stop(); press(l[a]); } return;
    }
    if (k === "Escape") { stop(); return shutIt(true); } if (k === "Enter" && e.target.closest(".wq") && e.target.tagName === "INPUT") { stop(); return done(); }
    const g = now.i && now.i.type === "date" && e.target.closest(".wg"), rtl = document.documentElement.dir === "rtl" ? -1 : 1, by = { ArrowDown: 7, ArrowUp: -7, ArrowRight: rtl, ArrowLeft: -rtl }[k];
    if (g && by) { stop(); now.d = addDays(now.d, by); now.m = now.d.slice(0, 7); now.go = true; cal(); }
    const c = e.target.closest(".wc"); if (c && (k === "ArrowDown" || k === "ArrowUp")) { stop(); const n = k === "ArrowDown" ? e.target.nextElementSibling : e.target.previousElementSibling; if (n) n.focus(); }
  }, true);
  addEventListener("scroll", (e) => { if (now && !(e.target.nodeType === 1 && now.el.contains(e.target))) place(); }, true); addEventListener("resize", place); if (window.visualViewport) visualViewport.addEventListener("resize", place); addEventListener("popstate", () => shutIt());
}
