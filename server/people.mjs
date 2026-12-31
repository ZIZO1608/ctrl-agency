/* A page for each person on the team: photo, about, skills, links and samples of their work. Each person fills in their own. No pay, no account details. */
import fs from "node:fs";
import path from "node:path";
import { V, bad, fail, iso, local, token } from "./util.mjs";
import { fileName } from "./notebook.mjs";
const PHOTO = ["image/jpeg", "image/png", "image/webp"], WORK = [...PHOTO, "image/gif", "video/mp4", "video/quicktime", "video/webm", "application/pdf"];

export function peopleRoutes({ on, db, broadcast, cheer, notebook, h }){
  const { all, one, run, insert, tx } = db, { id, row, can, nf, names, MIME } = h;
  const get = (u) => one("SELECT * FROM profiles WHERE user_id=?", u) || { about: "", skills: "[]", links: "[]", show_phone: 0, photo: null, photo_v: 0 };
  const set = (u, r) => { run("INSERT OR IGNORE INTO profiles(user_id) VALUES(?)", u); run(`UPDATE profiles SET ${Object.keys(r).map((k) => k + "=?").join(",")} WHERE user_id=?`, ...Object.values(r), u); };
  const drop = (rel) => { if (rel) fs.rmSync(path.join(db.dir, "files", rel), { force: true }); };
  const seen = (c, i = id(c)) => { const u = row("users", i); if (!u.active && !can(c.user, "team", "users")) throw nf(); return u; };
  const work = (u) => all("SELECT id,name,mime,size FROM files WHERE profile_id=? ORDER BY id DESC", u);

  on("GET", "/api/people/:id", "staff", (c) => {
    const u = seen(c), p = get(u.id), me = u.id === c.user.id, m = local().month, r = cheer.board(m).find((x) => x.user_id === u.id);
    return { id: u.id, name: names(u), level: u.level, role: h.roleName(u), jobs: JSON.parse(u.jobs), me, about: p.about, skills: JSON.parse(p.skills), links: JSON.parse(p.links), photo: !!p.photo, show_phone: p.show_phone, phone: me || can(c.user, "team", "users") || p.show_phone ? u.phone : "", work: work(u.id),
      month: m, points: r ? r.points : 0, done: r ? r.done : 0, streak: r ? r.streak : 0, badges: r ? r.badges : [], awards: all("SELECT month FROM awards WHERE user_id=? ORDER BY month DESC", u.id).map((x) => x.month),
      shouts: all("SELECT id,from_id,icon,body,at FROM shoutouts WHERE to_id=? ORDER BY id DESC LIMIT 6", u.id), thanks: one("SELECT COUNT(*) n FROM shoutouts WHERE to_id=?", u.id).n, notes: notebook.visible(c.user, u.id) };
  });
  on("PUT", "/api/me/profile", "staff", (c) => {
    const skills = [...new Set(V.str(c.b.skills, "المهارات / Skills", { max: 600 }).split(/[,،\n]/).map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 15), links = [];
    for (let i = 1; i <= 6; i++) { const u = V.url(c.b[`u${i}`], "الرابط / Link"); if (u) links.push({ t: V.str(c.b[`t${i}`], "اسم الرابط / Link name", { max: 40 }), u }); }
    set(c.user.id, { about: V.str(c.b.about, "نبذة / About", { max: 1000 }), skills: JSON.stringify(skills), links: JSON.stringify(links), show_phone: c.b.show_phone ? 1 : 0 }); broadcast("people"); return {};
  });
  const kind = (c, ok, ar, en) => { const m = String(c.req.headers["content-type"] || "").split(";")[0]; if (!ok.includes(m)) throw bad(ar, en); return m; }, small = (c, mb) => { if (Number(c.req.headers["content-length"] || 1e12) > mb * 1048576) throw fail(413, `الملف أكبر من ${mb} ميغا|The file is larger than ${mb} MB`); };
  on("UPLOAD", "/api/me/photo", "staff", async (c) => {
    c.limit("photo" + c.user.id, 10); const m = kind(c, PHOTO, "اختر صورة JPG أو PNG", "Choose a JPG or PNG image"); small(c, 3); const rel = `${token(18)}.${MIME[m]}`; await c.save(rel);
    let old; try { old = tx(() => { const p = get(c.user.id); set(c.user.id, { photo: rel, photo_v: p.photo_v + 1 }); return p.photo; }); } catch (e) { drop(rel); throw e; } drop(old); broadcast("people"); return {};
  });
  on("DELETE", "/api/me/photo", "staff", (c) => { const p = get(c.user.id); set(c.user.id, { photo: null }); drop(p.photo); broadcast("people"); return {}; });
  on("GET", "/api/people/:id/photo", "staff", (c) => { const p = get(seen(c).id); if (!p.photo) throw nf(); const x = path.extname(p.photo).slice(1); return c.file({ path: p.photo, name: `photo.${x}`, mime: Object.keys(MIME).find((k) => MIME[k] === x) }); });
  on("UPLOAD", "/api/me/work", "staff", async (c) => {
    c.limit("work" + c.user.id, 20); const m = kind(c, WORK, "ارفع صورة أو فيديو أو PDF", "Upload an image, a video or a PDF"), full = () => { if (work(c.user.id).length >= 30) throw bad("30 عملاً كحد أقصى. احذف قديماً أولاً.", "30 pieces at most. Remove an old one first."); }; full(); small(c, 100);
    const rel = `${token(18)}.${MIME[m]}`, size = await c.save(rel);
    try { full(); const i = insert("files", { profile_id: c.user.id, name: fileName(c), mime: m, size, path: rel, user_id: c.user.id, at: iso() }); broadcast("people"); return { id: i }; } catch (e) { drop(rel); throw e; }
  });
  return { photo: (u) => { const p = get(u); return p.photo ? p.photo_v : 0; }, file: (u, f) => { if (!row("users", f.profile_id).active && !can(u, "team", "users")) throw nf(); } };
}
