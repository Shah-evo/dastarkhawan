-- Phase 3A: save anonymous exhibition/test orders, never actual customer PII.
-- A server-only invoker RPC computes prices, stores order + lines atomically,
-- limits demo traffic, and rejects untrusted totals or unavailable menu items.
begin;
alter table public.orders add column is_demo boolean not null default true;
alter table public.orders add column request_id uuid unique;
alter table public.orders add column status_updated_at timestamptz not null default now();
alter table public.restaurant_settings add column demo_orders_enabled boolean not null default true;
create index orders_demo_created_idx on public.orders(is_demo,created_at desc);

create function public.submit_demo_order(p_request_id uuid, p_fulfillment text, p_items jsonb, p_expected_total integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  menu jsonb; line jsonb; product jsonb; deal jsonb; extra jsonb; extra_id jsonb;
  item_id text; item_size text; category text; item_name text; unit_price integer;
  qty integer; item_count integer := 0; subtotal_amount integer := 0;
  fee integer; total_amount integer; options jsonb; checked_lines jsonb := '[]'::jsonb;
  existing public.orders%rowtype; new_order_id uuid;
begin
  if p_request_id is null or p_fulfillment is null or p_fulfillment not in ('delivery','pickup')
     or p_expected_total is null or p_expected_total < 1 or p_expected_total > 1100000
     or p_items is null or jsonb_typeof(p_items) <> 'array' then
     raise exception using errcode='22023', message='INVALID_ORDER';
  end if;
  if jsonb_array_length(p_items) not between 1 and 20 or octet_length(p_items::text)>12000 then
     raise exception using errcode='22023', message='INVALID_ORDER';
  end if;
  -- Serializes demo writes, makes limits and idempotency race-safe.
  perform pg_advisory_xact_lock(1926122602);
  select * into existing from public.orders where request_id=p_request_id and is_demo;
  if found then
    if existing.total <> p_expected_total or existing.fulfillment <> p_fulfillment then
      raise exception using errcode='22023', message='REQUEST_MISMATCH';
    end if;
    return jsonb_build_object('order_id',existing.id,'total',existing.total,'status',existing.status,'is_demo',true);
  end if;
  if not exists (select 1 from public.restaurant_settings where id and demo_orders_enabled) then
     raise exception using errcode='22023', message='DEMO_CLOSED';
  end if;
  if (select count(*) from public.orders where is_demo and created_at > now()-interval '1 hour')>=40
     or (select count(*) from public.orders where is_demo)>=500 then
     raise exception using errcode='22023', message='DEMO_LIMIT';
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
  -- Fixed fictional identity: no user-entered names, phone numbers or addresses.
  insert into public.orders(customer_name,phone,delivery_address,fulfillment,subtotal,delivery_fee,discount,payment_method,is_demo,request_id)
  values('Demo Customer','00000000000',case when p_fulfillment='delivery' then 'Demo delivery address (not real)' else null end,
    p_fulfillment,subtotal_amount,fee,0,'cod',true,p_request_id)
  returning id into new_order_id;
  insert into public.order_items(order_id,menu_id,item_name,variant_size,extras,quantity,unit_price)
  select new_order_id,l->>'id',l->>'name',l->>'size',l->'extras',(l->>'qty')::integer,(l->>'price')::integer
    from jsonb_array_elements(checked_lines) l;
  return jsonb_build_object('order_id',new_order_id,'total',total_amount,'status','pending','is_demo',true);
end;
$$;
revoke all on function public.submit_demo_order(uuid,text,jsonb,integer) from PUBLIC,anon,authenticated;
grant execute on function public.submit_demo_order(uuid,text,jsonb,integer) to service_role;

-- A signed-in user may read only their own profile. Staff access is based
-- on owner-provisioned database rows, not user-editable JWT metadata.
grant select on public.profiles to authenticated;
create policy own_profile_read on public.profiles for select to authenticated using ((select auth.uid())=user_id);
grant select on public.orders,public.order_items to authenticated;
create policy staff_orders_read on public.orders for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.active and p.role in ('owner','manager','staff')));
create policy staff_items_read on public.order_items for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.active and p.role in ('owner','manager','staff')));
grant update(status) on public.orders to authenticated;
create policy staff_orders_status on public.orders for update to authenticated
using (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.active and p.role in ('owner','manager','staff')))
with check (exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and p.active and p.role in ('owner','manager','staff')));

-- Even by calling REST directly, an authorized staff user cannot skip or
-- reverse order stages or modify financial/contact columns.
create function public.enforce_order_status_transition() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if new.status is distinct from old.status then
  if not (
    (old.status='pending' and new.status in ('confirmed','cancelled')) or
    (old.status='confirmed' and new.status in ('preparing','cancelled')) or
    (old.status='preparing' and new.status in ('ready','cancelled')) or
    (old.status='ready' and ((old.fulfillment='delivery' and new.status='out_for_delivery') or
      (old.fulfillment='pickup' and new.status='delivered') or new.status='cancelled')) or
    (old.status='out_for_delivery' and new.status in ('delivered','cancelled'))
  ) then raise exception using errcode='22023', message='INVALID_STATUS_TRANSITION'; end if;
  new.status_updated_at:=now();
 end if;
 return new;
end;
$$;
revoke all on function public.enforce_order_status_transition() from PUBLIC,anon,authenticated;
create trigger check_order_status_transition before update of status on public.orders for each row execute function public.enforce_order_status_transition();
commit;
