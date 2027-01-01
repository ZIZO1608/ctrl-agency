/* Notifications: a list inside the system, plus phone/computer push. Keys are made once and kept in the database. */
import * as webpush from "web-push";
import { iso, bad, token } from "./util.mjs";
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function makeNotify(db, broadcast, { send, access, toLive } = {}){
  let keys = db.getKv("vapid"); if (!keys) { keys = webpush.generateVAPIDKeys(); db.setKv("vapid", keys); }
  const site = String(process.env.PUBLIC_URL || "");
  webpush.setVapidDetails(site.startsWith("https://") ? site : "https://example.com", keys.publicKey, keys.privateKey);
  const post = send || webpush.sendNotification;
  function subscribe(user, s, session = null){
    let u; try { u = new URL(String(s && s.endpoint)); } catch { throw bad("اشتراك غير صالح", "Not a valid subscription"); }
    const k = (s && s.keys) || {};
    if (u.protocol !== "https:" || u.href.length > 1000 || !HOSTS.some((r) => r.test(u.hostname)) || !/^[\w-]{20,200}=*$/.test(k.p256dh || "") || !/^[\w-]{10,100}=*$/.test(k.auth || "")) throw bad("اشتراك غير صالح", "Not a valid subscription");
    db.run("INSERT INTO push_subs(endpoint,user_id,p256dh,auth,created_at,session) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,session=excluded.session", u.href, user.id, k.p256dh, k.auth, iso(), session);
  }
  function toDevices(id, title, body, url, tag, { from, ttl = 6 } = {}){
    const d = { id: token(9), to: id, title: title.slice(0, 120), body: body.slice(0, 300), url, tag, from, n: waiting(id) };
    if (toLive) toLive(id, d);   // the screens that are open now
    for (const s of db.all("SELECT * FROM push_subs WHERE user_id=?", id))
        Promise.resolve().then(() => post({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(d), { TTL: ttl * 3600, urgency: "high", timeout: 15000 }))
          .catch((e) => { if (e.statusCode === 404 || e.statusCode === 410) db.run("DELETE FROM push_subs WHERE endpoint=?", s.endpoint); else db.error("push", e); });
  }
  // the number on the app's icon: notifications and chat messages not read yet. The chat part adds its own count
  const count = { chat: () => 0 }, waiting = (id) => db.one("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0", id).n + count.chat(id);
  // chat messages only ring the phone, they don't fill the notifications list
  function push(ids, text, url, tag, more){ for (const id of ids) { const u = db.one("SELECT lang FROM users WHERE id=? AND active=1", id); if (u) toDevices(id, ...text[u.lang], url, tag, more); } }
  /* text: { ar:[title, body], en:[title, body] } */
  function notify(ids, text, url = "#/today", tag = ""){
    for (const id of new Set(ids)) {
      const u = db.one("SELECT id,lang FROM users WHERE id=? AND active=1", id); if (!u) continue;
      const [title, body = ""] = text[u.lang];
      db.insert("notifications", { user_id: id, title, body, url, created_at: iso() });
      db.run("DELETE FROM notifications WHERE user_id=? AND id < (SELECT MIN(id) FROM (SELECT id FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 200))", id, id);
      toDevices(id, title, body, url, tag);
    }
    broadcast("notifications");
  }
  // who("money"): everyone who may open that part. A notification about it goes to nobody else
  return { publicKey: keys.publicKey, subscribe, notify, push, count, who: access.who };
}
