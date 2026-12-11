// Free photos for attraction pages from Wikimedia Commons (via Wikipedia), with author + licence credit.
const strip = (h) => { const d = document.createElement("div"); d.innerHTML = h || ""; return d.textContent.trim(); };
export const idOf = (n) => n.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let DATA;
export async function attractions() {
  if (DATA) return DATA;
  const C = await import("./config.js");
  let rows = null;
  if (C.SUPABASE_URL && !C.SUPABASE_URL.startsWith("YOUR_")) {
    try { const r = await fetch(`${C.SUPABASE_URL}/rest/v1/products?select=*&active=eq.true&order=sort.asc,n.asc`, { headers: { apikey: C.SUPABASE_KEY, Authorization: `Bearer ${C.SUPABASE_KEY}` } }); if (r.ok) { const d = await r.json(); if (Array.isArray(d) && d.length) rows = d; } } catch {}
  }
  const fromDb = !!rows;
  if (!rows) rows = await fetch("assets/attractions.json").then((r) => r.json());
  const S = C.SALE, on = S && new Date() <= new Date(S.ends + "T23:59:59");
  DATA = rows.map((x) => {
    const a = { ...x, id: x.id || idOf(x.n), p: x.p == null || x.p === "" ? undefined : +x.p };
    let pct = 0;
    if (fromDb) pct = on ? +x.sale || 0 : 0;
    else if (on && a.p) { const h = [...a.id].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 7); if (!(h % 2)) pct = S.tiers[(h >>> 3) % S.tiers.length]; }
    delete a.sale;
    if (pct && a.p) { a.was = a.p; a.sale = pct; a.p = Math.max(1, Math.round(a.p * (1 - pct / 100))); }
    return a;
  });
  return DATA;
}
export async function photo(title, width = 800) {
  const key = `wp3:${width}:${title}`;
  try { const c = sessionStorage.getItem(key); if (c) return JSON.parse(c); } catch {}
  let out = null;
  try {
    const w = await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=name&titles=${encodeURIComponent(title)}`).then((r) => r.json());
    const file = Object.values(w.query?.pages || {})[0]?.pageimage;
    if (file) {   // look the file up on Commons: free files only — local non-free images are not on Commons and are skipped
      const q = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&titles=File:${encodeURIComponent(file)}`).then((r) => r.json());
      const ii = Object.values(q.query?.pages || {})[0]?.imageinfo?.[0];
      const m = ii?.extmetadata || {};
      if (ii?.thumburl || ii?.url) out = { src: ii.thumburl || ii.url, author: strip(m.Artist?.value) || "Unknown author", license: strip(m.LicenseShortName?.value) || "see file page", page: ii.descriptionurl };
    }
  } catch {}
  try { sessionStorage.setItem(key, JSON.stringify(out)); } catch {}
  return out;
}
export const creditHtml = (p) => p ? `Photo: <a href="${p.page}" target="_blank" rel="noopener">${p.author.replace(/</g, "&lt;").slice(0, 80)}</a>, ${p.license.replace(/</g, "&lt;")} via Wikimedia Commons` : "";
