/* Opens the system on weak internet: the app itself, plus the last seen copy of today, tasks, calendar and shoots. Also shows notifications. */
// the server replaces app-dev with a name made from the files, so an update swaps all of them together
const APP = "app-dev", DATA = "data";
const SHELL = ["/", "/app.css", "/fonts.css", "/app.js", "/lib.js", "/icons.js", "/cmd.js", "/pick.js", "/when.js", "/door.js", "/easy.js", "/pages/work.js", "/pages/late.js", "/pages/time.js", "/pages/deals.js", "/ink.js", "/pages/sheet.js", "/sign.js", "/pages/round.js", "/say.js", "/pages/sessions.js", "/pages/clients.js", "/pages/cal.js", "/pages/money.js", "/pages/reports.js", "/pages/chat.js", "/pages/leads.js", "/pages/settings.js", "/pages/team.js", "/pages/account.js", "/pages/notes.js", "/pages/person.js", "/pages/helper.js", "/pages/pad.js", "/merge.js", "/client.js", "/client.css", "/accept.js", "/icon-192.png", "/manifest.webmanifest", ...["arabic", "latin"].flatMap((s) => [400, 500, 600].map((w) => `/fonts/plex-${s}-${w}.woff2`)), "/fonts/archivo-black.woff2", "/fonts/kufam-arabic-700.woff2", "/fonts/kufam-latin-700.woff2", "/tour/site-tour.js", "/tour/tours.js"];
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
self.addEventListener("message", (e) => { if (e.data === "forget") e.waitUntil(caches.delete(DATA)); });
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => {
    // the chat you are looking at doesn't ring
    if (d.url && d.url.startsWith("#/chat/") && l.some((w) => w.focused && w.url.endsWith(d.url))) return self.registration.showNotification(d.title || "CTRL", { body: d.body || "", tag: d.tag || undefined, silent: true, icon: "/icon-192.png", data: d.url });
    return self.registration.showNotification(d.title || "CTRL", { body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: d.url || "#/today" });
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close(); const to = "/" + (String(e.notification.data || "").startsWith("#/") ? e.notification.data : "#/today");
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => { const w = l.find((x) => new URL(x.url).pathname === "/"); if (w) { w.postMessage({ go: to.slice(1) }); return w.focus(); } return self.clients.openWindow(to); }));
});
