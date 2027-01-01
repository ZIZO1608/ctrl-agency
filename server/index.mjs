/* The web server: static files, the API, live updates (SSE) and uploads. No framework, one process, one data folder. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.mjs";
import { makeAuth, deviceName } from "./auth.mjs";
import { makeAccess } from "./access.mjs";
import { makeMoney } from "./money.mjs";
import { makeNotify } from "./notify.mjs";
import { makeJobs } from "./jobs.mjs";
import { makeLeads } from "./leads.mjs";
import { makeForm } from "./form.mjs";
import { makeApi } from "./api.mjs";
import { closePdf } from "./docs.mjs";
import { fail, sha, iso, token } from "./util.mjs";

const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public");
const TYPES = { ".webp": "image/webp", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
/* A person opened an address that doesn't work: a readable page instead of raw data. Their language isn't known here, so both are shown. */
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function sorry(res, status, text, doc){
  const [ar, en] = status === 404 ? doc ? ["هذا الرابط لم يعد يعمل. اطلبوا رابطاً جديداً من الوكالة.", "This link no longer works. Please ask the agency for a new one."] : ["هذه الصفحة غير موجودة.", "This page doesn't exist."] : status >= 500 ? ["حدث خطأ. جرّبوا بعد قليل.", "Something went wrong. Please try again in a moment."] : text.split("|");
  res.statusCode = status; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
  res.end(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>CTRL</title><link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/form.css"></head><body><main><div class="logo" dir="ltr">CTRL</div><h1>${esc(ar)}</h1><p class="in" dir="ltr" lang="en" style="text-align:left">${esc(en || "")}</p>${doc ? "" : `<p><a href="/">الصفحة الرئيسية · Home</a></p>`}</main></body></html>`);
}
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
// the phone's saved copy of the app is named after its content, so an update replaces all files together
const BUILD = (() => { const h = crypto.createHash("sha256"); for (const f of fs.readdirSync(PUB, { recursive: true }).map(String).sort()) { const x = path.join(PUB, f); if (fs.statSync(x).isFile()) h.update(f).update(fs.readFileSync(x)); } return h.digest("hex").slice(0, 12); })();
const SW = fs.readFileSync(path.join(PUB, "sw.js"), "utf8").replace('"app-dev"', `"app-${BUILD}"`);
const MAX_UPLOAD = (Number(process.env.MAX_UPLOAD_MB) || 300) * 1048576;

export function createApp({ dir, setupCode, publicUrl = "", secure = publicUrl.startsWith("https:"), send, env } = {}){
  const db = openDb(dir); fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  const live = new Set(), broadcast = (topic) => { for (const l of live) l.res.write(`data: ${topic}\n\n`); };
  const auth = makeAuth(db), access = makeAccess(db), money = makeMoney(db), notes = makeNotify(db, broadcast, { send, access, toLive: (id, d) => setImmediate(() => { for (const l of live) { const u = auth.user(l.token); if (u && u.id === id && !u.must_change) l.res.write(`event: ping\ndata: ${JSON.stringify(d)}\n\n`); } }) }), jobs = makeJobs(db, notes, money, broadcast), leads = makeLeads(db, { broadcast, env }); auth.trust = access.trust;
  const form = makeForm({ db, notes });
  const routes = makeApi({ db, form, auth, access, money, notes, jobs, leads, broadcast, publicUrl }); jobs.team = routes.team; jobs.plan = routes.plan; jobs.late = routes.daily.lateCount; jobs.repeats = routes.daily.repeatsDue; jobs.follow = routes.follow.due;
  const COOKIE = secure ? "__Host-ctrl" : "ctrl", MARK = `${COOKIE}-device`, hits = new Map();
  const setupOk = (c) => crypto.timingSafeEqual(Buffer.from(sha(String(c || "").trim())), Buffer.from(sha(setupCode)));
  const beat = setInterval(() => { for (const l of live) { if (!auth.user(l.token)) { l.res.end(); live.delete(l); } else l.res.write(": keep\n\n"); } const now = Date.now(); for (const [k, v] of hits) if (now - v.t > 60e3) hits.delete(k); }, 25000); beat.unref();

  const headers = (res) => { res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer"); res.setHeader("Content-Security-Policy", CSP); res.setHeader("X-Robots-Tag", "noindex, nofollow"); if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000"); };
  const json = (res, code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(body)); };

  async function raw(req, max = 512 * 1024){
    const chunks = []; let n = 0;
    try { for await (const c of req) { n += c.length; if (n > max) throw fail(413, "الطلب كبير جداً|The request is too large"); chunks.push(c); } }
    catch (e) { throw e.expose ? e : fail(400, "انقطع الاتصال|The connection was cut off"); }   // weak internet is not an error of the system
    return Buffer.concat(chunks).toString("utf8");
  }
  async function body(req, max){
    const t = await raw(req, max); if (!t) return {};
    let b; try { b = JSON.parse(t); } catch { throw fail(400, "طلب غير صالح|Not a valid request"); }
    if (!b || typeof b !== "object" || Array.isArray(b)) throw fail(400, "طلب غير صالح|Not a valid request"); return b;
  }
  function sendFile(req, res, file, { type, name, inline = true, cache = "private, max-age=3600" }){
    const st = fs.statSync(file, { throwIfNoEntry: false }); if (!st) throw fail(404, "الملف غير موجود|File not found");
    const tag = `"${path.basename(file)}"`; if (cache === "private, no-cache") { res.setHeader("ETag", tag); if (req.headers["if-none-match"] === tag) { res.setHeader("Cache-Control", cache); res.statusCode = 304; return res.end(); } }   // rights are checked every time, the bytes travel once
    res.setHeader("Content-Type", type); res.setHeader("Cache-Control", cache); res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`);
    let start = 0, end = st.size - 1; const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (m && (m[1] || m[2])) { if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2])); if (start > end) { res.statusCode = 416; res.setHeader("Content-Range", `bytes */${st.size}`); return res.end(); } res.statusCode = 206; res.setHeader("Content-Range", `bytes ${start}-${end}/${st.size}`); }
    res.setHeader("Content-Length", Math.max(0, end - start + 1)); if (req.method === "HEAD" || !st.size) return res.end();
    pipeline(fs.createReadStream(file, { start, end }), res, () => {});   // also closes the file when the visitor leaves halfway
  }
  function save(req, rel){
    return new Promise((ok, no) => {
      const len = Number(req.headers["content-length"] || 0), big = () => fail(413, `الملف أكبر من ${MAX_UPLOAD / 1048576} ميغا|The file is larger than ${MAX_UPLOAD / 1048576} MB`);
      if (len > MAX_UPLOAD) return no(big());
      try { const s = fs.statfsSync(dir); if (s.bavail * s.bsize < Math.max(len, 0) + 500 * 1048576) return no(fail(507, "مساحة السيرفر ممتلئة تقريباً|The server is almost out of space")); } catch {}
      const file = path.join(dir, "files", rel), out = fs.createWriteStream(file, { flags: "wx" }); let n = 0, done = false;
      const stop = (e) => { if (done) return; done = true; out.destroy(); fs.rm(file, { force: true }, () => no(e)); };
      req.on("data", (c) => { n += c.length; if (n > MAX_UPLOAD) { req.unpipe(out); req.resume(); stop(big()); } });
      req.on("aborted", () => stop(fail(400, "انقطع الرفع|The upload was cut off"))); req.on("error", stop); out.on("error", stop);
      out.on("finish", () => { if (done) return; if (!n) return stop(fail(400, "الملف فارغ|The file is empty")); done = true; ok(n); }); req.pipe(out);
    });
  }
  const page = (req, res, f) => sendFile(req, res, path.join(PUB, f), { type: TYPES[path.extname(f)] || "application/octet-stream", name: path.basename(f), cache: f.startsWith("fonts/") || f.startsWith("fonts\\") ? "public, max-age=31536000, immutable" : "no-cache" });

  // weak internet: a form that is sent again after a lost answer gets the first answer back instead of a second record
  function once(r, c, p){
    if (r.fn.constructor.name === "AsyncFunction") return r.fn(c);
    const { _req, ...sent } = c.b, key = `${c.user.id}|${p}|${String(_req).slice(0, 60)}`, h = sha(JSON.stringify({ ...sent, force: undefined }));
    return db.tx(() => {
      const old = db.one("SELECT * FROM requests WHERE key=?", key);
      if (old && old.sent !== h) throw fail(409, "حُفظ هذا من قبل. أغلق النافذة وتأكد من القائمة قبل الإضافة مرة ثانية.|This was already saved. Close the form and check the list before adding it again.");
      if (old) return JSON.parse(old.answer);
      const a = r.fn(c) ?? {}; db.run("INSERT INTO requests VALUES(?,?,?,?)", key, h, JSON.stringify(a), iso()); return a;
    });
  }
  async function handle(req, res){
    headers(res);
    let u; try { u = new URL("http://x" + req.url); } catch { throw fail(400, "طلب غير صالح|Not a valid request"); } const p = u.pathname, method = req.method;
    if (p === "/healthz") { db.one("SELECT 1"); return json(res, 200, { ok: true }); }
    const cookies = Object.fromEntries(String(req.headers.cookie || "").split(";").map((x) => { const i = x.indexOf("="); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; })), tk = cookies[COOKIE];
    // Coolify's proxy adds the visitor's address at the end of this list
    const ip = (process.env.TRUST_PROXY !== "0" && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress || "";
    const limit = (k, max) => { k += "|" + ip; const h = hits.get(k); if (!h || Date.now() - h.t > 60e3) hits.set(k, { t: Date.now(), n: 1 }); else if (++h.n > max) throw fail(429, "طلبات كثيرة، انتظر دقيقة|Too many requests, wait a minute"); };
    if (p === "/api/events") {
      if (!auth.user(tk)) return json(res, 401, { error: "login" });
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }); res.write("retry: 3000\n\n"); const l = { res, token: tk }; live.add(l); req.on("close", () => live.delete(l)); return;
    }
    if (p.startsWith("/api/") || p.startsWith("/d/")) {
      const upload = method === "POST" && /^\/api\/(tasks\/\d+\/files|shoots\/\d+\/files|chat\/\d+\/files|notes\/\d+\/files|me\/photo|me\/work|voice)$/.test(p), want = upload ? "UPLOAD" : method === "HEAD" ? "GET" : method;
      let m; const r = routes.find((x) => x.method === want && (m = x.re.exec(p))); if (!r) throw fail(404, "غير موجود|Not found");
      // a page on another site can't add this header, so it can't act in your name
      if (method !== "GET" && method !== "HEAD" && req.headers["x-ctrl"] !== "1") throw fail(403, "طلب مرفوض|Request refused");
      // the body first: on a slow connection it can take minutes, and rights are checked as they are when it has arrived
      const b = !upload && method !== "GET" && method !== "HEAD" ? await body(req, p.startsWith("/api/export/") && auth.user(tk) ? 6 * 1024 * 1024 : undefined) : {};
      const user = auth.user(tk), who = { ip, device: deviceName(req.headers["user-agent"]), dev: /^[\w-]{20,60}$/.test(cookies[MARK] || "") ? cookies[MARK] : "" };
      if (user) { auth.seen(tk, user, who); if (method === "GET" && !auth.kept(tk)) res.setHeader("X-Keep", "0"); }   // "keep me signed in" was off: nothing stays on this device
      if (r.level === "open") limit("open", 240); else { if (!user) return json(res, 401, { error: "login" }); if (user.must_change && !(p === "/api/me" && method === "PUT")) throw fail(403, "غيّر كلمة السر أولاً|Change your password first", "password"); if (!access.allows(user, r.level)) throw fail(403, "لا تملك صلاحية لهذا|You don't have access to this"); }
      const cookie = (n, v, age) => res.appendHeader("Set-Cookie", `${n}=${v}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}${age === null ? "" : `; Max-Age=${age}`}`);
      const c = { req, res, p: { ...m.groups }, q: Object.fromEntries(u.searchParams), b, user, token: tk, ip, who, setupOk, limit, // a long upload: whoever was signed out while it ran can't finish it
        save: (rel) => save(req, rel).then((n) => { if (auth.user(tk)) return n; fs.rmSync(path.join(dir, "files", rel), { force: true }); throw fail(401, "login"); }), sent: false,
        // without keep the browser forgets it when it closes
        setCookie: (v, keep = true) => cookie(COOKIE, v, v ? (keep ? auth.DAYS * 86400 : null) : 0),
        // a random mark that tells a known device from a new one. It opens nothing
        markDevice(){ if (!who.dev) { who.dev = token(18); cookie(MARK, who.dev, 400 * 86400); } },
        file(f){ c.sent = true; sendFile(req, res, path.join(dir, "files", f.path), { type: f.mime, name: f.name, cache: "private, no-cache" }); }, download(f, name){ c.sent = true; sendFile(req, res, f, { type: "application/octet-stream", name, inline: false, cache: "no-store" }); },
        bytes(b, type, name){ c.sent = true; res.setHeader("Content-Type", type); res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Disposition", `attachment; filename="${name}"`); res.end(b); },
        pdf(b, name){ c.sent = true; res.setHeader("Content-Type", "application/pdf"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Disposition", `inline; filename="${name.replace(/[^\w.-]/g, "_")}"`); res.end(b); }, image(b, name){ c.sent = true; res.setHeader("Content-Type", "image/png"); res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Disposition", `inline; filename="${name.replace(/[^\w.-]/g, "_")}"`); res.end(b); }, html(h){ c.sent = true; res.setHeader("Content-Type", TYPES[".html"]); res.setHeader("Cache-Control", "no-store"); res.end(h); } };
      const out = (method === "POST" || method === "PUT") && !upload && user && c.b._req ? await once(r, c, p) : await r.fn(c); if (!c.sent) json(res, 200, out ?? {}); return;
    }
    if (/^\/questions?\/?$/i.test(p)) { limit(method === "POST" ? "formsend" : "form", method === "POST" ? 10 : 60); return form.handle(req, res, raw); }
    if (/^\/start\/?$/i.test(p)) { limit(method === "POST" ? "startsend" : "start", method === "POST" ? 8 : 60); return routes.start.handle(req, res, raw, u.searchParams); }
    if (method !== "GET" && method !== "HEAD") throw fail(405, "غير مسموح|Not allowed");
    if (p === "/") return page(req, res, "index.html");
    if (p === "/sw.js") { res.setHeader("Content-Type", TYPES[".js"]); res.setHeader("Cache-Control", "no-cache"); return res.end(SW); }
    if (/^\/c\/[\w-]{10,60}(\/(rate|calendar|shoot))?\/?$/.test(p)) return page(req, res, "client.html");
    if (/^\/c\/[\w-]{10,60}\/story\/20\d\d-\d\d\/?$/.test(p)) return page(req, res, "story.html");
    if (/^\/s\/[\w-]{10,60}\/?$/.test(p)) return page(req, res, "sheet.html");
    const f = path.normalize(decodeURIComponent(p)).replace(/^[/\\]+/, ""); if (f.includes("..") || f.includes("\0") || !TYPES[path.extname(f)] || !fs.existsSync(path.join(PUB, f))) throw fail(404, "غير موجود|Not found");
    return page(req, res, f);
  }
  const server = http.createServer((req, res) => handle(req, res).catch((e) => {
    if (e instanceof URIError) e = fail(400, "طلب غير صالح|Not a valid request");
    if (!e.expose) { console.error(e); db.error(`${req.method} ${String(req.url).split("?")[0].replace(/(\/(?:c|d|p|s)\/)[\w-]+/, "$1…")}`, e); }
    if (res.headersSent) return res.destroy();
    if (e.status === 413) res.setHeader("Connection", "close");
    if (req.method === "GET" && !/^\/api\//.test(req.url) && /text\/html/.test(req.headers.accept || "")) return sorry(res, e.expose ? e.status : 500, e.expose ? e.message : "", /^\/d\//.test(req.url));
    json(res, e.expose ? e.status : 500, { error: e.expose ? e.message : "حدث خطأ وتم تسجيله|Something went wrong. It was recorded.", code: e.code });
  }));
  server.requestTimeout = 30 * 60e3; server.headersTimeout = 30e3;
  return { server, db, jobs, money, leads, notes, auth, async close(){ clearInterval(beat); jobs.stop(); for (const l of live) l.res.end(); await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await closePdf(); db.close(); } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.env.DATA_DIR || "/data"), code = process.env.SETUP_CODE || crypto.randomBytes(6).toString("hex"), port = Number(process.env.PORT) || 3000;
  const app = createApp({ dir, setupCode: code, publicUrl: String(process.env.PUBLIC_URL || "").replace(/\/+$/, "") });
  app.server.listen(port, () => { console.log(`CTRL is running on port ${port}, data in ${dir}`); if (!app.db.one("SELECT 1 FROM users")) console.log(`First time: open the site and enter this setup code: ${process.env.SETUP_CODE ? "(the SETUP_CODE you set)" : code}`); });
  app.jobs.start(); app.leads.readSites();
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => app.close().then(() => process.exit(0)));
  process.on("unhandledRejection", (e) => { console.error(e); app.db.error("server", e); });
}
