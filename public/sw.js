/* Opens the system on weak internet: the app itself, plus the last seen copy of today, tasks, calendar and shoots. Also shows notifications. */
// the server replaces app-dev with a name made from the files, so an update swaps all of them together
const APP = "app-dev", DATA = "data";
const SHELL = ["/", "/app.css", "/fonts.css", "/app.js", "/boot.js", "/soft.js", "/loader.svg", "/lib.js", "/icons.js", "/cmd.js", "/keys.js", "/out.js", "/pick.js", "/when.js", "/door.js", "/easy.js", "/ping.js", "/fit.js", "/marks.js", "/pages/work.js", "/pages/late.js", "/pages/time.js", "/pages/deals.js", "/ink.js", "/pages/sheet.js", "/sign.js", "/pages/round.js", "/say.js", "/pages/sessions.js", "/pages/clients.js", "/pages/cal.js", "/pages/money.js", "/pages/reports.js", "/pages/chat.js", "/pages/leads.js", "/pages/settings.js", "/pages/team.js", "/pages/account.js", "/pages/install.js", "/pages/notes.js", "/pages/person.js", "/pages/helper.js", "/pages/pad.js", "/merge.js", "/client.js", "/client.css", "/accept.js", "/icon-192.png", "/manifest.webmanifest", ...["arabic", "latin"].flatMap((s) => [400, 500, 600, 700].map((w) => `/fonts/text-${s}-${w}.woff2`)), "/logo.webp", "/cursor.png", "/cursor-2x.png", "/hand.png", "/hand-2x.png", "/tour/site-tour.js", "/tour/tours.js"];
const KEEP = /^\/api\/(state|boot|today|tasks|tasks\/\d+|calendar|shoots\/\d+|sheet\/[\d-]+|refs|notes|notes\/\d+)$/;
self.addEventListener("install", (e) => { e.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil((async () => {
  const old = (await caches.keys()).filter((x) => x !== APP && x !== DATA); let early = false;
  // a version from before invitations (it has no door.js) shows a link as the plain sign-in page: open the link again with this one
  for (const x of old) { if (!(await caches.match("/door.js", { cacheName: x }))) early = true; await caches.delete(x); }
  await self.clients.claim(); if (!early) return;
  for (const w of await self.clients.matchAll({ type: "window" })) if (/\/#\/(join|reset)\//.test(w.url)) w.navigate(w.url.replace("/#", "/?v=2#")).catch(() => {});   // not awaited: the page waits for this step to end
})()); });
const slow = (ms) => new Promise((_, no) => setTimeout(() => no(new Error("slow")), ms));
async function net(req, key, ms){
  const c = await caches.open(DATA), old = await c.match(key);
  const go = fetch(req).then(async (r) => {
    if (r.status === 403 || r.status === 404 || r.headers.get("x-keep") === "0") await c.delete(key);   // no longer yours to see, or this device should not remember
    else if (r.ok) { const h = new Headers(r.headers); h.set("x-saved", new Date().toISOString()); await c.put(key, new Response(await r.clone().blob(), { headers: h })); }
    if (r.status === 401) await caches.delete(DATA);
    if (old && r.status >= 500) throw new Error("server down");   // while the server restarts, the last copy is better than an error
    return r;
  });
  if (!old) return go;
  try { return await Promise.race([go, slow(ms)]); }
  catch { go.catch(() => {}); const h = new Headers(old.headers); h.set("x-old", "1"); return new Response(await old.blob(), { headers: h }); }
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (KEEP.test(u.pathname)) return e.respondWith(net(e.request, u.pathname + u.search, 7000));
  if (u.pathname.startsWith("/fonts/")) return e.respondWith(caches.match(u.pathname, { cacheName: APP }).then((r) => r || fetch(e.request)));
  if (SHELL.includes(u.pathname)) e.respondWith(caches.match(u.pathname, { cacheName: APP }).then((r) => r || fetch(e.request)));
});
const close = async (url) => { for (const n of await self.registration.getNotifications()) if (n.data && n.data.url === url) n.close(); };
self.addEventListener("message", (e) => { if (e.data === "forget") e.waitUntil(caches.delete(DATA)); else if (e.data && e.data.read) e.waitUntil(close(String(e.data.read))); });
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil((async () => {
    const url = d.url || "#/today", l = await self.clients.matchAll({ type: "window" }), here = l.find((w) => w.focused && new URL(w.url).pathname === "/");   // a client's page on the screen is not the system
    if (!here) try { if (self.navigator.setAppBadge && d.n) await self.navigator.setAppBadge(d.n); } catch {}
    // the system is on the screen: it shows the news itself. iPhones and Safari still want a notification for every message, so there it comes without sound
    if (here) { here.postMessage({ ping: d }); if (!/^(?!.*(Chrome|Chromium|Firefox|Edg)).*AppleWebKit/.test(self.navigator.userAgent)) return; }
    // several messages in one chat stay together in one notification, the newest last
    const old = d.tag ? (await self.registration.getNotifications({ tag: d.tag }))[0] : null, chat = url.startsWith("#/chat/"), lines = chat ? [...((old && old.data && old.data.lines) || []), d.body || ""].slice(-5) : [d.body || ""];
    await self.registration.showNotification(d.title || "CTRL", { body: lines.join("\n"), tag: d.tag || undefined, renotify: !!d.tag && !here, silent: !!here, icon: "/icon-192.png", badge: "/icon-192.png", data: { url, lines } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  const u = (e.notification.data && e.notification.data.url) || e.notification.data; e.notification.close(); const to = "/" + (String(u || "").startsWith("#/") ? u : "#/today");
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => { const w = l.find((x) => new URL(x.url).pathname === "/"); if (w) { w.postMessage({ go: to.slice(1) }); return w.focus(); } return self.clients.openWindow(to); }));
});
