/*
  "Work with us": a public form at /start for people who want to become clients. No account, no app.
  What they send waits on the Clients page. A person decides: make them a client, send an offer, meet, or not now.
*/
import { V, bad, fail, iso, local, addDays, weekday } from "./util.mjs";
import { esc } from "./docs.mjs";

/* key, kind of answer, question, options. "say" is the short name management sees */
const Q = [
  { k: "name", t: "text", max: 120, req: 1, q: ["ما اسم مشروعكم؟", "What's your business called?"], say: ["المشروع", "Business"], ph: ["مثلاً: كافيه الياسمين", "For example: Jasmine Cafe"] },
  { k: "kind", t: "one", q: ["ماذا تعملون؟", "What do you do?"], say: ["المجال", "Field"], o: { food: ["مطعم أو كافيه", "Restaurant or cafe"], fashion: ["أزياء", "Fashion"], beauty: ["تجميل وعناية", "Beauty and care"], health: ["عيادة أو صحة", "Clinic or health"], shop: ["محل أو متجر", "Shop or store"], make: ["مصنع أو ورشة", "Factory or workshop"], learn: ["تعليم وتدريب", "Teaching and training"], home: ["عقارات وديكور", "Property and interiors"], other: ["شيء آخر", "Something else"] } },
  { k: "want", t: "many", q: ["ماذا تحتاجون منا؟", "What do you need from us?"], hint: ["اختاروا أكثر من جواب إذا أردتم", "Choose as many as you like"], say: ["يحتاجون", "They need"], o: { reels: ["ريلز", "Reels"], photo: ["تصوير", "Photography"], design: ["تصاميم", "Designs"], pages: ["إدارة الصفحات كل شهر", "Our pages managed every month"], brand: ["لوغو وهوية", "Logo and identity"], print: ["مطبوعات", "Print"], ads: ["إعلانات ممولة", "Paid ads"], help: ["لا نعرف، انصحونا", "Not sure, advise us"] } },
  { k: "voice", t: "one", q: ["لو كان مشروعكم شخصاً، كيف يتكلم؟", "If your business were a person, how would they talk?"], say: ["أسلوب الكلام", "Tone of voice"], o: { calm: ["هادئ وأنيق", "Calm and elegant"], funny: ["خفيف الدم", "Funny"], bold: ["جريء وواثق", "Bold and sure"], warm: ["دافئ مثل العائلة", "Warm, like family"], expert: ["خبير يشرح ببساطة", "An expert who explains simply"] } },
  { k: "look", t: "one", art: 1, q: ["أي صورة تشبهكم أكثر؟", "Which picture feels most like you?"], say: ["الشكل", "Look"], o: { dark: ["داكن وسينمائي", "Dark, like a film"], clean: ["أبيض ونظيف", "White and clean"], color: ["ألوان وحركة", "Colour and movement"], earth: ["طبيعي ودافئ", "Natural and warm"], lux: ["فخم وراقي", "Luxurious"], free: ["اختاروا لنا", "You choose for us"] } },
  { k: "goal", t: "one", q: ["بعد ثلاثة أشهر، ماذا يفرحكم أكثر؟", "Three months from now, what would make you happiest?"], say: ["الهدف", "Goal"], o: { more: ["زبائن أكثر", "More customers"], open: ["افتتاح ناجح", "A strong opening"], launch: ["منتج جديد يعرفه الجميع", "A new product everyone knows"], known: ["أن يعرفنا الناس", "People know our name"], better: ["صفحة نفتخر بها", "A page we're proud of"] } },
  { k: "like", t: "text", max: 500, q: ["صفحة تحبونها وتتمنون لو كانت لكم؟", "A page you love and wish was yours?"], hint: ["رابط أو اسم الصفحة. يمكنكم تركه فارغاً", "A link or the page's name. You can leave it empty"], say: ["صفحة يحبونها", "A page they love"], ph: ["instagram.com/...", "instagram.com/..."] },
  { k: "how", t: "one", q: ["كيف تفضلون أن نعمل معاً؟", "How would you like to work together?"], say: ["طريقة العمل", "Way of working"], o: { month: ["كل شهر", "Every month"], once: ["عمل واحد الآن", "One job for now"], open: ["نقرر بعد أن نتحدث", "We'll decide after we talk"] }, extra: { k: "budget", max: 120, ph: ["الميزانية التقريبية إن وُجدت (اختياري)", "A rough budget, if you have one (optional)"], say: ["الميزانية", "Budget"] } },
  { k: "when", t: "one", q: ["متى نبدأ؟", "When do we start?"], say: ["البداية", "Start"], o: { now: ["هذا الأسبوع", "This week"], month: ["هذا الشهر", "This month"], later: ["بعد فترة", "Later"], look: ["نستكشف فقط", "Just looking"] } },
];
const PART = { am: ["قبل الظهر", "Before noon"], pm: ["بعد الظهر", "Afternoon"], eve: ["المساء", "Evening"] }, PLACE = { us: ["عندكم في المكتب", "At your office"], them: ["عندنا", "At our place"], call: ["مكالمة", "A call"] };
const MAX_DAY = 40;

export function startRoutes({ on, db, notes, broadcast, h: { row, id, newClient, starter } }){
  const { all, one, insert, update, tx, log } = db, i2 = (lang) => (lang === "en" ? 1 : 0);
  const last9 = (p) => String(p || "").replace(/\D/g, "").slice(-9);
  // the next working days somebody can choose for a meeting
  const days = () => { const off = db.settings().off_days, l = []; for (let d = addDays(local().date, 1); l.length < 5; d = addDays(d, 1)) if (!off.includes(weekday(d))) l.push(d); return l; };
  const dname = (d, e) => new Date(d + "T12:00:00Z").toLocaleDateString(e ? "en-GB" : "ar-SY-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const shell = (e, main, more = "") => `<!DOCTYPE html><html lang="${e ? "en" : "ar"}" dir="${e ? "ltr" : "rtl"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#ffffff"><meta property="og:title" content="CTRL"><meta property="og:description" content="${e ? "Tell us about your business in two minutes" : "عرّفونا على مشروعكم بدقيقتين"}"><title>${e ? "Work with CTRL" : "اعملوا مع كنترول"}</title><link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/start.css"><script src="/start.js" defer></script></head><body><header><span class="logo" dir="ltr">CTRL</span>${more}</header>${main}</body></html>`;
  function show(e, { error = "", src = "" } = {}){
    const x = (a) => esc(a[e]), op = (type, k, v, t, art = "") => `<label class="op ${art}"><input type="${type}" name="${k}" value="${v}"><span>${art ? `<i class="art a-${v}" aria-hidden="true"></i>` : ""}<b>${esc(t)}</b></span></label>`, N = Q.length + 2;
    const scene = (n, title, hint, body) => `<fieldset class="sc" data-n="${n}"><legend><small>${e ? `Scene ${n} of ${N}` : `المشهد ${n} من ${N}`}</small>${esc(title)}</legend>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}${body}</fieldset>`;
    const list = Q.map((q, n) => scene(n + 1, q.q[e], q.hint && q.hint[e], (q.t === "text" ? `<input class="big" type="text" name="${q.k}" maxlength="${q.max}" ${q.req ? "required" : ""} placeholder="${x(q.ph)}" aria-label="${x(q.q)}" autocomplete="${q.k === "name" ? "organization" : "off"}">` : `<div class="ops ${q.art ? "arts" : ""}">${Object.entries(q.o).map(([v, t]) => op(q.t === "many" ? "checkbox" : "radio", q.k, v, t[e], q.art ? "arti" : "")).join("")}</div>`) + (q.extra ? `<input type="text" name="${q.extra.k}" maxlength="${q.extra.max}" placeholder="${x(q.extra.ph)}" aria-label="${x(q.extra.ph)}">` : ""))).join("");
    const meet = scene(N - 1, e ? "When shall we meet?" : "متى نلتقي؟", e ? "Optional. We'll confirm on WhatsApp" : "اختياري، ونؤكد لكم على واتساب", `<div class="ops">${days().map((d) => op("radio", "day", d, dname(d, e))).join("")}</div><p class="sub">${e ? "What time suits you?" : "أي وقت يناسبكم؟"}</p><div class="ops">${Object.entries(PART).map(([v, t]) => op("radio", "part", v, t[e])).join("")}</div><p class="sub">${e ? "Where?" : "أين؟"}</p><div class="ops">${Object.entries(PLACE).map(([v, t]) => op("radio", "place", v, t[e])).join("")}</div>`);
    const f = (k, l, more) => `<label class="f"><span>${l}</span><input name="${k}" ${more}></label>`;
    const who = scene(N, e ? "Who are we talking to?" : "مع من نتحدث؟", "", `${f("contact", e ? "Your name" : "الاسم", 'type="text" maxlength="120" required autocomplete="name"')}${f("phone", e ? "WhatsApp number" : "رقم الواتساب", 'type="tel" maxlength="40" required autocomplete="tel" inputmode="tel" dir="ltr" placeholder="09..."')}${f("instagram", e ? "Your page on Instagram (optional)" : "صفحتكم على إنستغرام (اختياري)", 'type="text" maxlength="200" dir="ltr" autocomplete="off" placeholder="@"')}<label class="no" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>`);
    return shell(e, `<main><div class="slate" aria-hidden="true"><i class="clap"></i><dl><div class="w"><dt>${e ? "Project" : "المشروع"}</dt><dd id="s-name"></dd></div><div><dt>${e ? "Field" : "المجال"}</dt><dd id="s-kind"></dd></div><div><dt>${e ? "Look" : "الشكل"}</dt><dd id="s-look"></dd></div><div><dt>${e ? "Scene" : "المشهد"}</dt><dd id="s-n"></dd></div></dl></div>${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}<div class="hello"><h1>${e ? "Tell us your story" : "احكوا لنا قصتكم"}</h1><p>${e ? "A few quick questions, mostly one tap each. We read every answer and get back to you on WhatsApp." : "أسئلة سريعة، معظمها بضغطة واحدة. نقرأ كل جواب ونرد عليكم على واتساب."}</p></div><form method="post" action="/start${e ? "?lang=en" : ""}" accept-charset="utf-8"><input type="hidden" name="src" value="${esc(src)}">${list}${meet}${who}<p class="err" id="er" role="alert" hidden></p><div class="nav"><button type="button" id="bk" class="b2" hidden>${e ? "Back" : "رجوع"}</button><button id="go" data-next="${e ? "Next" : "التالي"}" data-skip="${e ? "Skip" : "تخطّي"}" data-send="${e ? "Send" : "إرسال"}" data-busy="${e ? "Sending..." : "نرسل..."}" data-need="${e ? "We need this one to continue" : "نحتاج هذا الجواب لنكمل"}">${e ? "Send" : "إرسال"}</button></div></form></main>`, `<a href="/start${esc([!e && "lang=en", src && `from=${encodeURIComponent(src)}`].filter(Boolean).map((x, i) => (i ? "&" : "?") + x).join(""))}" lang="${e ? "ar" : "en"}">${e ? "العربية" : "English"}</a>`);
  }
  const plain = (e, h, p) => shell(e, `<main class="end"><i class="tick" aria-hidden="true"></i><h1>${h}</h1><p>${p}</p></main>`);

  function save(d, e, limitDay = MAX_DAY){
    const g = (k, max) => String(d.get(k) || "").replace(/\s+/g, " ").trim().slice(0, max); if (g("website", 50)) return;   // only a robot fills the hidden box
    const a = {}; for (const q of Q) { const v = q.t === "text" ? g(q.k, q.max) : [...new Set(d.getAll(q.k))].filter((x) => Object.hasOwn(q.o, x)).slice(0, q.t === "many" ? 12 : 1); if (v.length) a[q.k] = v; if (q.extra && g(q.extra.k, q.extra.max)) a[q.extra.k] = g(q.extra.k, q.extra.max); }
    const dd = g("day", 10), part = g("part", 5), place = g("place", 5); if (days().includes(dd)) a.day = dd; if (PART[part]) a.part = part; if (PLACE[place]) a.place = place;
    const name = V.str(a.name, "اسم المشروع / Business name", { max: 120, req: true }), contact = V.str(g("contact", 120), "الاسم / Your name", { max: 120, req: true }), phone = V.phone(g("phone", 40), "رقم الواتساب / WhatsApp number"); if (!phone || last9(phone).length < 7) throw bad("اكتبوا رقم واتساب صحيحاً", "Enter a valid WhatsApp number");
    const r = { name, contact, phone, instagram: g("instagram", 200).replace(/^@$/, ""), lang: e ? "en" : "ar", answers: JSON.stringify(a), src: g("src", 40).replace(/[^\p{L}\p{N} _-]/gu, "") };
    // the same number again within a day: the newer answers replace the older ones
    const old = all("SELECT * FROM asks WHERE status='new' AND at>?", new Date(Date.now() - 864e5).toISOString()).find((x) => last9(x.phone) === last9(phone) && x.name === name);
    if (old) { update("asks", old.id, r); broadcast("asks"); return; }
    if (one("SELECT COUNT(*) n FROM asks WHERE at>?", new Date(Date.now() - 864e5).toISOString()).n >= limitDay) throw fail(429, "وصلت طلبات كثيرة اليوم، راسلونا على واتساب|Too many requests today, please message us on WhatsApp");
    insert("asks", { ...r, at: iso() }); const w = (a.want || []).map((k) => Q[2].o[k]), t = (n) => [contact, w.map((x) => x[n]).join(n ? ", " : "، ")].filter(Boolean).join(n ? ": " : ": ");
    notes.notify(notes.who("clients"), { ar: [`طلب جديد من ${name}`, t(0)], en: [`New request from ${name}`, t(1)] }, "#/clients", "ask"); broadcast("asks");
  }
  async function handle(req, res, raw, q){
    const e = i2(q.get("lang")), send = (h, code = 200) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(h); };
    if (q.has("ok")) return send(plain(e, e ? "Got it, thank you" : "وصلتنا قصتكم، شكراً لكم", e ? "We're reading it now, and we'll message you on WhatsApp soon." : "نقرأها الآن، ونراسلكم على واتساب قريباً."));
    if (!db.settings().start_open) return send(plain(e, e ? "The form is closed for now" : "النموذج مغلق حالياً", e ? "Message us and we'll gladly talk." : "راسلونا ونتحدث بكل سرور."), 404);
    if (req.method === "GET" || req.method === "HEAD") return send(show(e, { src: String(q.get("from") || "").slice(0, 40) }));
    if (req.method !== "POST") throw fail(405, "غير مسموح|Not allowed");
    const d = new URLSearchParams(await raw(req));
    try { tx(() => save(d, e)); } catch (x) { if (!x.expose) throw x; return send(show(e, { error: String(x.message).split("|")[e] || x.message, src: String(d.get("src") || "").slice(0, 40) }), x.status); }
    res.statusCode = 303; res.setHeader("Location", `/start?${e ? "lang=en&" : ""}ok`); res.end();
  }

  /* what they wrote, with its questions, in both languages */
  function read(r){
    const a = JSON.parse(r.answers), out = []; for (const q of Q.slice(1)) { const v = a[q.k]; if (v) out.push({ k: q.k, q: q.say, a: q.t === "text" ? [v, v] : [0, 1].map((n) => v.map((x) => (q.o[x] || [x, x])[n]).join(n ? ", " : "، ")) }); if (q.extra && a[q.extra.k]) out.push({ k: q.extra.k, q: q.extra.say, a: [a[q.extra.k], a[q.extra.k]] }); }
    if (a.day || a.part || a.place) out.push({ k: "meet", q: ["الاجتماع", "Meeting"], a: [0, 1].map((n) => [a.day && dname(a.day, n), a.part && PART[a.part][n], a.place && PLACE[a.place][n]].filter(Boolean).join(n ? ", " : "، ")) });
    return { ...r, answers: out, day: a.day || null };
  }
  const text = (r, e) => read(r).answers.filter((x) => x.k !== "meet").map((x) => `${x.q[e]}: ${x.a[e]}`).join("\n");
  const known = (r) => { const p = last9(r.phone); return p.length >= 7 ? all("SELECT id,name,phone FROM clients WHERE phone<>''").find((c) => last9(c.phone) === p) || null : null; };
  on("GET", "/api/asks", "clients", () => all("SELECT * FROM asks WHERE status IN ('new','offer') OR at>? ORDER BY status='new' DESC, id DESC LIMIT 200", new Date(Date.now() - 90 * 864e5).toISOString()).map((r) => ({ ...read(r), known: r.status === "new" ? known(r) : null })));
  on("GET", "/api/asks/:id", "clients", (c) => { const r = row("asks", id(c)); return { ...read(r), known: known(r), text: text(r, i2(r.lang)) }; });
  on("POST", "/api/asks/:id/client", "clients", (c) => tx(() => {
    const r = row("asks", id(c)), e = i2(c.user.lang); if (r.client_id) return { id: r.client_id };
    let i = c.b.client_id ? row("clients", Number(c.b.client_id)).id : null;
    if (!i) { i = newClient(c.user, { name: r.name, contact: r.contact, phone: r.phone, instagram: r.instagram, lang: r.lang, notes: text(r, e) }); if (Number(c.b.steps)) starter(c.user, i, r.name); }
    update("asks", r.id, { status: "client", client_id: i }); broadcast("asks");
    // an offer made from this request, and its contract, are for the same client
    db.run("UPDATE contracts SET client_id=?1 WHERE client_id IS NULL AND proposal_id IN (SELECT id FROM proposals WHERE ask_id=?2)", i, r.id); if (Number(db.run("UPDATE proposals SET client_id=? WHERE client_id IS NULL AND ask_id=?", i, r.id).changes)) { broadcast("proposals"); broadcast("contracts"); } return { id: i };
  }));
  // a meeting becomes a task on that day, so it is on the calendar and reminds like everything else
  on("POST", "/api/asks/:id/meet", "clients", (c) => tx(() => {
    const r = row("asks", id(c)), d = V.date(c.b.date, "التاريخ / Date"), at = V.time(c.b.time, "الوقت / Time", { req: false }), ar = c.user.lang === "ar"; if (d < local().date) throw bad("هذا اليوم مضى", "That day has passed");
    const t = insert("tasks", { title: `${ar ? "اجتماع مع" : "Meeting with"} ${r.name}${at ? ` ${at}` : ""}`.slice(0, 160), kind: "other", client_id: r.client_id, assignee_id: c.user.id, due: d, in_package: 0, notes: `${r.contact} ${r.phone}\n${text(r, i2(c.user.lang))}`.slice(0, 4000), created_by: c.user.id, created_at: iso() }); log(c.user, "create", "task", t, r.name);
    update("asks", r.id, { meet_on: d }); broadcast("tasks"); broadcast("asks"); return { id: t };
  }));
  on("PUT", "/api/asks/:id", "clients", (c) => { const r = row("asks", id(c)); if (r.client_id) throw bad("صار زبوناً من قبل", "Already a client"); update("asks", r.id, { status: V.one(c.b.status, ["new", "no"], "status") }); broadcast("asks"); return {}; });
  on("DELETE", "/api/asks/:id", "clients", (c) => tx(() => { const r = row("asks", id(c)); if (r.client_id || one("SELECT 1 FROM proposals WHERE ask_id=?", r.id)) throw bad("مرتبط بزبون أو بعرض", "It's linked to a client or an offer"); db.run("DELETE FROM asks WHERE id=?", r.id); log(c.user, "delete", "ask", null, r.name); broadcast("asks"); return {}; }));
  return { handle, of: (cid) => { const r = one("SELECT * FROM asks WHERE client_id=? ORDER BY id DESC LIMIT 1", cid); return r ? read(r) : null; } };
}
