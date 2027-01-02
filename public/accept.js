const b = document.getElementById("ok"), ar = document.documentElement.lang === "ar";
b.onclick = async () => {
  const say = (t) => { let p = document.getElementById("msg"); if (!p) { p = document.createElement("strong"); p.id = "msg"; p.setAttribute("role", "status"); b.after(p); } p.textContent = t; };
  b.disabled = true; say(ar ? "نرسل موافقتكم..." : "Sending your acceptance...");
  try {
    const r = await fetch("/api" + location.pathname + "/accept", { method: "POST", headers: { "x-ctrl": "1", "Content-Type": "application/json" }, body: "{}" }), j = await r.json();
    if (!r.ok) throw new Error(String(j.error).split("|")[ar ? 0 : 1] || j.error);
    say(ar ? "تمت الموافقة، شكراً لكم" : "Accepted, thank you"); b.remove();
  } catch (e) { b.disabled = false; say(e instanceof TypeError ? (ar ? "لا يوجد اتصال، جرّب مرة ثانية" : "No connection, try again") : e.message); }
};
// the agency sees that the page was opened. A preview made by WhatsApp runs no scripts, so it doesn't count
fetch("/api" + location.pathname + "/seen", { method: "POST", headers: { "x-ctrl": "1", "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
