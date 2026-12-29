/* Reads a stranger's web page. It runs in its own thread with a time limit, so a broken or hostile page can never freeze the system. */
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
const normEmail = (e) => String(e || "").trim().toLowerCase();
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) && e.length < 200;
const JUNK_EMAIL = /(example\.|domain\.com|email\.com|yourdomain|sentry|wixpress|wix\.com|godaddy|cloudflare|\.png$|\.jpe?g$|\.gif$|\.webp$|\.svg$|@2x|^noreply|^no-reply|^donotreply|u00[0-9a-f]{2})/i;

const decodeEntities = (s) => s.replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&#x([0-9a-f]+);/gi, (m, x) => String.fromCharCode(parseInt(x, 16))).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ");
function cfDecode(hex){
  try { const k = parseInt(hex.slice(0, 2), 16); let out = ""; for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ k); return out; } catch { return ""; }
}
function emailsIn(html){
  const found = new Set();
  const text = decodeEntities(html).replace(/\s*(\[at\]|\(at\)|\{at\})\s*/gi, "@").replace(/\s*(\[dot\]|\(dot\))\s*/gi, ".");
  for (const m of text.matchAll(/mailto:([^"'?\s>]+)/gi)) { try { found.add(decodeURIComponent(m[1])); } catch {} };
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) found.add(cfDecode(m[1]));
  for (const m of text.matchAll(/[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,24}/gi)) found.add(m[0]);
  return [...found].map((e) => normEmail(e).replace(/^[.]+|[.]+$/g, "")).filter((e) => isEmail(e) && !JUNK_EMAIL.test(e));
}
function readPage(html, url){
  const pick = (re) => { const m = html.match(re); return m ? decodeEntities(m[1]).trim().slice(0, 300) : ""; };
  const lang = pick(/<html[^>]*\blang=["']?([a-z-]+)/i).toLowerCase();
  const years = [...html.matchAll(/(?:©|&copy;|copyright)\s*(?:[^<\d]{0,20})?((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)].map((m) => Number(m[2] || m[1]));
  const socials = [...new Set([...html.matchAll(/https?:\/\/(?:www\.)?(instagram|facebook|tiktok|linkedin|youtube|x|twitter|wa\.me|api\.whatsapp)\.(?:com|me)[^"'\s<]*/gi)].map((m) => m[1].toLowerCase().replace("api.whatsapp", "whatsapp").replace("wa.me", "whatsapp")))];
  const text = decodeEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], label: m[2].replace(/<[^>]+>/g, " ").trim() }));
  return {
    title: pick(/<title[^>]*>([^<]{1,200})/i), description: pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,300})/i),
    lang, https: url.startsWith("https:"), mobile: /<meta[^>]+name=["']viewport/i.test(html),
    generator: pick(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']{1,80})/i) || (/wp-content\//.test(html) ? "WordPress" : /static\.wixstatic|wix\.com/.test(html) ? "Wix" : /squarespace/i.test(html) ? "Squarespace" : /cdn\.shopify/.test(html) ? "Shopify" : ""),
    year: years.length ? Math.max(...years) : null, socials, text: text.slice(0, 1500), links
  };
}

export function pageInWorker(html, url, ms = 2500){
  return new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { html: html.slice(0, 300000), url }, resourceLimits: { maxOldGenerationSizeMb: 128 } });
    const t = setTimeout(() => { no(new Error("the page was too slow to read")); w.terminate(); }, ms);
    w.once("message", (m) => { clearTimeout(t); ok(m); w.terminate(); }); w.once("error", (e) => { clearTimeout(t); no(e); }); w.once("exit", () => { clearTimeout(t); no(new Error("the page could not be read")); });
  });
}
if (!isMainThread && workerData && typeof workerData.html === "string") parentPort.postMessage({ page: readPage(workerData.html, workerData.url), emails: emailsIn(workerData.html) });
