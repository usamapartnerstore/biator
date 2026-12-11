# BIATOR — setup

BIATOR is a USA tours & activities marketplace. Pages are static (GitHub Pages); the database, admin login,
catalogue import and booking records run on **Supabase** (free plan); tour content, prices and availability come
live from the **Viator Partner API**.

## 1. Viator Partner API key
1. Log in at https://partners.viator.com and **complete the account verification** (API Access is locked until then).
2. Tools → **API Access** → copy your API key (Basic Access is given automatically and is free).
3. Optional, later: request **Full + Booking Access** in the same screen if you want customers to pay on BIATOR
   itself. Until Viator approves and certifies that, customers complete payment on viator.com and you earn commission.

## 2. Supabase project (separate from the shoe store)
1. supabase.com → **New project** → name `biator`.
2. SQL Editor → New query → paste all of `supabase/schema.sql` → **Run**.
3. Authentication → URL Configuration → Site URL `https://usamapartnerstore.github.io/biator/`,
   Redirect URLs add `https://usamapartnerstore.github.io/biator/**`.
4. Edge Functions → Deploy new function → Via Editor → name **`viator`** → paste `supabase/functions/viator/index.ts`
   → Deploy → open its settings and turn **Verify JWT OFF** (the function checks admin rights itself).
5. Edge Functions → **Secrets** → add `VIATOR_API_KEY` = your key, and `VIATOR_ENV` = `production`.
   (Add `VIATOR_BOOKING_ACCESS` = `true` only after Viator grants Full + Booking access.)
6. Project Settings → API → copy **Project URL** and the **publishable/anon key** into `assets/config.js`.

## 3. Import the USA catalogue
1. Open `https://usamapartnerstore.github.io/biator/admin.html` → **Create admin account** (first account becomes admin).
2. Click **Import / refresh all USA tours** and keep the tab open until the bar reaches the end.
   It saves every USA destination, then pages through every tour in each state/region (50 per request).
3. Re-run it any time (e.g. weekly) to refresh prices and pick up new tours.

## How booking works
* Tour page → date → option → travelers → time → live price from Viator availability → **Book now on Viator**.
* BIATOR saves the booking request (tour, date, time, travelers, total, optional customer contact) in the
  `bookings` table as **External (Viator)** with status `referred`, then sends the customer to the Viator
  product page with your affiliate tracking. Payment and confirmation happen on Viator; your Partner dashboard
  shows the confirmed sales and commission.
* On-site payment/confirmation (`booking_type = api`) needs Viator Full + Booking access and certification.
