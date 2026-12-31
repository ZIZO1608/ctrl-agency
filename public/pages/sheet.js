/* The call sheet of a day: who arrives when, where, who to ask for and what to shoot. Also the shots and pictures the client approves. */
import { S, $, L, esc, rich, boss, get, post, put, del, upload, shrink, icon, ib, btn, fld, pair, picker, link, dlg, form, ask, toast, A, F, I, P, refresh, today, addDays, day, fmt, usd, wa, site, mark, face, count, copy } from "/lib.js";

const comma = () => L("، ", ", "), full = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" }), nm = (p) => p.name[S.lang], pic = (p) => (p.user_id ? face(p.user_id) : mark(p.out_id + 4, nm(p), "p"));
const live = (s) => s.status === "planned" && s.date >= today(), mayBoard = (s) => s.status === "planned" && (boss() || !s.board);
const pill = (c, t) => `<span class="pill ${c}">${t}</span>`;
/* did they answer, and did they open it */
const state = (p) => (p.coming === "no" ? pill("bad", L("لا يستطيع", "Can't come")) : p.coming === "yes" ? pill("ok", L("سيحضر", "Coming")) : p.seen_at ? pill("half", L("فتحها ولم يجب", "Opened, no answer")) : pill("", L("لم يفتحها بعد", "Not opened yet")));
/* everyone on the shoot, the earliest first */
export const crewList = (s) => `<ul class="cst">${[...s.people].sort((a, b) => ((a.arrive || s.start) < (b.arrive || s.start) ? -1 : 1)).map((p) => `<li>${pic(p)}<div><b>${esc(nm(p))}</b>${p.out_id ? `<small>${L("من خارج الفريق", "Outside the team")}</small>` : ""}</div><bdi class="hr">${p.arrive || s.start}</bdi>${live(s) ? state(p) : ""}${live(s) && boss() && p.out_id ? btn("sheet-out", `${s.id}:${p.out_id}`, `${icon("send", "sm")} ${L("إرسال الورقة", "Send the sheet")}`) : ""}</li>`).join("")}</ul>`;
const call = (s) => (s.contact || s.contact_phone ? `<p class="cta">${icon("phone", "sm")}<span>${L("عند الوصول اسأل عن", "On arrival ask for")} <b>${esc(s.contact)}</b></span>${s.contact_phone ? `<a class="lk2" href="tel:${esc(s.contact_phone.replace(/[^\d+]/g, ""))}"><bdi dir="ltr">${esc(s.contact_phone)}</bdi></a>` : ""}</p>` : "");
export const shotList = (s, tick = true) => (s.list.length ? `<ol class="sht">${s.list.map((x, i) => `<li class="${x.done ? "on" : ""}">${tick ? `<label class="chk"><input type="checkbox" data-i="shot" data-id="${s.id}" data-t="${esc(x.text)}" ${x.done ? "checked" : ""}> <span dir="auto">${rich(x.text)}</span></label>` : `<bdi>${i + 1}</bdi><span dir="auto">${rich(x.text)}</span>`}</li>`).join("")}</ol>` : "");
export const pictures = (l, url, rm) => (l.length ? `<div class="mbd">${l.map((f) => `<div><a href="${url}${f.id}" target="_blank" rel="noopener" aria-label="${esc(f.name)}"><img src="${url}${f.id}" alt="" loading="lazy"></a>${rm && rm(f) ? `<button type="button" class="tdel" data-a="pic-del" data-v="${f.id}" aria-label="${L("حذف الصورة", "Remove the picture")}">${icon("x", "sm")}</button>` : ""}</div>`).join("")}</div>` : "");
export const refLinks = (l, rm) => (l.length ? `<ul class="mbl">${l.map((x) => `<li>${link(x.url, esc(x.title) || null)}${rm ? ib("ref-del", rm + ":" + x.id, "x", L("حذف الرابط", "Remove the link")) : ""}</li>`).join("")}</ul>` : "");

/* ---- inside the shoot: the sheet, the shots, the pictures, the client's answer ---- */
function approval(s) {
  if (!boss() || !live(s)) return s.board === "ok" ? `<p class="stt1 ok">${icon("circle-check", "sm")} ${L("الزبون وافق على هذه اللقطات", "The client approved these shots")}</p>` : "";
  const any = s.list.length || s.pics.length || s.links.length, box = (t, p, b, c = "") => `<div class="ask1 ${c}" data-tour="board"><div><b>${t}</b><p>${p}</p></div>${b}</div>`, send = (t, c = "p") => btn("board-send", s.id, t, c); if (!any) return "";
  if (s.board === "ok") return `<p class="stt1 ok">${icon("circle-check", "sm")} ${L("الزبون وافق على اللقطات. أي تعديل عليها يحتاج موافقته من جديد.", "The client approved the shots. Any change asks them again.")}</p>`;
  if (s.board === "again") return box(L("تغيّرت بعد موافقة الزبون", "Changed after the client approved"), L("أرسل له الرابط ليوافق على التعديل.", "Send the link so they can approve the change."), send(L("إرسال بواتساب", "Send on WhatsApp")));
  if (s.board === "change") return box(L("الزبون يريد تعديلاً", "The client wants a change"), `<span dir="auto">${esc(s.board_note)}</span>`, send(L("عدّلتها، أرسلها من جديد", "Changed, send it again")));
  if (s.board === "sent") return `<p class="stt1">${icon("send", "sm")} ${s.board_seen ? L("الزبون فتحها ولم يجب بعد", "The client opened it, no answer yet") : L("أُرسلت للزبون ولم يفتحها بعد", "Sent to the client, not opened yet")} ${btn("board-send", s.id, L("إرسال مرة ثانية", "Send again"))} ${btn("board-off", s.id, L("إخفاؤها عنه", "Hide it from them"))}</p>`;
  return box(L("دع الزبون يوافق قبل يوم التصوير", "Let the client approve before the day"), L("يرى اللقطات والصور على صفحته، ويوافق أو يكتب ما يغيّره.", "They see the shots and pictures on their page, and approve or say what to change."), send(L("إرسال بواتساب", "Send on WhatsApp")));
}
export function shootMore(s) {
  const can = mayBoard(s), n = s.list.filter((x) => x.done).length;
  return `<section data-tour="sheet"><div class="h2r"><h2>${L("ورقة التصوير", "Call sheet")}</h2><span class="ends"><a class="btn" href="#/sheet/${s.date}">${icon("file-text", "sm")} ${L("ورقة اليوم", "The day's sheet")}</a>${boss() && s.status === "planned" ? btn("sheet-edit", s.id, `${icon("pencil", "sm")} ${L("تعديل", "Edit")}`) : ""}</span></div>${crewList(s)}${call(s)}${s.crew_note ? `<p class="txt" dir="auto" style="margin-top:12px">${rich(s.crew_note)}</p>` : ""}</section>
  <section data-tour="shots"><div class="h2r"><h2>${L("اللقطات المطلوبة", "Shot list")}${s.list.length ? ` <bdi class="mute" dir="ltr">${n}/${s.list.length}</bdi>` : ""}</h2>${can ? btn("shots-edit", s.id, s.list.length ? `${icon("pencil", "sm")} ${L("تعديل", "Edit")}` : `${icon("plus", "sm")} ${L("كتابة اللقطات", "Write the shots")}`) : ""}</div>${shotList(s) || `<p class="mute">${L("لا توجد لقطات مكتوبة.", "No shots written yet.")}</p>`}</section>
  ${can || s.pics.length || s.links.length ? `<section><h2>${L("صور وأفكار للشكل المطلوب", "Pictures for the look")}</h2>${pictures(s.pics, "/api/files/", can && ((f) => boss() || f.user_id === S.boot.user.id))}${refLinks(s.links, can && s.id)}${can ? `<div class="acts l">${picker("pics", `<span id="pcs">${L("إضافة صور", "Add pictures")}</span>`, "image", "image/jpeg,image/png,image/webp,image/gif")}${btn("ref-add", s.id, `${icon("link")} ${L("إضافة رابط", "Add a link")}`)}</div>` : ""}</section>` : ""}
  ${approval(s) ? `<section>${approval(s)}</section>` : ""}`;
}
const again = async (i) => { if ($("dlg").open && S.pop === "shoot") await P.shoot.open([i], true); refresh.page(); };
/* my own sheet, opened: whoever planned the day can see that I read it */
export const seen = (s) => { const me = s.people.find((p) => p.user_id === S.boot.user.id); if (me && !me.seen_at && live(s) && navigator.onLine) post(`/shoots/${s.id}/seen`).catch(() => {}); };
I.shot = async (el) => { const on = el.checked; try { await post(`/shoots/${el.dataset.id}/shot`, { text: el.dataset.t, done: on ? 1 : 0 }); el.closest("li").classList.toggle("on", on); } catch (e) { el.checked = !on; throw e; } };
I.pics = async (el) => {
  const i = W.id, fs = [...el.files], t = $("pcs"); if (!fs.length) return; el.disabled = true; let bad = "";
  for (const [k, f] of fs.entries()) try { const x = f.type === "image/gif" ? f : await shrink(f, 1600); await upload(`/shoots/${i}/files`, x, (p) => { t.textContent = `${fs.length > 1 ? `${k + 1}/${fs.length} ` : ""}${Math.round(p * 100)}%`; }, f.name || "picture", x.type); } catch (e) { bad = e.message; break; }
  toast(bad || L("تمت الإضافة", "Added")); if ($("dlg").open && S.pop === "shoot" && W.id === i) await again(i);
};
const W = { id: 0 }; export const showing = (i) => { W.id = i; };
A["pic-del"] = async (v) => { if (await ask(L("حذف هذه الصورة؟", "Remove this picture?"), L("حذف", "Remove"), { danger: true })) { await del(`/files/${v}`); await again(W.id); } };
A["ref-del"] = async (v) => { const [i, k] = v.split(":"); await del(`/shoots/${i}/links/${k}`); await again(i); };
A["ref-add"] = (v) => dlg(L("رابط لفكرة أو مثال", "A link to an idea or example"), form("shoot-ref", `<input type="hidden" name="id" value="${v}">${fld("url", L("الرابط", "Link"), { req: true, ex: 'inputmode="url" dir="ltr"' })}${fld("title", L("ما المهم فيه؟", "What to look at in it"), { ex: 'maxlength="120"' })}`, L("إضافة", "Add"), btn("shoot-back", v, L("رجوع", "Back"))));
A["shoot-back"] = async (v) => { if (S.dirty && !(await ask(L("الخروج بدون حفظ؟", "Leave without saving?"), L("خروج", "Leave")))) return; S.pop = "shoot"; S.dirty = false; await P.shoot.open([v], true); };
const saved = async (i) => { S.dirty = false; S.pop = "shoot"; toast(L("تم الحفظ", "Saved")); await again(i); };
F["shoot-ref"] = async (b) => { await post(`/shoots/${b.id}/links`, { url: /^https?:\/\//i.test(b.url) ? b.url : `https://${b.url}`, title: b.title }); await saved(b.id); };
A["shots-edit"] = async (v) => { const s = await get(`/shoots/${v}`); dlg(L("اللقطات المطلوبة", "Shot list"), form("shots", `<input type="hidden" name="id" value="${v}">${fld("shots", L("كل لقطة على سطر", "One shot on each line"), { v: s.list.map((x) => x.text).join("\n"), rows: 9, ex: 'maxlength="4000" dir="auto"' })}`, L("حفظ", "Save"), btn("shoot-back", v, L("رجوع", "Back")))); };
F.shots = async (b) => { await put(`/shoots/${b.id}/shots`, { shots: b.shots }); await saved(b.id); };
A["sheet-edit"] = async (v) => {
  const s = await get(`/shoots/${v}`); dlg(L("ورقة التصوير", "Call sheet"), form("sheet", `<input type="hidden" name="id" value="${v}"><p class="mute" style="margin-bottom:14px">${full(s.date)}${comma()}<bdi dir="ltr">${s.start} - ${s.end}</bdi></p><fieldset class="arv"><legend>${L("متى يصل كل شخص؟", "When does each person arrive?")}</legend>${s.people.map((p) => `<div>${pic(p)}<span>${esc(nm(p))}</span>${fld(`at_${p.key}`, `<span class="sr">${esc(nm(p))}</span>`, { type: "time", v: p.arrive || s.start })}</div>`).join("")}</fieldset>
  ${pair(fld("contact", L("الشخص المسؤول بالمكان", "Contact at the place"), { v: s.contact, ex: 'maxlength="80"' }), fld("contact_phone", L("رقمه", "Their number"), { v: s.contact_phone, type: "tel" }))}${fld("crew_note", L("ملاحظة للفريق فقط، لا يراها الزبون", "A note for the crew only, the client doesn't see it"), { v: s.crew_note, rows: 3, ex: 'maxlength="2000" dir="auto"' })}`, L("حفظ وإخبار الفريق", "Save and tell the crew"), btn("shoot-back", v, L("رجوع", "Back"))));
};
F.sheet = async (b) => { const arrive = {}; for (const k in b) if (k.startsWith("at_")) arrive[k.slice(3)] = b[k]; const r = await put(`/shoots/${b.id}/sheet`, { contact: b.contact, contact_phone: b.contact_phone, crew_note: b.crew_note, arrive }); await saved(b.id); if (r.told) toast(L("تم الحفظ، ووصل إشعار للفريق", "Saved, and the crew was told")); };

/* ---- WhatsApp: the message is written here, a person sends it ---- */
async function whats(make) { const w = open("", "_blank"); try { const u = await make(); if (w) { w.opener = null; w.location = u; } else location.href = u; } catch (e) { if (w) w.close(); throw e; } }
const say = (en, f) => { const l = S.lang; S.lang = en ? "en" : "ar"; try { return f(); } finally { S.lang = l; } };
A["board-send"] = async (v) => { await whats(async () => {
  const s = await get(`/shoots/${v}`), c = await get(`/clients/${s.client_id}`), { token } = await post(`/shoots/${v}/board`), en = c.lang === "en", d = say(en, () => full(s.date)), u = `${site()}/c/${token}/shoot`;
  return wa(c.phone, en ? `Hello, here is what we plan to shoot on ${d} ("${s.title}"). Please have a look and approve it, or tell us what to change:\n${u}` : `مرحبا، جهزنا أفكار ولقطات تصوير "${s.title}" يوم ${d}. شوفوها ووافقوا عليها، أو اكتبولنا شو منغيّر:\n${u}`);
}); await again(v); };
A["board-off"] = async (v) => { if (await ask(L("إخفاء اللقطات عن صفحة الزبون؟", "Hide the shots from the client's page?"), L("إخفاء", "Hide"))) { await post(`/shoots/${v}/board`, { off: 1 }); await again(v); } };
A["sheet-out"] = async (v) => { const [i, o] = v.split(":"); await whats(async () => { const s = await get(`/shoots/${i}`), p = s.people.find((x) => x.out_id === Number(o)), { token } = await post(`/shoots/${i}/out/${o}`), d = say(false, () => full(s.date)), fee = ((s.pay || []).find((x) => x.key === p.key) || {}).fee; return wa(p.phone, `مرحبا ${p.name.ar}، هي تفاصيل تصوير ${s.client} يوم ${d}. وقت حضورك ${p.arrive || s.start}${fee ? `، والأجر ${usd(fee)}` : ""}. العنوان وكل شي هون، وخبرنا إذا جايي:\n${site()}/s/${token}`); }); };
const asText = (d) => [L(`تصوير ${full(d.date)}`, `Shoots on ${full(d.date)}`), ...d.shoots.map((s) => [`*${s.client}${comma()}${s.title}*`, `${L("التصوير", "Shoot")}: ${s.start} - ${s.end}`, s.leave_at && `${L("الانطلاق", "Leave at")}: ${s.leave_at}`, s.people.length && `${L("الحضور", "Arrive")}: ${s.people.map((p) => `${nm(p)} ${p.arrive || s.start}`).join(comma())}`, s.place && `${L("المكان", "Place")}: ${s.place}`, s.map, (s.contact || s.contact_phone) && `${L("عند الوصول", "On arrival")}: ${[s.contact, s.contact_phone].filter(Boolean).join(" ")}`, s.crew_note].filter(Boolean).join("\n"))].join("\n\n");
A["sheet-wa"] = () => { window.open(wa("", asText(D.d)), "_blank", "noopener"); }; A["sheet-copy"] = () => copy(asText(D.d)); A.print = () => print();

/* ---- the sheet of the whole day ---- */
const D = { d: null };
const one = (s) => `<article class="csh h${s.client_id % 9}"><header><bdi class="big">${s.start}</bdi><div><h3><a href="#/shoot/${s.id}">${esc(s.client)}</a></h3><p>${esc(s.title)}</p></div>${s.status === "done" ? pill("ok", L("تم التصوير", "Done")) : ""}</header>
  <div class="cs2"><div><h4>${L("الحضور", "Arrival")}</h4>${crewList(s)}</div><div><h4>${L("المكان والوقت", "Place and time")}</h4><p>${icon("timer", "sm")} <bdi dir="ltr">${s.start} - ${s.end}</bdi>${s.leave_at ? `${comma()}${L("الانطلاق", "leave at")} <bdi>${s.leave_at}</bdi>` : ""}</p>${s.place || s.map ? `<p>${icon("map-pin", "sm")} ${esc(s.place)} ${s.map ? link(s.map, L("الخريطة", "Map")) : ""}</p>` : `<p class="mute">${L("لم يُكتب المكان.", "No place written.")}</p>`}${call(s)}${s.crew_note ? `<p class="crn" dir="auto">${rich(s.crew_note)}</p>` : ""}${boss() && live(s) && !s.contact && !s.crew_note ? btn("sheet-edit", s.id, `${icon("pencil", "sm")} ${L("إضافة أوقات الحضور ومسؤول المكان", "Add arrival times and a contact")}`) : ""}</div></div>
  ${s.list.length ? `<h4>${L("اللقطات", "Shots")} <bdi class="mute" dir="ltr">${s.list.filter((x) => x.done).length}/${s.list.length}</bdi>${s.board === "ok" ? ` ${pill("ok", L("وافق الزبون", "Client approved"))}` : ""}</h4>${shotList(s, s.status !== "cancelled")}` : ""}${s.pics.length || s.links.length ? `<h4>${L("الشكل المطلوب", "The look")}</h4>${pictures(s.pics, "/api/files/")}${refLinks(s.links)}` : ""}</article>`;
P.sheet = {
  up: "#/calendar", topics: ["shoots"], title: () => L("ورقة اليوم", "Call sheet"), load: (v) => get(`/sheet/${/^20\d\d-\d\d-\d\d$/.test(v || "") ? v : today()}`), after: (d) => d.shoots.forEach(seen),
  view(d) {
    D.d = d; const n = d.shoots.length, at = (k) => `#/sheet/${addDays(d.date, k)}`;
    return `<div class="dsh"><div class="mnav"><a class="ic" href="${at(-1)}" aria-label="${L("اليوم السابق", "Previous day")}">${icon("chevron-left", "flip")}</a><b>${/\d/.test(day(d.date)) ? fmt(d.date, { weekday: "long" }) : day(d.date)}</b><a class="ic" href="${at(1)}" aria-label="${L("اليوم التالي", "Next day")}">${icon("chevron-right", "flip")}</a></div>
    <header class="shd"><h2>${fmt(d.date, { weekday: "long" })} <span>${fmt(d.date, { day: "numeric", month: "long" })}</span></h2><p>${n ? count(n, "تصوير واحد", "تصويران", "جلسات تصوير", "جلسة تصوير", "shoot", "shoots") : L("لا يوجد تصوير بهذا اليوم.", "No shoots on this day.")}</p>${n ? `<div class="acts l" data-tour="sheet-send">${btn("sheet-wa", "", `${icon("send")} ${L("إرسال للمجموعة", "Send to the group")}`, "p")}${btn("print", "", `${icon("printer")} ${L("طباعة", "Print")}`)}</div>` : ""}</header>${d.shoots.map(one).join("")}</div>`;
  }
};
