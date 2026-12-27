-- Run against an isolated staging database; transaction always rolls back.
-- A single session evaluates the real RPC 500 times, not 500 concurrent connections.
begin;
set local statement_timeout='60s';
create temporary table phase35_test_results(label text, value text);
grant all on phase35_test_results to service_role;
set local role service_role;
do $$
declare
  items jsonb:='[{"id":"side-fries","size":null,"extraIds":[],"qty":1}]';
  cost integer; req uuid; first_req uuid; first_id uuid; result jsonb;
  started timestamptz:=clock_timestamp(); i int; rejected boolean:=false; count_before integer;
  phone_prefix text:='+92399';
begin
  select (p->>'price')::integer into cost from jsonb_array_elements(public.get_public_menu()->'products') p where p->>'id'='side-fries';
  if cost is null then raise exception 'Test product unavailable'; end if;
  select count(*) into count_before from public.orders;
  if exists(select 1 from public.orders where phone like phone_prefix||'%') then raise exception 'Synthetic number range already has orders'; end if;
  begin
    perform public.submit_order(gen_random_uuid(),'pickup',items,cost,'Load Verification',phone_prefix||'0000001',null,null);
    raise exception 'Closed checkout unexpectedly accepted';
  exception when sqlstate '22023' then if sqlerrm<>'ORDERING_CLOSED' then raise; end if;
  end;
  update public.restaurant_settings set accepting_orders=true where id;
  for i in 1..500 loop
    req:=gen_random_uuid();
    result:=public.submit_order(req,'pickup',items,cost,'Load Verification',phone_prefix||lpad(i::text,7,'0'),null,null);
    if (result->>'total')::int<>cost or result->>'status'<>'pending' then raise exception 'Invalid confirmation';end if;
    if i=1 then first_req:=req;first_id:=(result->>'order_id')::uuid;end if;
  end loop;
  if (select count(*) from public.orders)<>count_before+500 then raise exception 'Missing orders';end if;
  if (select count(*) from public.order_items i join public.orders o on o.id=i.order_id where o.phone like phone_prefix||'%')<>500 then raise exception 'Missing order items';end if;
  insert into phase35_test_results values('500 real RPC orders in one rolled-back session','500 accepted');
  insert into phase35_test_results values('elapsed milliseconds',round(extract(epoch from clock_timestamp()-started)*1000)::text);
  result:=public.submit_order(first_req,'pickup',items,cost,'Load Verification',phone_prefix||'0000001',null,null);
  if (result->>'order_id')::uuid<>first_id then raise exception 'Retry created a duplicate';end if;
  begin
    perform public.submit_order(first_req,'pickup',items,cost,'Different Customer',phone_prefix||'0000001',null,null);
    raise exception 'Idempotency mismatch accepted';
  exception when sqlstate '22023' then if sqlerrm<>'REQUEST_MISMATCH' then raise;end if;
  end;
  for i in 1..4 loop
    perform public.submit_order(gen_random_uuid(),'pickup',items,cost,'Load Verification',phone_prefix||'0000001',null,null);
  end loop;
  begin
    perform public.submit_order(gen_random_uuid(),'pickup',items,cost,'Load Verification',phone_prefix||'0000001',null,null);
    raise exception 'Exceeded phone limit';
  exception when sqlstate '22023' then if sqlerrm<>'ORDER_RATE_LIMIT' then raise;end if;
  end;
  begin
    perform public.submit_order(gen_random_uuid(),'pickup',items,cost+1,'Load Verification',phone_prefix||'0000501',null,null);
    raise exception 'Tampered total accepted';
  exception when sqlstate '22023' then if sqlerrm<>'PRICE_CHANGED' then raise;end if;
  end;
  begin
    perform public.submit_order(gen_random_uuid(),'delivery',items,cost,'Load Verification','not-a-phone','x',null);
    raise exception 'Bad contact accepted';
  exception when sqlstate '22023' then if sqlerrm<>'INVALID_CONTACT' then raise;end if;
  end;
  insert into phase35_test_results values('idempotency, mismatch, phone throttling, repricing, contact, closed gate','PASS');
end $$;
reset role;
insert into phase35_test_results values
 ('anon cannot submit', (not has_function_privilege('anon','public.submit_order(uuid,text,jsonb,integer,text,text,text,text)','execute'))::text),
 ('authenticated cannot submit', (not has_function_privilege('authenticated','public.submit_order(uuid,text,jsonb,integer,text,text,text,text)','execute'))::text),
 ('anon cannot read orders', (not has_table_privilege('anon','public.orders','select'))::text),
 ('staff cannot read fingerprint', (not has_column_privilege('authenticated','public.orders','request_fingerprint','select'))::text);
select * from phase35_test_results;
rollback;
