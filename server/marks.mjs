/* Notes on a video at an exact second: the client or the team writes what to change, the editor jumps to that moment and ticks it off. */
import { V, bad, iso } from "./util.mjs";
export const clock = (s) => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return `${h ? `${h}:` : ""}${h ? String(m % 60).padStart(2, "0") : m}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };

export function marksRoutes({ on, db, broadcast, h }){
  const { all, one, run, insert, update, tx } = db, { row, id, task, can, no } = h;
  const list = (t, client) => all(`SELECT k.id,k.file_id,k.at,k.note,k.user_id,k.done,k.created_at,f.ver FROM marks k LEFT JOIN files f ON f.id=k.file_id WHERE k.task_id=? ${client ? "AND k.user_id IS NULL" : ""} ORDER BY COALESCE(k.file_id,0) DESC, k.at, k.id`, t);
  const one1 = (t, b) => {
    const f = b.file ? one("SELECT id FROM files WHERE id=? AND task_id=? AND mime LIKE 'video/%'", V.int(b.file, "file", { min: 1 }), t.id) : null; if (b.file && !f) throw bad("تغيّر الفيديو، افتح الصفحة من جديد", "The video changed, please open the page again");
    return { task_id: t.id, file_id: f ? f.id : null, at: V.int(b.at, "الثانية / Second", { max: 6 * 3600 }), note: V.str(b.note, "الملاحظة / Note", { max: 500, req: true }) };
  };
  const room = (t, n) => { if (one("SELECT COUNT(*) n FROM marks WHERE task_id=?", t.id).n + n > 200) throw bad("ملاحظات كثيرة على هذا العمل", "Too many notes on this work"); };
  /* the client sends all their notes together, as one request for changes. Returns the text that goes into the task's conversation */
  function fromClient(t, b){
    const l = Array.isArray(b.marks) ? b.marks : []; if (l.length > 40) throw bad("حتى 40 ملاحظة بالمرة", "Up to 40 notes at a time"); room(t, l.length);
    const note = V.str(b.note, "ما المطلوب تعديله / What to change", { max: 2000, req: !l.length }), rows = l.map((x) => one1(t, x || {})).sort((x, y) => x.at - y.at);
    for (const r of rows) insert("marks", { ...r, user_id: null, created_at: iso() });
    return [note, ...rows.map((r) => `${clock(r.at)} ${r.note}`)].filter(Boolean).join("\n");
  }
  on("POST", "/api/tasks/:id/marks", "staff", (c) => tx(() => { const t = task(c); room(t, 1); const i = insert("marks", { ...one1(t, c.b), user_id: c.user.id, created_at: iso() }); broadcast("tasks"); return { id: i }; }));
  const mark = (c) => { const k = row("marks", id(c)); return { k, t: task(c, k.task_id) }; };
  on("PUT", "/api/marks/:id", "staff", (c) => { const { k } = mark(c); update("marks", k.id, { done: c.b.done ? 1 : 0 }); broadcast("tasks"); return {}; });
  on("DELETE", "/api/marks/:id", "staff", (c) => { const { k } = mark(c); if (k.user_id !== c.user.id && !can(c.user, "tasks")) throw no(); run("DELETE FROM marks WHERE id=?", k.id); broadcast("tasks"); return {}; });
  return { list, fromClient };
}
