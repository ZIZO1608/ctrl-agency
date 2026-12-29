/*
  One questions form behind a private link, for people without an account.
  The page is complete HTML and sends itself, so it also works where scripts don't run. The questions are loaded in Settings, Developer, never kept in the code.
*/
import { V, bad, fail, iso, token } from "./util.mjs";
import { esc } from "./docs.mjs";

export function makeForm({ db, notes }){
  const get = () => db.getKv("form"), answers = () => db.all("SELECT * FROM form_answers ORDER BY id DESC LIMIT 200").map((r) => ({ ...r, answers: JSON.parse(r.answers) }));
  const words = (l, n, max, len) => { if (!Array.isArray(l) || l.length > max) throw bad("هذا ليس ملف أسئلة", "This isn't a questions file"); return l.map((x) => V.str(x, n, { max: len, req: true })); };
  function load(b){
    if (!b || !Array.isArray(b.questions) || !b.questions.length || b.questions.length > 60) throw bad("هذا ليس ملف أسئلة", "This isn't a questions file");
    const s = (x, max, req = false) => V.str(x, "form", { max, req }), old = get();
    const f = { token: old ? old.token : token(18), title: s(b.title, 120, true), intro: s(b.intro, 600), thanks: s(b.thanks, 300), who: words(b.who || [], "who", 10, 60),
      questions: b.questions.map((q) => ({ section: s(q.section, 60), text: s(q.text, 300, true), short: s(q.short || q.text, 120), hint: s(q.hint, 200), options: words(q.options || [], "option", 12, 80), many: q.many ? 1 : 0, write: s(q.write, 160), long: q.long ? 1 : 0 })) };
    db.setKv("form", f); return f;
  }
  const page = (title, main) => `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/form.css"></head><body><main><div class="logo" dir="ltr">CTRL</div>${main}</main></body></html>`;
  const pick = (type, name, o, req = "") => `<label class="op"><input type="${type}" name="${name}" value="${esc(o)}" ${req}><span>${esc(o)}</span></label>`;
  function show(f, { done = false, error = "" } = {}){
    if (done) return page(f.title, `<div id="done"><h1>وصلت أجوبتكم</h1><p class="in">${esc(f.thanks || "شكراً لكم.")}</p><p><a href="/f/${f.token}">تعبئة مرة ثانية</a></p></div><script src="/form.js"></script>`);
    let sec = null; const qs = f.questions.map((q, i) => `${q.section !== sec ? `<h2>${esc(sec = q.section)}</h2>` : ""}<fieldset><legend>${esc(q.text)}</legend>${q.hint ? `<small>${esc(q.hint)}</small>` : ""}${q.options.length ? `<div class="ops">${q.options.map((o) => pick(q.many ? "checkbox" : "radio", `q${i}`, o)).join("")}</div>` : ""}${q.long ? `<textarea name="t${i}" rows="4" maxlength="1500" placeholder="${esc(q.write)}" aria-label="${esc(q.write || q.text)}"></textarea>` : `<input type="text" name="t${i}" maxlength="500" placeholder="${esc(q.write)}" aria-label="${esc(q.write || q.text)}">`}</fieldset>`).join("");
    return page(f.title, `<h1>${esc(f.title)}</h1><p class="in">${esc(f.intro)}</p>${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}<form method="post" action="/f/${f.token}" accept-charset="utf-8">${f.who.length ? `<fieldset><legend>من يجاوب؟</legend><div class="ops">${f.who.map((o) => pick("radio", "who", o, "required")).join("")}</div></fieldset>` : ""}${qs}<div class="send"><button>إرسال الأجوبة</button><small id="n"></small></div></form><script src="/form.js"></script>`);
  }
  function save(f, d){
    const who = f.who.includes(d.get("who")) ? d.get("who") : "", a = f.questions.map((q, i) => ({ q: q.short, a: [...new Set(d.getAll(`q${i}`))].filter((x) => q.options.includes(x)).slice(0, q.many ? 12 : 1), t: String(d.get(`t${i}`) || "").replace(/\r\n/g, "\n").trim().slice(0, 1500) })).filter((x) => x.a.length || x.t);
    if (f.who.length && !who) return "اختاروا من يجاوب، ثم أرسلوا مرة ثانية."; if (!a.length) return "لم تجاوبوا على أي سؤال بعد.";
    const j = JSON.stringify(a), last = db.one("SELECT answers FROM form_answers WHERE who=? ORDER BY id DESC LIMIT 1", who); if (last && last.answers === j) return "";   // pressed twice
    if (db.one("SELECT COUNT(*) n FROM form_answers").n >= 200) throw fail(429, "وصلت أجوبة كثيرة|Too many answers already");
    db.insert("form_answers", { who, answers: j, at: iso() });
    notes.notify(db.all("SELECT id FROM users WHERE active=1 AND level='manager'").map((x) => x.id), { ar: ["وصلت أجوبة", `${who || f.title}: ${a.length} من ${f.questions.length}`], en: ["Answers received", `${who || f.title}: ${a.length} of ${f.questions.length}`] }, "#/settings/dev"); return "";
  }
  async function handle(req, res, tk, read){
    const f = get(); if (!f || f.token !== tk) throw fail(404, "هذا الرابط لا يعمل|This link doesn't work");
    const send = (h, code = 200) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(h); };
    if (req.method === "GET" || req.method === "HEAD") return send(show(f, { done: req.url.endsWith("?ok") }));
    if (req.method !== "POST") throw fail(405, "غير مسموح|Not allowed");
    const error = save(f, new URLSearchParams(await read(req))); if (error) return send(show(f, { error }), 400);
    res.statusCode = 303; res.setHeader("Location", `/f/${f.token}?ok`); res.end();
  }
  return { get, load, answers, handle, remove(){ db.run("DELETE FROM settings WHERE key='form'"); db.run("DELETE FROM form_answers"); } };
}
