/*
  Contracts the client signs with a finger on their own phone.
  A draft can be changed. Once sent, its text stays exactly as it was; a change means cancelling it and making a new one.
  Signing keeps who, when and from which device, and a code made from the text and the signature together.
*/
import { V, bad, fail, iso, local, token, sha, addMonths, monthDays } from "./util.mjs";
import { deviceName } from "./auth.mjs";

/* our starting text, in plain words. Management can write its own in Settings. {agency} {client} {rounds} {due} are filled in */
export const TERMS = {
  ar: `الدفع
تُدفع كل فاتورة خلال {due} أيام من تاريخها.

التعديلات
يشمل كل عمل {rounds} جولات تعديل. ما يزيد عنها، أو يُطلب خارج العمل المذكور أعلاه، نتفق على سعره قبل البدء به.

مواعيد التصوير
إذا احتاج أحد الطرفين إلى تأجيل تصوير، يخبر الآخر قبل 24 ساعة على الأقل.

المواد والموافقة
يرسل {client} المعلومات والصور والحسابات التي يحتاجها العمل في وقت مناسب، ويوافق على كل عمل قبل نشره.

ملكية الأعمال
تصبح الأعمال النهائية ملك {client} بعد دفع ثمنها. ويمكن لـ{agency} عرضها ضمن أعمالها، إلا إذا طلب {client} غير ذلك كتابةً.

إنهاء الاتفاق
يمكن لأي طرف إنهاء الاتفاق بإشعار مكتوب قبل 15 يوماً، ويُدفع ثمن ما أُنجز حتى ذلك اليوم.`,
  en: `Payment
Each invoice is paid within {due} days of its date.

Changes
Each piece includes {rounds} rounds of changes. We agree on a price first for anything beyond that, or for work not listed above.

Shoot dates
If either side needs to move a shoot, they tell the other at least 24 hours before.

Materials and approval
{client} sends the information, photos and account access the work needs in good time, and approves each piece before it is published.

Who owns the work
The finished work belongs to {client} once it is paid for. {agency} may show it among its own work unless {client} asks otherwise in writing.

Ending the agreement
Either side can end this agreement with 15 days' written notice. Work finished up to that day is paid for.`
};
const usd = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
/* strokes drawn with a finger: whole numbers inside a 600 by 200 box, never markup */
export function readSign(v){
  const wrong = () => bad("التوقيع غير واضح، وقّعوا مرة ثانية", "The signature isn't clear, please sign again");
  if (!Array.isArray(v) || !v.length || v.length > 80) throw wrong(); let n = 0, x0 = 600, x1 = 0;
  for (const s of v) { if (!Array.isArray(s) || s.length < 2 || s.length % 2) throw wrong(); s.forEach((k, i) => { if (!Number.isInteger(k) || k < 0 || k > (i % 2 ? 200 : 600)) throw wrong(); if (!(i % 2)) { x0 = Math.min(x0, k); x1 = Math.max(x1, k); } }); n += s.length / 2; }
  if (n < 6 || n > 5000 || x1 - x0 < 30) throw wrong(); return JSON.stringify(v);
}

export function contractRoutes({ on, db, money, notes, broadcast, publicUrl, h: { row, id, client, newClient, accept, who } }){
  const { all, one, run, insert, update, tx, log } = db;
  const out = (k) => { const { sign, our_sign, ...r } = k; return { ...r, late_start: !!r.proposal_id && r.status === "signed" && (one("SELECT status FROM proposals WHERE id=?", r.proposal_id) || {}).status === "sent" }; };
  const terms = (lang) => { const s = db.settings(); return s[`terms_${lang}`] || TERMS[lang]; };
  const fill = (t, x) => { const s = db.settings(), o = { agency: x.lang === "en" ? s.agency_en : s.agency_ar, client: x.to_name, rounds: s.rounds, due: s.due_days }; return t.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m)); };
  const yearEnd = (d) => { const m = addMonths(d.slice(0, 7), 12), last = String(monthDays(m)).padStart(2, "0"), dd = d.slice(8) > last ? last : d.slice(8); return `${m}-${dd}`; };

  /* everything the system already knows, written into a new contract */
  function fresh({ proposal, client: cid, lang }){
    const t = local().date, L = (ar, en) => (lang === "en" ? en : ar);
    if (proposal) {
      const p = row("proposals", proposal); lang = p.lang; if (p.status === "draft" || p.status === "rejected") throw bad("أرسل العرض أولاً", "Send the offer first");
      const ls = all("SELECT * FROM proposal_lines WHERE proposal_id=? ORDER BY pos", p.id), single = p.monthly ? ls.filter((l) => l.once).reduce((a, l) => a + l.qty * l.price, 0) : 0, pk = p.package_id && one("SELECT details FROM packages WHERE id=?", p.package_id);
      const work = ls.map((l) => `${l.qty > 1 ? `${l.qty} × ` : ""}${l.descr}${l.once && p.monthly ? L(" (مرة واحدة)", " (one time)") : ""}`).join("\n") + (pk && pk.details ? `\n${pk.details}` : "");
      return { proposal_id: p.id, client_id: p.client_id, to_name: p.to_name, phone: p.phone, lang, work, price: p.monthly ? [L(`${usd(p.total - single)} كل شهر`, `${usd(p.total - single)} every month`), single && L(`${usd(single)} مرة واحدة مع الفاتورة الأولى`, `${usd(single)} once, with the first invoice`)].filter(Boolean).join("\n") : L(`${usd(p.total)} لكامل العمل`, `${usd(p.total)} for all of the work`), starts: t, ends: p.monthly ? yearEnd(t) : null, terms: fill(terms(lang), { lang, to_name: p.to_name }) };
    }
    const x = row("clients", cid); lang = x.lang; const n = (k, ar, en) => (x[k] ? `${x[k]} ${L(ar, en)}` : "");
    return { proposal_id: null, client_id: x.id, to_name: x.name, phone: x.phone, lang, work: [n("posts", "بوستات كل شهر", "posts a month"), n("reels", "ريلز كل شهر", "reels a month"), n("stories", "ستوري كل أسبوع", "stories a week"), n("shoots", "جلسات تصوير كل شهر", "shoots a month")].filter(Boolean).join("\n"), price: x.fee ? L(`${usd(x.fee)} كل شهر`, `${usd(x.fee)} every month`) : "", starts: x.starts && x.starts >= t ? x.starts : t, ends: x.ends && x.ends > t ? x.ends : yearEnd(t), terms: fill(terms(lang), { lang, to_name: x.name }) };
  }
  const read = (b) => { const r = { to_name: V.str(b.to_name, "الاسم على العقد / Name on the contract", { max: 120, req: true }), phone: V.phone(b.phone, "الهاتف / Phone"), lang: V.one(b.lang, ["ar", "en"], "lang", "ar"), work: V.str(b.work, "العمل / The work", { max: 4000, req: true }), price: V.str(b.price, "السعر / Price", { max: 600, req: true }), starts: V.date(b.starts, "البداية / Starts"), ends: V.date(b.ends, "النهاية / Ends", { req: false }), terms: V.str(b.terms, "البنود / Terms", { max: 12000, req: true }) }; if (r.ends && r.ends <= r.starts) throw bad("النهاية يجب أن تكون بعد البداية", "It must end after it starts"); return r; };
  const live = (pid) => one("SELECT * FROM contracts WHERE proposal_id=? AND status<>'void' ORDER BY id DESC LIMIT 1", pid);

  on("GET", "/api/contracts", "prices", () => all("SELECT * FROM contracts ORDER BY id DESC LIMIT 500").map(out));
  on("GET", "/api/contracts/new", "prices", (c) => { const p = Number(c.q.proposal) || 0, k = p && live(p); return k ? { id: k.id } : { draft: fresh({ proposal: p, client: Number(c.q.client) || 0 }) }; });
  on("GET", "/api/contracts/:id", "prices", (c) => ({ ...out(row("contracts", id(c))), my_sign: c.user.sign ? JSON.parse(c.user.sign) : null }));
  on("POST", "/api/contracts", "prices", (c) => tx(() => {
    const p = c.b.proposal_id ? row("proposals", Number(c.b.proposal_id)) : null; if (p && live(p.id)) throw bad("لهذا العرض عقد موجود", "This offer already has a contract");
    const i = insert("contracts", { ...read(c.b), proposal_id: p ? p.id : null, client_id: p ? p.client_id : client(c.b.client_id), token: token(18), user_id: c.user.id, created_at: iso() }); log(c.user, "create", "contract", i, c.b.to_name); broadcast("contracts"); return { id: i };
  }));
  on("PUT", "/api/contracts/:id", "prices", (c) => tx(() => { const k = row("contracts", id(c)); if (k.status !== "draft") throw bad("العقد أُرسل. ألغِه واعمل نسخة جديدة لتعديله.", "This contract was sent. Cancel it and make a new one to change it."); update("contracts", k.id, read(c.b)); broadcast("contracts"); return {}; }));
  on("DELETE", "/api/contracts/:id", "prices", (c) => tx(() => { const k = row("contracts", id(c)); if (k.status !== "draft") throw bad("تُحذف المسودات فقط", "Only drafts can be deleted"); run("DELETE FROM contracts WHERE id=?", k.id); broadcast("contracts"); return {}; }));
  // our side signs once, and that signature is kept for the next contracts
  on("POST", "/api/contracts/:id/send", "prices", (c) => tx(() => {
    const k = row("contracts", id(c)); if (k.status !== "draft") return out(k);
    const s = c.b.sign ? readSign(c.b.sign) : c.user.sign; if (!s) throw fail(400, "وقّع أولاً|Sign first", "sign"); if (c.b.sign) update("users", c.user.id, { sign: s });
    update("contracts", k.id, { status: "sent", number: money.number("CON"), our_name: k.lang === "en" ? c.user.name_en : c.user.name_ar, our_sign: s, user_id: c.user.id, sent_at: iso() }); log(c.user, "send", "contract", k.id, k.to_name); broadcast("contracts"); return out(row("contracts", k.id));
  }));
  on("POST", "/api/contracts/:id/void", "prices", (c) => tx(() => { const k = row("contracts", id(c)); if (!["sent", "signed"].includes(k.status)) throw bad("هذا العقد ليس مرسلاً", "This contract isn't sent"); cancel(c.user, k.id); return {}; }));

  /* the client's phone */
  const mine = (tk) => { const k = one("SELECT * FROM contracts WHERE token=? AND status<>'draft'", tk); if (!k) throw fail(404, "غير موجود|Not found"); return k; };
  on("POST", "/api/d/:token/sign", "open", (c) => {
    c.limit("sign", 10); let k = mine(c.p.token); if (k.status === "signed") return {}; if (k.status !== "sent") throw bad("أُلغي هذا العقد، اطلبوا النسخة الجديدة", "This contract was cancelled, ask us for the new one");
    const name = V.str(c.b.name, "الاسم / Name", { max: 120, req: true }), role = V.str(c.b.role, "الصفة / Role", { max: 80 }), sign = readSign(c.b.sign), at = iso(); if (!Number(c.b.agree)) throw bad("أكّدوا أنكم قرأتم العقد", "Confirm that you've read the contract");
    const code = sha(JSON.stringify([k.number, k.to_name, k.work, k.price, k.starts, k.ends, k.terms, k.our_name, k.our_sign, name, role, sign, at])).slice(0, 16);
    tx(() => {
      update("contracts", k.id, { status: "signed", sign_name: name, sign_role: role, sign, signed_at: at, sign_from: [deviceName(c.req.headers["user-agent"]), c.ip].filter(Boolean).join(" · ").slice(0, 200), code });
      if (k.proposal_id) run("UPDATE proposals SET client_ok_at=? WHERE id=? AND client_ok_at IS NULL", at, k.proposal_id);
      log(null, "sign", "contract", k.id, k.to_name); broadcast("contracts"); broadcast("proposals");
    });
    // the signature is safe. Starting the work comes after it, and a problem there never undoes it
    let begun = null; try { begun = tx(() => begin(row("contracts", k.id))); } catch (e) { db.error("contract start", e); }
    const cid = row("contracts", k.id).client_id;
    notes.notify(notes.who("prices"), { ar: [`${k.to_name} وقّع العقد`, begun ? (begun.check ? "بدأ العمل. مسودة فاتورة هذا الشهر عُدّلت باليد، ضع فيها السعر الجديد" : !begun.invoice_id ? "بدأ العمل. فاتورة هذا الشهر صادرة من قبل، والسعر الجديد يبدأ الشهر القادم" : "مسودة الفاتورة والعمل جاهزة لمراجعتك") : k.proposal_id ? "افتح العرض وابدأ العمل" : name], en: [`${k.to_name} signed the contract`, begun ? (begun.check ? "The work has started. This month's draft invoice was changed by hand, so put the new price in it" : !begun.invoice_id ? "The work has started. This month is already invoiced, so the new price starts next month" : "The draft invoice and the work are ready for you to check") : k.proposal_id ? "Open the offer and start the work" : name] }, cid ? `#/client/${cid}` : "#/money/contracts", "contract"); return {};
  });
  function begin(k){
    const u = one("SELECT * FROM users WHERE id=? AND active=1", k.user_id) || one("SELECT * FROM users WHERE id=?", who("prices")[0]), p = k.proposal_id && row("proposals", k.proposal_id); let begun = null;
    if (p && p.status === "sent") begun = accept(u, p.id, k.starts);
    const cid = row("contracts", k.id).client_id || (p && row("proposals", p.id).client_id); if (!cid) return begun;
    dates(k, cid); return begun;
  }
  function dates(k, cid){ update("contracts", k.id, { client_id: cid }); update("clients", cid, { active: 1, ...(k.ends ? { starts: k.starts, ends: k.ends } : {}) }); broadcast("clients"); }
  const cancel = (u, i) => { const k = row("contracts", i); update("contracts", k.id, { status: "void" }); log(u, "void", "contract", k.id, k.to_name); broadcast("contracts"); };
  on("POST", "/api/d/:token/seen", "open", (c) => { if (c.user) return {}; for (const t of ["proposals", "contracts"]) if (Number(run(`UPDATE ${t} SET seen_at=? WHERE token=? AND status='sent' AND seen_at IS NULL`, iso(), c.p.token).changes)) broadcast(t); return {}; });
  return { cancel, dates, signed: (pid) => one("SELECT * FROM contracts WHERE proposal_id=? AND status='signed' ORDER BY id DESC LIMIT 1", pid) || null, of: (cid) => all("SELECT * FROM contracts WHERE client_id=? ORDER BY id DESC", cid).map(out), pub: (tk) => one("SELECT * FROM contracts WHERE token=? AND status<>'draft'", tk), forOffer: (pid) => { const k = live(pid); return k ? { id: k.id, status: k.status } : null; } };
}
