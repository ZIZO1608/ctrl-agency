/* A new message or notification while the system is open: a small card at the top, a soft sound, and a number in the browser tab and on the app's icon. */
import { S, $, L, esc, icon, face, go } from "/lib.js";
const seen = new Set(); let hide, ctx, wait = 0;
const quiet = () => { try { return localStorage.getItem("quiet") === "1"; } catch { return false; } };
export const sound = { get on() { return !quiet(); }, set(on) { try { on ? localStorage.removeItem("quiet") : localStorage.setItem("quiet", "1"); } catch {} if (on) ring(); } };
// browsers allow sound only after the first touch or key
const wake = () => { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch {} };
for (const e of ["pointerdown", "keydown"]) addEventListener(e, wake, { passive: true });
function ring() {
  if (!ctx || ctx.state !== "running") return;
  [[660, 0], [880, 0.11]].forEach(([f, at]) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.3); });
}
const open = () => { const b = document.querySelector(".msgs"); return b && b.offsetParent ? `#/chat/${b.dataset.id}` : ""; };   // the chat on the screen now
/* An open window blocks touches on everything outside it, so the card sits inside that window. It moves when a window opens, closes or is drawn again */
const box = document.createElement("div"); box.id = "ping"; box.popover = "manual"; box.setAttribute("role", "status"); const wins = ["ask", "cmd", "dlg"].map($), on = () => box.classList.contains("on");
function seat() { const host = wins.find((x) => x.open) || document.body; if (box.parentNode === host && (!box.showPopover || box.matches(":popover-open"))) return; if (box.parentNode !== host) host.append(box); if (box.showPopover && !box.matches(":popover-open")) box.showPopover(); }
new MutationObserver(() => { if (on()) seat(); }).observe(document.body, { childList: true, subtree: false }); for (const w of wins) new MutationObserver(() => { if (on()) seat(); }).observe(w, { childList: true, attributes: true, attributeFilter: ["open"] });
export const shutPing = () => { clearTimeout(hide); wait = 0; box.classList.remove("on"); box.remove(); };
/* the same news can arrive twice, from the server and from the phone's own notification: it shows once */
export function ping(d, later) {
  if (!S.boot || !d || (d.to && d.to !== S.boot.user.id) || seen.has(d.id)) return; seen.add(d.id); if (seen.size > 200) seen.delete(seen.values().next().value);
  const chat = /^#\/chat\//.test(d.url || ""), push = "Notification" in window && Notification.permission === "granted";
  if (document.hidden) { later(chat); if (!push && !quiet()) ring(); return; }
  if (chat && open() === d.url) return;
  wait = on() ? wait + 1 : 0;
  box.innerHTML = `<a href="${esc(d.url || "#/today")}">${d.from ? face(d.from) : `<i class="mk n" aria-hidden="true">${icon("bell", "sm")}</i>`}<div><b dir="auto">${esc(d.title)}</b>${d.body ? `<span dir="auto">${esc(d.body)}</span>` : ""}</div>${wait ? `<bdi class="bdg" dir="ltr">+${wait}</bdi>` : ""}</a><button type="button" class="ic" aria-label="${L("إغلاق", "Close")}">${icon("x")}</button>`;
  box.querySelector("a").onclick = (x) => { x.preventDefault(); shutPing(); go(d.url || "#/today"); }; box.querySelector("button").onclick = shutPing;
  box.classList.add("on"); seat();
  clearTimeout(hide); hide = setTimeout(shutPing, 7000); if (!quiet()) ring();
}
// written every time: while the app was away the phone's own notification may have changed the number
export function badge() { const n = S.boot ? (S.boot.chat || 0) + (S.boot.unread || 0) : 0; try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch {} }
/* you read the chat: its notification on the phone goes away too */
export const readPing = (url) => { const w = navigator.serviceWorker && navigator.serviceWorker.controller; if (w) w.postMessage({ read: url }); const a = on() && box.querySelector("a"); if (a && a.getAttribute("href") === url) shutPing(); };
