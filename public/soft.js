/* How screens come and go: the shape of a page while it loads, and the olive mark that slides to the new choice. */
import { L } from "/lib.js";
const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches, n = (k, x) => x.repeat(k);
const rows = (k) => `<div class="wl">${n(k, "<div><i></i><u></u><u></u></div>")}</div>`, tabs = `<div class="wp">${n(4, "<u></u>")}</div>`, nums = `<div class="w3">${n(3, "<i></i>")}</div>`;
const SHAPE = {
  today: () => `<b class="wh1"></b><u style="width:38%"></u><i class="wv"></i><i class="wb1"></i><div class="w2"><i></i><i></i></div>`,
  board: () => `${tabs}<div class="w4">${n(4, "<div><u></u><i></i><i></i></div>")}</div>`, month: () => `${tabs}<div class="w7">${n(35, "<i></i>")}</div>`,
  cards: () => `${tabs}<div class="wc3">${n(6, "<i></i>")}</div>`, sums: () => `${tabs}${nums}${rows(5)}`, talk: () => `<div class="wt">${n(5, "<i></i>")}</div>`, rows: () => `${tabs}${rows(7)}`, one: () => `<i class="wb1"></i>${rows(4)}`
};
const OF = { today: "today", tasks: "board", late: "rows", calendar: "month", cal: "month", plan: "month", calendars: "cards", clients: "cards", refs: "cards", notes: "cards", team: "cards", ratings: "cards", money: "sums", reports: "sums", time: "sums", sessions: "rows", leads: "rows", settings: "rows", chat: "talk", client: "one", person: "one", note: "one", me: "one" };
export const shape = (page) => `<div class="wait" role="status"><span class="sr">${L("لحظة...", "Loading...")}</span>${SHAPE[OF[page] || "rows"]()}</div>`;

/* the lists are drawn again after every choice, so the mark starts from where the last one was */
const ON = "[aria-current],[aria-pressed=true]", KINDS = ".seg,.tabs,#side nav,#bot", key = (e, i) => e.id || (e.parentElement && e.parentElement.id) || (e.className === "tabs" ? "tabs" : `${e.querySelector("[data-a]")?.dataset.a || ""}:${e.children.length}`);
const spot = (c, e) => { const a = c.getBoundingClientRect(), b = e.getBoundingClientRect(); return { x: b.left - a.left + c.scrollLeft, y: b.top - a.top + c.scrollTop, w: b.width, h: b.height }; };
const mark = (e) => (e.closest("#bot") ? e.querySelector("svg") : e);
export function marks(root) { const m = new Map(); if (!calm()) for (const c of root.matches(KINDS) ? [root] : root.querySelectorAll(KINDS)) { const e = c.querySelector(ON); if (e && c.offsetParent !== null) m.set(key(c), spot(c, mark(e))); } return m; }
export function slide(root, was) {
  if (!was.size) return;
  for (const c of root.matches(KINDS) ? [root] : root.querySelectorAll(KINDS)) {
    const a = was.get(key(c)), on = a && c.offsetParent !== null && c.querySelector(ON); if (!on) continue; const e = mark(on), b = spot(c, e); if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 3 || !b.w) continue;
    const g = document.createElement("s"), cs = getComputedStyle(e); g.className = "gl"; g.setAttribute("aria-hidden", "true"); g.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;background:${cs.backgroundColor};border-radius:${cs.borderRadius}`;
    c.classList.add("gliding"); c.append(g);
    g.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px) scale(${a.w / b.w},${a.h / b.h})` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.3,.8,.2,1)" }).finished.catch(() => {}).then(() => { g.remove(); c.classList.remove("gliding"); });
  }
}
