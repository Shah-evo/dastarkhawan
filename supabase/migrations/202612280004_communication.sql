-- Phase 6: public business contact settings and restricted staff alert summary.
begin;
create table public.restaurant_contacts (
 id boolean primary key default true check (id),
 public_phone text check (public_phone is null or public_phone ~ '^[+][1-9][0-9]{7,14}$'),
 whatsapp_phone text check (whatsapp_phone is null or whatsapp_phone ~ '^[+][1-9][0-9]{7,14}$'),
 public_address text check (public_address is null or (length(btrim(public_address)) between 3 and 250 and public_address !~ '[[:cntrl:]]')),
 public_email text check (public_email is null or
   (length(public_email) <= 254 and public_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,63}$'))
);
-- Only explicitly published business details go here; no customer/staff data.
insert into public.restaurant_contacts(id) values (true);
alter table public.restaurant_contacts enable row level security;
revoke all on public.restaurant_contacts from public, anon, authenticated;
grant select on public.restaurant_contacts to anon, authenticated;
grant update(public_phone,whatsapp_phone,public_email,public_address) on public.restaurant_contacts to authenticated;
grant all on public.restaurant_contacts to service_role;
create policy "public_business_contacts_read" on public.restaurant_contacts
 for select to anon, authenticated using (true);
create policy "manager_business_contacts_edit" on public.restaurant_contacts
 for update to authenticated
 using ((select public.can_manage_menu()))
 with check ((select public.can_manage_menu()));

-- Read-only exact counts from the existing orders table rather than the latest
-- 100-row admin order list. Retain an overlapping, server-clock-based start
-- for an active session so additions can be detected without using client time.
create function public.get_order_alert_summary(p_window_start timestamptz default null)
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
 select count(*) into pending_count from public.orders where status='pending';
 select count(*) into placed_count from public.orders where created_at>=start_at;
 return jsonb_build_object('window_start',start_at,'pending_count',pending_count,
   'placed_count',placed_count);
end;
$$;
revoke all on function public.get_order_alert_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.get_order_alert_summary(timestamptz) to authenticated;
commit;
