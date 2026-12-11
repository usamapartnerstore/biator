// BIATOR ↔ Viator Partner API (v2) bridge. Deploy as Edge Function "viator" with "Verify JWT" OFF.
// Secrets: VIATOR_API_KEY (required), VIATOR_ENV = production | sandbox, VIATOR_BOOKING_ACCESS = true only after Viator grants Full + Booking access.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const API = Deno.env.get("VIATOR_ENV") === "sandbox" ? "https://api.sandbox.viator.com/partner" : "https://api.viator.com/partner";
const KEY = Deno.env.get("VIATOR_API_KEY") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function viator(path: string, body?: unknown, tries = 3): Promise<any> {
  if (!KEY) throw new Error("VIATOR_API_KEY secret is not set");
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { "exp-api-key": KEY, "Accept": "application/json;version=2.0", "Accept-Language": "en-US", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 429 && tries > 0) { await sleep(3000); return viator(path, body, tries - 1); }
  const t = await r.text();
  if (!r.ok) throw new Error(`Viator ${path} → ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : {};
}

async function requireAdmin(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data } = await db.auth.getUser(token);
  if (!data?.user) throw new Error("Sign in as admin first");
  const { data: a } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!a) throw new Error("Not an admin");
}

const bestImage = (img: any) => {
  const v = [...(img?.variants ?? [])].sort((a, b) => b.width - a.width);
  const pick = v.find((x) => x.width <= 720) ?? v[v.length - 1] ?? v[0];
  return pick ? { url: pick.url, w: pick.width, h: pick.height, cover: !!img.isCover } : null;
};
const durText = (d: any) => {
  const f = (m: number) => m >= 1440 ? `${Math.round(m / 1440)} days` : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`;
  if (!d) return null;
  if (d.fixedDurationInMinutes) return f(d.fixedDurationInMinutes);
  if (d.variableDurationFromMinutes) return `${f(d.variableDurationFromMinutes)} – ${f(d.variableDurationToMinutes ?? d.variableDurationFromMinutes)}`;
  return null;
};

// ---------- catalogue import (admin, called repeatedly until status = done) ----------
async function syncStep() {
  const { data: st } = await db.from("sync_state").select("*").eq("id", 1).single();
  let { cursor, page } = st;

  if (st.status !== "running") {
    // 1) USA destinations
    const { destinations } = await viator("/destinations");
    const usa = destinations.find((d: any) => d.type === "COUNTRY" && /^(united states|usa)$/i.test(d.name));
    if (!usa) throw new Error("USA not found in Viator destinations");
    const mine = destinations.filter((d: any) => d.lookupId === usa.lookupId || String(d.lookupId).startsWith(usa.lookupId + "."));
    const byId = new Map(mine.map((d: any) => [d.destinationId, d]));
    const stateOf = (d: any): string | null => { let c = d; while (c && c.parentDestinationId !== usa.destinationId) c = byId.get(c.parentDestinationId); return c && c !== usa ? c.name : null; };
    const rows = mine.map((d: any) => ({ id: d.destinationId, name: d.name, slug: slug(d.name) + "-" + d.destinationId, type: d.type, parent_id: d.parentDestinationId ?? null, lookup_id: d.lookupId, state_name: d === usa ? null : stateOf(d), updated_at: new Date().toISOString() }));
    for (let i = 0; i < rows.length; i += 500) { const { error } = await db.from("destinations").upsert(rows.slice(i, i + 500)); if (error) throw error; }
    // 2) tags (used to place tours in categories)
    const { tags } = await viator("/products/tags");
    const trows = tags.map((t: any) => ({ id: t.tagId, name: t.allNamesByLocale?.en ?? "", parent_ids: t.parentTagIds ?? [] }));
    for (let i = 0; i < trows.length; i += 1000) await db.from("tags").upsert(trows.slice(i, i + 1000));
    const top = mine.filter((d: any) => d.parentDestinationId === usa.destinationId).map((d: any) => d.destinationId).sort((a: number, b: number) => a - b);
    await db.from("sync_state").update({ status: "running", cursor: 0, page: 1, total: top.length, imported: 0, message: JSON.stringify(top), started_at: new Date().toISOString(), finished_at: null }).eq("id", 1);
    return { status: "running", cursor: 0, total: top.length, imported: 0, note: `${rows.length} USA destinations saved` };
  }

  const top: number[] = JSON.parse(st.message || "[]");
  const { data: dests } = await db.from("destinations").select("id,name,lookup_id,state_name");
  const destMap = new Map((dests ?? []).map((d) => [Number(d.id), d]));
  const { data: tagRows } = await db.from("tags").select("id,name");
  const tagName = new Map((tagRows ?? []).map((t) => [Number(t.id), (t.name || "").toLowerCase()]));
  const { data: cats } = await db.from("categories").select("slug,keywords");

  const started = Date.now();
  let imported = st.imported;
  while (cursor < top.length && Date.now() - started < 90_000) {
    const destId = top[cursor];
    const res = await viator("/products/search", { filtering: { destination: String(destId) }, sorting: { sort: "TRAVELER_RATING", order: "DESCENDING" }, pagination: { start: (page - 1) * 50 + 1, count: 50 }, currency: "USD" });
    const products = res.products ?? [];
    const rows = products.map((p: any) => {
      const primary = (p.destinations ?? []).find((d: any) => d.primary)?.ref ?? destId;
      const dest = destMap.get(Number(primary)) ?? destMap.get(destId);
      const tagIds: number[] = p.tags ?? [];
      const names = tagIds.map((t) => tagName.get(t) ?? "").join(" | ") + " | " + String(p.title).toLowerCase();
      const categories = (cats ?? []).filter((c) => c.keywords.some((k: string) => names.includes(k))).map((c) => c.slug);
      const images = (p.images ?? []).map(bestImage).filter(Boolean);
      images.sort((a: any, b: any) => Number(b.cover) - Number(a.cover));
      return {
        product_code: p.productCode, title: p.title, slug: slug(p.title).slice(0, 80),
        destination_id: dest ? dest.id : null, city_name: dest?.name ?? null, state_name: dest?.state_name ?? dest?.name ?? null,
        description: p.description ?? null, images, rating: p.reviews?.combinedAverageRating ?? null, review_count: p.reviews?.totalReviews ?? 0,
        duration_min: p.duration?.fixedDurationInMinutes ?? p.duration?.variableDurationFromMinutes ?? null, duration_text: durText(p.duration),
        price_from: p.pricing?.summary?.fromPrice ?? null, price_before: p.pricing?.summary?.fromPriceBeforeDiscount ?? null, currency: p.pricing?.currency ?? "USD",
        tag_ids: tagIds, categories, flags: p.flags ?? [], free_cancellation: (p.flags ?? []).includes("FREE_CANCELLATION"),
        product_url: p.productUrl ?? null, is_active: true, updated_at: new Date().toISOString(),
      };
    });
    if (rows.length) { const { error } = await db.from("tours").upsert(rows); if (error) throw error; imported += rows.length; }
    const total = res.totalCount ?? 0;
    if (page * 50 >= total || !products.length) { cursor++; page = 1; } else page++;
    await sleep(120); // stay well under 150 requests / 10 s
  }
  const done = cursor >= top.length;
  await db.from("sync_state").update({ cursor, page, imported, status: done ? "done" : "running", finished_at: done ? new Date().toISOString() : null }).eq("id", 1);
  if (done) await db.rpc("refresh_counts");
  return { status: done ? "done" : "running", cursor, total: top.length, imported, current: destMap.get(top[Math.min(cursor, top.length - 1)])?.name };
}

// ---------- full tour content (cached 24 h) ----------
async function tourDetails(code: string) {
  const { data: t } = await db.from("tours").select("details,details_synced_at").eq("product_code", code).maybeSingle();
  if (t?.details && t.details_synced_at && Date.now() - new Date(t.details_synced_at).getTime() < 86_400_000) return t.details;
  const p = await viator(`/products/${encodeURIComponent(code)}`);
  const refs = [...new Set([...(p.logistics?.start ?? []), ...(p.logistics?.end ?? [])].map((s: any) => s.location?.ref).filter(Boolean))];
  let places: Record<string, string> = {};
  if (refs.length) {
    try {
      const loc = await viator("/locations/bulk", { locations: refs });
      for (const l of loc.locations ?? []) places[l.reference] = [l.name, l.address?.street, l.address?.administrativeArea, l.address?.postcode].filter(Boolean).join(", ");
    } catch (_) { /* names are optional */ }
  }
  const inc = (a: any[]) => (a ?? []).map((i) => i.otherDescription || i.description || i.typeDescription || i.categoryDescription).filter(Boolean);
  const details = {
    description: p.description,
    images: (p.images ?? []).map(bestImage).filter(Boolean),
    inclusions: inc(p.inclusions), exclusions: inc(p.exclusions),
    additional: (p.additionalInfo ?? []).map((a: any) => a.description).filter(Boolean),
    meeting: (p.logistics?.start ?? []).map((s: any) => ({ place: places[s.location?.ref] ?? null, note: s.description ?? null })),
    end: (p.logistics?.end ?? []).map((s: any) => ({ place: places[s.location?.ref] ?? null, note: s.description ?? null })),
    pickup: p.logistics?.travelerPickup?.additionalInfo ?? null,
    cancellation: p.cancellationPolicy?.description ?? null, cancellation_type: p.cancellationPolicy?.type ?? null,
    languages: [...new Set((p.productOptions ?? []).flatMap((o: any) => (o.languageGuides ?? []).map((g: any) => g.language)).concat((p.languageGuides ?? []).map((g: any) => g.language)))].filter(Boolean),
    options: (p.productOptions ?? []).map((o: any) => ({ code: o.productOptionCode, title: o.title, description: o.description })),
    age_bands: p.pricingInfo?.ageBands ?? [], pricing_type: p.pricingInfo?.type ?? null,
    max_travelers: p.bookingRequirements?.maxTravelersPerBooking ?? null, min_travelers: p.bookingRequirements?.minTravelersPerBooking ?? 1,
    itinerary: (p.itinerary?.itineraryItems ?? []).map((i: any) => ({ place: places[i.pointOfInterestLocation?.location?.ref] ?? null, text: i.description ?? null, minutes: i.duration?.fixedDurationInMinutes ?? null })),
    supplier: p.supplier?.name ?? null, product_url: p.productUrl ?? null, time_zone: p.timeZone ?? null,
  };
  await db.from("tours").update({ details, details_synced_at: new Date().toISOString(), ...(p.productUrl ? { product_url: p.productUrl } : {}) }).eq("product_code", code);
  return details;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const u = new URL(req.url);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const op = u.searchParams.get("op") ?? body.op;
    const code = u.searchParams.get("code") ?? body.code;

    if (op === "tour" && code) return json(await tourDetails(code));
    if (op === "availability" && code) return json(await viator(`/availability/schedules/${encodeURIComponent(code)}`));

    if (op === "book" && code) {
      const { data: t } = await db.from("tours").select("title,product_url,currency").eq("product_code", code).single();
      if (Deno.env.get("VIATOR_BOOKING_ACCESS") === "true") {
        return json({ error: "On-site booking needs Viator Full + Booking access and certification; until then bookings are completed on Viator." }, 501);
      }
      const total = Number(body.total) || null;
      const { data: b, error } = await db.from("bookings").insert({
        product_code: code, tour_title: t.title, travel_date: body.date || null, start_time: body.time || null, travellers: body.travellers ?? null,
        total_price: total, currency: t.currency ?? "USD", customer_name: body.name ?? null, customer_email: body.email ?? null, customer_phone: body.phone ?? null,
        booking_type: "external_affiliate", status: "referred", supplier: "Viator", commission_est: total ? Math.round(total * 8) / 100 : null,
      }).select("id").single();
      if (error) throw error;
      return json({ id: b.id, type: "external_affiliate", redirect: t.product_url });
    }

    if (op === "sync") { await requireAdmin(req); if (body.reset) await db.from("sync_state").update({ status: "idle" }).eq("id", 1); return json(await syncStep()); }
    if (op === "status") { await requireAdmin(req); return json({ hasKey: !!KEY, env: API.includes("sandbox") ? "sandbox" : "production", bookingAccess: Deno.env.get("VIATOR_BOOKING_ACCESS") === "true" }); }
    return json({ error: "unknown op" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
