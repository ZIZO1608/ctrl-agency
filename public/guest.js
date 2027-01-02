/* One shoot, for a photographer from outside the team: when, where, who to ask for, what to shoot. No login, no prices. */
import { S, $, L, esc, rich, api, link, btn, ask, toast, fmt, icon, CR, JOB } from "/lib.js";
import { pictures, refLinks, shotList } from "/pages/sheet.js";
const token = location.pathname.split("/")[2], url = `/s/${token}`; let d = null; S.lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "ar";
const row = (ic, a, b) => `<div class="gr">${icon(ic)}<div><small>${a}</small><p>${b}</p></div></div>`;
function paint() {
  document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr"; document.title = `${d.client} · CTRL`; const top = `<div class="hd1"><div class="logo">CTRL</div>${btn("lang", "", L("English", "العربية"))}</div>`, when = fmt(d.date, { weekday: "long", day: "numeric", month: "long" });
  if (d.status === "cancelled") { $("p").innerHTML = `${top}<h1>${L("أُلغي هذا التصوير", "This shoot was cancelled")}</h1><p>${esc(d.client)}${L("، ", ", ")}${when}</p>`; return; }
  const m = d.me, plan = d.status === "planned";
  $("p").innerHTML = `${top}<h1>${esc(d.client)}</h1><p class="mute" dir="auto">${esc(d.title)}</p>
  <div class="gat">${CR}<p>${L(`${esc(m.name)}، وقت حضورك`, `${esc(m.name)}, you arrive at`)}</p><bdi>${m.arrive}</bdi><p>${when}</p></div>
  ${plan ? (m.coming ? `<p class="stt1 ${m.coming === "yes" ? "ok" : ""}">${icon(m.coming === "yes" ? "circle-check" : "x", "sm")} ${m.coming === "yes" ? L("قلت إنك ستحضر", "You said you're coming") : `<span class="late">${L("قلت إنك لا تستطيع الحضور", "You said you can't come")}</span>`} ${btn("coming", m.coming === "yes" ? "no" : "yes", m.coming === "yes" ? L("لا أستطيع", "I can't") : L("سأحضر", "I'm coming"))}</p>` : `<div class="acts gac">${btn("coming", "yes", L("سأحضر", "I'm coming"), "p")}${btn("coming", "no", L("لا أستطيع", "I can't"))}</div>`) : ""}
  <section>${row("timer", L("التصوير", "Shoot"), `<bdi dir="ltr">${d.start} - ${d.end}</bdi>`)}${d.place || d.map ? row("map-pin", L("المكان", "Place"), `${esc(d.place)} ${d.map ? link(d.map, L("فتح الخريطة", "Open map")) : ""}`) : ""}${d.contact || d.contact_phone ? row("phone", L("عند الوصول اسأل عن", "On arrival ask for"), `${esc(d.contact)} ${d.contact_phone ? `<a class="lk2" href="tel:${esc(d.contact_phone.replace(/[^\d+]/g, ""))}"><bdi dir="ltr">${esc(d.contact_phone)}</bdi></a>` : ""}`) : ""}${d.crew.length ? row("users", L("معك من الفريق", "With you"), d.crew.map((c) => esc(c.name[S.lang]) + (c.jobs.length ? ` <span class="mute">(${c.jobs.map((j) => JOB()[j]).filter(Boolean).join(L("، ", ", "))})</span>` : "")).join(L("، ", ", "))) : ""}</section>
  ${d.crew_note ? `<section><h2>${L("ملاحظات", "Notes")}</h2><p class="txt" dir="auto">${rich(d.crew_note)}</p></section>` : ""}
  ${d.shots.length ? `<section><h2>${L("اللقطات المطلوبة", "Shot list")}</h2>${shotList({ list: d.shots.map((text) => ({ text })) }, false)}</section>` : ""}
  ${d.pics.length || d.links.length ? `<section><h2>${L("الشكل المطلوب", "The look")}</h2>${pictures(d.pics, `/api/s/${token}/files/`)}${refLinks(d.links)}</section>` : ""}
  ${d.agency.phone ? `<section><p class="mute">${L("لأي سؤال:", "Any question:")} <a class="lk2" href="tel:${esc(d.agency.phone.replace(/[^\d+]/g, ""))}"><bdi dir="ltr">${esc(d.agency.phone)}</bdi></a></p></section>` : ""}`;
}
async function draw() {
  try { d = await api("GET", url); } catch (e) { $("p").innerHTML = `<div class="logo">CTRL</div><p style="margin-top:24px">${e.status === 404 ? "هذا الرابط لم يعد يعمل. اطلب رابطاً جديداً منا.<span dir='ltr' lang='en' style='display:block;text-align:left'>This link no longer works. Please ask us for a new one.</span>" : `${esc(e.message)}<br>${btn("again", "", L("جرّب مرة ثانية", "Try again"))}`}</p>`; return; }
  paint(); if (!document.hidden) api("POST", `${url}/seen`).catch(() => {});
}
const A = { again: draw, lang() { S.lang = S.lang === "ar" ? "en" : "ar"; paint(); }, async coming(v) { if (v === "no" && !(await ask(L("نخبرهم أنك لا تستطيع الحضور؟", "Tell them you can't come?"), L("أخبرهم", "Tell them")))) return; await api("POST", `${url}/coming`, { say: v }); toast(v === "yes" ? L("شكراً، تم التأكيد", "Thanks, confirmed") : L("وصلهم الخبر", "They were told")); await draw(); } };
document.addEventListener("click", async (e) => { const b = e.target.closest("[data-a]"); if (!b || b.dataset.busy) return; b.dataset.busy = 1; b.setAttribute("aria-busy", "true"); try { await A[b.dataset.a](b.dataset.v); } catch (x) { toast(x.message, 1); } b.removeAttribute("aria-busy"); delete b.dataset.busy; });
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("ask").open) draw(); });
draw();
