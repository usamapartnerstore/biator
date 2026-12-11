-- BIATOR database. Run once in Supabase → SQL Editor.
create extension if not exists pgcrypto;

create table if not exists admins (user_id uuid primary key references auth.users on delete cascade, created_at timestamptz default now());
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from admins where user_id = auth.uid()) $$;
-- First signed-in user can claim admin once (when no admin exists yet).
create or replace function claim_admin() returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from admins) then return is_admin(); end if;
  insert into admins(user_id) values (auth.uid());
  return true;
end $$;

create table if not exists destinations (
  id bigint primary key,              -- Viator destinationId
  name text not null,
  slug text not null,
  type text,                          -- COUNTRY / STATE / REGION / CITY ...
  parent_id bigint,
  lookup_id text,
  state_name text,
  country text default 'USA',
  image_url text,
  product_count int default 0,
  is_active boolean default true,
  updated_at timestamptz default now()
);
create index if not exists destinations_slug on destinations(slug);

create table if not exists tags (id bigint primary key, name text, parent_ids bigint[]);

create table if not exists categories (
  slug text primary key, name text not null, keywords text[] not null, sort int default 0,
  product_count int default 0
);
insert into categories(slug,name,keywords,sort) values
 ('sightseeing','Sightseeing Tours','{sightseeing}',1),
 ('city-tours','City Tours','{city tour}',2),
 ('day-trips','Day Trips','{day trip}',3),
 ('cultural','Cultural Tours','{cultural,culture}',4),
 ('historical','Historical Tours','{histor}',5),
 ('food-drink','Food & Drink','{food,drink,wine,beer,culinary,dining,tasting}',6),
 ('walking','Walking Tours','{walking}',7),
 ('boat-cruises','Boat Tours & Cruises','{boat,cruise,sailing,yacht}',8),
 ('adventure','Adventure Activities','{adventure,zipline,skydiv,helicopter,atv,4wd,off-road}',9),
 ('outdoor','Outdoor Activities','{outdoor,hiking,kayak,bike,snorkel,nature}',10),
 ('wildlife','Wildlife Experiences','{wildlife,whale,dolphin,animal,safari}',11),
 ('attraction-tickets','Attraction Tickets','{attraction ticket,admission,entry ticket,observation deck}',12),
 ('museums','Museum Tickets','{museum}',13),
 ('theme-parks','Theme Parks','{theme park,water park,amusement}',14),
 ('private','Private Tours','{private}',15),
 ('transfers','Airport Transfers','{airport,transfer}',16),
 ('multi-day','Multi-Day Tours','{multi-day}',17)
on conflict (slug) do nothing;

create table if not exists tours (
  product_code text primary key,
  title text not null,
  slug text,
  destination_id bigint references destinations(id),
  city_name text,
  state_name text,
  description text,
  images jsonb default '[]',          -- [{url, w, h, cover}]
  rating numeric,
  review_count int default 0,
  duration_min int,
  duration_text text,
  price_from numeric,
  price_before numeric,
  currency text default 'USD',
  tag_ids bigint[] default '{}',
  categories text[] default '{}',
  flags text[] default '{}',
  free_cancellation boolean default false,
  product_url text,                   -- Viator affiliate URL (bookings happen on Viator for Basic access)
  details jsonb,                      -- full product content (inclusions, meeting point, policy ...)
  details_synced_at timestamptz,
  is_active boolean default true,
  updated_at timestamptz default now()
);
create index if not exists tours_dest on tours(destination_id);
create index if not exists tours_cats on tours using gin(categories);
create index if not exists tours_title on tours using gin(to_tsvector('english', title));

create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  product_code text references tours(product_code),
  tour_title text,
  travel_date date,
  start_time text,
  travellers jsonb,                   -- {"ADULT":2,"CHILD":1}
  total_price numeric,
  currency text default 'USD',
  customer_name text,
  customer_email text,
  customer_phone text,
  booking_type text not null default 'external_affiliate', -- external_affiliate | api
  status text not null default 'referred',                 -- referred | pending | confirmed | cancelled | failed
  supplier text,
  supplier_ref text,
  commission_est numeric,
  raw jsonb,
  created_at timestamptz default now()
);

create table if not exists sync_state (id int primary key default 1, cursor int default 0, page int default 1, total int default 0,
  status text default 'idle', message text, imported int default 0, started_at timestamptz, finished_at timestamptz);
insert into sync_state(id) values (1) on conflict do nothing;

-- Recalculate destination/category counts and destination photos after an import.
create or replace function refresh_counts() returns void language sql security definer set search_path = public as $$
  update destinations d set product_count = (
    select count(*) from tours t join destinations td on td.id = t.destination_id
    where t.is_active and (td.lookup_id = d.lookup_id or td.lookup_id like d.lookup_id || '.%'));
  update destinations d set image_url = coalesce((
    select t.images->0->>'url' from tours t join destinations td on td.id = t.destination_id
    where t.is_active and jsonb_array_length(t.images) > 0 and (td.lookup_id = d.lookup_id or td.lookup_id like d.lookup_id || '.%')
    order by t.review_count desc nulls last limit 1), d.image_url);
  update categories c set product_count = (select count(*) from tours t where t.is_active and c.slug = any(t.categories));
$$;

-- Row level security: catalogue is public read; bookings & sync are admin only (writes come from edge functions).
alter table admins enable row level security;
alter table destinations enable row level security;
alter table tags enable row level security;
alter table categories enable row level security;
alter table tours enable row level security;
alter table bookings enable row level security;
alter table sync_state enable row level security;

drop policy if exists "read dest" on destinations; create policy "read dest" on destinations for select using (true);
drop policy if exists "read cats" on categories;  create policy "read cats" on categories for select using (true);
drop policy if exists "read tags" on tags;        create policy "read tags" on tags for select using (true);
drop policy if exists "read tours" on tours;      create policy "read tours" on tours for select using (is_active or is_admin());
drop policy if exists "admin tours" on tours;     create policy "admin tours" on tours for update using (is_admin());
drop policy if exists "admin dest" on destinations; create policy "admin dest" on destinations for update using (is_admin());
drop policy if exists "admin bookings" on bookings; create policy "admin bookings" on bookings for all using (is_admin()) with check (is_admin());
drop policy if exists "admin sync" on sync_state;  create policy "admin sync" on sync_state for select using (is_admin());
drop policy if exists "admin self" on admins;      create policy "admin self" on admins for select using (user_id = auth.uid());
