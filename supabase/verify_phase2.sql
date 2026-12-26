-- Run after the migration, before enabling the website connection.
-- Results expected: 7 categories, 27 products, 10 deals, 20 pizza options,
-- 10 extras, all 13 tables RLS-enabled and zero browser table grants, one public RPC.
select
 (select count(*) from public.categories) as categories,
 (select count(*) from public.products) as products,
 (select count(*) from public.deals) as deals,
 (select count(*) from public.product_variants) as variants,
 (select count(*) from public.category_extras) as extras;
select c.relname as table_name, c.relrowsecurity as rls_enabled,
 has_table_privilege('anon',c.oid,'select,insert,update,delete') as anon_access,
 has_table_privilege('authenticated',c.oid,'select,insert,update,delete') as authenticated_access
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r' and c.relname in (
 'categories','products','product_variants','category_extras','deals','deal_items','restaurant_settings','profiles','orders','order_items','payments','discounts','audit_logs')
 order by c.relname;
begin;
set local role anon;
select jsonb_array_length(public.get_public_menu()->'products') as public_products,
 jsonb_array_length(public.get_public_menu()->'deals') as public_deals;
rollback;
