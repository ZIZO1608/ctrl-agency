/* The client's side of a contract: name, signature, agree, done. */
import { ink } from "/ink.js";
const $ = (i) => document.getElementById(i), ar = document.documentElement.lang === "ar", L = (a, e) => (ar ? a : e), H = { method: "POST", headers: { "x-ctrl": "1", "Content-Type": "application/json" } }, u = "/api" + location.pathname;
const p = ink($("sc"), (s) => { $("sh").hidden = !!s.length; $("sx").hidden = !s.length; });
$("sx").onclick = () => p.clear();
$("sg").onsubmit = async (e) => {
  e.preventDefault(); const say = (t, el) => { $("se").textContent = t; if (el) el.focus(); };
  if (!$("sn").value.trim()) return say(L("اكتبوا الاسم الكامل", "Enter your full name"), $("sn"));
  if (!p.wide()) return say(L("وقّعوا بإصبعكم داخل المربع", "Sign inside the box with your finger"));
  if (!$("sa").checked) return say(L("أكّدوا أنكم قرأتم العقد", "Confirm that you've read the contract"), $("sa"));
  say(L("نحفظ توقيعكم...", "Saving your signature...")); $("sb").disabled = true;
  try { const r = await fetch(u + "/sign", { ...H, body: JSON.stringify({ name: $("sn").value, role: $("sr").value, sign: p.get(), agree: 1 }) }), j = await r.json(); if (!r.ok) throw new Error(String(j.error).split("|")[ar ? 0 : 1] || j.error); history.replaceState(null, "", location.pathname); location.reload(); scrollTo(0, 0); }
  catch (x) { $("sb").disabled = false; say(x instanceof TypeError ? L("لا يوجد اتصال، جرّبوا مرة ثانية", "No connection, try again") : x.message); }
};
fetch(u + "/seen", { ...H, body: "{}" }).catch(() => {});
