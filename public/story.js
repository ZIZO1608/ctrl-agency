/* The client's month as a short story: a few screens that move by themselves, and a picture to share. No prices. */
import { S, $, L, esc, api, btn, toast, month, fmt, icon, CR, frames, count } from "/lib.js";
const [, , token, , m] = location.pathname.split("/"), still = matchMedia("(prefers-reduced-motion:reduce)").matches, T = 5500; let d, l = [], i = 0, left = T, from = 0, timer = 0, stop = still, pic = null;
const home = () => `/c/${token}?lang=${S.lang}`, pu = (x) => `/api/p/${token}/files/${x}`, mon = () => fmt(`${m}-15`, { month: "long" });
const W = (k, n) => ({ post: count(n, "بوست", "بوستان", "بوستات", "بوستاً", "post", "posts"), reel: count(n, "ريل", "ريلان", "ريلز", "ريلاً", "reel", "reels"), story: count(n, "ستوري", "ستوري", "ستوري", "ستوري", "story", "stories"), design: count(n, "تصميم", "تصميمان", "تصاميم", "تصميماً", "design", "designs"), print: count(n, "عمل طباعة", "عملا طباعة", "أعمال طباعة", "عمل طباعة", "print job", "print jobs"), other: count(n, "عمل آخر", "عملان آخران", "أعمال أخرى", "عملاً آخر", "other piece", "other pieces") })[k];
const num = (n) => `<b class="yn" dir="ltr" data-n="${n}">${Number(n).toLocaleString("en-US")}</b>`, name = (n, ar, en) => L(ar[n === 1 ? 0 : n === 2 ? 1 : n % 100 >= 3 && n % 100 <= 10 ? 2 : 3], en[n === 1 ? 0 : 1]);
function build() {
  const t = d.total, k = Object.entries(d.kinds), n = d.note, big = [[n.followers, L("متابع", "followers")], [n.reach, L("شخص وصل إليهم المحتوى", "people reached")], [n.engagement, L("تفاعل", "interactions")]].filter((x) => x[0] > 0);
  return [
    `<p class="y1">${L("شهركم مع CTRL", "Your month with CTRL")}</p><h1 tabindex="-1">${mon()}</h1><p class="y2" dir="auto">${esc(d.name)}</p>`,
    `<p class="y1">${L("أنجزنا لكم", "We finished for you")}</p>${num(t)}<h1 tabindex="-1">${name(t, ["عمل واحد", "عملان", "أعمال", "عملاً"], ["piece of work", "pieces of work"])}</h1>${frames(Math.min(t, 24), Math.min(t, 24))}${k.length > 1 ? `<ul class="y3">${k.map(([x, c]) => `<li>${W(x, c)}</li>`).join("")}</ul>` : `<p class="y2">${W(...k[0])}</p>`}`,
    d.shoots && `<p class="y1">${L("وقفنا خلف الكاميرا", "Behind the camera")}</p>${num(d.shoots)}<h1 tabindex="-1">${name(d.shoots, ["جلسة تصوير", "جلستا تصوير", "جلسات تصوير", "جلسة تصوير"], ["shoot", "shoots"])}</h1>${d.hours >= 1 ? `<p class="y2">${count(Math.round(d.hours), "ساعة واحدة", "ساعتان", "ساعات", "ساعة", "hour", "hours")} ${L("من التصوير", "of filming")}</p>` : ""}`,
    d.pics.length && `<h1 tabindex="-1" class="sm">${L("من أعمال هذا الشهر", "From this month's work")}</h1><div class="yp n${d.pics.length}">${d.pics.map((p) => `<img src="${pu(p.id)}" alt="${esc(p.title)}">`).join("")}</div>`,
    d.first > 0 && d.asked > 1 && `<p class="y1">${L("وافقتم من أول مرة على", "You said yes the first time to")}</p><b class="yn"><bdi dir="ltr" data-n="${d.first}">${d.first}</bdi></b><h1 tabindex="-1">${L(`من أصل ${d.asked}`, `out of ${d.asked}`)}</h1>${frames(Math.min(d.first, 24), Math.min(d.asked, 24))}`,
    big.length && `<p class="y1">${L("ووصل عملكم إلى الناس", "And people saw it")}</p><div class="y4">${big.map(([v, x]) => `<div>${num(v)}<p>${x}</p></div>`).join("")}</div>`,
    `<h1 tabindex="-1">${L("شكراً لثقتكم", "Thank you for your trust")}</h1>${d.rating >= 4 ? `<div class="yr" dir="ltr" role="img" aria-label="${L(`تقييمكم ${d.rating} من 5`, `You rated us ${d.rating} out of 5`)}">${[1, 2, 3, 4, 5].map((x) => `<span class="${x <= Math.round(d.rating) ? "on" : ""}">${icon("star")}</span>`).join("")}</div>` : ""}${n.summary ? `<p class="y2 pre" dir="auto">${esc(n.summary.length > 220 ? `${n.summary.slice(0, 217).trim()}…` : n.summary)}</p>` : ""}${d.next ? `<p class="y2">${L("نراكم في التصوير القادم:", "See you at the next shoot:")} <b>${fmt(d.next, { weekday: "long", day: "numeric", month: "long" })}</b></p>` : ""}<div class="ya">${btn("share", "", `${icon("image-down")} ${L("مشاركة كصورة", "Share as a picture")}`, "p")}${btn("again", "", L("من البداية", "Play again"))}<a class="btn" href="${home()}">${L("صفحتكم", "Your page")}</a></div>`
  ].filter(Boolean);
}
const bar = () => `<div class="yb" aria-hidden="true">${l.map((_, x) => `<i class="${x < i ? "on" : x === i ? "now" : ""}"><u></u></i>`).join("")}</div>`;
function show(x, focus) {
  const on = document.activeElement && document.activeElement.dataset.a; i = Math.max(0, Math.min(l.length - 1, x)); left = T; slow = 0; clearTimeout(timer); const end = i === l.length - 1;
  $("p").innerHTML = `<div class="yf h${d.hue} ${i % 2 ? "w" : ""} ${end ? "end" : ""}">${bar()}<header><b class="logo" dir="ltr">CTRL</b><span>${btn("lang", "", L("English", "العربية"))}${still || end ? "" : `<button type="button" class="ic" data-a="pause" aria-pressed="${stop}" aria-label="${L("إيقاف الحركة", "Pause")}">${icon(stop ? "play" : "pause")}</button>`}<a class="ic" href="${home()}" aria-label="${L("إغلاق", "Close")}">${icon("x")}</a></span></header>
    <div class="yg">${CR}<div class="yc" aria-live="polite">${l[i]}</div></div><footer>${i ? btn("prev", "", L("السابق", "Back")) : "<span></span>"}<bdi dir="ltr">${i + 1}/${l.length}</bdi>${end ? "<span></span>" : btn("next", "", L("التالي", "Next"))}</footer></div>`;
  $("p").firstChild.classList.toggle("held", stop); if (focus) { const h = document.querySelector("h1"); if (h) h.focus({ preventScroll: true }); } else if (on) { const b = document.querySelector(`[data-a="${on}"]`) || document.querySelector("h1"); if (b) b.focus({ preventScroll: true }); }
  if (!still) for (const e of document.querySelectorAll("[data-n]")) up(e, Number(e.dataset.n));
  if (end) ready(); run();
}
// numbers climb to their value
function up(e, n) { const t0 = performance.now(), f = (t) => { if (!e.isConnected) return; const p = Math.min(1, (t - t0) / 1100); e.textContent = Math.round(n * (1 - (1 - p) ** 3)).toLocaleString("en-US"); if (p < 1) requestAnimationFrame(f); }; e.textContent = "0"; requestAnimationFrame(f); setTimeout(() => { if (e.isConnected) e.textContent = n.toLocaleString("en-US"); }, 1300); }
let slow = 0;
// nobody is looking, or the pictures are still on their way: the screen waits for them, up to 15 seconds
function run() { clearTimeout(timer); from = Date.now(); if (stop || i === l.length - 1) return; const e = $("p").firstChild, late = slow < 15e3 && [...e.querySelectorAll(".yp img")].some((x) => !x.complete); e.classList.toggle("held", document.hidden || late); if (document.hidden) return; if (late) { timer = setTimeout(() => { slow += 300; run(); }, 300); return; } timer = setTimeout(() => show(i + 1), left); }
const hold = (on) => { const e = $("p").firstChild; if (!e || stop || i === l.length - 1) return; e.classList.toggle("held", on); if (on) { clearTimeout(timer); left = Math.max(300, left - (Date.now() - from)); } else run(); };

/* the share window opens only straight after a tap, so the button waits until the picture is made */
async function ready() { const b = () => document.querySelector("[data-a=share]"), t = L("نجهّز الصورة…", "Preparing the picture…"), e = b(), was = e.innerHTML; if (!pic) { e.disabled = true; e.textContent = t; try { pic = await draw(); } catch {} } if (b() === e) { e.disabled = false; e.innerHTML = was; } }
/* the picture to share: one tall page, made on the phone itself */
async function draw() {
  const c = document.createElement("canvas"), g = c.getContext("2d"), w = (c.width = 1080), h = (c.height = 1920), cs = getComputedStyle($("p").firstChild), ink = cs.getPropertyValue("--h").trim(), soft = cs.getPropertyValue("--hs").trim(), ar = S.lang === "ar";
  await Promise.all(["700 90px Ctrl", "400 40px Ctrl", "600 40px Ctrl"].map((f) => document.fonts.load(f, "شهر CTRL 12"))); const B = (s) => `700 ${s}px Ctrl, Tahoma, sans-serif`, N = (s, b = 400) => `${b} ${s}px Ctrl, Tahoma, sans-serif`;
  g.fillStyle = soft; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 9; for (const [x, y, a, b] of [[70, 70, 1, 1], [w - 70, 70, -1, 1], [70, h - 70, 1, -1], [w - 70, h - 70, -1, -1]]) { g.beginPath(); g.moveTo(x + 110 * a, y); g.lineTo(x, y); g.lineTo(x, y + 110 * b); g.stroke(); }
  g.textAlign = "center"; g.direction = ar ? "rtl" : "ltr"; const say = (t, y, f, col = "#1a1c16", max = 860) => { g.font = f; while (g.measureText(t).width > max && t.length > 4) t = `${t.replace(/…$/, "").slice(0, -1).trim()}…`; g.fillStyle = col; g.fillText(t, w / 2, y); };
  const imgs = (await Promise.all(d.pics.slice(0, 3).map((p) => new Promise((ok) => { const e = new Image(); e.onload = () => ok(e); e.onerror = () => ok(null); setTimeout(() => ok(null), 8000); e.src = pu(p.id); })))).filter((e) => e && e.naturalWidth), gap = imgs.length ? 90 : 200;
  say(d.name, 270 + gap / 2, N(54, 600)); say(month(m), 390 + gap / 2, B(72), ink); g.direction = "ltr"; say(String(d.total), 730 + gap, B(300), ink); g.direction = ar ? "rtl" : "ltr"; say(name(d.total, ["عمل واحد", "عملان", "أعمال", "عملاً"], ["piece of work", "pieces of work"]), 860 + gap, B(66));
  const rows = [...Object.entries(d.kinds).map(([k, n]) => W(k, n)), ...(d.shoots ? [count(d.shoots, "جلسة تصوير", "جلستا تصوير", "جلسات تصوير", "جلسة تصوير", "shoot", "shoots")] : [])].map((x) => x.replace(/<[^>]+>/g, "")); let y = 965 + gap; for (let k = 0; k < rows.length; k += 3, y += 72) say(rows.slice(k, k + 3).join("  ·  "), y, N(44), "#4d5146");
  if (imgs.length) { const s = imgs.length === 1 ? 560 : (880 - 20 * (imgs.length - 1)) / imgs.length, x0 = (w - s * imgs.length - 20 * (imgs.length - 1)) / 2, H = Math.min(s * 1.25, 1690 - y), y0 = y + 10; imgs.forEach((e, k) => { const r = Math.max(s / e.naturalWidth, H / e.naturalHeight), sw = s / r, sh = H / r; g.drawImage(e, (e.naturalWidth - sw) / 2, (e.naturalHeight - sh) / 2, sw, sh, x0 + k * (s + 20), y0, s, H); }); }
  const lg = await new Promise((ok) => { const e = new Image(); e.onload = () => ok(e); e.onerror = () => ok(null); e.src = "/logo.webp"; }); if (lg) g.drawImage(lg, w / 2 - 130, 1720, 260, 91); return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"));
}
const A = {
  next: () => show(i + 1, true), prev: () => show(i - 1, true), again: () => { stop = still; show(0, true); }, pause() { stop = !stop; show(i); const b = document.querySelector("[data-a=pause]"); if (b) b.focus(); }, lang() { S.lang = S.lang === "ar" ? "en" : "ar"; pic = null; start(); }, retry: () => open(),
  async share() {
    const b = (pic ||= await draw()), f = new File([b], `CTRL-${m}.png`, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === "AbortError") return; if (e.name === "NotAllowedError") return toast(L("الصورة جاهزة، اضغطوا مرة ثانية", "The picture is ready, tap once more")); } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); toast(L("حُفظت الصورة", "Picture saved"));
  }
};
const start = () => { document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr"; document.title = `${d.name} · ${month(m)}`; l = build(); show(Math.min(i, l.length - 1)); };
document.addEventListener("click", async (e) => { const b = e.target.closest("[data-a]"); if (b) { if (b.dataset.busy) return; b.dataset.busy = 1; try { await A[b.dataset.a](); } catch (x) { toast(x.message); } delete b.dataset.busy; return; }
  // a tap on the side it reads towards goes on, the other side goes back. Not at the end, where the buttons are
  if (d && e.target.closest(".yg") && i < l.length - 1 && !held) { const r = e.clientX / innerWidth, fwd = S.lang === "ar" ? r < 0.7 : r > 0.3; show(fwd ? i + 1 : i - 1); } });
let held = false, press = 0;
document.addEventListener("pointerdown", (e) => { held = false; if (d && e.target.closest(".yg")) press = setTimeout(() => { held = true; hold(true); }, 250); });
for (const k of ["pointerup", "pointercancel"]) document.addEventListener(k, () => { clearTimeout(press); if (held) { hold(false); setTimeout(() => (held = false), 50); } });
document.addEventListener("keydown", (e) => { if (!d || !/^Arrow(Left|Right)$/.test(e.key)) return; show(i + ((e.key === "ArrowLeft") === (S.lang === "ar") ? 1 : -1), true); });
document.addEventListener("visibilitychange", () => d && hold(document.hidden));
async function open() {
  const q = new URLSearchParams(location.search).get("lang"); if (q === "en" || q === "ar") S.lang = q; document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr";
  try { d = await api("GET", `/p/${token}/story/${m}`); if (q !== "en" && q !== "ar") S.lang = d.lang; for (const p of d.pics) new Image().src = pu(p.id); start(); } catch (e) { $("p").innerHTML = `<div class="yf"><header><b class="logo" dir="ltr">CTRL</b></header><p class="y2">${e.status === 404 ? L("لا توجد قصة لهذا الشهر.<br>There is no story for this month.", "There is no story for this month.") : esc(e.message)}</p><div class="ya">${e.status === 404 ? "" : btn("retry", "", L("جرّب مرة ثانية", "Try again"))}<a class="btn" href="${home()}">${L("صفحتكم", "Your page")}</a></div></div>`; }
}
open();
