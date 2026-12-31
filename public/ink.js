/* A box to sign in with a finger, a pen or the mouse. Strokes are kept as whole numbers inside a 600 by 200 box, so they stay sharp at any size. */
export function ink(cv, onChange = () => {}, start = []) {
  let s = start.map((x) => [...x]), cur = null; const x = cv.getContext("2d");
  const draw = () => { const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; if (!r.width) return; cv.width = r.width * k; cv.height = r.height * k; const f = cv.width / 600; x.lineWidth = 4 * f; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#1a1c16"; for (const p of s) { x.beginPath(); x.moveTo(p[0] * f, p[1] * f); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i] * f, p[i + 1] * f); if (p.length === 2) x.lineTo(p[0] * f + 0.1, p[1] * f); x.stroke(); } };
  const at = (e) => { const r = cv.getBoundingClientRect(), c = (v, m) => Math.min(m, Math.max(0, Math.round(v))); return [c((e.clientX - r.left) / r.width * 600, 600), c((e.clientY - r.top) / r.height * 200, 200)]; };
  cv.addEventListener("pointerdown", (e) => { if (e.button) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); if (s.length >= 80) return; cur = at(e); s.push(cur); draw(); onChange(s); });
  cv.addEventListener("pointermove", (e) => { if (!cur) return; for (const y of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) { const p = at(y), n = cur.length; if (Math.abs(p[0] - cur[n - 2]) + Math.abs(p[1] - cur[n - 1]) >= 3 && s.reduce((a, b) => a + b.length, 0) < 9000) cur.push(...p); } draw(); });
  const up = () => { if (cur) { cur = null; onChange(s); } }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); new ResizeObserver(draw).observe(cv); draw();
  return { get: () => s, clear() { s = []; draw(); onChange(s); }, wide: () => { const l = s.flatMap((p) => p.filter((_, i) => !(i % 2))); return l.length > 5 && Math.max(...l) - Math.min(...l) >= 30; } };
}
