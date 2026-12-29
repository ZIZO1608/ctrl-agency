/*
  One questions form at /questions, for people without an account. Anyone can answer; only the manager can read the answers.
  The page is complete HTML and sends itself, so it also works where scripts don't run. It starts with questions.json; another file can be loaded in Settings, Developer.
*/
import fs from "node:fs";
import { V, bad, fail, iso } from "./util.mjs";
import { esc } from "./docs.mjs";

export function makeForm({ db, notes }){
  const get = () => { const f = db.getKv("form") || FIRST; return f.off ? null : f; }, answers = () => db.all("SELECT * FROM form_answers ORDER BY id DESC LIMIT 200").map((r) => ({ ...r, answers: JSON.parse(r.answers) }));
  const words = (l, n, max, len) => { if (!Array.isArray(l) || l.length > max) throw bad("هذا ليس ملف أسئلة", "This isn't a questions file"); return l.map((x) => V.str(x, n, { max: len, req: true })); };
  function read(b){
    if (!b || !Array.isArray(b.questions) || !b.questions.length || b.questions.length > 60) throw bad("هذا ليس ملف أسئلة", "This isn't a questions file");
    const s = (x, max, req = false) => V.str(x, "form", { max, req });
    return { title: s(b.title, 120, true), intro: s(b.intro, 600), thanks: s(b.thanks, 300), who: words(b.who || [], "who", 10, 60),
      questions: b.questions.map((q) => ({ section: s(q.section, 60), text: s(q.text, 300, true), short: s(q.short || q.text, 120), hint: s(q.hint, 200), options: words(q.options || [], "option", 12, 80), many: q.many ? 1 : 0, write: s(q.write, 160), long: q.long ? 1 : 0 })) };
  }
  const FIRST = read(JSON.parse(fs.readFileSync(new URL("./questions.json", import.meta.url), "utf8")));
  const page = (title, main) => `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/form.css"></head><body><main><div class="logo" dir="ltr">CTRL</div>${main}</main></body></html>`;
  const pick = (type, name, o, req = "") => `<label class="op"><input type="${type}" name="${name}" value="${esc(o)}" ${req}><span>${esc(o)}</span></label>`;
  function show(f, { done = false, error = "" } = {}){
    if (done) return page(f.title, `<div id="done"><h1>وصلت أجوبتكم</h1><p class="in">${esc(f.thanks || "شكراً لكم.")}</p><p><a href="/questions">تعبئة مرة ثانية</a></p></div><script src="/form.js"></script>`);
    let sec = null; const qs = f.questions.map((q, i) => `${q.section !== sec ? `<h2>${esc(sec = q.section)}</h2>` : ""}<fieldset><legend>${esc(q.text)}</legend>${q.hint ? `<small>${esc(q.hint)}</small>` : ""}${q.options.length ? `<div class="ops">${q.options.map((o) => pick(q.many ? "checkbox" : "radio", `q${i}`, o)).join("")}</div>` : ""}${q.long ? `<textarea name="t${i}" rows="4" maxlength="1500" placeholder="${esc(q.write)}" aria-label="${esc(q.write || q.text)}"></textarea>` : `<input type="text" name="t${i}" maxlength="500" placeholder="${esc(q.write)}" aria-label="${esc(q.write || q.text)}">`}</fieldset>`).join("");
    return page(f.title, `<h1>${esc(f.title)}</h1><p class="in">${esc(f.intro)}</p>${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}<form method="post" action="/questions" accept-charset="utf-8">${f.who.length ? `<fieldset><legend>من يجاوب؟</legend><div class="ops">${f.who.map((o) => pick("radio", "who", o, "required")).join("")}</div></fieldset>` : `<fieldset><legend>من يجاوب؟</legend><input type="text" name="who" maxlength="60" required autocomplete="name" placeholder="الاسم" aria-label="الاسم"></fieldset>`}${qs}<div class="send"><button>إرسال الأجوبة</button><small id="n"></small></div></form><script src="/form.js"></script>`);
  }
  function save(f, d){
    const name = String(d.get("who") || "").replace(/\s+/g, " ").trim().slice(0, 60), who = !f.who.length || f.who.includes(name) ? name : "", a = f.questions.map((q, i) => ({ q: q.short, a: [...new Set(d.getAll(`q${i}`))].filter((x) => q.options.includes(x)).slice(0, q.many ? 12 : 1), t: String(d.get(`t${i}`) || "").replace(/\r\n/g, "\n").trim().slice(0, 1500) })).filter((x) => x.a.length || x.t);
    if (!who) return "اكتبوا من يجاوب، ثم أرسلوا مرة ثانية."; if (!a.length) return "لم تجاوبوا على أي سؤال بعد.";
    const j = JSON.stringify(a), last = db.one("SELECT answers FROM form_answers WHERE who=? ORDER BY id DESC LIMIT 1", who); if (last && last.answers === j) return "";   // pressed twice
    if (db.one("SELECT COUNT(*) n FROM form_answers").n >= 200) throw fail(429, "وصلت أجوبة كثيرة|Too many answers already");
    db.insert("form_answers", { who, answers: j, at: iso() });
    notes.notify(db.all("SELECT id FROM users WHERE active=1 AND level='manager'").map((x) => x.id), { ar: ["وصلت أجوبة", `${who || f.title}: ${a.length} من ${f.questions.length}`], en: ["Answers received", `${who || f.title}: ${a.length} of ${f.questions.length}`] }, "#/settings/dev"); return "";
  }
  async function handle(req, res, raw){
    const f = get();
    const send = (h, code = 200) => { res.statusCode = code; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(h); };
    if (!f) return send(page("CTRL", `<h1>الأسئلة مغلقة حالياً</h1><p class="in">شكراً لكم.</p>`), 404);
    if (req.method === "GET" || req.method === "HEAD") return send(show(f, { done: req.url.endsWith("?ok") }));
    if (req.method !== "POST") throw fail(405, "غير مسموح|Not allowed");
    const error = save(f, new URLSearchParams(await raw(req))); if (error) return send(show(f, { error }), 400);
    res.statusCode = 303; res.setHeader("Location", `/questions?ok`); res.end();
  }
  return { get, answers, handle, load(b){ db.setKv("form", read(b)); }, reset(){ db.run("DELETE FROM settings WHERE key='form'"); }, close(){ db.setKv("form", { off: 1 }); db.run("DELETE FROM form_answers"); } };
}
