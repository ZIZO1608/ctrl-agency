/* Keyboard shortcuts on a computer. A key is read by its place on the keyboard, so it also works while typing Arabic. */
import { S, $, L, A, I, dlg, icon, go } from "/lib.js";
import { base } from "/cmd.js";
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), CTRL = MAC ? "⌘" : "Ctrl";
const fine = () => matchMedia("(hover:hover) and (pointer:fine)").matches;
const on = () => { try { return localStorage.getItem("keys") !== "off"; } catch { return true; } };
// the letters can be turned off, and a phone or a tablet doesn't show them
const sync = () => document.documentElement.classList.toggle("keys", on() && fine());
const typing = (e) => !!(e && e.closest && e.closest("input:not([type=checkbox],[type=radio],[type=button]),textarea,select,[contenteditable]"));
const busy = () => ["dlg", "ask", "cmd"].some((x) => $(x).open) || !!document.querySelector(".pk");
// a window opened from the keyboard is ready for typing
const first = () => { const d = $("dlg"), f = d.open && (d.querySelector("form :is([name=title],[name=name])") || d.querySelector("form :is(input:not([type=hidden],[type=checkbox],[type=radio],[type=file]),textarea,select)")); if (f) f.focus({ preventScroll: true }); };
/* the number of a page is its place in the menu: 1 to 9, then 0 */
export const num = (i) => (i < 10 ? `<kbd class="kn" aria-hidden="true">${(i + 1) % 10}</kbd>` : "");

let pages = () => [], run = (f) => f(), touring = () => false;
export function keys(o) {
  ({ pages, run, touring } = o); sync(); matchMedia("(hover:hover) and (pointer:fine)").addEventListener("change", sync);
  document.addEventListener("keydown", (e) => {
    if (!S.boot || e.defaultPrevented || e.isComposing || e.repeat || e.altKey || touring() || document.body.classList.contains("plain")) return;
    if (e.ctrlKey || e.metaKey) {   // save what you are writing
      const f = e.key === "Enter" && !e.shiftKey && e.target.closest && e.target.closest("form"); if (f) { e.preventDefault(); f.requestSubmit(); } return;
    }
    if (busy()) return;
    if (typing(e.target)) { if (e.key === "Escape") e.target.blur(); return; }   // out of a field, back to the letters
    if (e.key === "?" || e.key === "؟" || (e.code === "Slash" && e.shiftKey)) { e.preventDefault(); return A.keys(); }
    if (!on() || e.shiftKey) return;
    if (e.code === "Slash") { e.preventDefault(); return A.find(); }
    const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code), p = d && pages()[(Number(d[1]) + 9) % 10]; if (p) { e.preventDefault(); return run(() => go(`#/${p[0]}`)); }
    const a = base(pages).find((x) => x.key && `Key${x.key}` === e.code); if (a) { e.preventDefault(); run(async () => { await a.run(); first(); }); }
  });
}
const line = (ks, t) => `<li><span>${t}</span><span class="kq" dir="ltr">${ks.map((k) => `<kbd>${k}</kbd>`).join("")}</span></li>`;
A.keys = () => dlg(L("اختصارات الكيبورد", "Keyboard shortcuts"), `<div class="kys"><section><h2>${L("دائماً", "Always")}</h2><ul>${line([CTRL, "K"], L("بحث عن أي شيء", "Find anything"))}${line([CTRL, "Enter"], L("حفظ ما تكتبه", "Save what you are writing"))}${line(["Esc"], L("إغلاق النافذة", "Close the window"))}${line(["?"], L("هذه اللائحة", "This list"))}</ul></section>
  <label class="chk kyo"><input type="checkbox" data-i="keys-on" ${on() ? "checked" : ""}> <span>${L("تشغيل الحروف والأرقام", "Letters and numbers are on")}</span></label>
  <section><h2>${L("إجراء بحرف واحد", "One letter for an action")}</h2><ul>${base(pages).filter((x) => /^[A-Z]$/.test(x.key)).map((x) => line([x.key], x.t)).join("")}${line(["/"], L("بحث", "Search"))}</ul></section>
  <section><h2>${L("صفحة برقم", "A number for a page")}</h2><ul>${pages().slice(0, 10).map(([, t], i) => line([(i + 1) % 10], t)).join("")}</ul></section>
  <p class="mute">${L("تعمل الحروف عندما لا تكتب داخل حقل، وبالعربي والإنكليزي معاً.", "Letters work when you are not typing in a field, with the keyboard in Arabic or English.")}</p></div>`);
I["keys-on"] = (el, e) => { if (e.type !== "change") return; try { localStorage.setItem("keys", el.checked ? "on" : "off"); } catch {} sync(); };
