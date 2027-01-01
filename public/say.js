/*
  One sentence about money, turned into a form to check: "paid 50 thousand for a taxi to Cafe Lamma", "قبضت 200 دولار من كافيه لمّة".
  Fixed words only, no guessing: what is not understood stays empty, and nothing is saved until a person presses Save.
  No screen here, so it can be tested on its own.
*/
const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u064B-\u065F\u0670\u0300-\u036f\u0640]/g, "").replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064a").replace(/[\u0660-\u0669]/g, (c) => c.charCodeAt(0) - 0x660).replace(/[\u06f0-\u06f9]/g, (c) => c.charCodeAt(0) - 0x6f0).replace(/\u066b/g, ".").replace(/\u066c/g, ",");
const W = Object.fromEntries(Object.entries({
  1: "واحد one", 2: "اثنين تنين two", 3: "ثلاثه تلاته ثلاث تلات three", 4: "اربعه اربع four", 5: "خمسه خمس five", 6: "سته ست six", 7: "سبعه سبع seven", 8: "ثمانيه تمانيه ثماني تمن eight", 9: "تسعه تسع nine", 10: "عشره عشر ten", 11: "احدعش eleven", 12: "اتنعش twelve", 15: "خمسطعش fifteen",
  20: "عشرين twenty", 25: "", 30: "ثلاثين تلاتين thirty", 40: "اربعين forty", 50: "خمسين fifty", 60: "ستين sixty", 70: "سبعين seventy", 80: "ثمانين تمانين eighty", 90: "تسعين ninety",
  100: "مئه ميه مايه مائه", 200: "مئتين ميتين مايتين", 300: "ثلاثمئه تلتميه ثلاثميه", 400: "اربعمئه اربعميه", 500: "خمسمئه خمسميه", 600: "ستمئه ستميه", 700: "سبعمئه سبعميه", 800: "ثمانمئه تمنميه", 900: "تسعمئه تسعميه", 2000: "الفين"
}).flatMap(([n, l]) => l.split(" ").filter(Boolean).map((w) => [w, Number(n)])));
const BIG = { الف: 1e3, الاف: 1e3, تالاف: 1e3, thousand: 1e3, k: 1e3, مليون: 1e6, ملايين: 1e6, million: 1e6, hundred: 100 }, HALF = { نص: 0.5, نصف: 0.5, half: 0.5, ربع: 0.25 };
const USD = /^(\$|دولار|دولارات|usd|dollars?|bucks)$/, SYP = /^(ليره|ليرات|ل\.?س\.?|سوري|سوريه|syp|lira|liras|pounds?)$/;

/* the amount: digits or words, "50 الف", "1.5 مليون", "مية وخمسين", "خمسمية ألف" */
function amount(words) {
  let best = null;
  for (let i = 0; i < words.length; i++) {
    let total = 0, part = 0, any = false, j = i, big = 0, word = false, digits = false;
    for (; j < words.length; j++) {
      let w = words[j]; const num = /^\d[\d,]*(\.\d+)?$/.test(w); if (any && w.length > 2 && w[0] === "و" && !(w in W)) w = w.slice(1); else if (any && w === "and") continue; if (!any && w[0] === "ب" && (w.slice(1) in W || w.slice(1) in BIG)) w = w.slice(1);
      if (num) { if (digits) break; const v = Number(w.replace(/,/g, "")); part += v; any = digits = true; }
      else if (w in HALF && !any && words[j + 1] in BIG) { part = HALF[w]; any = word = true; }   // "نص مليون"
      else if (w in BIG) { if (!any && w !== "الف" && w !== "مليون") break; if (w === "hundred") part = (part || 1) * 100; else { total += (part || 1) * BIG[w]; part = 0; big = BIG[w]; } any = word = true; digits = false; }
      else if (w in W) { if (digits) break; part += W[w]; any = word = true; }
      else if (w in HALF && any) { if (big && !part) total += big * HALF[w]; else part += HALF[w]; }
      else break;
    }
    if (!any) continue; const v = total + part, near = [words[j], words[i - 1]], cur = near.map((w) => (USD.test(w || "") ? "USD" : SYP.test(w || "") ? "SYP" : "")).find(Boolean) || "";
    // a number next to its currency wins, then the biggest: "3 reels, 90 dollars" is 90
    const s = (cur ? 1e12 : 0) + v; if (v > 0 && (!best || s > best.s)) best = { s, v, cur, from: i, to: j }; i = Math.max(i, j - 1);
  }
  return best;
}
const CATS = [
  ["transport", /^(تكسي|تاكسي|مواصلات|بنزين|مازوت|سرفيس|نقل|توصيل|taxi|transport|fuel|petrol|gas|bus|delivery)$/], ["subscriptions", /^(اشتراك|اشتراكات|انترنت|نت|كانفا|ادوبي|دومين|استضافه|subscriptions?|internet|canva|adobe|capcut|domain|hosting)$/],
  ["equipment", /^(معدات|كاميرا|عدسه|عدسات|ميكروفون|ميك|اضاءه|ستاند|بطاريه|بطاريات|هارد|كرت|equipment|camera|lens|mic|light|lights|tripod|battery|gear)$/], ["print", /^(طباعه|مطبعه|بروشور|بروشورات|كروت|بنر|ستيكر|printing|print|flyers?|banner|stickers?)$/],
  ["rent", /^(اجار|ايجار|اجره|rent)$/], ["ads", /^(اعلان|اعلانات|ترويج|تمويل|سبونسر|ads?|boost|promotion|sponsored)$/]
];
const IN = /^(قبضت|قبضنا|استلمت|استلمنا|وصلني|وصلنا|وصلتني|وصلتنا|اخدت|received|got|collected)$/, OUT = /^(دفعت|دفعنا|صرفت|صرفنا|اشتريت|اشترينا|paid|spent|bought|pay)$/, GAVE = /^(سلمت|عطيت|اعطيت|حولت|gave|handed|transferred)$/, PAIDUS = /^(دفع|دفعت|دفعوا|دفعلي|دفعلنا|حول|حولوا|paid)$/;
const PAY = /^(راتب|رواتب|اجر|اجور|سلفه|معاش|salary|wage|wages|advance)$/, DRAW = /^(سحب|سحبت|شخصي|withdrew|withdrawal|withdraw|personal)$/;
const bare = (w) => w.replace(/^(وال|بال|لل|ال|لـ|ل|ب|ع|و)(?=[\u0600-\u06ff]{3})/, "");

/* clients: [[id, name]], team: [[id, name, name2]], today: "2026-12-31" → { kind: "expense"|"payment"|"handover", … } */
export function understand(text, { clients = [], team = [], me = 0, today, rate = 0 }) {
  // two zeros were taken off the pound in 2026: a taxi is 500 now, not 50,000. Without a currency word the size decides, and the form shows it
  const many = rate > 0 && rate < 2000 ? 200 : 2000;
  const p = plain(text).replace(/(^|[^\d.,])([1-9]\d{0,2}(?:\.\d{3})+)(?![\d.])/g, (_, a, n) => a + n.replace(/\./g, "")).replace(/\$/g, " $ ").replace(/(\d)([a-z\u0600-\u06ff])/g, "$1 $2").replace(/([\u0600-\u06ff])(\d)/g, "$1 $2").replace(/[،؛:!?؟()"'«»]/g, " ").replace(/,(?!\d{3})/g, " ").replace(/\.(?!\d)/g, " "), sham = /(^|\s)(?:(?:[بعل]|عال|بال|ال)?شام\s?كاش|sham\s?cash)(?=\s|$)/, via = sham.test(p) ? "sham" : "cash", words = p.replace(sham, " ").split(/\s+/).filter(Boolean); if (!words.length) return null;
  const a = amount(words), rest = words.filter((_, i) => !a || i < a.from || i >= a.to), has = (re) => rest.some((w) => re.test(w) || re.test(bare(w))), strict = (re) => rest.some((w) => re.test(w));
  // the longest name that is really in the sentence
  const flat = ` ${words.join(" ")} `, split = ` ${words.map(bare).join(" ")} `, find = (l) => { let hit = null; for (const [id, ...names] of l) for (const n of names) { const k = plain(n).replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim(); if (k.length < 2) continue; for (const x of new Set([k, k.split(" ").map(bare).join(" ")])) for (const f of [flat, split]) { const at = f.indexOf(` ${x} `); if (at >= 0 && (!hit || x.length > hit.len)) hit = { id, len: x.length, at: f.slice(0, at).trim().split(" ").filter(Boolean).length }; } } return hit; };
  // a client is often called by the second word of the name: "لمّة" for "كافيه لمّة", when only one client has it
  const short = clients.flatMap(([id, n]) => { const k = plain(n).split(/\s+/).filter((w) => w.length > 2); return k.length > 1 ? k.slice(1).map((w) => [id, w]) : []; }), only = short.filter(([id, w]) => !short.some(([i2, w2]) => i2 !== id && w2 === w) && !clients.some(([i2, n]) => i2 !== id && plain(n).split(/\s+/).includes(w)));
  const c = find(clients) || find(only), who = find(team.filter(([id]) => id !== me));
  const cat = (CATS.find(([, re]) => has(re)) || [])[0] || "", verb = words.findIndex((w) => PAIDUS.test(w)), theirs = c && verb >= 0 && (c.at < verb || /^(دفع|دفعوا|دفعلي|دفعلنا|حولوا)$/.test(words[verb]) || (words[verb] === "paid" && words[verb + 1] === "us"));
  const out = { amount: a ? a.v : "", currency: a ? a.cur || (a.v >= (strict(IN) || theirs ? 2000 : many) ? "SYP" : "USD") : "USD", date: strict(/^(امبارح|مبارح|امس|البارحه|yesterday)$/) ? new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10) : today, note: String(text).trim().slice(0, 300), via };
  // out of the phone into the hand, or back: the money stays with the same person
  if (via === "sham" && !who && !c && !cat && !strict(/^(شخصي|personal|لالي|الي)$/)) { if (strict(/^(سحبت|سحبنا|سحب|withdrew|withdraw|took)$/)) return { kind: "move", way: "out", ...out }; if (strict(/^(اودعت|اودعنا|عبيت|حطيت|deposited|put)$/)) return { kind: "move", way: "in", ...out }; }
  if (strict(IN) || (theirs && !cat)) return { kind: "payment", ...out, client_id: c ? c.id : "" };
  if (has(PAY)) return { kind: "expense", ...out, category: "salary", payee_id: who ? who.id : "" };
  if (has(DRAW)) return { kind: "expense", ...out, category: "draw", payee_id: who ? who.id : me };
  if (strict(GAVE) && who && !cat) return { kind: "handover", ...out, to_id: who.id };
  if (!a && !cat && !strict(OUT)) return null;
  return { kind: "expense", ...out, category: cat || "other", client_id: c ? c.id : "" };
}
