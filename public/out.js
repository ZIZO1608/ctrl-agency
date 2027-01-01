/* Export: what a page shows, as an Excel file, a PDF or a picture with the CTRL look. A page says what its rows are in
   its own "out"; they come from what is already on the screen, so the filters and the access of the person count by themselves. */
import { S, $, L, A, P, Oops, two, icon, dlg, esc, toast, count, today } from "/lib.js";
const O = { s: null, file: null, busy: "", seq: 0 };
const text = (h) => { const d = document.createElement("template"); d.innerHTML = String(h ?? ""); return d.content.textContent.replace(/\s+/g, " ").trim(); };
const touch = () => matchMedia("(pointer:coarse)").matches && !!navigator.canShare;
/* a column with nothing in it is left out */
const full = ([t, cols, rows]) => { const keep = cols.map((_, i) => !i || rows.some((r) => r[i] !== null && r[i] !== undefined && r[i] !== "")), f = (l) => l.filter((_, i) => keep[i]); return [t, f(cols), rows.map(f)]; };
/* what the open page can export, or nothing */
export function spec(pg, data, args) {
  const r = pg && pg.out && data ? pg.out(data, ...args) : null; if (!r) return null; if (typeof r === "function") return r;
  const s = { title: text(r.title || pg.title(args, data)), sub: r.sub || "", filters: (r.filters || []).filter(Boolean).map(text), stats: (r.stats || []).filter(Boolean), lang: S.lang, parts: r.parts.filter((p) => p && p[2].length).map(full).map(([title, cols, rows]) => ({ title, cols: cols.map(([t, k = "text", sum]) => ({ t, k, sum: !!sum })), rows })) };
  s.n = s.parts.reduce((a, p) => a + p.rows.length, 0); return s;
}
/* a mistake in a list must not take the page with it */
export const has = (pg, data, args) => { try { return !!spec(pg, data, args); } catch (e) { console.error(e); return false; } };
const WAYS = () => [["xlsx", "table-2", "Excel", L("للحساب والتعديل", "To count and edit")], ["pdf", "file-text", "PDF", L("للطباعة والإرسال", "To print and send")], ["png", "image-down", "PNG", L("صورة للواتساب", "A picture for WhatsApp")]];
const body = () => { const s = O.s; return `<p class="ots">${count(s.n, "سطر واحد", "سطران", "أسطر", "سطراً", "row", "rows")}${s.sub ? ` · ${esc(s.sub)}` : ""}</p>${s.filters.length ? `<p class="otf">${s.filters.map((f) => `<span>${esc(f)}</span>`).join("")}</p>` : ""}
  <div class="otw">${WAYS().map(([k, ic, t, x]) => `<button type="button" data-a="out-as" data-v="${k}" ${O.busy ? "disabled" : ""} class="${O.busy === k ? "on" : ""}">${icon(ic)}<b>${t}</b><small>${O.busy === k ? L("يجهز...", "Making it...") : x}</small></button>`).join("")}</div><p class="sr" role="status">${O.busy ? L("يجهز الملف", "Making the file") : ""}</p>
  ${O.file ? `<div class="ask1 otd">${icon("circle-check")}<div><b>${L("الملف جاهز", "The file is ready")}</b><p><bdi>${esc(O.file.name)}</bdi></p></div><button type="button" class="btn p" data-a="out-share">${icon("share-2", "sm")} ${L("مشاركة", "Share")}</button><button type="button" class="btn" data-a="out-save">${icon("download", "sm")} ${L("حفظ", "Save")}</button></div>` : `<p class="mute otn">${L("الملف يحتوي ما يظهر لك في هذه الصفحة الآن، مع الفلاتر.", "The file has what this page shows you now, with its filters.")}</p>`}`; };
const show = () => { const b = $("outb"); if (b) b.innerHTML = body(); };
/* the page that is open is set by app.js */
export const now = { page: () => [null, null, []] };
const take = async () => { let s = spec(...now.page()); if (typeof s === "function") { const [pg, , args] = now.page(), r = await s(); s = r && spec({ ...pg, out: () => r }, {}, args); } return s; };
A.out = async () => {
  const s = await take(); if (!s) return toast(L("لا يوجد في هذه الصفحة جدول لتصديره", "This page has no list to export")); if (!s.n) return toast(L("لا يوجد شيء لتصديره هنا بعد", "There is nothing to export here yet"));
  O.s = s; O.file = null; O.busy = ""; dlg(`${L("تصدير", "Export")}: <bdi>${esc(s.title)}</bdi>`, `<div id="outb">${body()}</div>`, { cls: "otb" });
};
const save = (f) => { const u = URL.createObjectURL(f), a = document.createElement("a"); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
export async function make(s, as) {
  let r; try { r = await fetch(`/api/export/${as}`, { method: "POST", headers: { "x-ctrl": "1", "Content-Type": "application/json" }, body: JSON.stringify(s) }); } catch { throw new Oops(L("التصدير يحتاج إلى اتصال بالإنترنت", "Exporting needs the internet"), "offline", 0); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Oops(two(j.error) || L("حدث خطأ", "Something went wrong"), j.code, r.status); }
  const name = `CTRL ${s.title} ${s.sub || today()}`.replace(/[\\/:*?"<>|\u200e\u200f\u2066-\u2069]+/g, "-").replace(/\s+/g, " ").slice(0, 110);
  return new File([await r.blob()], `${name}.${as}`, { type: (r.headers.get("content-type") || "").split(";")[0] });
}
A["out-as"] = async (as) => {
  const s = O.s, n = ++O.seq; if (!s || O.busy) return; O.busy = as; O.file = null; show();
  try { const f = await make(s, as); if (n !== O.seq || O.s !== s || !$("outb")) return; if (touch() && navigator.canShare({ files: [f] })) O.file = f; else { save(f); toast(L("نُزّل الملف", "The file was downloaded")); } } finally { if (n === O.seq) { O.busy = ""; show(); } }
};
A["out-xlsx"] = async () => { const s = await take(); if (s && s.n) { save(await make(s, "xlsx")); toast(L("نُزّل الملف", "The file was downloaded")); } };
A["out-save"] = () => { if (O.file) save(O.file); };
A["out-share"] = async () => { if (O.file) await navigator.share({ files: [O.file] }).catch((e) => { if (e.name !== "AbortError") save(O.file); }); };
