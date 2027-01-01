/* Shows one question at a time, keeps the answers if the page closes, and fills the slate. The form works without it too. */
const f = document.querySelector("form"), key = "start", $ = (i) => document.getElementById(i);
const mem = (v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(key)) : v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch { return null; } };
if (!f) { if (/[?&]ok\b/.test(location.search)) mem(null); }
else {
  const sc = [...f.querySelectorAll(".sc")], go = $("go"), bk = $("bk"), er = $("er"), old = mem() || {}; let at = 0;
  for (const [k, v] of old.d || []) for (const e of f.querySelectorAll(`[name="${CSS.escape(k)}"]`)) { if (k === "src") continue; if (e.type === "radio" || e.type === "checkbox") { if (e.value === v) e.checked = true; } else e.value = v; }
  const text = (n) => { const e = f.querySelector(`[name="${n}"]:checked`); return e ? e.parentNode.querySelector("b").textContent : ""; };
  const filled = (s) => [...s.querySelectorAll("input")].some((e) => (e.type === "radio" || e.type === "checkbox" ? e.checked : e.name !== "website" && e.value.trim()));
  const slate = () => { $("s-name").textContent = f.elements.name.value; $("s-kind").textContent = text("kind"); $("s-look").textContent = text("look"); $("s-n").innerHTML = `<bdi dir="ltr">${at + 1}/${sc.length}</bdi>`; };
  const keep = () => { mem({ d: [...new FormData(f)].filter((x) => x[1] && x[0] !== "website"), at }); slate(); go.textContent = at === sc.length - 1 ? go.dataset.send : filled(sc[at]) || sc[at].querySelector("[required]") ? go.dataset.next : go.dataset.skip; };
  const show = (n, move = true) => {
    at = Math.min(sc.length - 1, Math.max(0, n)); sc.forEach((s, i) => s.classList.toggle("on", i === at)); bk.hidden = !at; er.hidden = true; document.documentElement.classList.toggle("go", at > 0); keep();
    if (!move) return; const s = document.querySelector(".slate"); s.classList.remove("hit"); void s.offsetWidth; s.classList.add("hit"); scrollTo(0, 0);
    const t = sc[at].querySelector("input[type=text],input[type=tel]"), l = sc[at].querySelector("legend"); if (t && !sc[at].querySelector(".ops")) t.focus({ preventScroll: true }); else { l.tabIndex = -1; l.style.outline = "0"; l.focus({ preventScroll: true }); }
  };
  const need = () => { const e = [...sc[at].querySelectorAll("[required]")].find((x) => !x.value.trim() || (x.type === "tel" && x.value.replace(/[^\d\u0660-\u0669\u06f0-\u06f9]/g, "").length < 7)); if (e) { er.textContent = go.dataset.need; er.hidden = false; e.focus(); } return !!e; };
  document.documentElement.classList.add("js"); f.noValidate = true;
  f.addEventListener("submit", (e) => { if (need()) return e.preventDefault(); if (at < sc.length - 1) { e.preventDefault(); return show(at + 1); } go.disabled = true; go.textContent = go.dataset.busy; setTimeout(() => { go.disabled = false; keep(); }, 15000); });
  bk.onclick = () => show(at - 1);
  f.addEventListener("input", () => { er.hidden = true; keep(); });
  // one tap answers and moves on. With the keyboard, arrows only choose and Enter continues
  let tap = false; f.addEventListener("pointerdown", () => { tap = true; }); f.addEventListener("keydown", () => { tap = false; });
  f.addEventListener("change", (e) => { const s = sc[at]; if (tap && e.target.type === "radio" && s.querySelectorAll(".ops").length === 1 && !s.querySelector("input[type=text]")) { const n = at; setTimeout(() => { if (at === n) show(at + 1); }, 260); } });
  addEventListener("pageshow", () => { go.disabled = false; keep(); });
  const bad = document.querySelector("main > .err"); show(bad ? sc.length - 1 : Math.min(old.at || 0, sc.length - 1), false);
}
