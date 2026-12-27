-- Phase 3.5: retire demonstration checkout. Menu, staff, and genuine orders remain.
begin;
update public.restaurant_settings set accepting_orders=false,demo_orders_enabled=false where id;
-- Refuse cleanup if a demo row unexpectedly has a payment, rather than erasing payments.
do $$ begin
 if exists(select 1 from public.payments p join public.orders o on o.id=p.order_id where o.is_demo) then
  raise exception 'Demo order has a payment; review before deleting';
 end if;
end $$;
drop function public.submit_demo_order(uuid,text,jsonb,integer);
delete from public.orders where is_demo;
alter table public.orders drop column is_demo;
alter table public.restaurant_settings drop column demo_orders_enabled;
alter table public.orders add column request_fingerprint text check (request_fingerprint is null or request_fingerprint ~ '^[0-9a-f]{64}$');
create index orders_phone_created_idx on public.orders(phone,created_at desc);
-- Staff can read necessary order fields, but not the internal request fingerprint.
revoke select on public.orders from authenticated;
grant select(id,created_at,customer_name,phone,delivery_address,notes,fulfillment,status,payment_method,subtotal,delivery_fee,discount,total,status_updated_at) on public.orders to authenticated;
create function public.submit_order(p_request_id uuid, p_fulfillment text, p_items jsonb, p_expected_total integer, p_customer_name text, p_phone text, p_address text, p_notes text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  menu jsonb; line jsonb; product jsonb; deal jsonb; extra jsonb; extra_id jsonb;
  item_id text; item_size text; category text; item_name text; unit_price integer;
  qty integer; item_count integer := 0; subtotal_amount integer := 0;
  fee integer; total_amount integer; options jsonb; checked_lines jsonb := '[]'::jsonb;
  existing public.orders%rowtype; new_order_id uuid;
  customer text; phone_number text; address text; order_notes text; fingerprint text;
begin
  if p_request_id is null or p_fulfillment is null or p_fulfillment not in ('delivery','pickup')
     or p_expected_total is null or p_expected_total < 1 or p_expected_total > 1100000
     or p_items is null or jsonb_typeof(p_items) <> 'array' then
     raise exception using errcode='22023', message='INVALID_ORDER';
  end if;
  if jsonb_array_length(p_items) not between 1 and 20 or octet_length(p_items::text)>12000 then
     raise exception using errcode='22023', message='INVALID_ORDER';
  end if;
  customer:=btrim(coalesce(p_customer_name,''));
  phone_number:=regexp_replace(coalesce(p_phone,''),'[[:space:]-]','','g');
  if phone_number ~ '^03[0-9]{9}$' then phone_number:='+92'||substr(phone_number,2); end if;
  if phone_number ~ '^923[0-9]{9}$' then phone_number:='+'||phone_number; end if;
  address:=case when p_fulfillment='delivery' then btrim(coalesce(p_address,'')) else null end;
  order_notes:=nullif(btrim(coalesce(p_notes,'')),'');
  if length(customer) not between 2 and 100 or phone_number !~ '^[+]923[0-9]{9}$'
     or (p_fulfillment='delivery' and length(address) not between 5 and 500)
     or length(coalesce(order_notes,''))>300 then
    raise exception using errcode='22023', message='INVALID_CONTACT';
  end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_object(
    'customer',customer,'phone',phone_number,'address',address,'notes',order_notes,
    'fulfillment',p_fulfillment,'items',p_items,'total',p_expected_total)::text,'UTF8')),'hex');
  -- Separate lock namespaces: only matching request IDs or phone numbers serialize.
  -- All unrelated customers can be processed concurrently.
  perform pg_advisory_xact_lock(35101,hashtext(p_request_id::text));
  select * into existing from public.orders where request_id=p_request_id;
  if found then
    if existing.request_fingerprint is distinct from fingerprint then
      raise exception using errcode='22023', message='REQUEST_MISMATCH';
    end if;
    return jsonb_build_object('order_id',existing.id,'total',existing.total,'status',existing.status);
  end if;
  if not exists (select 1 from public.restaurant_settings where id and accepting_orders) then
     raise exception using errcode='22023', message='ORDERING_CLOSED';
  end if;
  perform pg_advisory_xact_lock(35102,hashtext(phone_number));
  -- Rate limit accepted requests by normalized customer phone; retries are checked first.
  if (select count(*) from public.orders
      where phone=phone_number and created_at > now()-interval '15 minutes')>=5 then
     raise exception using errcode='22023', message='ORDER_RATE_LIMIT';
  end if;
  menu:=public.get_public_menu();
  fee:=case when p_fulfillment='delivery' then (menu->>'delivery_fee')::integer else 0 end;
  for line in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(line) <> 'object' or jsonb_typeof(line->'id') is distinct from 'string'
      or coalesce(line->>'id','') !~ '^[a-z0-9-]{1,120}$'
      or jsonb_typeof(line->'qty') is distinct from 'number'
      or coalesce(line->>'qty','') !~ '^([1-9]|1[0-9]|20)$'
      or jsonb_typeof(line->'extraIds') is distinct from 'array'
      or (line->'size' is not null and jsonb_typeof(line->'size') not in ('string','null')) then
      raise exception using errcode='22023', message='INVALID_ORDER';
    end if;
    if jsonb_array_length(line->'extraIds')>8 then
      raise exception using errcode='22023', message='INVALID_ORDER';
    end if;
    item_id:=line->>'id'; item_size:=line->>'size'; qty:=(line->>'qty')::integer;
    product:=null; deal:=null; category:=null; options:='[]'::jsonb;
    select value into product from jsonb_array_elements(menu->'products') where value->>'id'=item_id;
    if found then
      category:=product->>'category'; item_name:=product->>'name';
      if category='pizza' then
        if item_size is null or not ((product->'sizes') ? item_size) then
          raise exception using errcode='22023', message='ITEM_UNAVAILABLE';
        end if;
        unit_price:=(product->'sizes'->>item_size)::integer;
      else
        if item_size is not null then raise exception using errcode='22023', message='INVALID_ORDER'; end if;
        unit_price:=(product->>'price')::integer;
      end if;
      for extra_id in select value from jsonb_array_elements(line->'extraIds') loop
        if jsonb_typeof(extra_id)<>'string' or (extra_id#>>'{}') !~ '^[a-z0-9-]{1,120}$'
           or exists(select 1 from jsonb_array_elements(options) e where e->>'id'=extra_id#>>'{}') then
          raise exception using errcode='22023', message='INVALID_ORDER';
        end if;
        select value into extra from jsonb_array_elements(menu->'extras')
         where value->>'id'=extra_id#>>'{}' and value->>'category'=category;
        if not found then raise exception using errcode='22023', message='ITEM_UNAVAILABLE'; end if;
        unit_price:=unit_price+(extra->>'price')::integer;
        options:=options||jsonb_build_array(jsonb_build_object('id',extra->>'id','name',extra->>'name','price',(extra->>'price')::integer));
      end loop;
    else
      select value into deal from jsonb_array_elements(menu->'deals') where value->>'id'=item_id;
      if not found then raise exception using errcode='22023', message='ITEM_UNAVAILABLE'; end if;
      if item_size is not null or jsonb_array_length(line->'extraIds')<>0 then
        raise exception using errcode='22023', message='INVALID_ORDER';
      end if;
      item_name:=deal->>'name'; unit_price:=(deal->>'price')::integer;
    end if;
    item_count:=item_count+qty;
    subtotal_amount:=subtotal_amount+unit_price*qty;
    if item_count>40 or subtotal_amount>1000000 then raise exception using errcode='22023', message='ORDER_TOO_LARGE'; end if;
    checked_lines:=checked_lines||jsonb_build_array(jsonb_build_object('id',item_id,'name',item_name,'size',item_size,'extras',options,'qty',qty,'price',unit_price));
  end loop;
  total_amount:=subtotal_amount+fee;
  if total_amount<>p_expected_total then raise exception using errcode='22023', message='PRICE_CHANGED'; end if;
  insert into public.orders(customer_name,phone,delivery_address,notes,fulfillment,subtotal,delivery_fee,discount,payment_method,request_id,request_fingerprint)
  values(customer,phone_number,address,order_notes,p_fulfillment,subtotal_amount,fee,0,'cod',p_request_id,fingerprint)
  returning id into new_order_id;
  insert into public.order_items(order_id,menu_id,item_name,variant_size,extras,quantity,unit_price)
  select new_order_id,l->>'id',l->>'name',l->>'size',l->'extras',(l->>'qty')::integer,(l->>'price')::integer
    from jsonb_array_elements(checked_lines) l;
  return jsonb_build_object('order_id',new_order_id,'total',total_amount,'status','pending');
end;
$$;
revoke all on function public.submit_order(uuid,text,jsonb,integer,text,text,text,text) from PUBLIC,anon,authenticated;
grant execute on function public.submit_order(uuid,text,jsonb,integer,text,text,text,text) to service_role;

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
 'delivery_fee',coalesce((select s.delivery_fee from public.restaurant_settings s where s.id),0),
 'accepting_orders',coalesce((select s.accepting_orders from public.restaurant_settings s where s.id),false)
);
$$;
revoke all on function public.get_public_menu() from PUBLIC, anon, authenticated;
grant execute on function public.get_public_menu() to anon, authenticated, service_role;
commit;
