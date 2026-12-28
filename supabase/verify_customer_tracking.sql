-- Run in an isolated staging database. All synthetic orders and settings roll back.
begin;
set local statement_timeout='30s';
create temporary table phase5_result(label text, passed boolean);
grant all on phase5_result to service_role;
set local role service_role;
do $$
declare
 items jsonb:='[{"id":"side-fries","size":null,"extraIds":[],"qty":1}]';
 cost integer; fee integer; req uuid:=gen_random_uuid();
 receipt jsonb; retry jsonb; other_receipt jsonb; track jsonb; code uuid; oid uuid; other_id uuid; other_code uuid;
begin
 select (p->>'price')::integer into cost from jsonb_array_elements(public.get_public_menu()->'products') p where p->>'id'='side-fries';
 select delivery_fee into fee from public.restaurant_settings where id;
 if cost is null then raise exception 'Test menu product unavailable'; end if;
 if exists(select 1 from public.orders where phone in ('+923990000601','+923990000602')) then raise exception 'Synthetic test number already exists';end if;
 update public.restaurant_settings set accepting_orders=true where id;
 receipt:=public.submit_order_with_tracking(req,'pickup',items,cost,'Tracking QA','+923990000601',null,null);
 retry:=public.submit_order_with_tracking(req,'pickup',items,cost,'Tracking QA','+923990000601',null,null);
 other_receipt:=public.submit_order_with_tracking(gen_random_uuid(),'delivery',items,cost+fee,'Tracking QA','+923990000602','QA-only delivery address',null);
 oid:=(receipt->>'order_id')::uuid;code:=(receipt->>'tracking_code')::uuid;
 other_id:=(other_receipt->>'order_id')::uuid;other_code:=(other_receipt->>'tracking_code')::uuid;
 if receipt is distinct from retry or code is null or code=other_code or code=oid or code=req then raise exception 'Tracking token is not unique or retry safe'; end if;
 insert into phase5_result values ('unique tracking code and retry preservation',true);
 track:=public.track_order(code);
 if track->>'status'<>'pending' or track->>'fulfillment'<>'pickup' or
    (select array_agg(key order by key) from jsonb_object_keys(track) key)<>array['created_at','fulfillment','status','status_updated_at'] then raise exception 'Tracking result or privacy projection invalid';end if;
 if public.track_order(oid) is not null or public.track_order(req) is not null or public.track_order(gen_random_uuid()) is not null then raise exception 'Non-tracking ID leaked order';end if;
 insert into phase5_result values ('private minimal projection and unknown code rejection',true);
 update public.orders set status='confirmed' where id=oid;
 update public.orders set status='preparing' where id=oid;
 if public.track_order(code)->>'status'<>'preparing' then raise exception 'Preparing not observable';end if;
 update public.orders set status='ready' where id=oid;
 if public.track_order(code)->>'status'<>'ready' then raise exception 'Pickup ready not observable';end if;
 update public.orders set status='delivered' where id=oid;
 if public.track_order(code)->>'status'<>'delivered' then raise exception 'Pickup completed not observable';end if;
 update public.orders set status='confirmed' where id=other_id;
 update public.orders set status='preparing' where id=other_id;
 update public.orders set status='ready' where id=other_id;
 update public.orders set status='out_for_delivery' where id=other_id;
 if public.track_order(other_code)->>'status'<>'out_for_delivery' then raise exception 'Dispatch not observable';end if;
 update public.orders set status='delivered' where id=other_id;
 if public.track_order(other_code)->>'status'<>'delivered' then raise exception 'Delivery not observable';end if;
 insert into phase5_result values ('pickup and delivery status progression',true);
 -- Additional order to verify cancellation without changing terminal orders.
 receipt:=public.submit_order_with_tracking(gen_random_uuid(),'pickup',items,cost,'Tracking QA','+923990000601',null,null);
 update public.orders set status='cancelled' where id=(receipt->>'order_id')::uuid;
 if public.track_order((receipt->>'tracking_code')::uuid)->>'status'<>'cancelled' then raise exception 'Cancellation not observable';end if;
 insert into phase5_result values ('cancelled order status',true);
 update public.orders set created_at=now()-interval '31 days' where id=oid;
 if public.track_order(code) is not null then raise exception 'Expired code still readable';end if;
 insert into phase5_result values ('30-day expiry',true);
end$$;
reset role;
do $$
begin
 if has_column_privilege('anon','public.orders','tracking_code','select') or
    has_column_privilege('authenticated','public.orders','tracking_code','select') or
    has_column_privilege('authenticated','public.orders','tracking_code','update') or
    has_function_privilege('anon','public.track_order(uuid)','execute') or
    has_function_privilege('authenticated','public.track_order(uuid)','execute') or
    has_function_privilege('anon','public.submit_order_with_tracking(uuid,text,jsonb,integer,text,text,text,text)','execute') or
    has_function_privilege('authenticated','public.submit_order_with_tracking(uuid,text,jsonb,integer,text,text,text,text)','execute') then
   raise exception 'Browser roles granted private tracking access';
 end if;
 insert into phase5_result values ('staff and anonymous denied direct token/lookup access',true);
end$$;
select * from phase5_result;
rollback;
