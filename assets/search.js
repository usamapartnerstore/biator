// Viator-style search with instant suggestions (cities, states, attractions).
import { attractions } from "./wiki.js";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const css = `.sg{position:absolute;left:0;right:0;top:calc(100% + 8px);background:#fff;border-radius:16px;box-shadow:0 14px 40px rgba(20,10,50,.22);z-index:80;overflow:hidden;text-align:left;color:var(--ink);max-height:440px;overflow-y:auto}
.sg h6{margin:0;padding:12px 18px 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.sg a{display:flex;align-items:center;gap:12px;padding:10px 18px;font-size:15px}.sg a:hover,.sg a.on{background:var(--soft)}
.sg i{font-style:normal;width:34px;height:34px;border-radius:10px;background:var(--soft);display:grid;place-items:center;flex:none}
.sg small{display:block;color:var(--mut);font-size:12px}.sg b{font-weight:600}.sg .pr{margin-left:auto;font-weight:700;font-size:14px}
.sg mark{background:none;color:var(--brand);font-weight:700}`;
let styled = false;
export async function enhance(input, { wrap } = {}) {
  if (!input) return;
  if (!styled) { const s = document.createElement("style"); s.textContent = css; document.head.append(s); styled = true; }
  const all = await attractions();
  const host = wrap || input.closest("form") || input.parentElement;
  host.style.position = "relative";
  const box = document.createElement("div"); box.className = "sg"; box.hidden = true; host.append(box);
  const cities = {}, states = {};
  all.forEach((a) => { cities[a.c + "|" + a.s] = (cities[a.c + "|" + a.s] || 0) + 1; states[a.s] = (states[a.s] || 0) + 1; });
  const hl = (t, q) => { const i = t.toLowerCase().indexOf(q); return i < 0 ? esc(t) : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); };
  let items = [], idx = -1;
  const render = () => {
    const q = input.value.trim().toLowerCase();
    let html = "";
    if (!q) {
      const top = Object.entries(cities).sort((a, b) => b[1] - a[1]).slice(0, 6);
      html = `<h6>Popular destinations</h6>` + top.map(([k, n]) => { const [c, s] = k.split("|"); return `<a href="attractions.html?q=${encodeURIComponent(c)}"><i>📍</i><span><b>${esc(c)}</b><small>${esc(s)} · ${n} experiences</small></span></a>`; }).join("");
    } else {
      const cs = Object.entries(cities).filter(([k]) => k.split("|")[0].toLowerCase().includes(q)).slice(0, 4);
      const ss = Object.entries(states).filter(([s]) => s.toLowerCase().includes(q)).slice(0, 3);
      const as = all.filter((a) => `${a.n} ${a.k}`.toLowerCase().includes(q)).slice(0, 6);
      if (cs.length || ss.length) html += `<h6>Destinations</h6>` + cs.map(([k, n]) => { const [c, s] = k.split("|"); return `<a href="attractions.html?q=${encodeURIComponent(c)}"><i>📍</i><span><b>${hl(c, q)}</b><small>${esc(s)} · ${n} experiences</small></span></a>`; }).join("")
        + ss.map(([s, n]) => `<a href="attractions.html?state=${encodeURIComponent(s)}"><i>🗺️</i><span><b>${hl(s, q)}</b><small>State · ${n} experiences</small></span></a>`).join("");
      if (as.length) html += `<h6>Things to do</h6>` + as.map((a) => `<a href="attraction.html?id=${a.id}"><i>🎟️</i><span><b>${hl(a.n, q)}</b><small>${esc(a.c)}, ${esc(a.s)}</small></span>${a.p ? `<span class="pr">$${a.p}</span>` : ""}</a>`).join("");
      html += `<a href="attractions.html?q=${encodeURIComponent(input.value.trim())}"><i>🔎</i><span>See all results for “<b>${esc(input.value.trim())}</b>”</span></a>`;
    }
    box.innerHTML = html; items = [...box.querySelectorAll("a")]; idx = -1; box.hidden = false;
  };
  input.setAttribute("autocomplete", "off");
  input.addEventListener("focus", render);
  input.addEventListener("input", render);
  input.addEventListener("keydown", (e) => {
    if (box.hidden || !items.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); idx = (idx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items.forEach((x, i) => x.classList.toggle("on", i === idx)); }
    else if (e.key === "Enter" && idx >= 0) { e.preventDefault(); location.href = items[idx].href; }
    else if (e.key === "Escape") box.hidden = true;
  });
  document.addEventListener("click", (e) => { if (!host.contains(e.target)) box.hidden = true; });
  const form = input.closest("form");
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value.trim(); location.href = v ? `attractions.html?q=${encodeURIComponent(v)}` : "attractions.html"; });
}
