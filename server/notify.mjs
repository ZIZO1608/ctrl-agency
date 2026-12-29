/* Notifications: a list inside the system, plus phone/computer push. Keys are made once and kept in the database. */
import * as webpush from "web-push";
import { iso, bad } from "./util.mjs";
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];

export function makeNotify(db, broadcast, { send } = {}){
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
  function toDevices(id, title, body, url, tag){
    for (const s of db.all("SELECT * FROM push_subs WHERE user_id=?", id))
        Promise.resolve().then(() => post({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url, tag }), { TTL: 6 * 3600, urgency: "high", timeout: 15000 }))
          .catch((e) => { if (e.statusCode === 404 || e.statusCode === 410) db.run("DELETE FROM push_subs WHERE endpoint=?", s.endpoint); else db.error("push", e); });
  }
  // chat messages only ring the phone, they don't fill the notifications list
  function push(ids, text, url, tag){ for (const id of ids) { const u = db.one("SELECT lang FROM users WHERE id=? AND active=1", id); if (u) toDevices(id, ...text[u.lang], url, tag); } }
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
  const mgmt = () => db.all("SELECT id FROM users WHERE active=1 AND level IN ('admin','manager')").map((x) => x.id);
  return { publicKey: keys.publicKey, subscribe, notify, push, mgmt };
}
