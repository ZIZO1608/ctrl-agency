/* Proposals, invoices, receipts and statements as one printed style: shown as a page from a private link, or as a PDF. */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { fail } from "./util.mjs";
const { amountInWords } = createRequire(import.meta.url)("./amount-words.cjs");
const FONTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/fonts");
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const usd = (c) => (c < 0 ? "-$" : "$") + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
const amt = (cur, a) => cur === "USD" ? usd(a) : (a / 100).toLocaleString("en-US");
let faces; // fonts inside the file, so a PDF looks the same everywhere
export const fontCss = () => faces ||= ["400", "500", "600"].flatMap((w) => [["arabic", "U+0600-06FF,U+0750-077F,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC"], ["latin", "U+0000-00FF,U+2000-200B,U+2010-206F"]].map(([s, r]) => `@font-face{font-family:Plex;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONTS, `plex-${s}-${w}.woff2`)).toString("base64")}) format("woff2");unicode-range:${r}}`)).join("") + `@font-face{font-family:"Archivo Black";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(FONTS, "archivo-black.woff2")).toString("base64")}) format("woff2")}`;

export function render(d, { s, lang, screen = false, pdfUrl = "", accept = false }){
  const ar = lang !== "en", L = (a, e) => (ar ? a : e), date = (x) => x ? new Date(x + "T12:00:00Z").toLocaleDateString(ar ? "ar-SY-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
  const kv = (rows) => `<dl>${rows.filter((r) => r[1]).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`;
  const table = (ls) => `<table><thead><tr><th>${L("البند", "Item")}</th><th class="n">${L("العدد", "Qty")}</th><th class="n">${L("السعر", "Price")}</th><th class="n">${L("المجموع", "Total")}</th></tr></thead><tbody>${ls.map((l) => `<tr><td>${esc(l.descr)}${once && l.once ? `<br><small>${L("تُدفع مرة واحدة", "Paid one time")}</small>` : ""}</td><td class="n">${l.qty}</td><td class="n"><bdi>${usd(l.price)}</bdi></td><td class="n"><bdi>${usd(l.qty * l.price)}</bdi></td></tr>`).join("")}</tbody></table>`;
  const tot = (rows) => `<div class="tot">${rows.map(([a, b, x]) => `<div class="${x ? "big" : ""}"><span>${a}</span><bdi>${b}</bdi></div>`).join("")}</div>`;
  const linked = (t) => esc(t).replace(/https?:\/\/(?:&#38;|&amp;|[^\s&<])+/g, (u) => `<a href="${u}">${u}</a>`), once = d.kind === "proposal" && d.monthly ? d.lines.reduce((a, l) => a + (l.once ? l.qty * l.price : 0), 0) : 0;
  const text = (h, t) => t ? `<section><h2>${h}</h2><p class="pre">${linked(t)}</p></section>` : "";
  const T = { proposal: L("عرض سعر", "Proposal"), invoice: L("فاتورة", "Invoice"), receipt: L("سند قبض", "Receipt"), statement: L("كشف حساب", "Account statement"), report: L("تقرير الشهر", "Monthly report") }[d.kind];
  let body = "", cover = "";
  if (d.kind === "proposal") cover = screen ? "" : `<div class="cover"><div class="logo" dir="ltr">CTRL</div><div><p>${L("عرض سعر", "Proposal")}</p><h1>${esc(d.to_name)}</h1></div><small>${date(String(d.created_at || "").slice(0, 10))} · ${esc(ar ? s.agency_ar : s.agency_en)}</small></div>`, body = `${kv([[L("إلى", "For"), esc(d.to_name)], [L("الرقم", "Number"), `<bdi>${esc(d.number || L("مسودة", "Draft"))}</bdi>`], [L("صالح حتى", "Valid until"), date(d.valid_until)]])}
    ${text(L("ما فهمناه منكم", "What we understood"), d.need)}${text(L("فكرتنا لكم", "Our idea for you"), d.idea)}
    <section><h2>${L("ما يشمله العرض", "What you get")}</h2>${table(d.lines)}${tot([...(d.discount ? [[L("الحسم", "Discount"), "-" + usd(d.discount)]] : []), [d.monthly ? L("المجموع شهرياً", "Total each month") : L("المجموع", "Total"), usd(d.total - once), 1], ...(once ? [[L("مرة واحدة", "One time"), usd(once), 1], [L("الدفعة الأولى", "First payment"), usd(d.total)]] : [])])}</section>
    ${text(L("تفاصيل الباقة", "What the package includes"), d.details)}    ${text(L("من أعمالنا", "Some of our work"), d.work)}<p class="mute">${L(`يشمل ${s.rounds} جولات تعديل لكل عمل.`, `Includes ${s.rounds} rounds of changes for each piece.`)}</p>`;
  if (d.kind === "invoice") body = `${d.status !== "issued" ? `<p class="stamp">${d.status === "void" ? L("ملغاة", "Cancelled") : L("مسودة", "Draft")}</p>` : ""}${kv([[L("إلى", "To"), esc(d.client)], [L("الرقم", "Number"), `<bdi>${esc(d.number || "-")}</bdi>`], [L("التاريخ", "Date"), date(d.issued_on)], [L("الاستحقاق", "Due"), date(d.due)]])}${table(d.lines)}
    ${tot([...(d.discount ? [[L("الحسم", "Discount"), "-" + usd(d.discount)]] : []), [L("المجموع", "Total"), usd(d.total), 1], ...(d.status === "issued" && d.paid ? [[L("المدفوع", "Paid"), usd(d.paid)]] : []), ...(d.status === "issued" ? [[L("المتبقي", "Still to pay"), usd(d.open)]] : [])])}<p class="mute">${esc(amountInWords(d.total / 100, "USD", ar ? "ar" : "en"))}</p>${text(L("ملاحظات", "Notes"), d.notes)}`;
  if (d.kind === "receipt") body = `${d.void ? `<p class="stamp">${L("ملغى", "Cancelled")}</p>` : ""}${kv([[L("استلمنا من", "Received from"), esc(d.client)], [L("الرقم", "Number"), `<bdi>${esc(d.number)}</bdi>`], [L("التاريخ", "Date"), date(d.date)], [L("عن", "For"), d.invoices.length ? d.invoices.map((n) => `<bdi>${esc(n)}</bdi>`).join("، ") : L("دفعة على الحساب", "Payment on account")], [L("استلمها", "Received by"), esc(ar ? d.holder_ar : d.holder_en)], ...(d.via === "sham" ? [[L("طريقة الدفع", "Paid with"), L("شام كاش", "Sham Cash")]] : []), [L("ملاحظة", "Note"), esc(d.note)]])}
    ${tot([[L("المبلغ", "Amount"), d.currency === "USD" ? usd(d.amount) : `${amt("SYP", d.amount)} ${L("ل.س", "SYP")}`, 1], ...(d.currency === "SYP" ? [[L("سعر الصرف", "Exchange rate"), Number(d.rate).toLocaleString("en-US")], [L("بالدولار", "In dollars"), usd(d.usd)]] : [])])}<p class="mute">${esc(amountInWords(d.amount / 100, d.currency, ar ? "ar" : "en"))}</p>`;
  if (d.kind === "statement") body = `${kv([[L("الزبون", "Client"), esc(d.client)], [L("حتى تاريخ", "Up to"), date(d.date)]])}<table><thead><tr><th>${L("التاريخ", "Date")}</th><th>${L("المستند", "Document")}</th><th class="n">${L("عليه", "Charged")}</th><th class="n">${L("دفع", "Paid")}</th><th class="n">${L("الرصيد", "Balance")}</th></tr></thead><tbody>${d.rows.map((r) => `<tr><td><bdi>${r.date}</bdi></td><td>${r.kind === "invoice" ? L("فاتورة", "Invoice") : L("دفعة", "Payment")} <bdi>${esc(r.number)}</bdi></td><td class="n"><bdi>${r.usd > 0 ? usd(r.usd) : ""}</bdi></td><td class="n"><bdi>${r.usd < 0 ? usd(-r.usd) : ""}</bdi></td><td class="n"><bdi>${usd(r.balance)}</bdi></td></tr>`).join("")}</tbody></table>${tot([[d.balance < 0 ? L("رصيد لصالح الزبون", "Credit for the client") : L("المتبقي", "Balance due"), usd(Math.abs(d.balance)), 1]])}`;
  if (d.kind === "report") {
    const mName = new Date(d.month + "-15T12:00:00Z").toLocaleDateString(ar ? "ar-SY-u-nu-latn" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), K = { post: L("بوست", "Post"), reel: L("ريل", "Reel"), story: L("ستوري", "Story"), design: L("تصميم", "Design"), print: L("مطبوعات", "Print"), other: L("عمل آخر", "Other work") };
    const num = (x) => x == null ? "" : `<bdi>${Number(x).toLocaleString("en-US")}</bdi>`, of = (a, b) => (a || b) ? `<bdi dir="ltr">${b ? `${a} / ${b}` : a}</bdi>` : "";
    body = `${kv([[L("الزبون", "Client"), esc(d.client)], [L("الشهر", "Month"), mName], [L("بوستات", "Posts"), of(d.done.posts, d.quota.posts)], [L("ريلز", "Reels"), of(d.done.reels, d.quota.reels)], [L("جلسات تصوير", "Shoots"), of(d.done.shoots, d.quota.shoots)], [L("تقييمكم لنا", "Your rating of us"), d.rating ? `<bdi dir="ltr">${d.rating.toFixed(1)} / 5</bdi>` : ""], [L("المتابعون", "Followers"), num(d.note.followers)], [L("الوصول", "Reach"), num(d.note.reach)], [L("التفاعل", "Engagement"), num(d.note.engagement)]])}
    ${text(L("ملخص الشهر", "The month in short"), d.note.summary)}<section><h2>${L("ما سلّمناه", "What we delivered")}</h2>${d.items.length ? `<table><thead><tr><th>${L("العمل", "Work")}</th><th>${L("النوع", "Type")}</th><th class="n">${L("التاريخ", "Date")}</th></tr></thead><tbody>${d.items.map((i) => `<tr><td>${esc(i.title)}</td><td>${K[i.kind]}</td><td class="n"><bdi>${i.done_at}</bdi></td></tr>`).join("")}</tbody></table>` : `<p class="mute">${L("لا توجد أعمال مسلّمة بعد.", "Nothing delivered yet.")}</p>`}</section>
    ${d.next.length ? `<section><h2>${L("التصوير القادم", "Coming shoots")}</h2><p class="pre">${d.next.map((x) => `<bdi>${x.date}</bdi> ${esc(x.title)}`).join("\n")}</p></section>` : ""}`;
  }
  const foot = [esc(ar ? s.agency_ar : s.agency_en), esc(s.address), s.phone && `<bdi>${esc(s.phone)}</bdi>`, s.email && `<bdi>${esc(s.email)}</bdi>`, s.instagram && `<bdi>${esc(s.instagram)}</bdi>`].filter(Boolean).join(" · ");
  return `<!DOCTYPE html><html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${T} · CTRL</title><style>${screen ? `@import url("/fonts.css");` : fontCss()}
*{box-sizing:border-box}@page{size:A4;margin:0}body{margin:0;font:400 11pt/1.6 Plex,Tahoma,Arial,sans-serif;color:#1a1c16;background:#fff}
.sheet{padding:18mm 18mm 24mm;max-width:210mm;margin:auto;position:relative}header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5pt solid #6A7946;padding-bottom:6mm;margin-bottom:8mm}
.logo{font:400 24pt/1 "Archivo Black",Arial,sans-serif;letter-spacing:-.04em}h1{font-size:17pt;line-height:1.2;font-weight:600;margin:0}h2{font-size:12pt;font-weight:600;margin:0 0 2mm}section{margin-top:8mm}p{margin:0}.pre{white-space:pre-line;overflow-wrap:anywhere}.mute{color:#62665a;font-size:10pt;margin-top:5mm}
dl{display:grid;grid-template-columns:repeat(2,1fr);gap:3mm 10mm;margin:0 0 8mm}dt{color:#62665a;font-size:9.5pt}dd{margin:0;font-weight:500;overflow-wrap:anywhere}
.cover{min-height:297mm;margin:-18mm -18mm 18mm;padding:26mm 22mm;display:flex;flex-direction:column;justify-content:space-between;break-after:page;border-inline-start:5mm solid #6A7946}.cover .logo{font-size:44pt;align-self:flex-start}.cover+header{padding-top:18mm}.cover p{color:#62665a;font-size:14pt}.cover h1{font-size:38pt;line-height:1.15;overflow-wrap:anywhere}.cover small{color:#62665a;font-size:11pt}.cover~*{position:relative}small{color:#62665a}.pre a{color:#4f5b33}
table{width:100%;border-collapse:collapse}th{font-weight:500;color:#62665a;font-size:9.5pt;text-align:start;padding:2mm 1mm}td{border-top:.6pt solid #dfe2d8;padding:2.6mm 1mm;overflow-wrap:anywhere}tr{break-inside:avoid}.n{text-align:end;white-space:nowrap}
.tot{margin-top:4mm;margin-inline-start:auto;width:76mm;max-width:100%;break-inside:avoid}.tot div{display:flex;justify-content:space-between;padding:1.6mm 1mm;border-top:.6pt solid #dfe2d8}.tot .big{font-weight:600;font-size:14pt}
.stamp{display:inline-block;border:1.2pt solid #b3261e;color:#b3261e;padding:1mm 4mm;font-weight:600;margin-bottom:5mm}footer{margin-top:14mm;padding-top:4mm;border-top:.6pt solid #dfe2d8;color:#62665a;font-size:9.5pt}
.bar{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;padding:14px;border-bottom:1px solid #dfe2d8}.bar a,.bar button{font:500 16px Plex,Tahoma,Arial,sans-serif;min-height:44px;padding:8px 18px;border-radius:6px;border:1px solid #c9ccc1;background:#fff;color:#1a1c16;text-decoration:none;cursor:pointer}.bar .p{background:#6A7946;border-color:#6A7946;color:#fff}@media print{.bar{display:none}}
@media screen and (max-width:640px){.sheet{padding:22px 16px 40px}.tot{width:100%}td,th{font-size:13px}dl{gap:12px}}
</style></head><body>${screen ? `<div class="bar">${accept ? `<button class="p" id="ok" type="button">${L("أوافق على العرض", "I accept this proposal")}</button>` : d.client_ok_at ? `<strong>${L("تمت الموافقة، شكراً لكم", "Accepted, thank you")}</strong>` : ""}<a href="${pdfUrl}">${L("تنزيل PDF", "Download PDF")}</a></div>` : ""}<div class="sheet">${cover}<header><div class="logo" dir="ltr">CTRL</div><h1>${T}</h1></header>${body}<footer>${foot}</footer></div>${accept ? `<script src="/accept.js"></script>` : ""}</body></html>`;
}

/* one Chromium, started when needed and closed after a quiet minute; two PDFs at a time */
let launching = null, idle = null, busy = 0; const waiting = [];
// the start itself is remembered, so two requests at the same moment share one browser
function open(){
  if (launching) return launching; const p = launching = start(), gone = () => { if (launching === p) launching = null; };
  p.then((b) => b.on("disconnected", gone), gone); return p;
}
async function start(){
  const { chromium } = await import("playwright-core");
  const executablePath = [process.env.CHROME_PATH, "/usr/bin/chromium", "/opt/pw-browsers/chromium"].find((x) => x && fs.existsSync(x));
  if (!executablePath) throw fail(503, "إنشاء PDF غير متاح على السيرفر|PDFs are not available on this server");
  return chromium.launch({ executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}
export const pdf = (html) => paper(html, (page) => page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
export const sheet = (html) => paper(html, (page) => page.pdf({ format: "A4", landscape: true, printBackground: true, preferCSSPageSize: true }));
export const image = (html, shape) => paper(html, (page) => page.screenshot({ type: "png", fullPage: shape === "tall" }), shape === "tall" ? { viewport: { width: 540, height: 400 }, deviceScaleFactor: 2 } : { viewport: { width: 1123, height: 794 }, deviceScaleFactor: 2.5 });
async function paper(html, take, size = {}){
  if (busy >= 2) { if (waiting.length > 20) throw fail(503, "السيرفر مشغول، جرّب بعد لحظات|The server is busy, try again in a moment"); await new Promise((r) => waiting.push(r)); }
  busy++; clearTimeout(idle);
  let ctx;
  try {
    ctx = await (await open()).newContext({ javaScriptEnabled: false, offline: true, ...size });
    const page = await ctx.newPage(); await page.setContent(html, { waitUntil: "load", timeout: 20000 });
    return await take(page);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    busy--; const n = waiting.shift(); if (n) n();
    if (!busy) { idle = setTimeout(() => { closePdf(); }, 60000); idle.unref(); }
  }
}
export async function closePdf(){ clearTimeout(idle); const p = launching; launching = null; if (p) await p.then((b) => b.close()).catch(() => {}); }
