// BIATOR shared code: database client, header, footer, tour cards, helpers.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import * as CFG from "./config.js";

export const configured = !SUPABASE_URL.startsWith("YOUR_") && !SUPABASE_KEY.startsWith("YOUR_");
export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
export const FN = configured ? `${SUPABASE_URL}/functions/v1/viator` : "";

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const param = (k) => new URLSearchParams(location.search).get(k);
export const money = (n, cur = "USD") => n == null ? "" : new Intl.NumberFormat("en-US", { style: "currency", currency: cur || "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
export const num = (n) => new Intl.NumberFormat("en-US").format(n || 0);
export function toast(m) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.append(t); } t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2800); }

export async function call(op, params = {}, method = "GET", auth = false) {
  const headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
  if (auth) { const { data } = await sb.auth.getSession(); headers.Authorization = `Bearer ${data.session?.access_token || SUPABASE_KEY}`; }
  else headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  const url = method === "GET" ? `${FN}?${new URLSearchParams({ op, ...params })}` : FN;
  const r = await fetch(url, { method, headers, body: method === "GET" ? undefined : JSON.stringify({ op, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

export const CATS = [
  ["sightseeing", "Sightseeing Tours", "🏙️"], ["city-tours", "City Tours", "🗺️"], ["day-trips", "Day Trips", "🚌"], ["cultural", "Cultural Tours", "🎭"],
  ["historical", "Historical Tours", "🏛️"], ["food-drink", "Food & Drink", "🍷"], ["walking", "Walking Tours", "🚶"], ["boat-cruises", "Boat Tours & Cruises", "⛵"],
  ["adventure", "Adventure Activities", "🪂"], ["outdoor", "Outdoor Activities", "🥾"], ["wildlife", "Wildlife Experiences", "🐋"], ["attraction-tickets", "Attraction Tickets", "🎟️"],
  ["museums", "Museum Tickets", "🖼️"], ["theme-parks", "Theme Parks", "🎢"], ["private", "Private Tours", "⭐"], ["transfers", "Airport Transfers", "✈️"], ["multi-day", "Multi-Day Tours", "🧳"],
];

export const stars = (r, n) => r ? `<span class="rating"><span class="s">★</span><b>${Number(r).toFixed(1)}</b> <span class="meta">(${num(n)})</span></span>` : "";
export const img0 = (t) => (t.images || [])[0]?.url || "";

export function tourCard(t) {
  const sale = t.price_before && t.price_before > t.price_from;
  return `<a class="card" href="tour.html?code=${encodeURIComponent(t.product_code)}">
    <div class="ph">${img0(t) ? `<img loading="lazy" src="${esc(img0(t))}" alt="${esc(t.title)}">` : ""}${(t.flags || []).includes("LIKELY_TO_SELL_OUT") ? `<span class="badge">Likely to sell out</span>` : sale ? `<span class="badge">Special offer</span>` : ""}</div>
    <div class="bd"><div class="loc">${esc([t.city_name, t.state_name !== t.city_name ? t.state_name : ""].filter(Boolean).join(", "))}</div>
      <h3>${esc(t.title)}</h3>
      <div class="meta">${esc(t.duration_text || "")}${t.free_cancellation ? `${t.duration_text ? " · " : ""}Free cancellation` : ""}</div>
      ${stars(t.rating, t.review_count)}
      <div class="price">${t.price_from != null ? `from ${sale ? `<s>${money(t.price_before, t.currency)}</s>` : ""}<b>${money(t.price_from, t.currency)}</b>` : ""}</div></div></a>`;
}
export const destCard = (d) => `<a class="dcard" href="tours.html?dest=${d.id}">${d.image_url ? `<img loading="lazy" src="${esc(d.image_url)}" alt="">` : ""}<div><b>${esc(d.name)}</b><small>${num(d.product_count)} tours & activities</small></div></a>`;

export const TOUR_FIELDS = "product_code,title,city_name,state_name,images,rating,review_count,duration_text,price_from,price_before,currency,flags,free_cancellation";

function header() {
  const h = document.createElement("header"); h.className = "hdr";
  h.innerHTML = `<div class="wrap"><a class="logo" href="index.html">BIA<span>TOR</span></a>
    <form class="hsearch" action="attractions.html"><input name="q" placeholder="Search places or activities" value="${esc(param("q") || "")}" aria-label="Search"><button aria-label="Search">⌕</button></form>
    <nav><a href="attractions.html">Attractions</a><a href="destinations.html">Destinations</a><a href="index.html#categories">Things to do</a><a href="tours.html?sort=popular">Top tours</a></nav>
    <div class="right"><a class="btn ghost" href="admin.html" style="padding:8px 16px">Admin</a></div></div>`;
  document.body.prepend(h);
  const S = CFG.SALE, saleOn = S && new Date() <= new Date(S.ends + "T23:59:59"), PC = CFG.PROMO_CODES && Object.keys(CFG.PROMO_CODES)[0];
  if (saleOn || PC) { const b = document.createElement("div"); b.style.cssText = "background:linear-gradient(90deg,#b3123a,#5a2fd6);color:#fff;text-align:center;font-size:14px;padding:9px 12px"; b.innerHTML = [saleOn && `🎄 <b>${S.name}</b>: up to ${Math.max(...S.tiers)}% off top experiences`, PC && `Extra <b>${CFG.PROMO_CODES[PC].label}</b> with code <b style="background:#fff;color:#b3123a;padding:1px 7px;border-radius:5px">${PC}</b>`].filter(Boolean).join(" · ") + ` · <a href="attractions.html?deals=1" style="text-decoration:underline">See deals</a>`; document.body.prepend(b); }
  import("./search.js").then((m) => m.enhance(h.querySelector(".hsearch input"))).catch(() => {});
}
function footer() {
  const f = document.createElement("footer");
  f.innerHTML = `<div class="wrap"><div class="cols">
    <div><b>BIATOR</b>Tours, activities and attraction tickets across the USA.</div>
    <div><b>Explore</b><a href="destinations.html">All USA destinations</a><a href="tours.html">All tours</a><a href="index.html#categories">Categories</a></div>
    <div><b>Booking</b><span>Prices and availability come live from our booking partner. Tours marked “Book on Viator” are completed on viator.com.</span></div>
    <div><b>Company</b><a href="admin.html">Admin</a></div></div>
    <p style="margin-top:18px">Attraction photos from Wikimedia Commons; authors and licences are credited on each attraction page.</p>
    <p style="margin-top:26px">© ${new Date().getFullYear()} BIATOR. Tour content and photos supplied by our partner Viator.</p></div>`;
  document.body.append(f);
}
export function shell() { header(); footer(); if (!configured) { const m = $("main"); m?.insertAdjacentHTML("afterbegin", `<div class="wrap"><div class="empty" style="margin-top:20px">Website not connected to its database yet — add the Supabase URL and key in <code>assets/config.js</code> (see SETUP.md).</div></div>`); } }
