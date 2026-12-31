/*
  Following up: offers, contracts and new requests that wait for an answer. The system says who and when, and the screen writes the message.
  A person always presses send. After three messages it stops asking and suggests closing the offer.
*/
import { V, local, iso, addDays } from "./util.mjs";
const T = { offer: "proposals", contract: "contracts", ask: "asks" };

export function followRoutes({ on, db, broadcast, h: { row, id, can, no } }){
  const { all, update, log } = db, dayOf = (at) => local(new Date(at)).date, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  // offers and contracts belong to whoever makes them, new requests to whoever works with clients
  const part = (k) => (k === "ask" ? "clients" : "prices");
  function due(t = local().date, u){
    const wait = db.settings().follow_days, out = []; if (!wait) return out;
    const see = (k, r, more) => { const last = dayOf(r.nudged_at || r.sent_at), end = r.nudges >= 3 || (k === "offer" && r.valid_until < t); if (r.later ? r.later > t : days(last, t) < wait) return; out.push({ k, id: r.id, name: r.to_name, phone: r.phone, lang: r.lang, token: r.token, since: days(dayOf(r.sent_at), t), seen: !!r.seen_at, n: r.nudges, end, ...more }); };
    for (const r of all("SELECT * FROM contracts WHERE status='sent' AND sent_at IS NOT NULL")) see("contract", r, {});
    // when a contract is already on its way, the offer itself is settled
    for (const r of all("SELECT * FROM proposals p WHERE status='sent' AND client_ok_at IS NULL AND sent_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contracts k WHERE k.proposal_id=p.id AND k.status IN ('sent','signed'))")) see("offer", r, { until: r.valid_until, total: r.total });
    for (const r of all("SELECT * FROM asks WHERE status='new' AND meet_on IS NULL")) { const n = days(dayOf(r.at), t); if (n >= 1 && !(r.later && r.later > t)) out.push({ k: "ask", id: r.id, name: r.name, phone: r.phone, lang: r.lang, since: n, seen: true, n: 0, end: false }); }
    return out.filter((x) => can(u, part(x.k))).sort((a, b) => a.end - b.end || b.since - a.since);
  }
  on("GET", "/api/follow", "clients|prices", (c) => due(local().date, c.user));
  on("POST", "/api/follow/:k/:id", "clients|prices", (c) => {
    const k = V.one(c.p.k, Object.keys(T), "k"); if (!can(c.user, part(k))) throw no(); const r = row(T[k], id(c)), d = V.one(c.b.do, ["sent", "later"], "do"), t = local().date;
    if (d === "later") update(T[k], r.id, { later: addDays(t, 2) }); else if (k === "ask") update("asks", r.id, { later: addDays(t, 3) }); else update(T[k], r.id, { nudged_at: iso(), nudges: r.nudges + 1, later: null });
    if (d === "sent") log(c.user, "followup", k, r.id, r.to_name || r.name); broadcast("follow"); return {};
  });
  return { due };
}
