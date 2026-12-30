/* The list of a dropdown, in CTRL's look. The browser's <select> stays underneath and keeps the value, so forms work as before. */
import { S, $, L, esc, icon, mark, face, plain } from "/lib.js";
let now = null, swallow = false, uid = 0;
const HOLD = "HTMLElement" in window && !!HTMLElement.prototype.showPopover;   // an old browser keeps its own list
const fine = () => matchMedia("(pointer:fine)").matches, sheet = () => matchMedia("(max-width:820px)").matches;
if (HOLD) document.documentElement.classList.add("pop");
// the page may have been drawn again while the list was open: use the dropdown that took its place
const real = (n) => (n.s.isConnected ? n.s : (n.s.id && $(n.s.id)) || [...n.home.querySelectorAll("select")].find((x) => n.s.name && x.name === n.s.name) || null);
const pic = (s, v) => { const k = s.dataset.k || s.name, i = Number(v); if (!i) return ""; return /^client/.test(k) ? mark(i) : /^(person|assignee_id|editor_id|holder_id|payee_id|from_id|to_id|user_id)$/.test(k) && S.boot.users.some((u) => u.id === i) ? face(i) : ""; };
const nameOf = (s) => (s.labels && s.labels[0] ? s.labels[0].textContent : s.getAttribute("aria-label") || "").trim();

function rows() {
  const n = now, w = plain(n.q ? n.q.value : "").split(/\s+/).filter(Boolean); n.rows = n.all.filter((x) => w.every((y) => x.p.includes(y)));
  n.at = w.length ? 0 : Math.max(0, n.rows.findIndex((x) => x.on));
  n.ul.innerHTML = n.rows.map((x, i) => `<li role="option" id="${n.id}-${i}" data-n="${i}" aria-selected="${x.on}" ${x.off ? 'aria-disabled="true"' : ""} class="${x.v === "" ? "mute" : ""}">${x.pic}<span>${esc(x.t)}</span>${x.on ? icon("check", "sm") : ""}</li>`).join("") || `<li class="no" role="presentation">${L("لا توجد نتيجة", "Nothing found")}</li>`;
  spot(true);
}
function spot(show) {
  const n = now; n.ul.querySelectorAll("[data-n]").forEach((x, i) => x.classList.toggle("at", i === n.at)); const l = n.rows[n.at] ? `${n.id}-${n.at}` : "";
  for (const x of [n.ul, n.q]) if (x) { if (l) x.setAttribute("aria-activedescendant", l); else x.removeAttribute("aria-activedescendant"); }
  const e = l && $(l); if (e && show) { const t = e.offsetTop, h = e.offsetHeight, b = n.ul; if (t < b.scrollTop) b.scrollTop = t - 6; else if (t + h > b.scrollTop + b.clientHeight) b.scrollTop = t + h - b.clientHeight + 6; }
}
const step = (d) => { const n = now, c = n.rows.length; if (!c) return; let i = n.at; for (let k = 0; k < c; k++) { i = Math.min(c - 1, Math.max(0, i + d)); if (!n.rows[i].off) break; d = Math.sign(d); } if (!n.rows[i].off) n.at = i; spot(true); };
function place() {
  const n = now; if (!n) return; const s = real(n); if (!s) return close(); const e = n.el, v = window.visualViewport;
  if (n.sheet) { const up = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0; e.style.bottom = `${up}px`; e.style.maxHeight = `${Math.round((v ? v.height : innerHeight) * 0.78)}px`; return; }
  const r = s.closest(".dd").getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return close();
  const under = innerHeight - r.bottom - 14, over = r.top - 14, up = under < Math.min(e.scrollHeight, 250) && over > under;
  e.style.minWidth = `${r.width}px`; e.style.maxHeight = `${Math.min(340, up ? over : under)}px`; e.classList.toggle("up", up);
  if (up) { e.style.top = "auto"; e.style.bottom = `${innerHeight - r.top + 5}px`; } else { e.style.bottom = "auto"; e.style.top = `${r.bottom + 5}px`; }
  const wide = e.offsetWidth, x = document.documentElement.dir === "rtl" ? r.right - wide : r.left; e.style.left = `${Math.min(innerWidth - wide - 8, Math.max(8, x))}px`;
}
export function close(back) {
  const n = now; if (!n) return; now = null; const s = real(n), w = s && s.closest(".dd");
  if (w) w.classList.remove("on"); if (n.w.isConnected) n.w.classList.remove("on"); try { n.el.hidePopover(); } catch { /* gone already */ } n.el.remove();
  if (s && back && (fine() || n.keys)) s.focus({ preventScroll: true });
}
function take(i) {
  const n = now, x = n.rows[i]; if (!x || x.off) return; const s = real(n), was = s && s.value; close(true);
  if (!s || was === x.v) return; s.value = x.v; for (const k of ["input", "change"]) s.dispatchEvent(new Event(k, { bubbles: true }));
}
function open(s, keys) {
  if (now) close(); if (s.disabled) return; const w = s.closest(".dd"), home = s.closest("dialog") || document.body, id = `pk${++uid}`, el = document.createElement("div"), name = nameOf(s), sh = sheet();
  const all = [...s.options].map((o) => ({ v: o.value, t: o.textContent, p: plain(o.textContent), on: o.selected, off: o.disabled, pic: pic(s, o.value) }));
  const only = all.every((x) => x.v === ""), much = all.length > 8;
  el.className = `pk ${sh ? "sheet" : ""}`; el.popover = "auto";
  el.innerHTML = `${sh ? `<div class="pkh"><b>${esc(name)}</b><button type="button" class="ic" data-pk="x" aria-label="${L("إغلاق", "Close")}">${icon("x")}</button></div>` : ""}${much ? `<div class="pkq">${icon("search", "sm")}<input type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}" aria-label="${L("بحث", "Search")}" placeholder="${L("بحث", "Search")}" autocomplete="off" spellcheck="false" enterkeyhint="done"></div>` : ""}<ul role="listbox" id="${id}" tabindex="-1" aria-label="${esc(name)}"></ul>${only ? `<p class="pkn">${s.dataset.none ? esc(s.dataset.none) : L("لا يوجد شيء للاختيار بعد", "Nothing to choose from yet")}${s.dataset.go ? ` <a class="lk2" href="${esc(s.dataset.go)}">${L("إضافة", "Add")}</a>` : ""}</p>` : ""}`;
  now = { s, w, el, home, id, all, rows: all, at: 0, sheet: sh, keys, ul: el.querySelector("ul"), q: el.querySelector("input"), typed: "", last: 0 };
  home.append(el); el.addEventListener("beforetoggle", (e) => { if (e.newState === "closed" && now && now.el === el) close(); });
  el.showPopover(); w.classList.add("on"); rows(); place(); spot(true); ((fine() && now.q) || now.ul).focus({ preventScroll: true });
}

if (HOLD) {
  addEventListener("pointerdown", (e) => { swallow = !!now && !now.el.contains(e.target); }, true);
  // a tap outside only closes the list, it doesn't press what is under it
  addEventListener("click", (e) => {
    if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); return close(); }
    const t = e.target; if (!t.closest) return;
    if (now && now.el.contains(t)) { const o = t.closest("[data-n]"); if (o) { e.stopImmediatePropagation(); take(Number(o.dataset.n)); } else if (t.closest("[data-pk]")) { e.stopImmediatePropagation(); close(true); } else if (t.closest("a")) close(); return; }
    const l = t.closest("label"), c = l && l.control; if (c && c.matches(".dd select")) { e.preventDefault(); if (fine()) c.focus(); return; }
    const w = t.closest(".dd"); if (w) { e.preventDefault(); const s = w.querySelector("select"); if (fine()) s.focus({ preventScroll: true }); open(s, e.detail === 0); }
  }, true);
  addEventListener("pointermove", (e) => { const o = now && e.pointerType !== "touch" && e.target.closest && e.target.closest(".pk [data-n]"); if (o && Number(o.dataset.n) !== now.at) { now.at = Number(o.dataset.n); spot(); } });
  addEventListener("keydown", (e) => {
    swallow = false; const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (!now) { if (e.target.matches && e.target.matches(".dd select") && !e.ctrlKey && !e.metaKey && ["ArrowDown", "ArrowUp", "Enter", " ", "F4"].includes(e.key)) { stop(); open(e.target, true); } return; }
    if (!now.el.isConnected) return close(); if (e.isComposing) return;
    const k = e.key, q = now.q && document.activeElement === now.q;
    if (k === "Escape") { stop(); return close(true); }
    if (k === "Tab") return close(true);   // the browser then moves on from the dropdown itself
    if (k === "ArrowDown" || k === "ArrowUp") { stop(); return e.altKey ? close(true) : step(k === "ArrowDown" ? 1 : -1); }
    if (k === "PageDown" || k === "PageUp") { stop(); return step(k === "PageDown" ? 7 : -7); }
    if (!q && (k === "Home" || k === "End")) { stop(); return step(k === "End" ? 1e4 : -1e4); }
    if (k === "Enter" || (k === " " && !q && Date.now() - now.last > 700)) { if (e.target.closest("[data-pk],.pk a")) return; stop(); return take(now.at); }
    if (!q && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {   // typing a name jumps to it
      stop(); const t = Date.now(); now.typed = plain(t - now.last > 700 ? k : now.typed + k); now.last = t; const same = [...now.typed].every((x) => x === now.typed[0]), f = same ? now.typed[0] : now.typed, c = now.rows.length, from = same ? now.at + 1 : now.at;
      for (let i = 0; i < c; i++) { const j = (from + i) % c; if (now.rows[j].p.trimStart().startsWith(f)) { now.at = j; spot(true); break; } }
    }
  }, true);
  addEventListener("input", (e) => { if (now && e.target === now.q) { e.stopImmediatePropagation(); rows(); if (!now.sheet) place(); } }, true);
  addEventListener("scroll", (e) => { if (now && !(e.target.nodeType === 1 && now.el.contains(e.target))) place(); }, true); addEventListener("resize", () => place());
  if (window.visualViewport) for (const k of ["resize", "scroll"]) visualViewport.addEventListener(k, () => { if (now && now.sheet) place(); });
  addEventListener("popstate", () => close());
}
