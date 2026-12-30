/* The month as a paper pad: pull the sheet and it tears off, the next month is already under it. Movement only; what is written on the sheets comes from work.js.
   The way the paper tears follows "Tear-Off Calendar" by emiralbayrak038 (21st.dev), rewritten without libraries. */
import { addMonths } from "/lib.js";
const STRIP = 30, TEAR = STRIP + 6, calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
const STUBS = ["polygon(0 0,100% 0,100% 62%,96% 38%,91% 78%,86% 44%,80% 92%,74% 50%,69% 70%,63% 36%,57% 88%,50% 46%,44% 76%,38% 40%,31% 96%,25% 52%,19% 72%,12% 38%,6% 84%,0 48%)", "polygon(4% 0,100% 0,100% 44%,93% 86%,88% 40%,81% 66%,75% 34%,68% 94%,61% 48%,55% 72%,47% 38%,40% 90%,33% 46%,27% 70%,20% 36%,13% 82%,8% 44%,4% 66%)"];
const div = (c, html = "") => { const d = document.createElement("div"); d.className = c; d.innerHTML = html; return d; };
/* the ragged edge a sheet keeps after it is ripped off */
function ragged(w, h) { const p = []; for (let x = 0; x < w; x += 3 + Math.random() * 5) p.push([x, TEAR + Math.random() * 4.6]); p.push([w, TEAR + Math.random() * 4], [w, h], [0, h]); return p; }
function half(pts, x, right) {
  const out = [], on = (p) => (right ? p[0] >= x : p[0] <= x);
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; if (on(a)) out.push(a); if (on(a) !== on(b)) out.push([x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]); });
  return out.length > 2 ? `polygon(${out.map((p) => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(",")})` : "polygon(0 0,0 0,0 0)";
}

export function makePad(root, { month, face, torn }) {
  const host = root.querySelector(".shs"), P = { month, top: null, under: null, tore: 0 };
  function sheet(m, enter) {
    const el = div("shl"), paper = div(`shp ${enter ? "enter" : ""}`, face(m)); el.append(paper);
    const s = { m, el, paper, mode: "idle", side: "r", t: 0, th: 0, tt: 0, hv: 0, hover: 0, raf: 0, track: [], quiet: false }; let fw = null, fl, cr, st;
    const w = () => el.clientWidth, sign = () => (s.side === "r" ? 1 : -1), pivot = (t) => (s.side === "r" ? s.w * (1 - t) : s.w * t);
    // the loose part is a still copy of the sheet, made when the pulling starts
    const lift = () => { if (fw) return; s.w = w(); s.h = el.clientHeight; s.edge = ragged(s.w, s.h); fw = div("shf"); fl = paper.cloneNode(true); fl.classList.remove("enter"); fl.inert = true; cr = div("crs"); fl.append(cr); fw.append(fl); fw.setAttribute("aria-hidden", "true"); st = div("stb", `<i style="clip-path:${STUBS[P.tore % 2]}"></i>`); st.hidden = true; el.append(fw, st); };
    const settle = () => { if (fw) { fw.remove(); st.remove(); fw = null; } paper.style.clipPath = ""; };
    const paint = () => {
      const t = Math.max(s.t, Math.abs(s.hv) * 0.05), ripped = s.t > 0.0005; if (t < 0.0005) return settle(); lift();
      const right = ripped ? s.side === "r" : s.hv >= 0, x = right ? s.w * (1 - t) : s.w * t, up = Math.min(1, 0.25 + t * 1.2);
      paper.style.clipPath = right ? `inset(0 ${(s.w - x).toFixed(1)}px 0 0)` : `inset(0 0 0 ${x.toFixed(1)}px)`; fl.style.clipPath = half(s.edge, x, right); fl.style.transformOrigin = `${x.toFixed(1)}px ${TEAR}px`;
      fl.style.transform = `perspective(1500px) rotate(${(ripped ? s.th : s.hv * 3.2).toFixed(3)}deg) rotateY(${((right ? -1 : 1) * 9 * up).toFixed(2)}deg)`;
      cr.style.left = `${right ? x : x - 54}px`; cr.style.background = `linear-gradient(to ${right ? "right" : "left"},rgba(0,0,0,${(0.2 * up).toFixed(2)}),transparent)`;
      st.hidden = !ripped; if (ripped) st.style.clipPath = right ? `inset(-2px 0 -8px ${x.toFixed(1)}px)` : `inset(-2px ${(s.w - x).toFixed(1)}px -8px 0)`;
    };
    const detach = () => {
      s.t = 1; paint(); const a = (s.th * Math.PI) / 180, dx = pivot(1) - s.w / 2, dy = TEAR - s.h / 2, p = s.track[0], q = s.track[s.track.length - 1], ms = p && q ? Math.max(16, q[0] - p[0]) : 0;
      Object.assign(s, { fx: dx - (dx * Math.cos(a) - dy * Math.sin(a)), fy: dy - (dx * Math.sin(a) + dy * Math.cos(a)), fr: s.th, vx: -sign() * 80 + (ms ? Math.max(-280, Math.min(280, ((q[1] - p[1]) / ms) * 300)) : 0), vy: 30 + (ms ? Math.max(-120, Math.min(320, ((q[2] - p[2]) / ms) * 300)) : 0), ft: 0, mode: "fall" });
      paper.style.visibility = "hidden"; fl.style.transformOrigin = "50% 50%"; cr.remove(); off(s);
    };
    const near = (k, v, f) => { s[k] += (v - s[k]) * f; };
    const frame = (now) => {
      const dt = Math.min(0.034, Math.max(0.001, (now - s.last) / 1000)); s.last = now; s.raf = 0; let on = true; if (!el.isConnected) return;
      if (s.mode === "drag") {
        const d = Math.hypot(s.px - s.gx, s.py - s.gy), reach = Math.max(150, Math.min(260, Math.hypot(s.w, s.h) * 0.36));
        if (!s.set && d > 8) { s.set = true; s.side = s.gx > s.w / 2 ? "r" : "l"; const share = Math.min(0.62, (s.side === "r" ? s.w - s.gx : s.gx) / s.w); s.t0 = share + 0.06; s.d1 = 26 + 70 * share; }   // the tear first runs up to the hand, then follows it
        const pull = Math.max(0, d - 8); s.tt = s.set ? Math.min(1, s.t0 * Math.min(1, pull / s.d1) + Math.max(0, pull - s.d1) / reach) : 0; const ox = pivot(s.tt);
        let dir = ((Math.atan2(s.py - TEAR, s.px - ox) - Math.atan2(s.gy - TEAR, s.gx - ox)) * 180) / Math.PI; if (dir > 180) dir -= 360; if (dir < -180) dir += 360;
        const k = Math.min(1, dt * 24); near("t", s.tt, k); near("th", sign() * Math.min(38, Math.max(4 + 10 * s.tt, sign() * dir * 0.9 + 9 * s.tt)), k); near("hv", 0, k); if (s.t > 0.985) detach();
      } else if (s.mode === "back") { const k = Math.min(1, dt * 13); near("t", 0, k); near("th", 0, k); near("hv", s.hover, k); if (s.t < 0.002) { s.t = s.th = 0; s.mode = "idle"; } }
      else if (s.mode === "finish") { s.t = Math.min(1, s.t + dt * (2 + 5.5 * s.t)); near("th", sign() * (14 + 12 * s.t), Math.min(1, dt * 12)); near("hv", 0, Math.min(1, dt * 20)); if (s.t >= 1) detach(); }
      else if (s.mode === "script") { const p = Math.min(1, (now - s.at) / 520), e = p * p * (3 - 2 * p); s.t = e; s.th = sign() * (6 + 18 * e) * Math.min(1, p * 4); s.hv = 0; if (p >= 1) detach(); }
      else if (s.mode === "nudge") { const p = Math.min(1, (now - s.at) / 1150), e = Math.sin(p * Math.PI) ** 2; s.t = 0.2 * e; s.th = sign() * 9 * e; if (p >= 1) { s.t = s.th = 0; s.mode = "idle"; } }
      else if (s.mode === "idle") { near("hv", s.hover, Math.min(1, dt * 10)); if (Math.abs(s.hover - s.hv) < 0.004) { s.hv = s.hover; on = false; } }
      if (s.mode === "fall") {
        s.ft += dt; s.vy += 2500 * dt; s.fx += s.vx * dt; s.fy += s.vy * dt; s.fr += sign() * 55 * dt;
        fl.style.transform = `perspective(1100px) translate(${s.fx.toFixed(1)}px,${s.fy.toFixed(1)}px) rotate(${s.fr.toFixed(2)}deg) rotateX(${(Math.sin(s.ft * 11) * 14 * Math.min(1, s.ft * 2.4)).toFixed(2)}deg)`; fl.style.opacity = s.ft < 0.44 ? 1 : Math.max(0, 1 - (s.ft - 0.44) / 0.4);
        if (s.ft > 0.86) return el.remove();
      } else paint();
      if (on) s.raf = requestAnimationFrame(frame);
    };
    s.run = () => { if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(frame); } };
    s.play = (mode) => { s.track = []; s.w = w(); s.h = el.clientHeight; s.at = performance.now(); s.mode = mode; s.run(); };
    s.draw = () => { paper.innerHTML = face(s.m); }; return s;
  }
  const roles = () => { for (const [s, on] of [[P.top, true], [P.under, false]]) { s.el.classList.toggle("top", on); s.paper.inert = !on; } root.dataset.tore = Math.min(2, P.tore); };
  const build = (m) => { P.month = m; host.innerHTML = ""; P.under = sheet(addMonths(m, 1)); P.top = sheet(m); host.append(P.under.el, P.top.el); roles(); };
  // a sheet has come off: the one under it is now on top
  function off(s) {
    const had = s.el.contains(document.activeElement);
    s.el.classList.add("fall"); s.el.classList.remove("top"); P.tore++; if (press.id !== -1) press.done = true; P.top = P.under; P.month = P.top.m; P.under = sheet(addMonths(P.month, 1)); host.prepend(P.under.el); roles(); if (had) { const f = P.top.el.querySelector(".tks [aria-current]"); if (f) f.focus({ preventScroll: true }); } if (!s.quiet) torn(P.month);
  }
  const idle = () => P.top.mode === "idle" || P.top.mode === "nudge", free = () => P.top.mode === "idle" || P.top.mode === "back" || P.top.mode === "nudge";
  const api = {
    get month() { return P.month; }, idle,
    next() { if (P.top.mode === "script" || P.top.mode === "finish") { build(P.under.m); torn(P.month); } if (!free()) return; if (calm()) { build(addMonths(P.month, 1)); return torn(P.month); } P.top.quiet = false; P.top.play("script"); },
    /* the screen moved to another month by a link or the Back button */
    show(m) {
      if (m === P.month) return api.draw(); if (calm() || !free()) return build(m);
      if (m > P.month) { if (P.under.m !== m) { P.under.m = m; P.under.draw(); } P.top.quiet = true; P.top.play("script"); }
      else { const old = [P.top, P.under]; P.tore = Math.max(0, P.tore - 1); P.month = m; P.top = sheet(m, true); P.under = sheet(addMonths(m, 1)); host.append(P.top.el); roles(); setTimeout(() => { for (const x of old) x.el.remove(); host.prepend(P.under.el); }, 400); }
    },
    draw() { if (idle()) { const f = document.activeElement, k = host.contains(f) && f.dataset.v; P.top.draw(); if (k) { const e = host.querySelector(`.top [data-v="${k}"]`); if (e) e.focus({ preventScroll: true }); } } P.under.draw(); },
    nudge() { if (!calm() && P.top.mode === "idle") P.top.play("nudge"); }
  };
  build(month);

  /* pulling: a sheet can be taken anywhere. A plain press still reaches the day under the finger */
  const press = { id: -1, moved: false, done: false }, at = (e) => { const r = host.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  host.addEventListener("pointerdown", (e) => { press.moved = false; if (e.button > 0 || press.id !== -1 || !free() || root.classList.contains("zoom")) return; const [x, y] = at(e); Object.assign(press, { id: e.pointerId, x: e.clientX, y: e.clientY, lx: x, ly: y }); });
  host.addEventListener("pointermove", (e) => {
    const s = P.top; if (e.pointerId === press.id && e.pointerType === "mouse" && !(e.buttons & 1)) end(e);   // let go outside the sheet
    if (press.id === -1) { if (e.pointerType === "mouse" && s.mode === "idle" && !calm()) { const [x, y] = at(e), h = host.clientHeight, ww = host.clientWidth, v = y > h - 40 || x < 24 || x > ww - 24 ? (x > ww / 2 ? 1 : -1) : 0; if (v !== s.hover) { s.hover = v; s.run(); } } return; }
    if (e.pointerId !== press.id || press.done) return;   // one pull takes one sheet
    if (s.mode !== "drag") { if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6 || !free()) return; try { host.setPointerCapture(e.pointerId); } catch {} press.moved = true; if (calm()) return; Object.assign(s, { w: host.clientWidth, h: host.clientHeight, gx: press.lx, gy: press.ly, track: [], set: false, hover: 0, tt: 0, t: 0, quiet: false, mode: "drag" }); }
    [s.px, s.py] = at(e); s.track.push([performance.now(), s.px, s.py]); if (s.track.length > 6) s.track.shift(); s.run();
  });
  const end = (e) => {
    if (e.pointerId !== press.id) return; press.id = -1; if (press.done) { press.done = false; return; } const s = P.top; if (calm() && press.moved && e.type === "pointerup") { if (Math.abs(e.clientX - press.x) > 70) api.next(); return; } if (s.mode !== "drag") return;
    const p = s.track[0], q = s.track[s.track.length - 1], speed = p && q && q[0] > p[0] ? Math.hypot(q[1] - p[1], q[2] - p[2]) / (q[0] - p[0]) : 0, pulled = Math.hypot(s.px - s.gx, s.py - s.gy);
    s.mode = s.set && e.type === "pointerup" && (pulled > Math.min(74, s.d1 + 34) || (speed > 0.7 && pulled > 34)) ? "finish" : "back"; s.run();
  };
  host.addEventListener("pointerup", end); host.addEventListener("pointercancel", end); host.addEventListener("pointerleave", () => { P.top.hover = 0; if (P.top.mode === "idle") P.top.run(); });
  host.addEventListener("click", (e) => { if (press.moved) { press.moved = false; e.preventDefault(); e.stopPropagation(); } }, true); host.addEventListener("dragstart", (e) => e.preventDefault());
  host.addEventListener("keydown", (e) => {
    const rtl = document.documentElement.dir === "rtl", n = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 7, ArrowUp: -7 }[e.key]; if (!n || !e.target.matches(".hit")) return;
    const l = [...host.querySelectorAll(".top .hit")], x = l[l.indexOf(e.target) + n]; e.preventDefault(); if (x) { e.target.tabIndex = -1; x.tabIndex = 0; x.focus(); }
  });
  return api;
}
