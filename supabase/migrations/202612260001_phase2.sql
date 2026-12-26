-- Dastarkhawan 2.0 | Phase 2
-- Run once in a NEW dedicated Supabase project. Everything is created atomically.
begin;

create table public.categories (
 id text primary key check (id in ('pizza','burger','shawarma','roll','sides','drinks','deals')),
 name text not null, sort_order integer not null unique, available boolean not null default true
);
create table public.products (
 id text primary key check (id ~ '^[a-z0-9-]+$'),
 category_id text not null references public.categories(id) on delete restrict check (category_id <> 'deals'),
 name text not null check (length(name) between 1 and 150),
 description text not null check (length(description) <= 1000),
 price integer check (price > 0 and price <= 1000000),
 photo_index integer check (photo_index is null or photo_index between 0 and 4),
 sort_order integer not null default 0,
 available boolean not null default true,
 check ((category_id = 'pizza' and price is null) or (category_id <> 'pizza' and price is not null)),
 check (photo_index is null or category_id not in ('burger','shawarma','roll') or photo_index <= 3)
);
create table public.product_variants (
 product_id text not null references public.products(id) on delete cascade,
 size text not null check (size in ('Small','Medium','Large','Family')),
 price integer not null check (price between 1 and 1000000),
 sort_order integer not null,
 available boolean not null default true,
 primary key (product_id,size)
);
create table public.category_extras (
 category_id text not null references public.categories(id) on delete cascade check (category_id <> 'deals'),
 id text not null check (id ~ '^[a-z0-9-]+$'),
 name text not null check (length(name) between 1 and 150),
 price integer not null check (price between 1 and 1000000),
 sort_order integer not null default 0, available boolean not null default true,
 primary key (category_id,id)
);
create table public.deals (
 id text primary key check (id ~ '^deal-[a-z0-9-]+$'),
 name text not null check (length(name) between 1 and 150),
 price integer not null check (price between 1 and 1000000),
 sort_order integer not null default 0, available boolean not null default true
);
create table public.deal_items (
 deal_id text not null references public.deals(id) on delete cascade,
 position integer not null check (position >= 0),
 product_id text not null references public.products(id) on delete restrict,
 quantity integer not null check (quantity between 1 and 20),
 variant_size text,
 primary key (deal_id,position),
 foreign key (product_id,variant_size) references public.product_variants(product_id,size) on delete restrict
);
create table public.restaurant_settings (
 id boolean primary key default true check (id),
 restaurant_name text not null,
 delivery_fee integer not null default 100 check (delivery_fee between 0 and 100000),
 currency char(3) not null default 'PKR' check (currency = 'PKR'),
 accepting_orders boolean not null default false
);
-- Private foundation for the next phase. No public access, no real orders in Phase 2.
create table public.profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null, role text not null check (role in ('owner','manager','staff')),
 active boolean not null default true
);
create table public.orders (
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 customer_name text not null check (length(customer_name) between 2 and 100),
 phone text not null check (length(phone) between 10 and 25),
 delivery_address text check (length(delivery_address) <= 500),
 notes text check (length(notes) <= 300),
 fulfillment text not null check (fulfillment in ('delivery','pickup')),
 status text not null default 'pending' check (status in ('pending','confirmed','preparing','ready','out_for_delivery','delivered','cancelled')),
 payment_method text not null default 'cod' check (payment_method in ('cod','online')),
 subtotal integer not null check (subtotal >= 0),
 delivery_fee integer not null check (delivery_fee >= 0),
 discount integer not null default 0 check (discount >= 0 and discount <= subtotal),
 total integer generated always as (subtotal+delivery_fee-discount) stored,
 check ((fulfillment = 'delivery' and delivery_address is not null and length(trim(delivery_address)) >= 5) or (fulfillment = 'pickup' and delivery_fee = 0))
);
create table public.order_items (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 menu_id text not null, item_name text not null,
 variant_size text, extras jsonb not null default '[]'::jsonb check (jsonb_typeof(extras) = 'array'),
 quantity integer not null check (quantity between 1 and 20),
 unit_price integer not null check (unit_price >= 0),
 line_total integer generated always as (quantity * unit_price) stored
);
create table public.payments (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
 provider text not null, provider_reference text not null,
 amount integer not null check (amount > 0),
 currency char(3) not null default 'PKR' check (currency = 'PKR'),
 status text not null default 'pending' check (status in ('pending','verified','failed','refunded')),
 created_at timestamptz not null default now(), unique(provider,provider_reference)
);
create table public.discounts (
 code text primary key check (code ~ '^[A-Z0-9-]{2,30}$'), amount integer not null check (amount > 0),
 available boolean not null default false, expires_at timestamptz
);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete set null,
 action text not null, record_id text, created_at timestamptz not null default now()
);
create index orders_status_date_idx on public.orders(status,created_at desc);
create index order_items_order_idx on public.order_items(order_id);
create index payments_order_idx on public.payments(order_id);
create index products_category_idx on public.products(category_id,sort_order);
create index deal_items_product_variant_idx on public.deal_items(product_id,variant_size);
create index audit_logs_user_idx on public.audit_logs(user_id);

-- Enable RLS and revoke Supabase's default browser grants for every new table.
-- Administrative and order write policies will be added only in Phase 3.
do $$
declare table_name text;
begin
 foreach table_name in array array['categories','products','product_variants','category_extras','deals','deal_items',
 'restaurant_settings','profiles','orders','order_items','payments','discounts','audit_logs']
 loop
   execute format('alter table public.%I enable row level security',table_name);
   execute format('revoke all privileges on table public.%I from PUBLIC, anon, authenticated',table_name);
   execute format('grant select, insert, update, delete on table public.%I to service_role',table_name);
 end loop;
end $$;

-- The public catalogue alone is readable with RLS. No browser writes are
-- granted. Private staff, order, payment, discount and audit tables stay locked.
grant select on public.categories, public.products, public.product_variants,
 public.category_extras, public.deals, public.deal_items, public.restaurant_settings to anon, authenticated;
create policy catalogue_categories_read on public.categories for select to anon, authenticated using (available);
create policy catalogue_products_read on public.products for select to anon, authenticated
 using (available and exists (select 1 from public.categories c where c.id=category_id and c.available));
create policy catalogue_variants_read on public.product_variants for select to anon, authenticated
 using (available and exists (select 1 from public.products p where p.id=product_id and p.available));
create policy catalogue_extras_read on public.category_extras for select to anon, authenticated
 using (available and exists (select 1 from public.categories c where c.id=category_id and c.available));
create policy catalogue_deals_read on public.deals for select to anon, authenticated
 using (available and exists (select 1 from public.categories c where c.id='deals' and c.available));
-- All component references of active deals must remain visible to the RPC so
-- it can reject a whole deal when even one component/variant is unavailable.
create policy catalogue_deal_items_read on public.deal_items for select to anon, authenticated
 using (exists (select 1 from public.deals d where d.id=deal_id and d.available));
create policy catalogue_settings_read on public.restaurant_settings for select to anon, authenticated using (true);

-- The public RPC runs with caller permissions, never bypassing RLS.
create function public.get_public_menu()
returns jsonb language sql stable security invoker set search_path = ''
as $$
with active_products as (
 select p.* from public.products p join public.categories c on c.id=p.category_id
 where p.available and c.available and
 (p.category_id <> 'pizza' or exists (
   select 1 from public.product_variants v where v.product_id=p.id and v.available
 ))
), active_deals as (
 select d.* from public.deals d
 where d.available and exists (select 1 from public.categories c where c.id='deals' and c.available)
 and exists (select 1 from public.deal_items di where di.deal_id=d.id)
 and not exists (
  select 1 from public.deal_items di
  left join active_products p on p.id=di.product_id
  where di.deal_id=d.id and (p.id is null or
   (p.category_id='pizza' and (di.variant_size is null or not exists (
    select 1 from public.product_variants v where v.product_id=di.product_id and v.size=di.variant_size and v.available
   ))) or (p.category_id <> 'pizza' and di.variant_size is not null))
 )
)
select jsonb_build_object(
 'version',1,
 'categories',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.sort_order) from public.categories c where c.available),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object(
  'id',p.id,'category',p.category_id,'name',p.name,'desc',p.description,'price',p.price,'index',p.photo_index,
  'sizes',coalesce((select jsonb_object_agg(v.size,v.price) from public.product_variants v where v.product_id=p.id and v.available),'{}'::jsonb)
 ) order by p.sort_order,p.id) from active_products p),'[]'::jsonb),
 'deals',coalesce((select jsonb_agg(jsonb_build_object(
  'id',d.id,'name',d.name,'price',d.price,
  'items',(select jsonb_agg(jsonb_build_array(di.product_id,di.quantity,di.variant_size) order by di.position)
           from public.deal_items di where di.deal_id=d.id)
 ) order by d.sort_order,d.id) from active_deals d),'[]'::jsonb),
 'extras',coalesce((select jsonb_agg(jsonb_build_object('category',e.category_id,'id',e.id,'name',e.name,'price',e.price) order by e.category_id,e.sort_order,e.id)
  from public.category_extras e join public.categories c on c.id=e.category_id where e.available and c.available),'[]'::jsonb),
 'delivery_fee',coalesce((select s.delivery_fee from public.restaurant_settings s where s.id),0)
);
$$;
revoke all on function public.get_public_menu() from PUBLIC, anon, authenticated;
grant execute on function public.get_public_menu() to anon, authenticated, service_role;

-- Starter catalogue: copied from the current public Dastarkhawan demonstration.
insert into public.categories (id, name, sort_order) values
  ('pizza', 'Pizza', 0),
  ('burger', 'Burger', 1),
  ('shawarma', 'Shawarma', 2),
  ('roll', 'Roll', 3),
  ('sides', 'Sides', 4),
  ('drinks', 'Drinks', 5),
  ('deals', 'Deal', 6);

insert into public.products (id, category_id, name, description, price, photo_index, sort_order) values
  ('pizza-fajita', 'pizza', 'Fajita Pizza', 'Colourful peppers, onions and chicken with melted cheese.', null, 0, 0),
  ('pizza-bbq', 'pizza', 'BBQ Pizza', 'Smoky barbecue flavour, chicken and golden cheese.', null, 1, 1),
  ('pizza-diamond', 'pizza', 'Diamond Pizza', 'Our diamond-shaped pizza with a golden, cheesy crust.', null, 2, 2),
  ('pizza-crown', 'pizza', 'Crown Crust Pizza', 'An indulgent pizza with a raised crown-shaped crust.', null, 3, 3),
  ('pizza-special', 'pizza', 'Dastarkhawan''s Special Pizza', 'A generously loaded house-special pizza.', null, 4, 4),
  ('burger-zinger', 'burger', 'Zinger Burger', 'Crispy chicken, fresh greens and creamy sauce.', 400, 0, 5),
  ('burger-patty', 'burger', 'Chicken Patty Burger', 'A juicy chicken patty in a toasted bun.', 300, 1, 6),
  ('burger-tower', 'burger', 'Tower Burger', 'A towering, satisfying stack of crispy chicken.', 500, 2, 7),
  ('burger-special', 'burger', 'Dastarkhawan''s Special Burger', 'The house signature with rich, generously layered flavour.', 450, 3, 8),
  ('shawarma-zinger', 'shawarma', 'Zinger Shawarma', 'Crispy chicken, fresh vegetables and creamy sauce in flatbread.', 280, 0, 9),
  ('shawarma-chicken', 'shawarma', 'Chicken Shawarma', 'Classic chicken filling wrapped in warm flatbread.', 220, 1, 10),
  ('shawarma-bbq', 'shawarma', 'BBQ Shawarma', 'Smoky barbecue chicken and vegetables in flatbread.', 250, 2, 11),
  ('shawarma-mayo', 'shawarma', 'Mayo Garlic Shawarma', 'Chicken with creamy garlic mayo in a warm wrap.', 250, 3, 12),
  ('roll-zinger', 'roll', 'Zinger Roll', 'Crispy chicken wrapped in a golden paratha.', 320, 0, 13),
  ('roll-chicken', 'roll', 'Chicken Roll', 'Seasoned chicken and fresh fillings in flaky paratha.', 280, 1, 14),
  ('roll-bbq', 'roll', 'BBQ Roll', 'Smoky BBQ chicken with a toasted paratha wrap.', 300, 2, 15),
  ('roll-mayo', 'roll', 'Mayo Garlic Roll', 'Chicken and rich garlic mayo wrapped in paratha.', 300, 3, 16),
  ('side-fries', 'sides', 'Classic Fries', 'Golden salted potato fries.', 180, 0, 17),
  ('side-loaded', 'sides', 'Loaded Fries', 'Fries with creamy cheese and seasoned chicken.', 350, 1, 18),
  ('side-nuggets', 'sides', 'Chicken Nuggets', 'Six bite-sized pieces of crispy chicken.', 320, 2, 19),
  ('side-garlic', 'sides', 'Garlic Bread', 'Toasted bread brushed with garlic butter.', 250, 3, 20),
  ('side-wings', 'sides', 'BBQ Wings', 'Six chicken wings tossed in smoky BBQ sauce.', 450, 4, 21),
  ('drink-cola', 'drinks', 'Cola', 'Chilled classic soft drink.', 100, 0, 22),
  ('drink-lemon', 'drinks', 'Lemon Soda', 'Refreshing lemon-flavoured soda.', 120, 1, 23),
  ('drink-water', 'drinks', 'Mineral Water', 'Chilled bottled water.', 70, 2, 24),
  ('drink-chocolate', 'drinks', 'Chocolate Shake', 'Creamy chocolate milkshake.', 320, 3, 25),
  ('drink-strawberry', 'drinks', 'Strawberry Shake', 'Creamy strawberry milkshake.', 320, 4, 26);

insert into public.product_variants (product_id, size, price, sort_order) values
  ('pizza-fajita', 'Small', 800, 0),
  ('pizza-fajita', 'Medium', 1200, 1),
  ('pizza-fajita', 'Large', 1600, 2),
  ('pizza-fajita', 'Family', 2000, 3),
  ('pizza-bbq', 'Small', 800, 0),
  ('pizza-bbq', 'Medium', 1200, 1),
  ('pizza-bbq', 'Large', 1600, 2),
  ('pizza-bbq', 'Family', 2000, 3),
  ('pizza-diamond', 'Small', 800, 0),
  ('pizza-diamond', 'Medium', 1200, 1),
  ('pizza-diamond', 'Large', 1600, 2),
  ('pizza-diamond', 'Family', 2000, 3),
  ('pizza-crown', 'Small', 800, 0),
  ('pizza-crown', 'Medium', 1200, 1),
  ('pizza-crown', 'Large', 1600, 2),
  ('pizza-crown', 'Family', 2000, 3),
  ('pizza-special', 'Small', 800, 0),
  ('pizza-special', 'Medium', 1200, 1),
  ('pizza-special', 'Large', 1600, 2),
  ('pizza-special', 'Family', 2000, 3);

insert into public.category_extras (category_id, id, name, price, sort_order) values
  ('pizza', 'cheese', 'Extra cheese', 150, 0),
  ('pizza', 'olives', 'Extra olives', 80, 1),
  ('pizza', 'chicken', 'Extra chicken', 180, 2),
  ('burger', 'cheese', 'Extra cheese', 80, 0),
  ('burger', 'patty', 'Extra chicken patty', 150, 1),
  ('burger', 'sauce', 'Extra sauce', 40, 2),
  ('shawarma', 'chicken', 'Extra chicken', 100, 0),
  ('shawarma', 'sauce', 'Extra sauce', 40, 1),
  ('roll', 'chicken', 'Extra chicken', 100, 0),
  ('roll', 'sauce', 'Extra sauce', 40, 1);

insert into public.deals (id, name, price, sort_order) values
  ('deal-zinger-duo', 'Zinger Duo', 720, 0),
  ('deal-chicken-combo', 'Chicken Combo', 530, 1),
  ('deal-tower-feast', 'Tower Feast', 750, 2),
  ('deal-shawarma-duo', 'Shawarma Duo', 400, 3),
  ('deal-bbq-pair', 'BBQ Pair', 499, 4),
  ('deal-garlic-mayo', 'Garlic Mayo Pair', 500, 5),
  ('deal-fajita-zinger', 'Fajita & Zinger', 1499, 6),
  ('deal-diamond-family', 'Diamond Family Feast', 2399, 7),
  ('deal-crown-party', 'Crown Crust Party', 1999, 8),
  ('deal-special-table', 'Dastarkhawan Special Table', 2999, 9);

insert into public.deal_items (deal_id, position, product_id, quantity, variant_size) values
  ('deal-zinger-duo', 0, 'burger-zinger', 2, null),
  ('deal-chicken-combo', 0, 'burger-patty', 1, null),
  ('deal-chicken-combo', 1, 'roll-chicken', 1, null),
  ('deal-tower-feast', 0, 'burger-tower', 1, null),
  ('deal-tower-feast', 1, 'roll-zinger', 1, null),
  ('deal-shawarma-duo', 0, 'shawarma-chicken', 2, null),
  ('deal-bbq-pair', 0, 'shawarma-bbq', 1, null),
  ('deal-bbq-pair', 1, 'roll-bbq', 1, null),
  ('deal-garlic-mayo', 0, 'shawarma-mayo', 1, null),
  ('deal-garlic-mayo', 1, 'roll-mayo', 1, null),
  ('deal-fajita-zinger', 0, 'pizza-fajita', 1, 'Medium'),
  ('deal-fajita-zinger', 1, 'burger-zinger', 1, null),
  ('deal-diamond-family', 0, 'pizza-diamond', 1, 'Family'),
  ('deal-diamond-family', 1, 'burger-patty', 2, null),
  ('deal-crown-party', 0, 'pizza-crown', 1, 'Large'),
  ('deal-crown-party', 1, 'shawarma-zinger', 2, null),
  ('deal-special-table', 0, 'pizza-special', 1, 'Family'),
  ('deal-special-table', 1, 'burger-special', 1, null),
  ('deal-special-table', 2, 'burger-tower', 1, null),
  ('deal-special-table', 3, 'roll-bbq', 1, null);

insert into public.restaurant_settings (restaurant_name,delivery_fee,accepting_orders) values ('Dastarkhawan',100,false);

commit;
