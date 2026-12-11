// Free photos for attraction pages from Wikimedia Commons (via Wikipedia), with author + licence credit.
const strip = (h) => { const d = document.createElement("div"); d.innerHTML = h || ""; return d.textContent.trim(); };
export const idOf = (n) => n.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let DATA;
export async function attractions() {
  if (!DATA) DATA = (await fetch("assets/attractions.json").then((r) => r.json())).map((a) => ({ ...a, id: idOf(a.n) }));
  return DATA;
}
export async function photo(title, width = 800) {
  const key = `wp:${width}:${title}`;
  try { const c = sessionStorage.getItem(key); if (c) return JSON.parse(c); } catch {}
  let out = null;
  try {
    const s = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`).then((r) => r.ok ? r.json() : null);
    const orig = s?.originalimage?.source || "";
    if (orig.includes("/wikipedia/commons/")) {          // only free Commons files, never local non-free images
      const file = decodeURIComponent(orig.split("/").pop());
      const q = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&titles=File:${encodeURIComponent(file)}`).then((r) => r.json());
      const ii = Object.values(q.query?.pages || {})[0]?.imageinfo?.[0];
      const m = ii?.extmetadata || {};
      out = { src: ii?.thumburl || orig, author: strip(m.Artist?.value) || "Unknown author", license: strip(m.LicenseShortName?.value) || "see file page", page: ii?.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}` };
    }
  } catch {}
  try { sessionStorage.setItem(key, JSON.stringify(out)); } catch {}
  return out;
}
export const creditHtml = (p) => p ? `Photo: <a href="${p.page}" target="_blank" rel="noopener">${p.author.replace(/</g, "&lt;").slice(0, 80)}</a>, ${p.license.replace(/</g, "&lt;")} via Wikimedia Commons` : "";
