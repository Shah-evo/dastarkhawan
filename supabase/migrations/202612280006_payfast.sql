-- Phase 7 extension: opt-in PayFast hosted payments. No live activation.
begin;
alter table public.restaurant_settings add column payfast_enabled boolean not null default false;
grant select(payfast_enabled) on public.restaurant_settings to anon,authenticated;
alter table public.payments add column checkout_payload jsonb;
alter table public.payments add column checkout_expires_at timestamptz;
alter table public.payments add column provider_transaction_id text;
create unique index payments_unique_gateway_transaction on public.payments(provider,provider_transaction_id) where provider_transaction_id is not null;

create or replace function public.submit_payment_order(p_request_id uuid,p_fulfillment text,p_items jsonb,
 p_expected_total integer,p_customer_name text,p_phone text,p_address text,p_notes text,
 p_payment_method text,p_provider text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb; existing public.orders%rowtype; pay public.payments%rowtype; oid uuid;
begin
 if p_request_id is null or p_payment_method is null or p_payment_method not in ('cod','online')
 or (p_payment_method='online' and coalesce(p_provider,'') not in ('safepay_sandbox','safepay_production','payfast_sandbox','payfast_production'))
 or (p_payment_method='cod' and p_provider is not null) then
  raise exception using errcode='22023',message='INVALID_ORDER'; end if;
 perform pg_advisory_xact_lock(35101,hashtext(p_request_id::text));
 select * into existing from public.orders where request_id=p_request_id;
 if found and existing.payment_method<>p_payment_method then
  raise exception using errcode='22023',message='REQUEST_MISMATCH';
 end if;
 if p_payment_method='online' and not exists(select 1 from public.restaurant_settings
    where id and online_payments_enabled and accepting_orders and (p_provider not like 'payfast_%' or payfast_enabled)) then
    raise exception using errcode='22023',message='ONLINE_PAYMENT_CLOSED';
 end if;
 receipt:=public.submit_order_with_tracking(p_request_id,p_fulfillment,p_items,p_expected_total,
    p_customer_name,p_phone,p_address,p_notes);
 oid:=(receipt->>'order_id')::uuid;
 if p_payment_method='cod' then
  return receipt||jsonb_build_object('payment_method','cod','payment_status','not_applicable');
 end if;
 if existing.id is null then
  update public.orders set payment_method='online',payment_status='unpaid' where id=oid;
  insert into public.payments(order_id,provider,provider_reference,amount,currency)
   values(oid,p_provider,'local:'||oid::text,(receipt->>'total')::integer,'PKR');
 end if;
 select * into strict pay from public.payments where order_id=oid;
 if pay.provider<>p_provider then raise exception using errcode='22023',message='REQUEST_MISMATCH';end if;
 return receipt||jsonb_build_object('payment_method','online','payment_status',
  (select payment_status from public.orders where id=oid),'payment_id',pay.id,
  'session_state',pay.session_state,'payfast_ready',coalesce(pay.provider like 'payfast_%' and pay.status='pending' and pay.session_state='created' and pay.checkout_payload is not null and pay.checkout_expires_at>now(),false),'checkout_url',case when pay.status='pending' then pay.checkout_url else null end);
end;$$;

create or replace function public.track_order(p_tracking_code uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('status',o.status,'fulfillment',o.fulfillment,
 'created_at',o.created_at,'status_updated_at',o.status_updated_at,
 'payment_method',o.payment_method,'payment_status',o.payment_status,
 'payfast_ready',coalesce(o.payment_status='unpaid' and p.provider like 'payfast_%' and p.status='pending' and p.session_state='created' and p.checkout_payload is not null and p.checkout_expires_at>now() and exists(select 1 from public.restaurant_settings where id and online_payments_enabled and payfast_enabled and accepting_orders),false),
 'checkout_url',case when o.payment_status='unpaid' and p.status='pending' and p.session_state='created'
  and exists(select 1 from public.restaurant_settings where id and online_payments_enabled and accepting_orders)
  then p.checkout_url else null end)
 from public.orders o left join public.payments p on p.order_id=o.id
 where o.tracking_code=p_tracking_code and o.created_at>now()-interval '30 days';
$$;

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
 'online_payments_enabled',coalesce((select s.online_payments_enabled from public.restaurant_settings s where s.id),false),
 'payfast_enabled',coalesce((select s.payfast_enabled from public.restaurant_settings s where s.id),false),
 'accepting_orders',coalesce((select s.accepting_orders from public.restaurant_settings s where s.id),false)
);
$$;

create or replace function public.get_payment_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce((select public.can_manage_menu()),false) then raise exception using errcode='42501',message='MANAGER_ACCESS_REQUIRED';end if;
 return jsonb_build_object('enabled',(select online_payments_enabled from public.restaurant_settings where id),
 'payfast_enabled',(select payfast_enabled from public.restaurant_settings where id),
 'verified_count',(select count(*) from public.payments where status='verified' and provider in ('safepay_production','payfast_production')),
 'verified_value',(select coalesce(sum(amount),0) from public.payments where status='verified' and provider in ('safepay_production','payfast_production')),
 'awaiting_count',(select count(*) from public.payments where status='pending'),
 'records',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
   select order_id,provider,provider_reference,provider_transaction_id,amount,currency,status,session_state,created_at,verified_at
   from public.payments order by created_at desc limit 100)r),'[]'::jsonb));
end;$$;

create or replace function public.confirm_online_payment(p_provider text,p_tracker text,p_amount integer,p_currency text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare pay public.payments%rowtype; o public.orders%rowtype;
begin
 if p_provider not in ('safepay_sandbox','safepay_production') then return false;end if;
 select * into pay from public.payments where provider=p_provider and provider_reference=p_tracker for update;
 if not found or pay.currency::text is distinct from p_currency or pay.amount is distinct from p_amount
  or pay.session_state<>'created' then return false;end if;
 select * into strict o from public.orders where id=pay.order_id for update;
 if o.payment_method<>'online' or o.total<>pay.amount then return false;end if;
 if pay.status='verified' then return o.payment_status='verified';end if;
 if pay.status<>'pending' or o.status<>'pending' or o.payment_status<>'unpaid' then return false;end if;
 update public.payments set status='verified',verified_at=now(),checkout_url=null where id=pay.id;
 update public.orders set payment_status='verified',payment_verified_at=now() where id=o.id;
 return true;
end;$$;
-- Store only a short-lived, provider-hosted POST session. No merchant secret or card data.
create function public.finish_payfast_session(p_payment_id uuid,p_provider text,p_basket text,p_payload jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_provider not in ('payfast_sandbox','payfast_production') or p_basket !~ '^[0-9a-f]{32}$'
 or jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>10000
 or p_payload->'fields'->>'BASKET_ID' is distinct from p_basket then return false;end if;
 update public.payments set provider_reference=p_basket,checkout_payload=p_payload,checkout_expires_at=now()+interval '10 minutes',session_state='created'
 where id=p_payment_id and provider=p_provider and status='pending' and session_state='creating'
 and replace(order_id::text,'-','')=p_basket and (p_payload->'fields'->>'TXNAMT')=amount::text
 and p_payload->'fields'->>'CURRENCY_CODE'='PKR';
 return found;
end;$$;
-- Consume the hosted form once. Do not issue another charge if a customer loses it.
create function public.take_payfast_session(p_tracking_code uuid,p_provider text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; pid uuid;
begin
 if p_provider not in ('payfast_sandbox','payfast_production') then return null;end if;
 select p.id,p.checkout_payload into pid,result from public.payments p join public.orders o on o.id=p.order_id
 where o.tracking_code=p_tracking_code and o.payment_status='unpaid' and o.status='pending'
 and p.provider=p_provider and p.status='pending' and p.session_state='created' and p.checkout_payload is not null
 and p.checkout_expires_at>now() and exists(select 1 from public.restaurant_settings where id and accepting_orders and online_payments_enabled and payfast_enabled)
 for update of p;
 if not found then return null;end if;
 update public.payments set checkout_payload=null where id=pid;
 return result;
end;$$;
-- Callback is only a trigger. Server must first obtain authenticated status details.
create function public.get_payfast_payment(p_provider text,p_basket text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('amount',amount,'currency',currency,'status',status,'transaction_id',provider_transaction_id)
 from public.payments where provider=p_provider and provider in ('payfast_sandbox','payfast_production')
 and provider_reference=p_basket and session_state='created' and status in ('pending','verified');
$$;
create function public.confirm_payfast_payment(p_provider text,p_basket text,p_transaction_id text,p_amount integer,p_currency text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare pay public.payments%rowtype; o public.orders%rowtype;
begin
 if p_provider not in ('payfast_sandbox','payfast_production') or p_transaction_id is null or p_transaction_id !~ '^[A-Za-z0-9_-]{1,128}$' then return false;end if;
 select * into pay from public.payments where provider=p_provider and provider_reference=p_basket for update;
 if not found or pay.amount is distinct from p_amount or pay.currency::text is distinct from p_currency or pay.session_state<>'created' then return false;end if;
 select * into strict o from public.orders where id=pay.order_id for update;
 if o.payment_method<>'online' or o.total<>pay.amount then return false;end if;
 if pay.status='verified' then return o.payment_status='verified' and pay.provider_transaction_id=p_transaction_id;end if;
 if pay.status<>'pending' or o.payment_status<>'unpaid' or o.status<>'pending' then return false;end if;
 update public.payments set status='verified',verified_at=now(),provider_transaction_id=p_transaction_id,checkout_payload=null,checkout_expires_at=null where id=pay.id;
 update public.orders set payment_status='verified',payment_verified_at=now() where id=o.id;
 return true;
 exception when unique_violation then return false;
end;$$;
revoke all on function public.finish_payfast_session(uuid,text,text,jsonb),public.take_payfast_session(uuid,text),public.get_payfast_payment(text,text),public.confirm_payfast_payment(text,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.finish_payfast_session(uuid,text,text,jsonb),public.take_payfast_session(uuid,text),public.get_payfast_payment(text,text),public.confirm_payfast_payment(text,text,text,integer,text) to service_role;
commit;
