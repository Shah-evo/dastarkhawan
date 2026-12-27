-- Phase 3B: authorized menu editing, immutable historical order snapshots,
-- public product photographs, and atomic product/deal edits.
begin;
alter table public.products add column photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$');
alter table public.deals add column photo_path text check (photo_path is null or photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$');
alter table public.products add constraint products_not_deal_id check (id not like 'deal-%');

create function public.can_manage_menu()
returns boolean language sql stable security invoker set search_path = '' as $$
 select exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.active and p.role in ('owner','manager'));
$$;
revoke all on function public.can_manage_menu() from PUBLIC,anon,authenticated;
grant execute on function public.can_manage_menu() to authenticated;

-- The existing public catalogue policies remain unchanged. Only owner/manager
-- profiles receive extra access, including to unpublished items.
do $$
declare tbl text;
begin
 foreach tbl in array array['products','product_variants','category_extras','deals','deal_items','categories'] loop
   execute format('create policy manager_catalogue_read on public.%I for select to authenticated using ((select public.can_manage_menu()))',tbl);
 end loop;
 foreach tbl in array array['products','product_variants','category_extras','deals','deal_items'] loop
   execute format('create policy manager_catalogue_insert on public.%I for insert to authenticated with check ((select public.can_manage_menu()))',tbl);
   execute format('create policy manager_catalogue_update on public.%I for update to authenticated using ((select public.can_manage_menu())) with check ((select public.can_manage_menu()))',tbl);
 end loop;
end $$;
grant insert(id,category_id,name,description,price,photo_path,sort_order,available) on public.products to authenticated;
grant update(name,description,price,photo_path,available) on public.products to authenticated;
grant insert(product_id,size,price,sort_order,available),update(price,available) on public.product_variants to authenticated;
grant insert(category_id,id,name,price,sort_order,available),update(name,price,available) on public.category_extras to authenticated;
grant insert(id,name,price,sort_order,available,photo_path),update(name,price,available,photo_path) on public.deals to authenticated;
grant insert(deal_id,position,product_id,quantity,variant_size),delete on public.deal_items to authenticated;
create policy manager_deal_lines_delete on public.deal_items for delete to authenticated using ((select public.can_manage_menu()));
-- No product/deal deletion grant: hide or restore them while preserving histories.

create function public.admin_save_product(p_id text,p_category text,p_name text,p_description text,p_price integer,p_available boolean,p_photo_path text,p_sizes jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare existing_category text; v jsonb; v_size text; v_price integer; v_available boolean; seen text[] := array[]::text[]; any_available boolean:=false;
begin
 if not public.can_manage_menu() then raise exception using errcode='42501',message='MENU_ACCESS_DENIED'; end if;
 if p_id is null or p_id !~ '^[a-z0-9-]{1,120}$' or p_id like 'deal-%'
 or p_category is null or p_category not in ('pizza','burger','shawarma','roll','sides','drinks')
 or p_name is null or length(trim(p_name)) not between 1 and 150
 or p_description is null or length(p_description)>1000 or p_available is null
 or (p_photo_path is not null and p_photo_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$')
 or p_sizes is null or jsonb_typeof(p_sizes)<>'array' then
   raise exception using errcode='22023',message='INVALID_PRODUCT';
 end if;
 if p_category='pizza' then
   if p_price is not null or jsonb_array_length(p_sizes)<>4 then raise exception using errcode='22023',message='FOUR_PIZZA_SIZES_REQUIRED'; end if;
   for v in select value from jsonb_array_elements(p_sizes) loop
     if jsonb_typeof(v)<>'object' or coalesce(v->>'size','') not in ('Small','Medium','Large','Family')
        or jsonb_typeof(v->'price') is distinct from 'number' or coalesce(v->>'price','') !~ '^[1-9][0-9]{0,6}$'
        or (v->>'price')::integer>1000000 or jsonb_typeof(v->'available') is distinct from 'boolean'
        or (v->>'size')=any(seen) then raise exception using errcode='22023',message='INVALID_PIZZA_SIZE'; end if;
     seen:=array_append(seen,v->>'size'); any_available:=any_available or (v->>'available')::boolean;
   end loop;
   if p_available and not any_available then raise exception using errcode='22023',message='ENABLE_ONE_PIZZA_SIZE'; end if;
 elsif p_price is null or p_price not between 1 and 1000000 or jsonb_array_length(p_sizes)<>0 then
   raise exception using errcode='22023',message='INVALID_PRICE';
 end if;
 select category_id into existing_category from public.products where id=p_id for update;
 if found then
   if existing_category<>p_category then raise exception using errcode='22023',message='CATEGORY_CANNOT_CHANGE'; end if;
   update public.products set name=trim(p_name),description=trim(p_description),price=p_price,available=p_available,photo_path=p_photo_path where id=p_id;
 else
   insert into public.products(id,category_id,name,description,price,available,photo_path,sort_order)
   values (p_id,p_category,trim(p_name),trim(p_description),p_price,p_available,p_photo_path,
     coalesce((select max(sort_order) from public.products),-1)+1);
 end if;
 if p_category='pizza' then
  for v in select value from jsonb_array_elements(p_sizes) loop
    v_size:=v->>'size';v_price:=(v->>'price')::integer;v_available:=(v->>'available')::boolean;
    insert into public.product_variants(product_id,size,price,available,sort_order)
    values(p_id,v_size,v_price,v_available,case v_size when 'Small' then 0 when 'Medium' then 1 when 'Large' then 2 else 3 end)
    on conflict(product_id,size) do update set price=excluded.price,available=excluded.available;
  end loop;
 end if;
 return jsonb_build_object('id',p_id);
end;
$$;
revoke all on function public.admin_save_product(text,text,text,text,integer,boolean,text,jsonb) from PUBLIC,anon,authenticated;
grant execute on function public.admin_save_product(text,text,text,text,integer,boolean,text,jsonb) to authenticated;

create function public.admin_save_deal(p_id text,p_name text,p_price integer,p_available boolean,p_photo_path text,p_items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v jsonb; item_category text; item_id text; item_size text; qty integer; idx integer:=0;
begin
 if not public.can_manage_menu() then raise exception using errcode='42501',message='MENU_ACCESS_DENIED'; end if;
 if p_id is null or p_id !~ '^deal-[a-z0-9-]{1,115}$'
 or p_name is null or length(trim(p_name)) not between 1 and 150
 or p_price is null or p_price not between 1 and 1000000 or p_available is null
 or (p_photo_path is not null and p_photo_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$')
 or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception using errcode='22023',message='INVALID_DEAL'; end if;
 if jsonb_array_length(p_items) not between 1 and 12 then raise exception using errcode='22023',message='DEAL_NEEDS_ITEMS'; end if;
 -- Validate all component IDs, quantities and sizes before replacing the bundle.
 for v in select value from jsonb_array_elements(p_items) loop
   if jsonb_typeof(v)<>'object' or jsonb_typeof(v->'product_id') is distinct from 'string' or coalesce(v->>'product_id','') !~ '^[a-z0-9-]{1,120}$'
   or jsonb_typeof(v->'quantity') is distinct from 'number' or coalesce(v->>'quantity','') !~ '^([1-9]|1[0-9]|20)$'
   or (v->'variant_size' is not null and jsonb_typeof(v->'variant_size') not in ('string','null'))
   then raise exception using errcode='22023',message='INVALID_DEAL_COMPONENT'; end if;
   item_id:=v->>'product_id';item_size:=v->>'variant_size';
   select category_id into item_category from public.products where id=item_id;
   if not found then raise exception using errcode='22023',message='UNKNOWN_DEAL_PRODUCT'; end if;
   if item_category='pizza' then
      if item_size is null or not exists(select 1 from public.product_variants where product_id=item_id and size=item_size) then
       raise exception using errcode='22023',message='INVALID_DEAL_SIZE'; end if;
   elsif item_size is not null then raise exception using errcode='22023',message='INVALID_DEAL_SIZE'; end if;
 end loop;
 insert into public.deals(id,name,price,available,photo_path,sort_order)
 values(p_id,trim(p_name),p_price,p_available,p_photo_path,coalesce((select max(sort_order) from public.deals),-1)+1)
 on conflict(id) do update set name=excluded.name,price=excluded.price,available=excluded.available,photo_path=excluded.photo_path;
 delete from public.deal_items where deal_id=p_id;
 for v in select value from jsonb_array_elements(p_items) loop
   insert into public.deal_items(deal_id,position,product_id,quantity,variant_size)
   values(p_id,idx,v->>'product_id',(v->>'quantity')::integer,v->>'variant_size');
   idx:=idx+1;
 end loop;
 return jsonb_build_object('id',p_id);
end;
$$;
revoke all on function public.admin_save_deal(text,text,integer,boolean,text,jsonb) from PUBLIC,anon,authenticated;
grant execute on function public.admin_save_deal(text,text,integer,boolean,text,jsonb) to authenticated;

-- The bucket holds only deliberately public menu artwork. Authenticated
-- owner/manager users can upload uniquely-named WebP images (2 MB max).
-- There is no anonymous listing/upload, client overwrite, or delete policy.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('menu-photos','menu-photos',true,2097152,array['image/webp']);
create policy menu_manager_photo_upload on storage.objects for insert to authenticated
with check (bucket_id='menu-photos' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$' and (select public.can_manage_menu()));

-- Keep the same public RPC contract plus optional safe image paths; the
-- checkout's server price calculation continues to use this function.
create or replace function public.get_public_menu()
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
  'id',p.id,'category',p.category_id,'name',p.name,'desc',p.description,'price',p.price,'index',p.photo_index,'photo_path',p.photo_path,
  'sizes',coalesce((select jsonb_object_agg(v.size,v.price) from public.product_variants v where v.product_id=p.id and v.available),'{}'::jsonb)
 ) order by p.sort_order,p.id) from active_products p),'[]'::jsonb),
 'deals',coalesce((select jsonb_agg(jsonb_build_object(
  'id',d.id,'name',d.name,'price',d.price,'photo_path',d.photo_path,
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


commit;
