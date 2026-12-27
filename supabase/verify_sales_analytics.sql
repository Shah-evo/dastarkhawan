-- Rollback-only verification. Synthetic orders never persist.
-- A dedicated Supabase project with an owner/manager and no actual orders is expected.
begin;
set local lock_timeout='3s';
set local statement_timeout='40s';
create temporary table phase4_check(label text,value text);
grant all on phase4_check to authenticated;
do $$
declare owner_id uuid; base date:=(now() at time zone 'Asia/Karachi')::date-2;
  first_order uuid; second_order uuid; cancelled_order uuid; open_order uuid; before_order uuid;
begin
 if exists(select 1 from public.orders) then raise exception 'Use a dedicated empty staging database for verification'; end if;
 select user_id into owner_id from public.profiles where active and role='owner' limit 1;
 if owner_id is null then raise exception 'Owner profile missing';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 -- Include orders near the Karachi day boundary, delivery, pickup, discounts,
 -- cancelled/open orders and an order just before the requested date.
 insert into public.orders(created_at,customer_name,phone,fulfillment,delivery_address,status,subtotal,delivery_fee,discount,payment_method)
 values ((base::timestamp at time zone 'Asia/Karachi')+interval '1 minute','Analytics verification','+923990001001','delivery','Synthetic address','delivered',1000,100,50,'cod') returning id into first_order;
 insert into public.orders(created_at,customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method)
 values (((base+1)::timestamp at time zone 'Asia/Karachi')+interval '1 hour','Analytics verification','+923990001002','pickup','delivered',500,0,0,'cod') returning id into second_order;
 insert into public.orders(created_at,customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method)
 values ((base::timestamp at time zone 'Asia/Karachi')+interval '2 hours','Analytics verification','+923990001003','pickup','cancelled',600,0,0,'cod') returning id into cancelled_order;
 insert into public.orders(created_at,customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method)
 values ((base::timestamp at time zone 'Asia/Karachi')+interval '3 hours','Analytics verification','+923990001004','pickup','pending',900,0,0,'cod') returning id into open_order;
 insert into public.orders(created_at,customer_name,phone,fulfillment,status,subtotal,delivery_fee,discount,payment_method)
 values ((base::timestamp at time zone 'Asia/Karachi')-interval '1 minute','Analytics verification','+923990001005','pickup','delivered',999,0,0,'cod') returning id into before_order;
 insert into public.order_items(order_id,menu_id,item_name,quantity,unit_price) values
  (first_order,'verification-burger','Verification Burger',2,400),
  (first_order,'verification-fries','Verification Fries',1,200),
  (second_order,'verification-fries','Verification Fries',2,250),
  (cancelled_order,'verification-burger','Verification Burger',3,200),
  (open_order,'verification-burger','Verification Burger',3,300),
  (before_order,'verification-burger','Verification Burger',1,999);
end $$;
set local role authenticated;
do $$
declare base date:=(now() at time zone 'Asia/Karachi')::date-2; r jsonb; s jsonb;
begin
 r:=public.get_sales_analytics(base,base+2);s:=r->'summary';
 if (s->>'orders')::int<>4 or (s->>'completed')::int<>2 or (s->>'cancelled')::int<>1 or (s->>'open_orders')::int<>1
   or (s->>'sales')::int<>1550 or (s->>'average_order')::numeric<>775 or (s->>'merchandise')::int<>1500 or
   (s->>'delivery_fees')::int<>100 or (s->>'discounts')::int<>50 or (s->>'open_value')::int<>900 then
   raise exception 'Incorrect sales totals: %',s;
 end if;
 if jsonb_array_length(r->'daily')<>3 or (r->'daily'->0->>'sales')::int<>1050 or
   (r->'daily'->1->>'sales')::int<>500 or (r->'daily'->2->>'orders')::int<>0 then
   raise exception 'Incorrect Karachi date buckets';end if;
 if r->'top_items'->0->>'item_name'<>'Verification Fries' or
   (r->'top_items'->0->>'quantity')::int<>3 or (r->'top_items'->0->>'item_value')::int<>700 then
   raise exception 'Incorrect rankings';end if;
 if (select (x->>'orders')::int from jsonb_array_elements(r->'statuses') x where x->>'status'='cancelled')<>1 then raise exception 'Status distribution incorrect';end if;
 if (select (x->>'sales')::int from jsonb_array_elements(r->'fulfillment') x where x->>'fulfillment'='delivery')<>1050 then raise exception 'Fulfillment distribution incorrect';end if;
 if (public.get_sales_analytics(base+2,base+2)->'summary'->>'sales')::int<>0 then raise exception 'Empty range failed';end if;
 begin
  perform public.get_sales_analytics(base-366,base);
  raise exception 'Oversize range accepted';
 exception when sqlstate '22023' then null;end;
 insert into phase4_check values ('owner totals, date boundaries, rankings, status, fulfillment, empty range, validation','PASS');
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 begin
  perform public.get_sales_analytics(current_date-1,current_date-1);
  raise exception 'Unassigned account reached analytics';
 exception when sqlstate '42501' then null;end;
 insert into phase4_check values('unassigned account denied','PASS');
end $$;
reset role;
insert into phase4_check values('anonymous execute denied',(not has_function_privilege('anon','public.get_sales_analytics(date,date)','execute'))::text);
select * from phase4_check;
rollback;
