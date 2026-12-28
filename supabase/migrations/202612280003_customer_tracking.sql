-- Phase 5: private bearer tracking codes, without public order-table access.
begin;
alter table public.orders add column tracking_code uuid not null default gen_random_uuid();
alter table public.orders add constraint orders_tracking_code_key unique(tracking_code);
-- Existing staff column grants are deliberately unchanged. Neither browser role
-- can read or modify the private tracking code; only checkout returns it.
revoke select(tracking_code), update(tracking_code), insert(tracking_code)
 on public.orders from public, anon, authenticated;

-- Reuse the existing locked, validated, idempotent checkout implementation.
-- The same order (including a retry) always returns the same generated code.
create function public.submit_order_with_tracking(
 p_request_id uuid, p_fulfillment text, p_items jsonb, p_expected_total integer,
 p_customer_name text, p_phone text, p_address text, p_notes text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare receipt jsonb; code uuid;
begin
 receipt := public.submit_order(p_request_id,p_fulfillment,p_items,p_expected_total,
                                p_customer_name,p_phone,p_address,p_notes);
 select o.tracking_code into strict code
 from public.orders o where o.id=(receipt->>'order_id')::uuid;
 return receipt || jsonb_build_object('tracking_code',code);
end;
$$;
revoke all on function public.submit_order_with_tracking(uuid,text,jsonb,integer,text,text,text,text)
 from public, anon, authenticated;
grant execute on function public.submit_order_with_tracking(uuid,text,jsonb,integer,text,text,text,text)
 to service_role;

-- One indexed, read-only lookup by unguessable code; no customer or payment details.
-- Missing and expired tokens both return null. Orders remain subject to staff RLS.
create function public.track_order(p_tracking_code uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
 select jsonb_build_object('status',o.status,'fulfillment',o.fulfillment,
    'created_at',o.created_at,'status_updated_at',o.status_updated_at)
 from public.orders o
 where o.tracking_code=p_tracking_code
   and o.created_at > now()-interval '30 days';
$$;
revoke all on function public.track_order(uuid) from public, anon, authenticated;
grant execute on function public.track_order(uuid) to service_role;
commit;
