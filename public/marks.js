/* Notes at a second of a video. The client's page and the task window use the same small form. */
import { L, esc, icon, btn } from "/lib.js";
export const clock = (s) => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return `${h ? `${h}:${String(m % 60).padStart(2, "0")}` : m}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };
/* 1:05, 1.05, 65 and ١:٠٥ all mean the same moment */
export const secs = (t) => { const p = String(t).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim().split(/[:.،,\s]+/); return p.length > 3 || p.some((x) => !/^\d{1,4}$/.test(x)) ? null : p.reduce((a, x) => a * 60 + Number(x), 0); };
export const addBtn = (v) => btn("mk-new", v, `${icon("timer", "sm")} ${L("ملاحظة على ثانية معينة", "Note at a second")}`);
/* task:file. File 0 is work behind a link, where the person types the second */
export const markForm = (v, s, note = "") => `<form class="mkf" data-f="mark" data-v="${v}" data-keep="1"><label><span>${L("الثانية", "At")}</span><input name="at" value="${typeof s === "number" ? clock(s) : esc(s)}" dir="ltr" autocomplete="off" maxlength="8" required></label><label><span>${L("ماذا نغيّر هنا؟", "What to change here?")}</span><textarea name="note" rows="2" maxlength="500" dir="auto" required>${esc(note)}</textarea></label><div class="acts l"><button class="btn p">${L("إضافة الملاحظة", "Add the note")}</button>${btn("mk-no", v, L("إلغاء", "Cancel"))}</div></form>`;
export const markRow = (k, act, more = "") => `<li class="mkr">${act}<span dir="auto">${esc(k.note)}</span>${more}</li>`;
/* the moment the video shows now. Opening the form stops it there */
export const moment = (v) => { if (!v) return 0; v.pause(); return Math.floor(v.currentTime || 0); };
export const jump = (v, s) => { if (!v) return; const go = () => { v.currentTime = s; }; v.readyState ? go() : (v.addEventListener("loadedmetadata", go, { once: true }), v.load()); v.pause(); v.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); };
