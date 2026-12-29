/* Not needed to answer: it only keeps what was typed if the page closes, and counts the answers. */
const f = document.querySelector("form"), key = "form:" + location.pathname;
const mem = (v) => { try { return v === undefined ? JSON.parse(localStorage.getItem(key)) : v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch { return null; } };
if (!f) mem(null);
else {
  for (const [k, v] of mem() || []) for (const e of f.querySelectorAll(`[name="${k}"]`)) { if (e.type === "radio" || e.type === "checkbox") { if (e.value === v) e.checked = true; } else e.value = v; }
  const save = () => { const d = [...new FormData(f)].filter((x) => x[1]); mem(d); const n = new Set(d.map((x) => x[0]).filter((k) => k !== "who").map((k) => k.slice(1))).size, all = f.querySelectorAll("[name^=t]").length; document.getElementById("n").textContent = `الأسئلة المجاب عنها: ${n} من ${all}`; };
  f.addEventListener("input", save); f.addEventListener("change", save); save();
  f.addEventListener("submit", () => { const b = f.querySelector("button"); b.disabled = true; b.textContent = "نرسل..."; setTimeout(() => { b.disabled = false; b.textContent = "إرسال الأجوبة"; }, 15000); });
  addEventListener("pageshow", () => { const b = f.querySelector("button"); b.disabled = false; b.textContent = "إرسال الأجوبة"; });
}
