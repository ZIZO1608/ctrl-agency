/* Export of any list: a real Excel file, a PDF and a picture, for whoever is signed in. */
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { boot } from "./helper.mjs";

const SPEC = { title: "المهام", sub: "كانون الثاني", filters: ["سارة"], stats: [["المجموع", "money", 123450], ["ساعات", "hours", 1.5]], lang: "ar", parts: [
  { title: "مفتوحة / الآن", cols: [{ t: "المهمة", k: "text" }, { t: "الموعد", k: "date" }, { t: "المرحلة", k: "tag" }, { t: "المبلغ", k: "money", sum: true }, { t: "دُفع", k: "cash" }], rows: [["=HYPERLINK(\"http://x\")", "2027-01-05", ["متأخرة", "bad"], 1000, ["SYP", 500000]], ["<b>ريل & بوست</b>", null, "مراجعة", 2550, ["USD", 2550]]] },
  { title: "مفتوحة / الآن", cols: [{ t: "الاسم", k: "text" }], rows: [["سارة"]] }, { title: "فارغ", cols: [{ t: "الاسم", k: "text" }], rows: [] } ] };
const unzip = (b) => { const o = {}; let p = 0; while (b.readUInt32LE(p) === 0x04034b50) { const n = b.readUInt16LE(p + 26), z = b.readUInt32LE(p + 18), name = b.toString("utf8", p + 30, p + 30 + n); o[name] = zlib.inflateRawSync(b.subarray(p + 30 + n, p + 30 + n + z)); p += 30 + n + z; } return o; };
const send = async (s, c, as, body) => { const r = await fetch(`${s.base}/api/export/${as}`, { method: "POST", headers: { cookie: c.cookie(), "x-ctrl": "1", "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, buf: Buffer.from(await r.arrayBuffer()) }; };

test("a list becomes Excel, PDF and a picture, and nothing odd gets through", async () => {
  const s = await boot();
  try {
    const sara = await s.person("sara", "employee", ["designer"]);
    const x = await send(s, sara, "xlsx", SPEC); assert.equal(x.status, 200); const f = unzip(x.buf), one = f["xl/worksheets/sheet1.xml"].toString();
    assert.ok(f["xl/worksheets/sheet2.xml"] && !f["xl/worksheets/sheet3.xml"]);   // an empty part is left out
    assert.match(one, /rightToLeft="1"/); assert.match(one, /SUBTOTAL\(109,D/); assert.match(one, /<v>35\.5<\/v>/); assert.match(one, /=HYPERLINK\(&quot;/); assert.doesNotMatch(one, /<f>[^S]/);   // a formula typed in a title stays text
    assert.match(one, /&lt;b&gt;ريل &amp; بوست/); const names = [...f["xl/workbook.xml"].toString().matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(names).size, 2); assert.ok(names.every((n) => n.length <= 31 && !/[\\/?*[\]:]/.test(n)));
    const p = await send(s, sara, "pdf", SPEC); assert.equal(p.status, 200); assert.equal(p.buf.subarray(0, 5).toString(), "%PDF-");
    const g = await send(s, sara, "png", { ...SPEC, lang: "en" }); assert.equal(g.status, 200); assert.equal(g.buf.readUInt32BE(0), 0x89504e47);
    for (const bad of [{}, { title: "x" }, { ...SPEC, title: "" }, { ...SPEC, parts: [{ title: "x", cols: [{ t: "a", k: "what" }], rows: [[1]] }] }, { ...SPEC, parts: [{ title: "x", cols: [{ t: "a", k: "money" }], rows: [["1; DROP"]] }] }, { ...SPEC, parts: [{ title: "x", cols: [{ t: "a", k: "text" }], rows: [["a", "b"]] }] }, { ...SPEC, parts: [] }, { ...SPEC, parts: "no" }]) assert.equal((await send(s, sara, "xlsx", bad)).status, 400);
    assert.equal((await send(s, sara, "exe", SPEC)).status, 400); assert.equal((await send(s, s.as(), "xlsx", SPEC)).status, 401);
  } finally { await s.close(); }
});
test("a long list: Excel takes it all, the picture says how many are missing", async () => {
  const s = await boot();
  try {
    const rows = Array.from({ length: 5000 }, (_, i) => [`مهمة طويلة الاسم رقم ${i}`.repeat(4), i]), b = { title: "x", lang: "ar", parts: [{ title: "", cols: [{ t: "a", k: "text" }, { t: "n", k: "num", sum: true }], rows }] };
    const x = await send(s, s.boss, "xlsx", b); assert.equal(x.status, 200); assert.match(unzip(x.buf)["xl/worksheets/sheet1.xml"].toString(), /<v>12497500<\/v>/);
    const g = await send(s, s.boss, "png", b); assert.equal(g.status, 200); assert.ok(g.buf.readUInt32BE(20) <= 16000);
  } finally { await s.close(); }
});
