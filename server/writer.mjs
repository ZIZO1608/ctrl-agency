/*
  The writing helper: captions and ideas in Syrian Arabic. It needs the AI key; without it nothing here is shown.
  It only suggests. A person picks, changes and saves.
*/
import { V, fail } from "./util.mjs";

const LANG = {
  sy: `Write in everyday Syrian Arabic, the way people in Aleppo and Damascus write on Instagram. Use words such as: شو، هلأ، كتير، هيك، بدك، عنا، منعمل، ليش، وين، لسا، شوي، حلو. Do not use formal Arabic (سوف، الذي، لدينا، هذا هو), and no Egyptian, Gulf or Lebanese-only words (أوي، عايز، وش، مرة حلو, هيدا). Arabic script only, except a brand's own name.`,
  ar: "Write in simple modern standard Arabic, short and clear, not stiff.",
  en: "Write in plain, natural English."
};
const RULES = "Sound like a person from the business talking to a customer, not like an advert. No clichés (such as: تجربة لا تُنسى، وجهتك الأولى، نقدم لكم), no more than two emoji, no long dashes. Never invent a price, an offer, a date, an address, a phone number, an ingredient or a result: if it isn't in the data, leave it out. Each option must start differently and have its own angle.";
const KIND = { reel: "an Instagram reel", story: "an Instagram story", post: "an Instagram post", design: "a design", ad: "a paid ad" };

export function writerRoutes({ on, db, leads, h: { row, can, client } }){
  const { all } = db;
  const ready = (c) => { if (!leads.aiOn) throw fail(400, "المساعد يحتاج مفتاح الذكاء الاصطناعي|The helper needs the AI key", "noai"); c.limit("write" + c.user.id, 12); };
  // what we know about the client. The private notes are for whoever works with clients
  const about = (c, x) => ({ name: x.name, instagram: x.instagram, ...(can(c.user, "clients") ? { notes: x.notes.slice(0, 1500) } : {}) });
  const read = (c) => { const i = client(c.b.client_id, { req: false }); return { x: i ? row("clients", i) : null, kind: V.one(c.b.kind, Object.keys(KIND), "النوع / Type", "post"), lang: V.one(c.b.lang, Object.keys(LANG), "اللغة / Language", "sy"), what: V.str(c.b.about, "عن ماذا؟ / What is it about?", { max: 1500 }) }; };
  const list = (key, item) => ({ type: "object", additionalProperties: false, required: [key], properties: { [key]: { type: "array", items: item } } });
  const text = (v, n) => String(v ?? "").replace(/\s*—\s*/g, "، ").trim().slice(0, n);

  on("POST", "/api/write/caption", "staff", async (c) => {
    ready(c); const { x, kind, lang, what } = read(c); if (!what) throw fail(400, "اكتب عن ماذا المنشور|Write what the post is about");
    const past = x ? all("SELECT caption FROM tasks WHERE client_id=? AND stage=4 AND deleted=0 AND length(caption)>20 ORDER BY done_at DESC,id DESC LIMIT 4", x.id).map((t) => t.caption.slice(0, 500)) : [];
    const r = await leads.ai(`${leads.ABOUT} You write the text under posts for our clients. ${LANG[lang]} ${RULES}`, `Write 3 captions for ${KIND[kind]}: one very short (one line), one medium (2 or 3 short lines), one that ends with a question to the followers. The first line must make people stop. Then 3 to 6 hashtags for each, without #.\n<data>${JSON.stringify({ client: x ? about(c, x) : "our own agency, CTRL", post: what, captions_the_client_liked: past })}</data>`,
      list("captions", { type: "object", additionalProperties: false, required: ["text", "tags"], properties: { text: { type: "string" }, tags: { type: "array", items: { type: "string" } } } }));
    return { texts: (Array.isArray(r.captions) ? r.captions : []).slice(0, 3).map((k) => { const g = (Array.isArray(k.tags) ? k.tags : []).map((y) => String(y).replace(/#/g, "").trim().replace(/\s+/g, "_").slice(0, 40)).filter(Boolean).slice(0, 6); return [text(k.text, 1500), g.map((y) => `#${y}`).join(" ")].filter(Boolean).join("\n\n"); }).filter(Boolean) };
  });
  on("POST", "/api/write/ideas", "staff", async (c) => {
    ready(c); const { x, kind, lang, what } = read(c);
    const done = x ? all("SELECT title FROM tasks WHERE client_id=? AND deleted=0 AND kind IN ('post','reel','story') ORDER BY id DESC LIMIT 25", x.id).map((t) => t.title.slice(0, 100)) : [];
    const r = await leads.ai(`${leads.ABOUT} You think of content that a team of three can really film or design in Aleppo in one or two hours, with a phone or one camera. ${LANG[lang]} ${RULES}`, `Give 5 different ideas for ${KIND[kind]}. title: up to 7 words. idea: ${kind === "reel" ? "the first two seconds, what we see shot by shot, and how it ends" : "the headline on the picture and what the picture shows"}, up to 60 words. Don't repeat what was already made.\n<data>${JSON.stringify({ client: x ? about(c, x) : "our own agency, CTRL", wish: what, already_made: done })}</data>`,
      list("ideas", { type: "object", additionalProperties: false, required: ["title", "idea"], properties: { title: { type: "string" }, idea: { type: "string" } } }));
    return { ideas: (Array.isArray(r.ideas) ? r.ideas : []).slice(0, 5).map((k) => ({ title: text(k.title, 150), idea: text(k.idea, 1500) })).filter((k) => k.title) };
  });
}
