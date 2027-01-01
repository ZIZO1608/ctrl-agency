/*
  The call sheet: when each person arrives, where, who to ask for, what to shoot and how it should look.
  The team reads it in the system. A photographer from outside gets a link of their own. The client approves the shots and pictures on their page.
*/
import fs from "node:fs";
import path from "node:path";
import { bad, fail, iso, local, addDays, token, V } from "./util.mjs";

const PICS = 24, LINKS = 12, IMG = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const mins = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)), hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// the list is typed one shot on each line; a tick belongs to the words, so it stays when other lines change
export const lines = (s) => [...new Set(String(s || "").split("\n").map((x) => x.replace(/^\s*(?:[-*•]|\d{1,2}[.)-])\s+/, "").trim()).filter(Boolean))];

export function sheetRoutes({ on, db, notes, broadcast, h }){
  const { all, one, run, tx, insert, update, log } = db, { row, id, can, no, nf, shoot, portal, cname, ver, sameAs } = h;
  const pics = (s) => all("SELECT id,name,mime,user_id FROM files WHERE shoot_id=? ORDER BY id", s), links = (s) => all("SELECT id,url,title FROM shoot_links WHERE shoot_id=? ORDER BY id", s);
  const shots = (s) => { const t = new Map(all("SELECT text,user_id FROM shoot_shots WHERE shoot_id=?", s.id).map((x) => [x.text, x.user_id])); return lines(s.shots).map((text) => ({ text, done: t.has(text), by: t.get(text) ?? null })); };
  const people = (s, full) => [
    ...all("SELECT u.id,u.name_ar,u.name_en,u.jobs,k.arrive,k.coming,k.seen_at FROM shoot_crew k JOIN users u ON u.id=k.user_id WHERE k.shoot_id=? ORDER BY COALESCE(k.arrive,?),u.id", s.id, s.start).map((k) => ({ key: `u${k.id}`, user_id: k.id, name: { ar: k.name_ar, en: k.name_en }, jobs: JSON.parse(k.jobs), arrive: k.arrive, coming: k.coming, seen_at: k.seen_at })),
    ...all("SELECT o.id,o.name,o.phone,k.arrive,k.coming,k.seen_at FROM shoot_out k JOIN outsiders o ON o.id=k.out_id WHERE k.shoot_id=? ORDER BY o.id", s.id).map((k) => ({ key: `o${k.id}`, out_id: k.id, name: { ar: k.name, en: k.name }, jobs: ["photographer"], arrive: k.arrive, coming: k.coming, seen_at: k.seen_at, ...(full ? { phone: k.phone } : {}) }))];
  const more = (s, u) => ({ list: shots(s), pics: pics(s.id), links: links(s.id), people: people(s, !u || can(u, "shoots")) });
  const open = (s) => { if (s.status !== "planned") throw bad("هذا التصوير انتهى", "This shoot is closed"); return s; };
  // once the client has it, only whoever plans the shoots changes what they see
  const mayBoard = (c, s) => { if (s.board && !can(c.user, "shoots")) throw bad("الزبون يرى هذه الصفحة الآن. اطلب من الإدارة التعديل.", "The client is looking at this now. Ask management to change it."); };
  const touched = (i) => { run("UPDATE shoots SET board='again' WHERE id=? AND board='ok'", i); broadcast("shoots"); };
  const crewIds = (i) => all("SELECT user_id FROM shoot_crew WHERE shoot_id=?", i).map((x) => x.user_id), when = (s) => ({ ar: `${cname(s.client_id)}، ${s.date} ${s.start}`, en: `${cname(s.client_id)}, ${s.date} ${s.start}` });

  /* ---- a new time: arrival times move with it, and everyone opens the sheet again ---- */
  function moved(i, was, now){
    if (was.date === now.date && was.start === now.start) return; const by = mins(now.start) - mins(was.start), at = (x) => { const m = x && mins(x) + by; return x && m >= 0 && m < 1440 && hhmm(m) < now.end ? hhmm(m) : null; };
    for (const [t, k] of [["shoot_crew", "user_id"], ["shoot_out", "out_id"]]) for (const r of all(`SELECT ${k} k,arrive FROM ${t} WHERE shoot_id=?`, i)) run(`UPDATE ${t} SET arrive=?,seen_at=NULL WHERE shoot_id=? AND ${k}=?`, at(r.arrive), i, r.k);
    run("UPDATE shoot_out SET coming=NULL WHERE shoot_id=?", i);
  }

  on("GET", "/api/sheet/:date", "staff", (c) => {
    const d = V.date(c.p.date, "date"), u = c.user, b = can(u, "shoots"), l = all(`SELECT s.* FROM shoots s WHERE s.status<>'cancelled' AND s.date=?${b ? "" : ` AND EXISTS (SELECT 1 FROM shoot_crew k WHERE k.shoot_id=s.id AND k.user_id=${u.id})`} ORDER BY s.start,s.id`, d);
    return { date: d, shoots: l.map((s) => ({ ...s, client: cname(s.client_id), ...more(s, u) })) };
  });
  // said by the page itself, so a copy saved on the phone or a link preview doesn't count as reading it
  on("POST", "/api/shoots/:id/seen", "staff", (c) => { const s = shoot(c), r = run("UPDATE shoot_crew SET seen_at=? WHERE shoot_id=? AND user_id=? AND seen_at IS NULL", iso(), s.id, c.user.id); if (r.changes) broadcast("shoots"); return {}; });
  on("PUT", "/api/shoots/:id/sheet", "shoots", (c) => tx(() => {
    const s = open(shoot(c)), n = { contact: V.str(c.b.contact, "الاسم / Name", { max: 80 }), contact_phone: V.phone(c.b.contact_phone, "الهاتف / Phone"), crew_note: V.str(c.b.crew_note, "الملاحظة / Note", { max: 2000 }) }, tell = [];
    const other = n.contact !== s.contact || n.contact_phone !== s.contact_phone || n.crew_note !== s.crew_note; update("shoots", s.id, n);
    for (const p of people(s)) {
      const raw = (c.b.arrive || {})[p.key], v = raw === undefined ? p.arrive : V.time(raw, "وقت الحضور / Arrival", { req: false }); if (v && v >= s.end) throw bad("وقت الحضور يجب أن يكون قبل نهاية التصوير", "The arrival time must be before the shoot ends");
      const x = v === s.start ? null : v, own = !!p.user_id; if (x === p.arrive && !other) continue;
      run(`UPDATE ${own ? "shoot_crew" : "shoot_out"} SET arrive=?,seen_at=NULL WHERE shoot_id=? AND ${own ? "user_id" : "out_id"}=?`, x, s.id, p.user_id || p.out_id); if (own && p.user_id !== c.user.id) tell.push([p.user_id, x || s.start]);
    }
    log(c.user, "edit", "shoot", s.id, `${cname(s.client_id)} ${s.date}: call sheet`); const w = when(s);
    if (s.date >= local().date) for (const [u, t] of tell) notes.notify([u], { ar: ["ورقة التصوير جاهزة", `${w.ar}. حضورك ${t}`], en: ["Your call sheet is ready", `${w.en}. You arrive at ${t}`] }, `#/sheet/${s.date}`, `sheet${s.id}`);
    broadcast("shoots"); return { told: tell.length };
  }));

  /* ---- shots, pictures and links ---- */
  on("POST", "/api/shoots/:id/shot", "staff", (c) => { const s = shoot(c), t = String(c.b.text || ""); if (s.status === "cancelled" || !lines(s.shots).includes(t)) throw bad("تغيّرت القائمة، افتحها من جديد", "The list changed, open it again"); if (Number(c.b.done)) run("INSERT OR IGNORE INTO shoot_shots VALUES(?,?,?,?)", s.id, t, c.user.id, iso()); else run("DELETE FROM shoot_shots WHERE shoot_id=? AND text=?", s.id, t); broadcast("shoots"); return {}; });
  on("PUT", "/api/shoots/:id/shots", "staff", (c) => tx(() => { const s = open(shoot(c)); mayBoard(c, s); const t = V.str(c.b.shots, "لقطات / Shots", { max: 4000 }); if (t !== s.shots) { update("shoots", s.id, { shots: t }); log(c.user, "edit", "shoot", s.id, `${cname(s.client_id)}: shot list`); touched(s.id); } return {}; }));
  on("UPLOAD", "/api/shoots/:id/files", "staff", async (c) => {
    const ok = () => { const s = open(shoot(c)); mayBoard(c, s); if (one("SELECT COUNT(*) n FROM files WHERE shoot_id=?", s.id).n >= PICS) throw bad(`${PICS} صورة كحد أقصى`, `${PICS} pictures at most`); return s; }; ok();
    const mime = String(c.req.headers["content-type"] || "").split(";")[0]; if (!IMG[mime]) throw bad("ارفع صورة. للفيديو أضف رابطاً.", "Upload a picture. For a video, add a link."); let name = "picture"; try { name = decodeURIComponent(String(c.req.headers["x-name"] || name)); } catch {}
    const rel = `${token(18)}.${IMG[mime]}`, size = await c.save(rel);
    try { const s = ok(), i = insert("files", { shoot_id: s.id, name: name.replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 160), mime, size, path: rel, user_id: c.user.id, at: iso() }); log(c.user, "upload", "shoot", s.id, cname(s.client_id)); touched(s.id); return { id: i }; }
    catch (e) { fs.rmSync(path.join(db.dir, "files", rel), { force: true }); throw e; }
  });
  on("POST", "/api/shoots/:id/links", "staff", (c) => tx(() => { const s = open(shoot(c)); mayBoard(c, s); if (links(s.id).length >= LINKS) throw bad(`${LINKS} رابطاً كحد أقصى`, `${LINKS} links at most`); const url = V.url(c.b.url, "الرابط / Link"); if (!url) throw bad("اكتب الرابط", "Enter the link"); const i = insert("shoot_links", { shoot_id: s.id, url, title: V.str(c.b.title, "الوصف / Description", { max: 120 }) }); touched(s.id); return { id: i }; }));
  on("DELETE", "/api/shoots/:id/links/:link", "staff", (c) => { const s = open(shoot(c)); mayBoard(c, s); run("DELETE FROM shoot_links WHERE shoot_id=? AND id=?", s.id, V.int(c.p.link, "link", { min: 1 })); touched(s.id); return {}; });
  const file = (u, f) => shoot({ user: u, p: { id: String(f.shoot_id) } });
  function dropFile(c, f){ const s = open(file(c.user, f)); mayBoard(c, s); if (!can(c.user, "shoots") && f.user_id !== c.user.id) throw no(); return () => touched(s.id); }

  /* ---- the client says yes before the day ---- */
  on("POST", "/api/shoots/:id/board", "shoots", (c) => tx(() => {
    const s = open(shoot(c)); if (Number(c.b.off)) { update("shoots", s.id, { board: "" }); broadcast("shoots"); return {}; }
    if (s.date < local().date) throw bad("مضى موعد هذا التصوير", "This shoot's day has passed"); if (!lines(s.shots).length && !pics(s.id).length && !links(s.id).length) throw bad("أضف اللقطات أو الصور أولاً", "Add the shots or some pictures first");
    if (s.board !== "ok") update("shoots", s.id, { board: "sent", board_at: iso(), board_seen: null, board_note: "" }); log(c.user, "send", "shoot", s.id, `${cname(s.client_id)}: shots`); broadcast("shoots"); return { token: row("clients", s.client_id).portal };
  }));
  const boards = (x) => all("SELECT * FROM shoots WHERE client_id=? AND status='planned' AND board<>'' AND date>=? ORDER BY date,start", x.id, local().date).map((s) => ({ id: s.id, title: s.title, date: s.date, start: s.start, end: s.end, place: s.place, state: s.board, note: s.board_note, shots: lines(s.shots), pics: pics(s.id).map(({ id, name }) => ({ id, name })), links: links(s.id), v: boardVer(s) }));
  const boardVer = (s) => ver(s.title, s.date, s.start, s.place, s.shots, pics(s.id).map((x) => x.id), links(s.id).map((x) => x.url));
  const mine = (c) => { const x = portal(c), s = one("SELECT * FROM shoots WHERE id=? AND client_id=? AND status='planned' AND board<>'' AND date>=?", id(c), x.id, local().date); if (!s) throw fail(409, "تغيّر هذا التصوير، افتحوا الصفحة من جديد|This shoot changed, please open the page again"); return s; };
  on("POST", "/api/p/:token/boards/:id/seen", "open", (c) => { const s = mine(c); if (!c.user && !s.board_seen) { update("shoots", s.id, { board_seen: iso() }); broadcast("shoots"); } return {}; });
  on("POST", "/api/p/:token/boards/:id", "open", (c) => tx(() => {
    const s = mine(c), yes = V.one(c.b.say, ["ok", "change"], "say") === "ok", note = yes ? "" : V.str(c.b.note, "ما المطلوب تعديله / What to change", { max: 2000, req: true }); if (yes && s.board === "ok") return {}; if (yes) sameAs(c, boardVer(s));
    update("shoots", s.id, { board: yes ? "ok" : "change", board_note: note, board_seen: s.board_seen || iso() }); log(null, yes ? "approve" : "change", "shoot", s.id, `${cname(s.client_id)}${note ? `: ${note}` : ""}`); const w = when(s);
    notes.notify([...new Set([...notes.who("shoots"), ...(yes ? crewIds(s.id) : [])])], yes ? { ar: ["الزبون وافق على اللقطات", w.ar], en: ["The client approved the shots", w.en] } : { ar: ["الزبون يريد تعديل اللقطات", `${w.ar}: ${note}`.slice(0, 200)], en: ["The client wants other shots", `${w.en}: ${note}`.slice(0, 200)] }, `#/shoot/${s.id}`); broadcast("shoots"); return {};
  }));
  const forClient = (x, f) => !!(f.shoot_id && one("SELECT 1 FROM shoots WHERE id=? AND client_id=? AND board<>'' AND status='planned'", f.shoot_id, x.id));

  /* ---- a photographer from outside: one link, their own time, yes or no ---- */
  on("POST", "/api/shoots/:id/out/:out", "shoots", (c) => tx(() => { const s = open(shoot(c)), o = V.int(c.p.out, "out", { min: 1 }), k = one("SELECT token FROM shoot_out WHERE shoot_id=? AND out_id=?", s.id, o); if (!k) throw nf(); const t = k.token || token(18); if (!k.token) run("UPDATE shoot_out SET token=? WHERE shoot_id=? AND out_id=?", t, s.id, o); return { token: t }; }));
  const guest = (c) => { const k = one("SELECT * FROM shoot_out WHERE token=?", c.p.token), s = k && row("shoots", k.shoot_id); if (!s || s.date < addDays(local().date, -2)) throw nf(); return [s, k]; };
  on("GET", "/api/s/:token", "open", (c) => {
    const [s, k] = guest(c), set = db.settings(), head = { agency: { ar: set.agency_ar, en: set.agency_en, phone: set.phone }, client: cname(s.client_id), title: s.title, date: s.date, status: s.status }; if (s.status === "cancelled") return head;
    return { ...head, start: s.start, end: s.end, place: s.place, map: s.map, contact: s.contact, contact_phone: s.contact_phone, crew_note: s.crew_note, me: { name: row("outsiders", k.out_id).name, arrive: k.arrive || s.start, coming: k.coming }, crew: people(s).filter((p) => p.out_id !== k.out_id).map(({ name, jobs }) => ({ name, jobs })), shots: lines(s.shots), pics: pics(s.id).map(({ id, name }) => ({ id, name })), links: links(s.id) };
  });
  on("POST", "/api/s/:token/seen", "open", (c) => { const [s, k] = guest(c); if (!c.user && !k.seen_at) { run("UPDATE shoot_out SET seen_at=? WHERE token=?", iso(), c.p.token); broadcast("shoots"); } return {}; });
  on("POST", "/api/s/:token/coming", "open", (c) => tx(() => {
    const [s, k] = guest(c), v = V.one(c.b.say, ["yes", "no"], "say"); open(s); if (k.coming === v) return {}; run("UPDATE shoot_out SET coming=?,seen_at=COALESCE(seen_at,?) WHERE token=?", v, iso(), c.p.token); const n = row("outsiders", k.out_id).name, w = when(s); log(null, v === "yes" ? "confirm" : "decline", "shoot", s.id, n);
    notes.notify(notes.who("shoots"), v === "yes" ? { ar: [`${n} أكّد الحضور`, w.ar], en: [`${n} is coming`, w.en] } : { ar: [`${n} لا يستطيع الحضور`, w.ar], en: [`${n} can't come`, w.en] }, `#/shoot/${s.id}`); broadcast("shoots"); return {};
  }));
  on("GET", "/api/s/:token/files/:id", "open", (c) => { const [s] = guest(c), f = row("files", id(c)); if (f.shoot_id !== s.id || s.status === "cancelled") throw nf(); return c.file(f); });
  return { more, moved, touched, boards, forClient, file, dropFile };
}
