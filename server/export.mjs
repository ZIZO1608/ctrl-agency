/* Any list in the system as a branded Excel file, PDF or picture. The page sends the rows it is showing, so a file can
   never hold more than its reader already sees. Nothing is stored. */
import fs from "node:fs";
import zlib from "node:zlib";
import { bad, local } from "./util.mjs";
import { esc, usd, LOGO, fontCss, pdf, shot } from "./docs.mjs";

const KINDS = ["text", "num", "money", "cash", "date", "hours", "pct", "score", "tag"], NUM = new Set(["num", "money", "cash", "hours", "pct", "score"]), TONES = ["ok", "bad", "half"];
const MAX = { xlsx: 6000, pdf: 2000, png: 300 };
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "").trim().slice(0, max);
const no = () => bad("تعذّر تجهيز الملف", "This file can't be made");
const arr = (v, max) => { if (v === undefined || v === null) return []; if (!Array.isArray(v) || v.length > max) throw no(); return v; };
const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

/* one cell, checked: null is empty. Money and pounds come in hundredths */
function cell(k, v){
  if (v === null || v === undefined || v === "") return null;
  if (k === "tag") { const [t, tone] = Array.isArray(v) ? v : [v]; return { t: clean(t, 200), tone: TONES.includes(tone) ? tone : "" }; }
  if (k === "cash") { if (!Array.isArray(v) || !["USD", "SYP"].includes(v[0]) || !Number.isFinite(v[1])) throw no(); return [v[0], v[1]]; }
  if (k === "date") { if (!isDay(v)) throw no(); return v; }
  if (NUM.has(k)) { if (typeof v !== "number" || !Number.isFinite(v)) throw no(); return v; }
  return clean(v, 2000) || null;
}
export function spec(b, as){
  const kind = (k) => { if (!KINDS.includes(k)) throw no(); return k; };
  const s = { title: clean(b.title, 120), sub: clean(b.sub, 160), filters: arr(b.filters, 12).map((x) => clean(x, 120)).filter(Boolean), stats: arr(b.stats, 8).map((x) => { const [t, k, v] = arr(x, 3); return { t: clean(t, 80), k: kind(k), v: cell(k, v) }; }), ar: b.lang !== "en" };
  if (!s.title) throw no(); let n = 0;
  s.parts = arr(b.parts, 12).map((p) => {
    if (!p || typeof p !== "object") throw no();
    const cols = arr(p.cols, 20).map((c) => ({ t: clean(c && c.t, 80), k: kind(c && c.k), sum: !!(c && c.sum) && NUM.has(c.k) && c.k !== "cash" })); if (!cols.length) throw no();
    const all = arr(p.rows, 20000), rows = all.slice(0, Math.max(0, MAX[as] - n)).map((r) => { const l = arr(r, cols.length); return cols.map((c, i) => cell(c.k, l[i])); });
    n += all.length; return { title: clean(p.title, 80), cols, rows, cut: all.length - rows.length };
  }).filter((p) => p.rows.length || p.cut);
  if (!s.parts.length) throw bad("لا يوجد شيء لتصديره", "There is nothing to export");
  s.total = n; s.cut = s.parts.reduce((a, p) => a + p.cut, 0); return s;
}
const sum = (p, i) => p.rows.reduce((a, r) => a + (r[i] || 0), 0);

/* ---- PDF and picture ---- */
const hm = (h) => { const m = Math.round(Math.abs(h) * 60); return `${h < 0 ? "-" : ""}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const WEIGHT = { text: 20, tag: 11, date: 12, cash: 13, money: 10, num: 8, hours: 8, pct: 8, score: 8 };
function html(s, { by, name, png }){
  const L = (a, e) => (s.ar ? a : e), loc = s.ar ? "ar-SY-u-nu-latn" : "en-GB", now = local(), year = now.date.slice(0, 4);
  const date = (d) => new Date(d + "T12:00:00Z").toLocaleDateString(loc, { day: "numeric", month: s.ar ? "long" : "short", ...(d.slice(0, 4) === year ? {} : { year: "numeric" }), timeZone: "UTC" });
  const show = (k, v, max = 260) => {
    if (v === null) return ""; const n = (x) => `<bdi dir="ltr">${x}</bdi>`;
    if (k === "tag") return `<i class="tg ${v.tone}">${esc(v.t)}</i>`; if (k === "money") return n(usd(v)); if (k === "cash") return v[0] === "USD" ? n(usd(v[1])) : `${n((v[1] / 100).toLocaleString("en-US"))} ${L("ل.س", "SYP")}`;
    if (k === "date") return `<span class="nw">${date(v)}</span>`; if (k === "hours") return n(hm(v)); if (k === "pct") return n(`${Math.round(v)}%`); if (k === "score") return n(v.toFixed(1)); if (k === "num") return n(v.toLocaleString("en-US"));
    return `<span dir="auto">${esc(v.length > max ? v.slice(0, max) + "…" : v)}</span>`;
  };
  const part = (p) => {
    // a long word or a link may break anywhere, everything short stays on one line
    const long = (c, i) => c.k === "text" && p.rows.some((r) => r[i] && /\S{26}/.test(r[i])), kind = p.cols.map((c, i) => (NUM.has(c.k) ? "n" : long(c, i) ? "lg" : c.k !== "text" && p.rows.every((r) => !r[i] || !r[i].t || r[i].t.length < 20) ? "nw" : p.rows.every((r) => !r[i] || (r[i].length || 0) < 16) && c.k === "text" ? "nw" : "")), foot = p.cols.some((c) => c.sum) && p.rows.length > 1;
    return `<section>${p.title ? `<h2>${esc(p.title)} <bdi>${p.rows.length + p.cut}</bdi></h2>` : ""}<table><thead><tr>${p.cols.map((c) => `<th class="${NUM.has(c.k) ? "n" : ""}">${esc(c.t)}</th>`).join("")}</tr></thead><tbody>${p.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${kind[i]}">${show(p.cols[i].k, v)}</td>`).join("")}</tr>`).join("")}${foot ? `<tr class="sum">${p.cols.map((c, i) => `<td class="${NUM.has(c.k) ? "n" : ""}">${c.sum ? show(c.k, sum(p, i)) : i ? "" : L("المجموع", "Total")}</td>`).join("")}</tr>` : ""}</tbody></table>${p.cut ? `<p class="cut">${L(`و ${p.cut} صفاً غيرها. الملف الكامل متوفر بصيغة Excel.`, `And ${p.cut} more rows. The Excel file has all of them.`)}</p>` : ""}</section>`;
  };
  const wide = isWide(s), W = wide ? 1123 : 794;
  return `<!DOCTYPE html><html lang="${s.ar ? "ar" : "en"}" dir="${s.ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(s.title)} · CTRL</title><style>${fontCss()}
@page{size:A4 ${wide ? "landscape" : "portrait"};margin:12mm 11mm 15mm;@bottom-${s.ar ? "left" : "right"}{content:counter(page) " / " counter(pages);font:500 8pt Ctrl;color:#6b6f63}@bottom-${s.ar ? "right" : "left"}{content:"CTRL";font:700 8pt Ctrl;color:#6A7946}}
*{box-sizing:border-box;margin:0;padding:0}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:400 ${png ? "14px" : "9.5pt"}/1.6 Ctrl,sans-serif;color:#1a1c16;${png ? `width:${W}px;padding:36px 38px 30px;background:#FCFEFF` : ""}}
header{display:flex;align-items:center;gap:20px;margin-bottom:18px}.logo{height:${png ? 58 : 52}px;width:auto;flex:none}h1{font-size:1.95em;line-height:1.45;font-weight:700}header p{color:#5c6152}.by{margin-inline-start:auto;text-align:end;font-size:.86em;color:#5c6152;flex:none;line-height:1.7}.by b{color:#1a1c16;font-weight:600;display:block}
.fl{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 16px}.fl span{background:#EEF1E4;color:#4c5832;border-radius:99px;padding:3px 13px;font-size:.9em;font-weight:500}
.st{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px}.st div{flex:1 1 130px;background:#EEF1E4;border-radius:16px;padding:11px 16px}.st div:first-child{background:#6A7946;color:#fff}.st span{display:block;font-size:.88em;opacity:.85}.st b{font-size:1.5em;line-height:1.5;font-weight:700}
section+section{margin-top:24px}h2{font-size:1.25em;font-weight:600;margin-bottom:8px;break-after:avoid}h2 bdi{color:#6A7946;font-weight:500;margin-inline-start:4px}
table{width:100%;border-collapse:separate;border-spacing:0}thead{display:table-header-group}th{background:#6A7946;color:#fff;font-weight:600;font-size:.92em;text-align:start;padding:9px 11px;vertical-align:middle}th:first-child{border-start-start-radius:12px;border-end-start-radius:12px}th:last-child{border-start-end-radius:12px;border-end-end-radius:12px}
td{padding:8px 11px;vertical-align:top;overflow-wrap:break-word;border-bottom:1px solid #E9ECDF}tr{break-inside:avoid}.n{text-align:end;font-variant-numeric:tabular-nums}.nw{white-space:nowrap}.lg{overflow-wrap:anywhere;min-width:110px}td.n{white-space:nowrap}.sum td{font-weight:700;background:#EEF1E4;border:0}.sum td:first-child{border-start-start-radius:12px;border-end-start-radius:12px}.sum td:last-child{border-start-end-radius:12px;border-end-end-radius:12px}
.tg{font-style:normal;font-weight:500}.tg.ok{color:#4f6128}.tg.bad{color:#a8321f}.tg.half{color:#8a5a00}.cut{color:#5c6152;margin-top:10px}footer{margin-top:24px;color:#5c6152;font-size:.86em;display:flex;justify-content:space-between}</style></head><body>
<header>${LOGO()}<div><h1>${esc(s.title)}</h1>${s.sub ? `<p>${esc(s.sub)}</p>` : ""}</div><div class="by"><b>${new Date(now.date + "T12:00:00Z").toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</b>${esc(by)}</div></header>
${s.filters.length ? `<div class="fl">${s.filters.map((f) => `<span>${esc(f)}</span>`).join("")}</div>` : ""}${s.stats.length ? `<div class="st">${s.stats.map((x) => `<div><span>${esc(x.t)}</span><b>${show(x.k, x.v) || "-"}</b></div>`).join("")}</div>` : ""}${s.parts.map(part).join("")}${png ? `<footer><span>${esc(name)}</span></footer>` : ""}</body></html>`;
}
const isWide = (s) => s.parts.some((p) => p.cols.reduce((a, c) => a + WEIGHT[c.k], 0) > 84);

/* ---- Excel: real numbers and dates, one sheet for each part, ready to filter ---- */
const x = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const letter = (i) => (i > 25 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const serial = (d) => Math.round(Date.parse(d + "T00:00:00Z") / 864e5) + 25569;
const FONT = ['<sz val="11"/><color rgb="FF1A1C16"/>', '<b/><sz val="18"/><color rgb="FF1A1C16"/>', '<sz val="10"/><color rgb="FF5C6152"/>', '<b/><sz val="11"/><color rgb="FFFFFFFF"/>', '<b/><sz val="11"/><color rgb="FF1A1C16"/>', '<b/><sz val="11"/><color rgb="FF4F6128"/>', '<b/><sz val="11"/><color rgb="FFA8321F"/>', '<b/><sz val="11"/><color rgb="FF8A5A00"/>', '<b/><sz val="14"/><color rgb="FF4F6128"/>'];
const FILL = ["6A7946", "F6F8F0", "EEF1E4"], line = '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E5D3"/></bottom><diagonal/></border>';
const FMT = ['"$"#,##0.00;[Red]\\-"$"#,##0.00', '#,##0.##" ل.س"', '#,##0.##" SYP"', "yyyy\\-mm\\-dd", "[h]:mm", "0%", "0.0", "#,##0.##"];
function xlsx(s, { by }){
  const L = (a, e) => (s.ar ? a : e), xfs = ["0|0|0|0|"], style = (font = 0, fill = 0, fmt = 0, border = 0, al = "") => { const k = `${font}|${fill}|${fmt}|${border}|${al}`; let i = xfs.indexOf(k); if (i < 0) i = xfs.push(k) - 1; return i; };
  const fmtOf = (k, v) => ({ money: 164, cash: v && v[0] === "SYP" ? (s.ar ? 165 : 166) : 164, date: 167, hours: 168, pct: 169, score: 170, num: 171 })[k] || 0;
  const val = (k, v) => (k === "money" ? v / 100 : k === "cash" ? v[1] / 100 : k === "date" ? serial(v) : k === "hours" ? v / 24 : k === "pct" ? v / 100 : v);
  const str = (ref, st, t) => `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${x(t)}</t></is></c>`, num = (ref, st, n, f = "") => `<c r="${ref}" s="${st}">${f ? `<f>${f}</f>` : ""}<v>${n}</v></c>`;
  const side = (k) => (NUM.has(k) ? "right" : s.ar ? "right" : "left"), put = (ref, st, k, v) => (v === null ? `<c r="${ref}" s="${st}"/>` : k === "text" ? str(ref, st, v) : k === "tag" ? str(ref, st, v.t) : num(ref, st, val(k, v)));
  const used = new Set(), names = s.parts.map((p, i) => { const base = (p.title || s.title).replace(/[\\/?*[\]:]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 28) || `CTRL ${i + 1}`; let n = base, j = 2; while (used.has(n.toLowerCase())) n = `${base} ${j++}`; used.add(n.toLowerCase()); return n; });
  const heads = [], sheets = s.parts.map((p, pi) => {
    const rows = []; let r = 0; const row = (cells, h) => rows.push(`<row r="${++r}"${h ? ` ht="${h}" customHeight="1"` : ""}>${cells}</row>`), at = (i) => `${letter(i)}${r + 1}`, rd = s.ar ? 2 : 1, al = `h="${s.ar ? "right" : "left"}" r="${rd}"`;
    row("", 52); row(str(at(0), style(1, 0, 0, 0, al), p.title && p.title !== s.title ? `${s.title}${L("، ", ", ")}${p.title}` : s.title), 30);
    row(str(at(0), style(2, 0, 0, 0, al), [s.sub, ...s.filters, L(`صدّره ${by} بتاريخ \u200e${local().date}\u200e`, `Exported by ${by} on ${local().date}`)].filter(Boolean).join("  ·  ")), 18);
    if (!pi && s.stats.length) { row(s.stats.map((q, i) => str(at(i), style(2, 0, 0, 0, `h="${s.ar ? "right" : "left"}" v="center" w="1" r="${rd}"`), q.t)).join(""), 30); row(s.stats.map((q, i) => put(at(i), style(8, 0, fmtOf(q.k, q.v), 0, `h="${s.ar ? "right" : "left"}"`), q.k, q.v)).join(""), 24); }
    row("", 8); row(p.cols.map((c, i) => str(at(i), style(3, 2, 0, 0, `h="${side(c.k)}" v="center" w="1" r="${rd}"`), c.t)).join(""), 26); const head = r; heads.push(head);
    p.rows.forEach((q, n) => row(q.map((v, i) => { const k = p.cols[i].k; return put(at(i), style(k === "tag" && v && v.tone ? { ok: 5, bad: 6, half: 7 }[v.tone] : 0, n % 2 ? 3 : 0, fmtOf(k, v), 1, `h="${side(k)}" v="center" w="1"${k === "text" || k === "tag" ? ` r="${rd}"` : ""}`), k, v); }).join("")));
    const last = r, sums = p.cols.some((c) => c.sum) && p.rows.length > 1;
    if (sums) row(p.cols.map((c, i) => { const st = style(4, 4, c.sum ? fmtOf(c.k) : 0, 0, `h="${side(c.k)}" v="center"`); return c.sum ? num(at(i), st, val(c.k, sum(p, i)), `SUBTOTAL(109,${letter(i)}${head + 1}:${letter(i)}${last})`) : i ? `<c r="${at(i)}" s="${st}"/>` : str(at(i), st, L("المجموع", "Total")); }).join(""), 24);
    const wide = (c, i) => { const l = c.k === "text" || c.k === "tag" ? Math.max(0, ...p.rows.map((q) => (q[i] === null ? 0 : (c.k === "tag" ? q[i].t : q[i]).split("\n").reduce((a, b) => Math.max(a, b.length), 0)))) : c.k === "cash" ? 16 : c.k === "date" || c.k === "money" ? 12 : 9; return Math.min(50, Math.max(l, c.t.length + 4, 9, !pi && s.stats[i] ? 13 : 0) + 3); };
    return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="FF6A7946"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" ${s.ar ? 'rightToLeft="1" ' : ""}${pi ? "" : 'tabSelected="1" '}workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${head + 1}" sqref="A${head + 1}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>${p.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${wide(c, i)}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.join("")}</sheetData><autoFilter ref="A${head}:${letter(p.cols.length - 1)}${last}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${isWide(s) ? "landscape" : "portrait"}" fitToHeight="0"/><headerFooter><oddFooter>&amp;LCTRL&amp;R&amp;P / &amp;N</oddFooter></headerFooter><drawing r:id="rId1"/></worksheet>`;
  });
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PKG = "http://schemas.openxmlformats.org/package/2006", q = (n) => `'${n.replace(/'/g, "''")}'`, LW = Math.round((PIC.w / PIC.h) * 46), rels = (l) => `${H}<Relationships xmlns="${PKG}/relationships">${l.map(([t, to], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${t}" Target="${to}"/>`).join("")}</Relationships>`;
  const align = (a) => a && `<alignment ${a.replace(/\bh=/, "horizontal=").replace(/\bv=/, "vertical=").replace(/\bw=/, "wrapText=").replace(/\br=/, "readingOrder=")}/>`;
  const files = [
    ["[Content_Types].xml", `${H}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", rels([["officeDocument", "xl/workbook.xml"]])],
    ["xl/workbook.xml", `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${names.map((n, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${x(q(n))}!$A$${heads[i]}:$${letter(s.parts[i].cols.length - 1)}$${heads[i] + s.parts[i].rows.length}</definedName>`).join("")}${names.map((n, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${x(q(n))}!$${heads[i]}:$${heads[i]}</definedName>`).join("")}</definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", rels([...sheets.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]), ["styles", "styles.xml"]])],
    ["xl/styles.xml", `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${FMT.length}">${FMT.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${x(f)}"/>`).join("")}</numFmts><fonts count="${FONT.length}">${FONT.map((f) => `<font>${f}<name val="Arial"/><family val="2"/></font>`).join("")}</fonts><fills count="${FILL.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILL.map((f) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${f}"/><bgColor indexed="64"/></patternFill></fill>`).join("")}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${line}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.map((k) => { const [f, fi, n, b, a] = k.split("|"); return `<xf numFmtId="${n}" fontId="${f}" fillId="${fi}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1">${align(a)}</xf>`; }).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.flatMap((h, i) => [[`xl/worksheets/sheet${i + 1}.xml`, H + h], [`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, rels([["drawing", `../drawings/drawing${i + 1}.xml`]])],
      [`xl/drawings/drawing${i + 1}.xml`, `${H}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>60000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>90000</xdr:rowOff></xdr:from><xdr:ext cx="${LW * 9525}" cy="${46 * 9525}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="CTRL" descr="CTRL"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${LW * 9525}" cy="${46 * 9525}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`], [`xl/drawings/_rels/drawing${i + 1}.xml.rels`, rels([["image", "../media/logo.png"]])]]),
    ["xl/media/logo.png", PIC.bytes]
  ];
  return zip(files);
}
const PIC = (() => { const bytes = fs.readFileSync(new URL("./logo.png", import.meta.url)); return { bytes, w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20) }; })();
function zip(files){
  const out = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), raw = Buffer.from(data), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), d = Buffer.alloc(46), crc = zlib.crc32(raw);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); h.copy(d, 6, 4, 30); d.writeUInt32LE(at, 42);
    out.push(h, n, z); dir.push(d, n); at += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...out, cd, e]);
}

export function exportRoutes({ on, db }){
  on("POST", "/api/export/:as", "staff", async (c) => {
    const as = c.p.as; if (!MAX[as]) throw no(); c.limit("out" + c.user.id, 20);
    const s = spec(c.b, as), set = db.settings(), who = { by: s.ar ? c.user.name_ar : c.user.name_en, name: s.ar ? set.agency_ar : set.agency_en };
    if (as === "xlsx") return c.bytes(xlsx(s, who), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "CTRL.xlsx");
    if (as === "pdf") return c.pdf(await pdf(html(s, who)), "CTRL.pdf");
    return c.image(await shot(html(s, { ...who, png: true }), isWide(s) ? 1123 : 794, s.total > 110 ? 1 : 2), "CTRL.png");
  });
}
