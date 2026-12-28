-- Phase 7: opt-in Safepay hosted checkout. No order/payment rows created by migration.
begin;
alter table public.restaurant_settings add column online_payments_enabled boolean not null default false;
grant select(online_payments_enabled) on public.restaurant_settings to anon, authenticated;
alter table public.orders add column payment_status text not null default 'not_applicable'
 check(payment_status in ('not_applicable','unpaid','verified','review'));
-- Existing payment workflows are not migrated automatically.
do $$begin
 if exists(select 1 from public.orders where payment_method='online') or exists(select 1 from public.payments) then
   raise exception 'Existing online payments require reconciliation before migration';
 end if;
end$$;
alter table public.orders add constraint order_payment_consistency check (
 (payment_method='cod' and payment_status='not_applicable') or
 (payment_method='online' and payment_status in ('unpaid','verified','review')));
alter table public.orders add column payment_verified_at timestamptz;
grant select(payment_status,payment_verified_at) on public.orders to authenticated;
alter table public.payments add column session_state text not null default 'reserved'
 check(session_state in ('reserved','creating','created','review'));
alter table public.payments add column checkout_url text;
alter table public.payments add column verified_at timestamptz;
create unique index payments_one_per_order_idx on public.payments(order_id);
-- No direct payment-table access by web users: only service role reads or writes.
revoke all on public.payments from public,anon,authenticated;
grant all on public.payments to service_role;

-- Preserve original transition logic, additionally holding unpaid online orders.
create or replace function public.enforce_order_status_transition()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status then
  if old.payment_method='online' and old.payment_status<>'verified' then
   raise exception using errcode='22023',message='PAYMENT_NOT_VERIFIED';
  end if;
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
end;$$;

-- Atomic order + payment reservation, preserving original price validation and
-- per-request lock. An idempotency key cannot be reused to switch methods.
create function public.submit_payment_order(p_request_id uuid,p_fulfillment text,p_items jsonb,
 p_expected_total integer,p_customer_name text,p_phone text,p_address text,p_notes text,
 p_payment_method text,p_provider text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb; existing public.orders%rowtype; pay public.payments%rowtype; oid uuid;
begin
 if p_request_id is null or p_payment_method is null or p_payment_method not in ('cod','online')
 or (p_payment_method='online' and coalesce(p_provider,'') not in ('safepay_sandbox','safepay_production'))
 or (p_payment_method='cod' and p_provider is not null) then
  raise exception using errcode='22023',message='INVALID_ORDER'; end if;
 perform pg_advisory_xact_lock(35101,hashtext(p_request_id::text));
 select * into existing from public.orders where request_id=p_request_id;
 if found and existing.payment_method<>p_payment_method then
  raise exception using errcode='22023',message='REQUEST_MISMATCH';
 end if;
 if p_payment_method='online' and not exists(select 1 from public.restaurant_settings
    where id and online_payments_enabled and accepting_orders) then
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
  'session_state',pay.session_state,'checkout_url',case when pay.status='pending' then pay.checkout_url else null end);
end;$$;

-- Only a single worker may create the provider session. Never auto-retry an
-- ambiguous provider request: reconcile it in the gateway dashboard first.
create function public.claim_payment_session(p_payment_id uuid,p_provider text)
returns boolean language sql security invoker set search_path='' as $$
 with claimed as (update public.payments set session_state='creating'
  where id=p_payment_id and provider=p_provider and status='pending' and session_state='reserved'
  returning id) select exists(select 1 from claimed);
$$;
create function public.finish_payment_session(p_payment_id uuid,p_provider text,p_tracker text,p_url text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_tracker is null or p_tracker !~ '^track_[A-Za-z0-9-]{1,100}$' or p_url is null or length(p_url)>4096
 or not ((p_provider='safepay_sandbox' and p_url like 'https://sandbox.api.getsafepay.com/checkout/pay?%')
 or (p_provider='safepay_production' and p_url like 'https://getsafepay.com/checkout/pay?%')) then
  raise exception using errcode='22023',message='INVALID_PROVIDER_SESSION';end if;
 update public.payments set provider_reference=p_tracker,checkout_url=p_url,session_state='created'
 where id=p_payment_id and provider=p_provider and status='pending' and session_state='creating';
 return found;
end;$$;
create function public.review_payment_session(p_payment_id uuid,p_provider text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare oid uuid;
begin
 update public.payments set session_state='review' where id=p_payment_id and provider=p_provider
 and status='pending' and session_state='creating' returning order_id into oid;
 if not found then return false;end if;
 update public.orders set payment_status='review' where id=oid and payment_status='unpaid';
 return true;
end;$$;
-- Server-to-server confirmation only. Lock payment row and verify exact amount,
-- provider/environment, unique tracker and linked order before marking paid.
create function public.confirm_online_payment(p_provider text,p_tracker text,p_amount integer,p_currency text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare pay public.payments%rowtype; o public.orders%rowtype;
begin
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

create or replace function public.track_order(p_tracking_code uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('status',o.status,'fulfillment',o.fulfillment,
 'created_at',o.created_at,'status_updated_at',o.status_updated_at,
 'payment_method',o.payment_method,'payment_status',o.payment_status,
 'checkout_url',case when o.payment_status='unpaid' and p.status='pending' and p.session_state='created'
  and exists(select 1 from public.restaurant_settings where id and online_payments_enabled and accepting_orders)
  then p.checkout_url else null end)
 from public.orders o left join public.payments p on p.order_id=o.id
 where o.tracking_code=p_tracking_code and o.created_at>now()-interval '30 days';
$$;
-- Owners and managers can see reconciliation records without checkout URLs.
create function public.get_payment_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce((select public.can_manage_menu()),false) then raise exception using errcode='42501',message='MANAGER_ACCESS_REQUIRED';end if;
 return jsonb_build_object('enabled',(select online_payments_enabled from public.restaurant_settings where id),
 'verified_count',(select count(*) from public.payments where status='verified' and provider='safepay_production'),
 'verified_value',(select coalesce(sum(amount),0) from public.payments where status='verified' and provider='safepay_production'),
 'awaiting_count',(select count(*) from public.payments where status='pending'),
 'records',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
   select order_id,provider,provider_reference,amount,currency,status,session_state,created_at,verified_at
   from public.payments order by created_at desc limit 100)r),'[]'::jsonb));
end;$$;
revoke all on function public.get_payment_summary() from public,anon,authenticated;
grant execute on function public.get_payment_summary() to authenticated;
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
 'accepting_orders',coalesce((select s.accepting_orders from public.restaurant_settings s where s.id),false)
);
$$;
revoke all on function public.get_public_menu() from PUBLIC, anon, authenticated;
grant execute on function public.get_public_menu() to anon, authenticated, service_role;

create or replace function public.get_order_alert_summary(p_window_start timestamptz default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
 start_at timestamptz:=coalesce(p_window_start,now()-interval '24 hours');
 pending_count bigint; placed_count bigint;
begin
 if not exists(select 1 from public.profiles p where p.user_id=(select auth.uid())
   and p.active and p.role in ('owner','manager','staff')) then
   raise exception using errcode='42501',message='STAFF_ACCESS_REQUIRED';
 end if;
 if not isfinite(start_at) or start_at>now() or start_at<now()-interval '72 hours' then
   raise exception using errcode='22023',message='INVALID_ALERT_WINDOW';
 end if;
 select count(*) into pending_count from public.orders where status='pending' and (payment_method='cod' or payment_status='verified');
 select count(*) into placed_count from public.orders where (payment_method='cod' and created_at>=start_at) or (payment_method='online' and payment_status='verified' and payment_verified_at>=start_at);
 return jsonb_build_object('window_start',start_at,'pending_count',pending_count,
   'placed_count',placed_count);
end;
$$;
revoke all on function public.get_order_alert_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.get_order_alert_summary(timestamptz) to authenticated;


revoke all on function public.submit_payment_order(uuid,text,jsonb,integer,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_payment_order(uuid,text,jsonb,integer,text,text,text,text,text,text) to service_role;

revoke all on function public.claim_payment_session(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_payment_session(uuid,text) to service_role;

revoke all on function public.finish_payment_session(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_payment_session(uuid,text,text,text) to service_role;

revoke all on function public.review_payment_session(uuid,text) from public,anon,authenticated;
grant execute on function public.review_payment_session(uuid,text) to service_role;

revoke all on function public.confirm_online_payment(text,text,integer,text) from public,anon,authenticated;
grant execute on function public.confirm_online_payment(text,text,integer,text) to service_role;

revoke all on function public.track_order(uuid) from public,anon,authenticated;
grant execute on function public.track_order(uuid) to service_role;

commit;
