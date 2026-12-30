/* Two people typing in one note: puts both texts together. Used by the screen and by the server, so both get the same answer. Nothing anyone typed is dropped. */
export function range(a, b) {
  const n = Math.min(a.length, b.length); let p = 0, s = 0;
  while (p < n && a[p] === b[p]) p++;
  if (p && /[\uD800-\uDBFF]/.test(a[p - 1])) p--;   // never cut an emoji in half
  while (s < n - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  if (s && /[\uDC00-\uDFFF]/.test(a[a.length - s])) s--;
  return { from: p, to: a.length - s, put: b.slice(p, b.length - s) };
}
// inside one paragraph: two separate places are both kept, the same place gets one after the other
function words(base, mine, theirs) {
  const m = range(base, mine), t = range(base, theirs), same = m.from === t.from && m.to === t.to && m.from === m.to, put = (l) => l.reduceRight((x, r) => x.slice(0, r.from) + r.put + x.slice(r.to), base);
  // the same words, one version further on (a save whose answer was lost, sent again): the longer one, not both
  if (same && m.put.startsWith(t.put)) return mine; if (same && t.put.startsWith(m.put)) return theirs;
  if (!same && m.to <= t.from) return put([m, t]); if (!same && t.to <= m.from) return put([t, m]);
  // both went on at the end of one line: their words, then yours, on that line; new lines under it follow
  if (same && base) { const h = (x) => x.split("\n")[0], a = h(t.put), b = h(m.put); return put([{ ...t, put: a + (a && b && !/\s$/.test(a) && !/^\s/.test(b) ? " " : "") + b + t.put.slice(a.length) + m.put.slice(b.length) }]); }
  return `${theirs}\n${mine}`;
}
function match(a, b) {
  const w = b.length + 1, d = new Uint16Array((a.length + 1) * w), r = new Int32Array(a.length).fill(-1);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) d[i * w + j] = a[i] === b[j] ? d[(i + 1) * w + j + 1] + 1 : Math.max(d[(i + 1) * w + j], d[i * w + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length;) if (a[i] === b[j]) r[i++] = j++; else if (d[(i + 1) * w + j] >= d[i * w + j + 1]) i++; else j++;
  return r;
}
export function merge(base, mine, theirs) {
  if (mine === theirs || theirs === base) return mine; if (mine === base) return theirs;
  const [b, m, t] = [base, mine, theirs].map((x) => x.split("\n")), join = (x) => x.join("\n");
  if (b.length * Math.max(m.length, t.length) > 4e6) return words(base, mine, theirs);
  const A = match(b, m), B = match(b, t), out = [];
  const piece = (x, y, z) => { const [i, j, k] = [x, y, z].map(join), is = (p, q, s, r) => p.length === q.length && s === r; if (is(x, y, i, j)) out.push(...z); else if (is(x, z, i, k) || is(y, z, j, k)) out.push(...y); else if (!y.length) out.push(...z); else if (!z.length) out.push(...y); else if (!x.length) out.push(...(j.startsWith(k) ? y : k.startsWith(j) ? z : [...z, ...y])); else out.push(...words(i, j, k).split("\n")); };
  let i0 = 0, a0 = 0, b0 = 0;
  for (let i = 0; i < b.length; i++) if (A[i] >= 0 && B[i] >= 0) { piece(b.slice(i0, i), m.slice(a0, A[i]), t.slice(b0, B[i])); out.push(b[i]); i0 = i + 1; a0 = A[i] + 1; b0 = B[i] + 1; }
  piece(b.slice(i0), m.slice(a0), t.slice(b0)); return join(out);
}
// where the cursor belongs after the text around it changed
const near = (old, now, at) => { const r = range(old, now); return at <= r.from ? at : at >= r.to ? at + now.length - old.length : r.from; };
export function caret(old, now, at) {
  const a = old.split("\n"), b = now.split("\n"); if (a.length * b.length > 4e6) return near(old, now, at);
  let row = 0, col = at; while (col > a[row].length) col -= a[row++].length + 1;
  const m = match(a, b), start = (l, n) => l.slice(0, n).reduce((s, x) => s + x.length + 1, 0); if (m[row] >= 0) return start(b, m[row]) + col;
  // the line itself changed: look only between the nearest lines that did not
  let p = row, q = row; while (p >= 0 && m[p] < 0) p--; while (q < a.length && m[q] < 0) q++;
  const bp = p < 0 ? 0 : m[p] + 1, bq = q < a.length ? m[q] : b.length, x = a.slice(p + 1, q), y = b.slice(bp, bq), k = row - p - 1;
  if (x.length === y.length) return start(b, bp + k) + near(x[k], y[k], col);
  return Math.min(now.length, start(b, bp) + near(x.join("\n"), y.join("\n"), start(x, k) + col));
}
