// Paste your BIATOR Supabase project values here (Project Settings → API).
// Use the "publishable" / anon key — never the secret or service_role key.
export const SUPABASE_URL = "YOUR_SUPABASE_URL";
export const SUPABASE_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";

// Where booking requests are sent until online payment is connected. Fill ONE of these (leave the other empty).
export const BOOKING_WHATSAPP = "";   // e.g. "+1 555 123 4567"
export const BOOKING_EMAIL = "";      // e.g. "bookings@yourdomain.com"

// PayPal LIVE Client ID (public). When set, checkout takes payment by PayPal and debit/credit card.
export const PAYPAL_CLIENT_ID = "BAA9KS1dBKHET5nBTJVMu--y9_gXfD0fukmiM2qr3Bs4F984v4h-jP8DG30y2wmm8nJZhlphIXPrJGdqsQ";

// Promotions
export const PROMO_CODES = { BIATOR10: { percent: 10, label: "10% off all bookings" } };
export const SALE = { name: "Christmas Sale", ends: "2026-12-31", tiers: [10, 12, 13] };
