-- Rollback-only integration test. Use an empty isolated staging project.
begin;
set local statement_timeout='40s';
create temporary table phase6_results(label text,passed boolean);
grant all on phase6_results to authenticated,anon;
create temporary table phase6_owner(uid uuid);
insert into phase6_owner select user_id from public.profiles where active and role='owner' limit 1;
do $$ begin
 if not exists(select 1 from phase6_owner) then raise exception 'Active owner required';end if;
 if exists(select 1 from public.orders) then raise exception 'Run on isolated empty staging database';end if;
 if exists(select 1 from public.restaurant_contacts where public_phone is not null or whatsapp_phone is not null or public_email is not null or public_address is not null) then raise exception 'Run on staging with blank contacts';end if;
end $$;
-- Synthetic data only in the test transaction, including over 100 rows.
insert into public.orders(customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method,created_at)
select 'Communication QA','+92399'||lpad(i::text,7,'0'),'pickup',
 case when i<=105 then 'pending' else 'cancelled' end,180,0,0,'cod',
 case when i=107 then now()-interval '3 days' else now()-interval '2 hours' end
 from generate_series(1,107) i;
select set_config('request.jwt.claim.sub',(select uid::text from phase6_owner),true);
select set_config('request.jwt.claims',jsonb_build_object('sub',(select uid::text from phase6_owner),'role','authenticated')::text,true);
set local role authenticated;
do $$
declare j jsonb;
begin
 j:=public.get_order_alert_summary(null);
 if (j->>'pending_count')::int<>105 or (j->>'placed_count')::int<>106 or
   (select count(*) from jsonb_object_keys(j))<>3 then raise exception 'Full alert counts or data projection incorrect';end if;
 insert into phase6_results values('owner counts across more than 100 orders; no customer details',true);
 update public.restaurant_contacts set public_phone='+923990000001',whatsapp_phone='+923990000002',public_email='qa@example.com',public_address='Temporary QA business address' where id;
 if not found then raise exception 'Owner cannot save contacts';end if;
 begin
  update public.restaurant_contacts set public_phone='javascript:bad' where id;
  raise exception 'Invalid phone accepted';
 exception when check_violation then null;
 end;
 begin
  update public.restaurant_contacts set public_email='qa@example.com?subject=bad' where id;
  raise exception 'Invalid email accepted';
 exception when check_violation then null;
 end;
 insert into phase6_results values('owner publication and invalid contact rejection',true);
end $$;
reset role;
-- A new order arrives after the initial baseline; previous fixed window includes it.
insert into public.orders(customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method)
values('Communication QA','+923990008888','pickup','pending',180,0,0,'cod');
update public.profiles set role='manager' where user_id=(select uid from phase6_owner);
set local role authenticated;
do $$
declare j jsonb;
begin
 j:=public.get_order_alert_summary(now()-interval '24 hours');
 if (j->>'placed_count')::int<>107 or (j->>'pending_count')::int<>106 then raise exception 'Manager did not get new arrival';end if;
 update public.restaurant_contacts set public_address='Temporary manager QA address' where id;
 if not found then raise exception 'Manager cannot update';end if;
 insert into phase6_results values('manager alerts and contact settings',true);
end $$;
reset role;
update public.profiles set role='staff' where user_id=(select uid from phase6_owner);
set local role authenticated;
do $$
declare j jsonb; changed integer;
begin
 j:=public.get_order_alert_summary(null);
 if (j->>'pending_count')::int<>106 then raise exception 'Staff cannot get alert summary';end if;
 update public.restaurant_contacts set public_phone='+923990000003' where id;
 get diagnostics changed=row_count;
 if changed<>0 then raise exception 'Staff changed published business contact';end if;
 if (select public_phone from public.restaurant_contacts where id)<> '+923990000001' then raise exception 'Staff changed phone';end if;
 insert into phase6_results values('staff can view alert summary but cannot publish contacts',true);
end $$;
reset role;
update public.profiles set active=false where user_id=(select uid from phase6_owner);
set local role authenticated;
do $$
begin
 begin
  perform public.get_order_alert_summary(null);
  raise exception 'Inactive account obtained alert data';
 exception when insufficient_privilege then null;
 end;
 insert into phase6_results values('inactive staff blocked',true);
end $$;
reset role;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated')::text,true);
set local role authenticated;
do $$
begin
 begin
  perform public.get_order_alert_summary(null);
  raise exception 'Unassigned account obtained alert data';
 exception when insufficient_privilege then null;
 end;
 insert into phase6_results values('unassigned authenticated account blocked',true);
end $$;
reset role;
set local role anon;
do $$
begin
 if not exists(select 1 from public.restaurant_contacts where public_phone='+923990000001' and public_email='qa@example.com') then raise exception 'Published public contacts unavailable';end if;
 begin
  perform public.get_order_alert_summary(null);
  raise exception 'Anonymous call unexpectedly allowed';
 exception when insufficient_privilege then null;
 end;
 if has_column_privilege('anon','public.restaurant_contacts','public_phone','UPDATE') then raise exception 'Anonymous update granted';end if;
 insert into phase6_results values('anonymous reads only explicitly published business contacts; no staff alerts',true);
end $$;
reset role;
select * from phase6_results;
rollback;
