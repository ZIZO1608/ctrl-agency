/* Notes: private, for chosen people, or for the whole team. People can write in the same note at the same time; the text saves itself. */
import { S, blank, $, L, esc, get, post, put, del, upload, shrink, tiles, picker, rest, icon, ib, btn, fld, check, dlg, shut, form, ask, toast, A, F, I, P, go, refresh, day, stamp, user, people, face, faces, tabs } from "/lib.js";
import { merge, caret } from "/merge.js";
export const PAPER = () => [L("أصفر", "Yellow"), L("زهري", "Pink"), L("أخضر", "Mint"), L("أزرق", "Sky"), L("بنفسجي", "Lilac")];
export const paper = (c) => (c === null || c === undefined ? "" : `n${c}`);
export const swatches = (a, cur, blank) => `<div class="sws" role="group" aria-label="${L("اللون", "Colour")}">${(blank ? [["", L("بدون لون", "No colour")]] : []).concat(PAPER().map((x, i) => [i, x])).map(([v, x]) => `<button type="button" class="sw ${v === "" ? "" : `n${v}`}" data-a="${a}" data-v="${v}" aria-label="${x}" title="${x}" aria-pressed="${String(v) === String(cur ?? "")}"></button>`).join("")}</div>`;
export const seenBy = (n) => (n.share === "me" ? `${icon("lock", "sm")}<span>${L("خاصة", "Private")}</span>` : n.share === "team" ? `${icon("users", "sm")}<span>${L("كل الفريق", "Whole team")}</span>` : n.owner_id === S.boot.user.id ? `${faces(n.people.slice(0, 4))}<span class="sr">${esc(n.people.map(user).join(L("، ", ", ")))}</span>` : `${icon("share-2", "sm")}<span>${L("مشتركة معك", "Shared with you")}</span>`);
const mineOnly = (d) => d.owner_id === S.boot.user.id;

/* ---- the list ---- */
const N = { tab: "all", q: "", tag: "", seq: 0 };
export const ncard = (n) => `<li><a class="nt ${paper(n.color)}" href="#/note/${n.id}">${n.pinned ? `<span class="npin">${icon("pin", "sm")}<span class="sr">${L("مثبتة", "Pinned")}</span></span>` : ""}${n.fresh ? `<span class="pill ok">${L("جديد", "New")}</span>` : ""}${n.title ? `<b>${esc(n.title)}</b>` : ""}${n.photo ? `<img src="/api/files/${n.photo}" alt="" loading="lazy">` : ""}${n.text ? `<p>${esc(n.text)}</p>` : ""}${n.items.length ? `<ul>${n.items.map((x) => `<li>${icon("circle", "sm")}<span dir="auto">${esc(x.text)}</span></li>`).join("")}</ul>` : ""}${n.total ? `<small>${L("تم", "Done")} <bdi dir="ltr">${n.done}/${n.total}</bdi></small>` : ""}<span class="nf">${mineOnly(n) ? "" : face(n.owner_id)}${seenBy(n)}${n.day ? `<span>${icon("calendar", "sm")} ${day(n.day)}</span>` : ""}${n.comments ? `<span>${icon("message-circle", "sm")} <bdi>${n.comments}</bdi></span>` : ""}${n.files ? `<span>${icon("paperclip", "sm")} <bdi>${n.files}</bdi></span>` : ""}<span class="end">${stamp(n.updated_at)}</span></span></a></li>`;
const inTab = (n) => (N.tab === "all" || (N.tab === "me" ? n.share === "me" : N.tab === "shared" ? n.share === "some" : n.share === "team")) && (!N.tag || n.tag === N.tag);
const EMPTY = () => ({ all: L("لا توجد ملاحظات بعد. اكتب أول واحدة.", "No notes yet. Write the first one."), me: L("لا توجد ملاحظات خاصة. ما تكتبه هنا تراه أنت فقط.", "No private notes. What you write here is only seen by you."), shared: L("لا توجد ملاحظات مشتركة مع أشخاص محددين.", "No notes shared with chosen people."), team: L("لا توجد ملاحظات للفريق.", "No team notes.") });
const grid = (d) => { const l = d.filter(inTab); return l.length ? `<ul class="ng">${l.map(ncard).join("")}</ul>` : N.q || N.tab !== "all" ? `<p class="mute">${N.q ? L("لا توجد نتيجة لهذا البحث.", "Nothing matches this search.") : EMPTY()[N.tab]}</p>` : blank("notebook-pen", L("اكتب أول ملاحظة", "Write your first note"), L("فكرة، قائمة مشتريات، أو ملاحظة لزميل. تبقى خاصة بك حتى تشاركها.", "An idea, a shopping list, or a note for a teammate. It stays private until you share it."), btn("note-new", "", `${icon("plus")} ${L("ملاحظة جديدة", "New note")}`, "p")); };
const groups = (d) => { const l = [...new Set(d.map((n) => n.tag).filter(Boolean))].sort(); if (!l.includes(N.tag)) N.tag = ""; return l.length ? `<div class="chips">${["", ...l].map((x) => `<button type="button" data-a="note-tag" data-v="${esc(x)}" aria-pressed="${x === N.tag}">${x ? esc(x) : L("كل المجموعات", "All groups")}</button>`).join("")}</div>` : ""; };
P.notes = {
  topics: ["notes", "people"], title: () => L("الملاحظات", "Notes"), load: (t) => { flush(); N.tab = ["me", "shared", "team"].includes(t) ? t : "all"; return get(`/notes${N.q ? `?q=${encodeURIComponent(N.q)}` : ""}`); },
  tools: () => btn("note-new", "", `${icon("plus")}<span>${L("ملاحظة جديدة", "New note")}</span>`, "p", `aria-label="${L("ملاحظة جديدة", "New note")}"`),
  view: (d) => { N.d = d; return `${tabs("notes", [["all", L("الكل", "All")], ["me", L("خاصة بي", "Private")], ["shared", L("مشتركة", "Shared")], ["team", L("للفريق", "Team")]], N.tab)}<div class="nq" data-tour="note-find">${icon("search")}<input type="search" data-i="note-q" value="${esc(N.q)}" placeholder="${L("ابحث في الملاحظات", "Search the notes")}" aria-label="${L("ابحث في الملاحظات", "Search the notes")}"></div><div id="ngs">${groups(d)}</div><div id="ng">${grid(d)}</div>`; },
  patch(d) { const g = $("ng"); if (!g) return false; N.d = d; $("ngs").innerHTML = groups(d); g.innerHTML = grid(d); return true; }, leave() { N.q = N.tag = ""; }
};
let qt; I["note-q"] = (el) => { N.q = el.value.trim(); clearTimeout(qt); qt = setTimeout(async () => { const n = ++N.seq, d = await get(`/notes${N.q ? `?q=${encodeURIComponent(N.q)}` : ""}`).catch(() => null); if (d && n === N.seq && $("ng")) P.notes.patch(d); }, 250); };
A["note-tag"] = (v) => { N.tag = v; P.notes.patch(N.d); };
A["note-new"] = async () => { const r = await post("/notes", { title: "", body: "" }); await go(`#/note/${r.id}`); const t = $("nti"); if (t) t.focus(); };

/* ---- one note. e.text is what is on the screen, e.base what the server had when it was last put together ---- */
let E = null;
const say = (t, late) => { const s = $("nst"); if (s) { s.textContent = t; s.className = late ? "late" : "mute"; } };
const grow = (t) => { if (t) { const v = $("view"), y = v.scrollTop; t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; v.scrollTop = y; } };
const put1 = (e, now) => { const t = $("nbo"), was = e.text; e.text = now; if (E !== e || !t || t.value === now) return; const on = document.activeElement === t, a = caret(was, now, t.selectionStart), b = caret(was, now, t.selectionEnd); t.value = now; if (on) t.setSelectionRange(a, b); grow(t); };
const dirty = (e) => e.text !== e.base || e.title !== e.titleBase;
// words the server has not confirmed yet wait on this device, so a closed page or a lost connection does not take them
const DK = (id) => `nd:${S.boot.user.id}:${id}`, read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const stash = (e) => { if (S.boot) try { localStorage.setItem(e.key, JSON.stringify({ base: e.base, text: e.text, ver: e.ver, title: e.title, titleBase: e.titleBase, tried: e.tried, at: Date.now() })); } catch {} };
const drop = (e) => { try { localStorage.removeItem(e.key); } catch {} };
const again5 = (x) => x.code === "offline" || x.status >= 500 || x.status === 429;
const packed = (e) => ({ ...(e.text !== e.base ? { base: e.base, version: e.ver, body: e.text, tried: e.tried } : {}), ...(e.title !== e.titleBase ? { title: e.title } : {}), ...(e.keep ? { keep: 1 } : {}) });
// what the server has now, put together with what is being written here
const join = (e, body) => merge(e.tried.includes(body) ? body : e.base, e.text, body);
async function save(e) {
  clearTimeout(e.t); if (!e.edit || e.busy || !dirty(e)) return; e.busy = true; const text = e.text, title = e.title; if (E === e) say(L("يُحفظ...", "Saving..."));
  try {
    const b = packed(e); if (b.body !== undefined && !e.tried.includes(text)) e.tried = [text, ...e.tried].slice(0, 3); const r = await put(`/notes/${e.id}`, b);
    if (r.version) { if (r.body !== text && e.comp) await new Promise((ok) => { e.free = ok; }); const now = merge(text, e.text, r.body); e.base = r.body; e.ver = r.version; e.tried = []; put1(e, now); } e.titleBase = title; e.keep = 0;
    e.bad = false; if (dirty(e)) stash(e); else drop(e); if (E === e) { S.vd = false; if (!dirty(e)) say(L("محفوظة", "Saved")); }
  } catch (x) {
    e.bad = true; stash(e); if (E === e && x.code !== "login") { S.vd = true; say(again5(x) ? L("لا يوجد اتصال. سنحفظها عندما يعود.", "No connection. It will be saved when it's back.") : x.message, true); }
    if (!again5(x)) { if (E !== e && x.code !== "login") { drop(e); toast(`${L("لم تُحفظ آخر كلماتك في الملاحظة.", "Your last words in the note were not saved.")} ${x.message}`); } return; }
  } finally { e.busy = false; }
  if (E !== e) { if (dirty(e)) wait(); return; }
  if (dirty(e)) e.t = setTimeout(() => save(e), e.bad ? 5000 : 500);
}
/* notes that were left before their last words arrived */
let ft, flushing = false; const wait = () => { clearTimeout(ft); ft = setTimeout(flush, 8000); };
async function flush() {
  if (flushing || !S.boot) return; flushing = true; const me = `nd:${S.boot.user.id}:`;
  try {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith(me))) {
      const d = read(k), id = Number(k.slice(me.length)); if (E && E.id === id) continue; if (!d || Date.now() - d.at > 7 * 864e5) { localStorage.removeItem(k); continue; }
      try { await put(`/notes/${id}`, packed(d)); if ((read(k) || {}).at === d.at) localStorage.removeItem(k); }
      catch (x) { if (x.code === "login") return; if (again5(x)) return wait(); localStorage.removeItem(k); toast(`${L("لم تُحفظ آخر كلماتك في الملاحظة.", "Your last words in the note were not saved.")} ${x.message}`); }
    }
  } finally { flushing = false; }
}
const later = () => { const e = E; clearTimeout(e.t); e.t = setTimeout(() => save(e), 700); };
I.nb = (el) => { E.text = el.value; grow(el); later(); }; I.nt = (el) => { E.title = el.value.trim(); later(); };
// a phone keyboard is in the middle of a word: nothing may touch the text until it is done
document.addEventListener("compositionstart", (x) => { if (E && x.target.id === "nbo") E.comp = true; });
document.addEventListener("compositionend", (x) => { if (!E || x.target.id !== "nbo") return; const e = E; e.comp = false; e.text = x.target.value; setTimeout(() => { if (e.free) { e.free(); e.free = null; } if (e.held) { e.held = false; refresh.page(); } }); });
document.addEventListener("focusout", (x) => { if (E && (x.target.id === "nbo" || x.target.id === "nti")) save(E); if (x.target.dataset && x.target.dataset.i === "nitx") line1(x.target.dataset.id); });
document.addEventListener("visibilitychange", () => { if (document.hidden && E) save(E); }); addEventListener("online", () => { if (E) save(E); flush(); for (const i of edits.keys()) line1(i); });
// the page is closing: the last words go out on their own, and stay here in case they don't arrive
const last1 = (u, b) => { try { fetch(`/api${u}`, { method: "PUT", keepalive: true, headers: { "x-ctrl": "1", "Content-Type": "application/json" }, body: JSON.stringify(b) }).catch(() => {}); } catch {} };
addEventListener("pagehide", () => { if (E && E.edit && dirty(E)) { const b = packed(E); if (b.body !== undefined) E.tried = [E.text, ...E.tried.filter((x) => x !== E.text)].slice(0, 3); stash(E); last1(`/notes/${E.id}`, b); } for (const [i, t] of edits) if (t.trim()) last1(`/note-items/${i}`, { text: t }); });
/* the text of a list line, sent when you pause or leave it */
const edits = new Map(), its = new Map();
async function line1(i) { clearTimeout(its.get(i)); const t = edits.get(i); if (t === undefined || !t.trim()) return; try { await put(`/note-items/${i}`, { text: t }); } catch (x) { if (again5(x)) { its.set(i, setTimeout(() => line1(i), 5000)); return; } if (x.code !== "login") toast(x.message, 1); } if (edits.get(i) === t) edits.delete(i); }
const says = new Map();   // replies written and not sent yet, by note

const row = (x, edit) => { const text = edit ? edits.get(String(x.id)) ?? x.text : x.text; return `<li data-id="${x.id}"><input type="checkbox" data-i="nitem" value="${x.id}" ${x.done ? "checked" : ""} ${edit ? "" : "disabled"} aria-label="${esc(x.text)}">${edit ? `<input class="itx" dir="auto" data-i="nitx" data-id="${x.id}" maxlength="300" value="${esc(text)}" aria-label="${L("نص السطر", "Line text")}">` : `<span class="itx" dir="auto">${esc(x.text)}</span>`}${x.done && x.done_by ? `<span class="by1">${face(x.done_by)}<span class="sr">${esc(user(x.done_by))}</span></span>` : ""}${edit ? ib("nitem-del", x.id, "x", L("حذف السطر", "Remove the line")) : ""}</li>`; };
const ticks = new Set();   // ticks on their way to the server
/* lines change one by one, so the one being typed in is never replaced */
function lines(d) {
  const l = $("nil"); if (!l) return; const at = document.activeElement, keep = new Set(d.items.map((x) => String(x.id)));
  for (const e of [...l.children]) if (!keep.has(e.dataset.id) && !e.contains(at)) e.remove();
  for (const x of d.items) { const e = l.querySelector(`li[data-id="${x.id}"]`), t = document.createElement("template"); t.innerHTML = row(x, d.edit); if (!e) l.append(t.content); else if (!e.contains(at)) { if (e.outerHTML !== t.innerHTML) e.replaceWith(t.content); } if (e && !ticks.has(String(x.id))) { const c = l.querySelector(`li[data-id="${x.id}"] [type=checkbox]`); if (c) c.checked = !!x.done; } }
  $("nip").innerHTML = d.items.length ? `<bdi dir="ltr">${d.items.filter((x) => x.done).length}/${d.items.length}</bdi>` : "";
}
const replies = (d) => d.comments.map((m) => `<div class="cm"><b>${face(m.user_id)}${esc(user(m.user_id))}</b> <small>${stamp(m.at)}</small>${m.user_id === S.boot.user.id || mineOnly(d) ? `<button type="button" class="ic cmx" data-a="nsay-del" data-v="${m.id}" aria-label="${L("حذف الرد", "Remove the reply")}">${icon("x", "sm")}</button>` : ""}<p dir="auto">${esc(m.body)}</p></div>`).join("") || `<p class="mute">${d.share === "me" ? L("شارك الملاحظة ليكتب لك الفريق هنا.", "Share the note and your team can reply here.") : L("لا توجد ردود بعد.", "No replies yet.")}</p>`;
const about = (d) => `<button type="button" class="nwho" ${mineOnly(d) ? 'data-a="note-share"' : "disabled"} data-tour="note-share">${seenBy(d)}${d.share === "some" ? `<span>${esc([d.owner_id, ...d.people].filter((x) => x !== S.boot.user.id).map(user).join(L("، ", ", ")))}</span>` : ""}${mineOnly(d) ? `<u>${d.share === "me" ? L("مشاركة", "Share") : L("تغيير", "Change")}</u>` : ""}</button>${mineOnly(d) ? "" : `<span class="mute">${L("كتبها", "By")} <a class="lk2" href="#/person/${d.owner_id}">${esc(user(d.owner_id))}</a>${d.edit ? "" : L("، للقراءة فقط", ", read only")}</span>`}`;
const bits = (d) => `${d.day ? `<a class="pill" href="#/calendar/${d.day}">${icon("calendar", "sm")} ${day(d.day)}</a>` : ""}${d.tag ? `<span class="pill">${esc(d.tag)}</span>` : ""}`;
const last = (d) => (d.updated_by && d.updated_by !== S.boot.user.id ? `${L("آخر تعديل:", "Last change:")} ${esc(user(d.updated_by))}${L("، ", ", ")}${stamp(d.updated_at)}` : `${L("آخر تعديل", "Last change")} ${stamp(d.updated_at)}`);
const tools = (d) => `${d.edit ? swatches("note-color", d.color, 1) + ib("note-day", "", "calendar", L("وضعها على التقويم", "Put it on the calendar")) + picker("note-up", L("ملف", "File"), "paperclip", "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,application/pdf") : ""}${mineOnly(d) ? ib("note-group", "", "folder", L("المجموعة", "Group")) : ""}${ib("note-task", "", "square-check-big", L("تحويلها إلى مهمة", "Make a task from it"))}${d.old ? ib("note-old", "", "history", L("النسخ السابقة", "Earlier versions")) : ""}${mineOnly(d) || (S.boot.user.level !== "employee" && !(S.boot.users.find((u) => u.id === d.owner_id) || {}).active) ? ib("note-del", "", "trash-2", L("حذف الملاحظة", "Delete the note")) : ""}`;
const mayDrop = (d) => (f) => mineOnly(d) || (d.edit && f.user_id === S.boot.user.id);
P.note = {
  up: "#/notes", topics: ["notes", "people"], title: () => L("ملاحظة", "Note"), load: (i) => get(`/notes/${Number(i) || 0}`),
  tools: (d) => `<button type="button" class="ic" data-a="note-pin" aria-pressed="${!!d.pinned}" aria-label="${L("تثبيت في الأعلى", "Keep at the top")}" title="${L("تثبيت في الأعلى", "Keep at the top")}">${icon("pin")}</button>`,
  view(d) {
    P.note.leave(); E = { id: d.id, key: DK(d.id), d, edit: d.edit, base: d.body, text: d.body, ver: d.version, title: d.title, titleBase: d.title, tried: [] };
    const w = read(E.key); if (w && d.edit) { E.text = join(w, d.body); if (w.title !== w.titleBase && d.title === w.titleBase) E.title = w.title; if (dirty(E)) later(); else drop(E); } const ro = d.edit ? "" : "readonly";
    return `<div class="cols note1"><div><div class="nwr" id="nab">${about(d)}</div><article class="sheet ${paper(d.color)}" id="nsh"><input id="nti" data-i="nt" maxlength="160" dir="auto" ${ro} value="${esc(E.title)}" placeholder="${L("العنوان", "Title")}" aria-label="${L("العنوان", "Title")}"><textarea id="nbo" data-i="nb" rows="5" maxlength="20000" dir="auto" ${ro} placeholder="${d.edit ? L("اكتب هنا...", "Write here...") : ""}" aria-label="${L("نص الملاحظة", "The note")}">${"\n" + esc(E.text)}</textarea>
    <ul class="nil" id="nil">${d.items.map((x) => row(x, d.edit)).join("")}</ul>${d.edit ? `<form data-f="nitem" data-keep class="nadd"><button class="ic p" aria-label="${L("إضافة السطر", "Add the line")}">${icon("plus")}</button><input name="text" maxlength="300" autocomplete="off" placeholder="${L("سطر للقائمة: شيء يجب عمله", "Add to the list: something to do")}" aria-label="${L("سطر جديد للقائمة", "New line for the list")}"><span class="mute" id="nip"></span></form>` : '<span id="nip" hidden></span>'}<div id="nfi">${d.files.length ? tiles(d.files, mayDrop(d)) : ""}</div></article>
    <div class="nbar" id="nto">${tools(d)}</div><p class="nft"><span id="nst" class="mute" role="status"></span><span class="mute" id="nla">${last(d)}</span></p></div>
    <section style="margin-top:0"><div class="h2r"><h2>${L("الردود", "Replies")}</h2><span class="tls" id="nbi">${bits(d)}</span></div><div id="nco">${replies(d)}</div><form data-f="nsay" data-keep class="nsay"><textarea name="body" rows="1" maxlength="2000" required data-enter="1" data-i="nsy" dir="auto" placeholder="${L("اكتب رداً", "Write a reply")}" aria-label="${L("اكتب رداً", "Write a reply")}">${esc(says.get(d.id) || "")}</textarea><button class="btn p" aria-label="${L("إرسال", "Send")}">${icon("send", "flip")}</button></form></section></div>`;
  },
  after(d) { grow($("nbo")); lines(d); if (d.fresh) post(`/notes/${d.id}/seen`).catch(() => {}); },
  patch(d) {
    if (!E || E.id !== d.id || !$("nbo")) return false;
    if (E.edit !== d.edit) {
      if (!dirty(E)) return false; const ro = !d.edit; clearTimeout(E.t); E.edit = d.edit; $("nbo").readOnly = $("nti").readOnly = ro;
      if (ro) { S.vd = true; say(L("لم تعد تستطيع الكتابة هنا. انسخ آخر كلماتك من النص.", "You can no longer write here. Copy your last words from the text."), true); } else { S.vd = false; later(); }
    }
    E.d = d;
    if (E.comp && d.version > E.ver) E.held = true; else if (!E.busy && d.version > E.ver) { const now = join(E, d.body); E.base = d.body; E.ver = d.version; E.tried = []; put1(E, now); }
    if (E.title === E.titleBase && !E.busy) { const t = $("nti"); E.title = E.titleBase = d.title; if (t.value.trim() !== d.title) { const on = document.activeElement === t, a = caret(t.value, d.title, t.selectionStart); t.value = d.title; if (on) t.setSelectionRange(a, a); } }
    $("nsh").className = `sheet ${paper(d.color)}`; lines(d);
    for (const [k, h] of [["nab", about(d)], ["nfi", d.files.length ? tiles(d.files, mayDrop(d)) : ""], ["nco", replies(d)], ["nbi", bits(d)], ["nla", last(d)], ["nto", tools(d)]]) { const e = $(k), f = document.activeElement, a = e.contains(f) && f.dataset.a; if (e.dataset.h !== h) { e.dataset.h = h; const p = e.querySelector("[type=file]"); e.innerHTML = h; const q = e.querySelector("[type=file]"); if (p && q) q.replaceWith(p);   /* a file window may be open on it */ if (a) { const n = e.querySelector(`[data-a="${a}"][data-v="${CSS.escape(f.dataset.v || "")}"]`); if (n) n.focus({ preventScroll: true }); } } }
    if (d.fresh) post(`/notes/${d.id}/seen`).catch(() => {}); return true;
  },
  leave() { const e = E; E = null; if (!e) return null; if (e.free) { e.free(); e.free = null; } e.comp = false; if (e.edit && dirty(e)) { stash(e); return save(e); } return null; },
  out() { says.clear(); edits.clear(); for (const t of its.values()) clearTimeout(t); }
};
const again = () => refresh.page();
F.nitem = async (b, f) => { if (!b.text.trim()) return; const i = f.elements.text, sent = b.text; await post(`/notes/${E.id}/items`, { text: sent, _req: b._req }); i.value = rest(i.value, sent); i.focus(); await again(); };
I.nitem = async (el) => { const on = el.checked, i = el.value; ticks.add(i); try { await put(`/note-items/${i}`, { done: on }); } catch (e) { el.checked = !on; toast(e.message, 1); } finally { ticks.delete(i); } again(); };
I.nitx = (el) => { const i = el.dataset.id; edits.set(i, el.value); clearTimeout(its.get(i)); its.set(i, setTimeout(() => line1(i), 600)); };
A["nitem-del"] = async (v) => { edits.delete(v); await del(`/note-items/${v}`); again(); };
F.nsay = async (b, f) => { const t = f.elements.body, sent = b.body; const i = E.id; await post(`/notes/${i}/comments`, b); t.value = rest(t.value, sent); if (t.value) says.set(i, t.value); else says.delete(i); await again(); }; A["nsay-del"] = async (v) => { await del(`/note-comments/${v}`); again(); };
I.nsy = (el) => { if (el.value) says.set(E.id, el.value); else says.delete(E.id); };
A["note-pin"] = async () => { await post(`/notes/${E.id}/pin`, { on: E.d.pinned ? 0 : 1 }); toast(E.d.pinned ? L("أُزيل التثبيت", "No longer at the top") : L("ستبقى في أعلى ملاحظاتك", "It stays at the top of your notes")); again(); };
A["note-color"] = async (v) => { await put(`/notes/${E.id}`, { color: v }); again(); };
A["note-day"] = () => dlg(L("على التقويم", "On the calendar"), form("note-day", `${fld("day", L("اليوم", "Day"), { type: "date", v: E.d.day || "", hint: L("تظهر على هذا اليوم لكل من يرى الملاحظة.", "It shows on that day for everyone who can see the note.") })}`, L("حفظ", "Save"), E.d.day ? btn("note-noday", "", L("إزالتها من التقويم", "Take it off the calendar")) : ""));
F["note-day"] = async (b) => { await put(`/notes/${E.id}`, { day: b.day }); shut(); again(); }; A["note-noday"] = async () => { await put(`/notes/${E.id}`, { day: "" }); shut(); again(); };
A["note-group"] = () => dlg(L("المجموعة", "Group"), form("note-group", `${fld("tag", L("اسم المجموعة", "Group name"), { v: E.d.tag, hint: L("لترتيب ملاحظاتك أنت، مثل: أفكار، زبائن. لا يراها غيرك.", "Sorts your own notes, for example Ideas or Clients. Only you see it."), ex: 'data-sug="ntags" autocomplete="off" maxlength="40"' })}<datalist id="ntags">${E.d.tags.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`, L("حفظ", "Save")));
F["note-group"] = async (b) => { await put(`/notes/${E.id}`, { tag: b.tag }); shut(); again(); };
I["note-up"] = async (el) => { const id = E.id, l = [...el.files]; el.value = ""; for (const f of l) { say(L("يُرفع...", "Uploading...")); try { const x = await shrink(f, 1800); await upload(`/notes/${id}/files`, x, (p) => say(`${L("يُرفع", "Uploading")} ${Math.round(p * 100)}%`), f.name, x.type); } catch (e) { toast(e.message, 1); } } say(""); again(); };
A["tile-del"] = async (v) => { if (await ask(L("حذف هذا الملف؟", "Remove this file?"), L("حذف", "Remove"), { danger: true })) { await del(`/files/${v}`); again(); } };
A["note-task"] = () => A["task-new"]("", null, null, { title: (E.title || E.text.trim().split("\n")[0]).slice(0, 160), notes: [E.text.trim(), ...E.d.items.map((x) => `- ${x.text}`)].filter(Boolean).join("\n").slice(0, 4000), kind: "other" });
A["note-del"] = async () => { const e = E; if (!(await ask(e.d.share === "me" ? L("حذف هذه الملاحظة نهائياً؟", "Delete this note for good?") : L("حذف هذه الملاحظة نهائياً عند كل من يراها؟", "Delete this note for good, for everyone who sees it?"), L("حذف", "Delete"), { danger: true }))) return; clearTimeout(e.t); e.edit = false; try { await del(`/notes/${e.id}`); } catch (x) { e.edit = true; if (dirty(e)) save(e); throw x; } drop(e); E = null; S.vd = false; await go("#/notes"); };
A["note-old"] = async () => { const l = await get(`/notes/${E.id}/old`); E.olds = l; dlg(L("النسخ السابقة", "Earlier versions"), `<p class="mute" style="margin-bottom:12px">${L("نص الملاحظة كما كان من قبل. عند الاستعادة يبقى النص الحالي محفوظاً هنا أيضاً.", "The text as it was before. When you bring one back, today's text is kept here too.")}</p>${l.map((x) => `<details class="old"><summary>${esc(user(x.by_id))}${L("، ", ", ")}${stamp(x.at)}</summary><p class="txt" dir="auto">${esc(x.body)}</p>${btn("note-back", x.id, L("استعادة هذا النص", "Bring this text back"))}</details>`).join("")}`); };
A["note-back"] = async (v) => { const x = E.olds.find((o) => o.id === Number(v)); E.keep = 1; put1(E, x.body); shut(); await save(E); toast(L("عاد النص السابق", "The earlier text is back")); again(); };

/* ---- who sees it ---- */
export const shareForm = (n, name = "note-share") => form(name, `<input type="hidden" name="id" value="${n.id}"><fieldset class="roles"><legend>${L("من يرى الملاحظة؟", "Who sees this note?")}</legend>${[["me", L("أنا فقط", "Only me"), L("لا تظهر لأحد غيرك في النظام، ولا للإدارة. النسخ الاحتياطية تشمل كل الملاحظات.", "It isn't shown to anyone else in the system, including management. Backups include all notes.")], ["some", L("أشخاص أختارهم", "People I choose"), ""], ["team", L("كل الفريق", "The whole team"), ""]].map(([k, x, s]) => `<label><input type="radio" name="share" value="${k}" ${k === n.share ? "checked" : ""}><span><b>${x}</b>${s ? `<small>${s}</small>` : ""}</span></label>`).join("")}</fieldset>
  <fieldset class="who1"><legend>${L("مع من؟", "With whom?")}</legend>${people().filter((u) => u.id !== S.boot.user.id).map((u) => check("people[]", `<span class="pn">${face(u.id)}${esc(u.name[S.lang])}</span>`, n.people.includes(u.id), u.id)).join("")}</fieldset><div class="who2">${check("can_edit", L("يمكنهم الكتابة فيها معي", "They can write in it with me"), n.can_edit)}</div>`, L("حفظ", "Save"));
A["note-share"] = () => dlg(L("المشاركة", "Sharing"), shareForm(E.d));
F["note-share"] = async (b) => { await put(`/notes/${b.id}/share`, { share: b.share, people: b.people || [], can_edit: b.can_edit }); shut(); toast(b.share === "me" ? L("أصبحت خاصة بك", "Only you see it now") : L("تمت المشاركة", "Shared")); again(); };

/* private notes stay out of a file unless you are on the private tab */
P.notes.out = (d) => { const l = d.filter(inTab).filter((n) => n.share !== "me" || N.tab === "me"); return { filters: [N.tag, N.q], parts: [["", [[L("العنوان", "Title")], [L("النص", "Text")], [L("اليوم", "Day"), "date"], [L("كتبها", "By")]], l.map((n) => [n.title, [n.text, ...n.items.map((x) => `${x.done ? "✓" : "-"} ${x.text}`)].filter(Boolean).join("\n"), n.day, user(n.owner_id)])]] }; };
