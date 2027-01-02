/* The opening screen (#sp in index.html). It hides the time the system needs to load, never adds to it after the first opening of a tab. */
(() => {
  const H = document.documentElement, t0 = performance.now(), get = (s, k) => { try { return s.getItem(k); } catch { return null; } }, lang = get(localStorage, "lang") === "en" ? "en" : "ar";
  H.lang = lang; H.dir = lang === "ar" ? "rtl" : "ltr";
  // a reload, or a new version coming in: the logo only shows when it takes long
  const again = !!get(sessionStorage, "opened"), calm = matchMedia("(prefers-reduced-motion:reduce)").matches, CLICK = 640; if (again) H.classList.add("again"); try { sessionStorage.setItem("opened", "1"); } catch {}
  const el = () => document.getElementById("sp"), say = (html) => { const p = el() && el().querySelector("p"); if (p) { p.innerHTML = html; p.classList.add("now"); } };
  let gone = false, tap = null;
  const wait = (ms) => new Promise((ok) => { tap = ok; setTimeout(ok, ms); });
  const bar = () => { const m = document.querySelector("meta[name=theme-color]"); if (m) m.content = "#FCFEFF"; }, end = (e) => { e.remove(); bar(); H.classList.remove("again"); };
  window.opened = async (fast) => {
    const e = el(); if (!e || gone) return; gone = true; clearTimeout(slow);
    if (again || calm || fast || document.hidden) { if (again && performance.now() - t0 < 350 || document.hidden) return end(e); e.classList.add("fade"); return setTimeout(end, 200, e); }
    // the arrow clicks, and the system opens from that point
    const left = CLICK - (performance.now() - t0); if (left > 0) await wait(left); else { e.classList.add("hit"); await wait(130); }
    const b = e.querySelector(".w").getBoundingClientRect(), x = b.left + 4, y = b.top + 4; e.style.setProperty("--x", `${x}px`); e.style.setProperty("--y", `${y}px`);
    e.style.setProperty("--d", `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))) + 4}px`);
    bar(); e.classList.add(window.CSSPropertyRule ? "out" : "fade"); setTimeout(end, 460, e);
  };
  addEventListener("pointerdown", () => tap && tap(), { once: false });
  // the same address again, with everything after the #: it may be an invitation
  addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#sp a")) { e.preventDefault(); location.reload(); } });
  const slow = setTimeout(() => say(lang === "ar" ? 'لم يفتح النظام بعد.<br><a href="">جرّب مرة ثانية</a>' : 'It has not opened yet.<br><a href="">Try again</a>'), 20000);
})();
