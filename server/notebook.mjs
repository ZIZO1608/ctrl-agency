/* Notes: private, for chosen people, or for the whole team. A private note is seen by its owner only. No screen shows it to management on purpose (a backup file does hold all notes), and titles never go into the activity log. */
import fs from "node:fs";
import path from "node:path";
import { V, bad, iso, token } from "./util.mjs";
import { merge } from "../public/merge.js";
const MAX = 20000, HOUR = 3600e3;
const flat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u064B-\u065F\u0670\u0300-\u036f\u0640]/g, "").replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064a");
const label = (n) => (n.title || n.body.trim().split("\n")[0] || "").slice(0, 80);

export function noteRoutes({ on, db, notes, broadcast, h }){
  const { all, one, run, insert, update, tx } = db, { id, row, person, can: may, nf, no, MIME } = h;
  const SEE = "(n.owner_id=? OR n.share='team' OR (n.share='some' AND EXISTS (SELECT 1 FROM note_people p WHERE p.note_id=n.id AND p.user_id=?)))";
  const open = (u, i) => { const n = Number.isInteger(i) && one(`SELECT n.* FROM notes n WHERE n.id=? AND ${SEE}`, i, u.id, u.id); if (!n) throw nf(); return n; };
  const can = (u, n) => n.owner_id === u.id || !!n.can_edit;
  const mine = (c) => { const n = open(c.user, id(c)); if (n.owner_id !== c.user.id) throw no(); return n; };
  const write = (c, i = id(c)) => { const n = open(c.user, i); if (!can(c.user, n)) throw no(); return n; };
  const text = (v, max = MAX) => { if (typeof v !== "string") throw bad("طلب غير صالح", "Not a valid request"); v = v.replace(/\u0000/g, "").replace(/\r\n?/g, "\n"); if (v.length > max) throw bad(`الملاحظة طويلة جداً (الحد ${max} حرف)`, `The note is too long (${max} characters at most)`); return v; };
  const hueIn = (v) => (v === undefined || v === "" || v === null ? null : V.int(v, "color", { max: 4 }));
  const people = (n) => (n.share === "some" ? all("SELECT user_id FROM note_people WHERE note_id=? ORDER BY user_id", n.id).map((x) => x.user_id) : []);
  const mark = (n, u) => one("SELECT pinned,seen FROM note_marks WHERE note_id=? AND user_id=?", n.id, u.id) || { pinned: 0, seen: "" };
  const items = (n) => all("SELECT id,text,done,done_by FROM note_items WHERE note_id=? ORDER BY id", n.id);
  const files = (n) => all("SELECT id,name,mime,size,user_id FROM files WHERE note_id=? ORDER BY id", n.id);
  const seen = (n, u) => run("INSERT INTO note_marks(note_id,user_id,seen) VALUES(?,?,?) ON CONFLICT(note_id,user_id) DO UPDATE SET seen=excluded.seen", n.id, u.id, iso());
  const touch = (n, u) => { update("notes", n.id, { updated_at: iso(), updated_by: u.id }); seen(n, u); broadcast("notes"); };
  const base = (n, u) => { const m = mark(n, u); return { id: n.id, owner_id: n.owner_id, title: n.title, tag: n.owner_id === u.id ? n.tag : "", color: n.color, day: n.day, share: n.share, can_edit: n.can_edit, edit: can(u, n), people: people(n), pinned: m.pinned, fresh: n.updated_by !== u.id && n.updated_at > m.seen, updated_at: n.updated_at, updated_by: n.updated_by }; };
  const card = (n, u) => { const it = items(n), f = files(n); return { ...base(n, u), text: n.body.trim().slice(0, 420), items: it.filter((x) => !x.done).slice(0, 5), total: it.length, done: it.filter((x) => x.done).length, files: f.length, photo: (f.find((x) => x.mime.startsWith("image/")) || {}).id || null, comments: one("SELECT COUNT(*) n FROM note_comments WHERE note_id=?", n.id).n }; };
  const EMPTY = "n.title='' AND n.body='' AND NOT EXISTS (SELECT 1 FROM note_items i WHERE i.note_id=n.id) AND NOT EXISTS (SELECT 1 FROM files f WHERE f.note_id=n.id) AND NOT EXISTS (SELECT 1 FROM note_comments k WHERE k.note_id=n.id)";
  const visible = (u, more = "1=1", ...a) => all(`SELECT n.* FROM notes n WHERE ${SEE} AND NOT (${EMPTY}) AND ${more} ORDER BY n.updated_at DESC, n.id DESC`, u.id, u.id, ...a);

  on("GET", "/api/notes", "staff", (c) => {
    const w = flat(String(c.q.q || "").slice(0, 100)).split(/\s+/).filter(Boolean); let l = visible(c.user);
    if (w.length) l = l.filter((n) => { const t = flat([n.title, n.body, n.owner_id === c.user.id ? n.tag : "", ...items(n).map((x) => x.text)].join(" ")); return w.every((x) => t.includes(x)); });
    return l.slice(0, 400).map((n) => card(n, c.user)).sort((a, b) => b.pinned - a.pinned);
  });
  on("GET", "/api/notes/:id", "staff", (c) => { const n = open(c.user, id(c)); return { ...base(n, c.user), body: n.body, version: n.version, items: items(n), files: files(n), comments: all("SELECT id,user_id,body,at FROM note_comments WHERE note_id=? ORDER BY id", n.id), old: n.owner_id === c.user.id ? one("SELECT COUNT(*) n FROM note_versions WHERE note_id=?", n.id).n : 0, tags: [...new Set(all("SELECT DISTINCT tag FROM notes WHERE owner_id=? AND tag<>'' ORDER BY tag", c.user.id).map((x) => x.tag))] }; });
  on("POST", "/api/notes/:id/seen", "staff", (c) => { seen(open(c.user, id(c)), c.user); return {}; });
  on("POST", "/api/notes", "staff", (c) => {
    c.limit("note" + c.user.id, 30); if (one("SELECT COUNT(*) n FROM notes WHERE owner_id=?", c.user.id).n >= 1000) throw bad("1000 ملاحظة كحد أقصى", "1000 notes at most");
    run(`DELETE FROM notes WHERE id IN (SELECT n.id FROM notes n WHERE n.owner_id=? AND n.updated_at<? AND ${EMPTY})`, c.user.id, new Date(Date.now() - HOUR).toISOString());   // opened and left empty
    const at = iso(), i = insert("notes", { owner_id: c.user.id, title: V.str(c.b.title, "العنوان / Title", { max: 160 }), body: text(c.b.body ?? ""), color: hueIn(c.b.color), day: V.date(c.b.day, "اليوم / Day", { req: false }), share: V.one(c.b.share, ["me", "team"], "المشاركة / Sharing", "me"), created_at: at, updated_at: at, updated_by: c.user.id, body_by: c.user.id, body_at: at }); broadcast("notes"); return { id: i };
  });
  // the text is saved while people type. Whoever saves on top of a newer text gets both put together
  on("PUT", "/api/notes/:id", "staff", (c) => tx(() => {
    const n = write(c), r = {}; let was = null;
    if (c.b.body !== undefined) {
      const sent = text(c.b.body), ver = V.int(c.b.version, "version", { min: 1 }), tried = (Array.isArray(c.b.tried) ? c.b.tried : []).slice(0, 3).map(String), body = ver === n.version || tried.includes(n.body) ? sent : /* tried: what this person already sent and never got an answer for */ merge(text(c.b.base ?? "", MAX * 2), sent, n.body);
      if (body.length > MAX * 2) throw bad("الملاحظة طويلة جداً", "The note is too long");
      if (body !== n.body) {
        const last = one("SELECT at,body FROM note_versions WHERE note_id=? ORDER BY id DESC LIMIT 1", n.id);
        // an older copy is kept when someone else starts writing, when a lot disappears, and every ten minutes of work
        if (n.body.trim() && (n.body_by !== c.user.id || body.length < n.body.length - 200 || !last || Date.now() - Date.parse(last.at) > 600e3 || c.b.keep) && (!last || last.body !== n.body)) { insert("note_versions", { note_id: n.id, body: n.body, by_id: n.body_by, at: n.body_at }); run("DELETE FROM note_versions WHERE note_id=? AND id NOT IN (SELECT id FROM note_versions WHERE note_id=? ORDER BY id DESC LIMIT 20)", n.id, n.id); }
        Object.assign(r, { body, version: n.version + 1, body_by: c.user.id, body_at: iso() });
      }
      was = { body, version: r.version || n.version };
    }
    if (c.b.title !== undefined) { const t = V.str(c.b.title, "العنوان / Title", { max: 160 }); if (t !== n.title) r.title = t; }
    if (c.b.color !== undefined) r.color = hueIn(c.b.color); if (c.b.day !== undefined) r.day = V.date(c.b.day, "اليوم / Day", { req: false });
    if (c.b.tag !== undefined) { if (n.owner_id !== c.user.id) throw no(); update("notes", n.id, { tag: V.str(c.b.tag, "المجموعة / Group", { max: 40 }) }); broadcast("notes"); }
    if (Object.keys(r).length) { update("notes", n.id, r); touch(n, c.user); }
    return was || {};
  }));
  // earlier text may be from before the note was shared, so only the owner sees it
  on("GET", "/api/notes/:id/old", "staff", (c) => { const n = mine(c); return all("SELECT id,body,by_id,at FROM note_versions WHERE note_id=? ORDER BY id DESC", n.id); });
  on("POST", "/api/notes/:id/pin", "staff", (c) => { const n = open(c.user, id(c)); run("INSERT INTO note_marks(note_id,user_id,pinned,seen) VALUES(?,?,?,'') ON CONFLICT(note_id,user_id) DO UPDATE SET pinned=excluded.pinned", n.id, c.user.id, c.b.on ? 1 : 0); return {}; });
  on("PUT", "/api/notes/:id/share", "staff", (c) => tx(() => {
    const n = mine(c), share = V.one(c.b.share, ["me", "some", "team"], "المشاركة / Sharing"), list = share === "some" ? [...new Set((Array.isArray(c.b.people) ? c.b.people : []).map((x) => person(x)))].filter((x) => x !== c.user.id) : [];
    if (share === "some" && !list.length) throw bad("اختر شخصاً واحداً على الأقل", "Choose at least one person");
    const had = n.share === "team" ? null : new Set(people(n));   // null: everyone already saw it
    run("DELETE FROM note_people WHERE note_id=?", n.id); for (const p of list) run("INSERT INTO note_people VALUES(?,?)", n.id, p); update("notes", n.id, { share, can_edit: c.b.can_edit ? 1 : 0 });
    // whoever no longer sees it no longer finds its words in their notifications either
    if (share !== "team") run("DELETE FROM notifications WHERE url=? AND user_id<>? AND user_id NOT IN (SELECT user_id FROM note_people WHERE note_id=?)", `#/note/${n.id}`, n.owner_id, n.id); broadcast("notifications");
    const now = share === "team" ? all("SELECT id FROM users WHERE active=1 AND id<>?", c.user.id).map((x) => x.id) : list, fresh = had ? now.filter((x) => !had.has(x)) : [];
    if (fresh.length) notes.notify(fresh, { ar: [`${c.user.name_ar} شارك معك ملاحظة`, label(n)], en: [`${c.user.name_en} shared a note with you`, label(n)] }, `#/note/${n.id}`, `note${n.id}`);
    broadcast("notes"); return {};
  }));
  // a person who left can't take their team notes down any more, so management can. Nobody else's note can be deleted
  const gone = (n) => n.share === "team" && !row("users", n.owner_id).active;
  on("DELETE", "/api/notes/:id", "staff", (c) => { const n = open(c.user, id(c)); if (n.owner_id !== c.user.id && !(may(c.user, "team") && gone(n))) throw no(); const l = tx(() => { const f = all("SELECT path FROM files WHERE note_id=?", n.id); run("DELETE FROM notes WHERE id=?", n.id); run("DELETE FROM notifications WHERE url=?", `#/note/${n.id}`); return f; }); for (const f of l) fs.rmSync(path.join(db.dir, "files", f.path), { force: true }); broadcast("notes"); return {}; });

  /* ---- checklist: every line is saved on its own, so two people can tick at once ---- */
  const line = (c) => { const x = row("note_items", id(c)); return [x, write(c, x.note_id)]; };
  on("POST", "/api/notes/:id/items", "staff", (c) => { const n = write(c), l = text(c.b.text, 4000).split("\n").map((x) => x.trim().slice(0, 300)).filter(Boolean); if (!l.length) throw bad("اكتب السطر أولاً", "Write the line first"); if (items(n).length + l.length > 200) throw bad("200 سطر كحد أقصى", "200 lines at most"); return tx(() => { for (const x of l) insert("note_items", { note_id: n.id, text: x }); touch(n, c.user); return {}; }); });
  on("PUT", "/api/note-items/:id", "staff", (c) => { const [x, n] = line(c), r = {}; if (c.b.done !== undefined) Object.assign(r, { done: c.b.done ? 1 : 0, done_by: c.b.done ? c.user.id : null }); if (c.b.text !== undefined) r.text = V.str(c.b.text, "السطر / Line", { max: 300, req: true }); update("note_items", x.id, r); touch(n, c.user); return {}; });
  on("DELETE", "/api/note-items/:id", "staff", (c) => { const [x, n] = line(c); run("DELETE FROM note_items WHERE id=?", x.id); touch(n, c.user); return {}; });

  /* ---- replies under a note, open to everyone who sees it ---- */
  on("POST", "/api/notes/:id/comments", "staff", (c) => { c.limit("notec" + c.user.id, 30); return tx(() => {
    const n = open(c.user, id(c)), body = V.str(c.b.body, "الرد / Reply", { max: 2000, req: true }), i = insert("note_comments", { note_id: n.id, user_id: c.user.id, body, at: iso() }); touch(n, c.user);
    // the owner and whoever replied before, as long as they still see the note
    const who = new Set([n.owner_id, ...all("SELECT DISTINCT user_id FROM note_comments WHERE note_id=?", n.id).map((x) => x.user_id)].filter((x) => x !== c.user.id && one(`SELECT 1 FROM notes n WHERE n.id=? AND ${SEE}`, n.id, x, x)));
    if (who.size) notes.notify([...who], { ar: [`${c.user.name_ar} رد على ملاحظة`, `${label(n)}\n${body}`.trim().slice(0, 200)], en: [`${c.user.name_en} replied on a note`, `${label(n)}\n${body}`.trim().slice(0, 200)] }, `#/note/${n.id}`, `note${n.id}`);
    return { id: i };
  }); });
  on("DELETE", "/api/note-comments/:id", "staff", (c) => { const x = row("note_comments", id(c)), n = open(c.user, x.note_id); if (x.user_id !== c.user.id && n.owner_id !== c.user.id) throw no(); run("DELETE FROM note_comments WHERE id=?", x.id); broadcast("notes"); return {}; });

  on("UPLOAD", "/api/notes/:id/files", "staff", async (c) => {
    c.limit("notef" + c.user.id, 30); const n = write(c), mime = String(c.req.headers["content-type"] || "").split(";")[0], full = () => { if (files(n).length >= 20) throw bad("20 ملفاً كحد أقصى للملاحظة", "20 files at most per note"); }; if (!MIME[mime]) throw bad("النوع غير مدعوم. ارفع صورة أو فيديو أو صوت أو PDF.", "Not a supported file. Upload an image, a video, audio or a PDF."); full();
    const rel = `${token(18)}.${MIME[mime]}`, size = await c.save(rel);
    try { write(c); full(); const i = insert("files", { note_id: n.id, name: fileName(c), mime, size, path: rel, user_id: c.user.id, at: iso() }); touch(n, c.user); return { id: i }; } catch (e) { fs.rmSync(path.join(db.dir, "files", rel), { force: true }); throw e; }
  });
  const file = (u, f) => open(u, f.note_id), dropFile = (u, f) => { const n = open(u, f.note_id); if (n.owner_id !== u.id && !(f.user_id === u.id && can(u, n))) throw no(); touch(n, u); };
  // what is pinned on the calendar, for whoever may see it
  const days = (u, from, to) => visible(u, "n.day BETWEEN ? AND ?", from, to).map((n) => ({ ...base(n, u), text: label(n), body: n.body.slice(0, 400), long: n.body.length > 400 || !!n.title || items(n).length > 0, version: n.version })).reverse();
  return { days, visible: (u, owner) => visible(u, "n.owner_id=? AND n.share<>'me'", owner).slice(0, 12).map((n) => card(n, u)), file, dropFile };
}
export const fileName = (c) => { let n = "file"; try { n = decodeURIComponent(String(c.req.headers["x-name"] || "file")); } catch {} return n.replace(/[\u0000-\u001f\\/]/g, " ").slice(0, 160); };
