-- Isolated rollback-only verification. Never uses actual merchant credentials.
begin;
do $$
declare item jsonb; product jsonb; price int; req uuid:=gen_random_uuid(); receipt jsonb;
 oid uuid; pid uuid; code uuid; basket text; payload jsonb; retry jsonb;
begin
 if exists(select 1 from public.restaurant_settings where id and (accepting_orders or online_payments_enabled or payfast_enabled)) then raise exception 'Run only on closed staging/portfolio';end if;
 select value into strict product from jsonb_array_elements(public.get_public_menu()->'products') where value->>'category'<>'pizza' limit 1;
 price:=(product->>'price')::int;
 item:=jsonb_build_array(jsonb_build_object('id',product->>'id','size',null,'qty',1,'extraIds','[]'::jsonb));
 update public.restaurant_settings set accepting_orders=true,online_payments_enabled=true where id;
 begin
  perform public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','payfast_sandbox');
  raise exception 'PayFast gate failed';
 exception when sqlstate '22023' then if sqlerrm<>'ONLINE_PAYMENT_CLOSED' then raise;end if;end;
 update public.restaurant_settings set payfast_enabled=true where id;
 receipt:=public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','payfast_sandbox');
 oid:=(receipt->>'order_id')::uuid;pid:=(receipt->>'payment_id')::uuid;code:=(receipt->>'tracking_code')::uuid;basket:=replace(oid::text,'-','');
 if receipt->>'payment_status'<>'unpaid' then raise exception 'Expected unpaid';end if;
 begin
  perform public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','safepay_sandbox');
  raise exception 'Provider switch allowed';
 exception when sqlstate '22023' then if sqlerrm<>'REQUEST_MISMATCH' then raise;end if;end;
 if not public.claim_payment_session(pid,'payfast_sandbox') or public.claim_payment_session(pid,'payfast_sandbox') then raise exception 'Provider session claimed twice';end if;
 payload:=jsonb_build_object('action','isolated-test','fields',jsonb_build_object('BASKET_ID',basket,'TXNAMT',price::text,'CURRENCY_CODE','PKR'));
 if not public.finish_payfast_session(pid,'payfast_sandbox',basket,payload) then raise exception 'Session not saved';end if;
 retry:=public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','payfast_sandbox');
 if retry->>'payment_id'<>pid::text or retry->>'payfast_ready'<>'true' then raise exception 'Retry did not recover original session';end if;
 if public.track_order(code)->>'payfast_ready'<>'true' then raise exception 'Session not advertised';end if;
 if public.take_payfast_session(code,'payfast_production') is not null then raise exception 'Wrong environment allowed';end if;
 if public.take_payfast_session(code,'payfast_sandbox') is distinct from payload then raise exception 'First read failed';end if;
 if public.take_payfast_session(code,'payfast_sandbox') is not null or public.track_order(code)->>'payfast_ready'<>'false' then raise exception 'Session reused';end if;
 if public.confirm_online_payment('payfast_sandbox',basket,price,'PKR') or public.confirm_payfast_payment('payfast_sandbox',basket,'test-txn',price+1,'PKR') or public.confirm_payfast_payment('payfast_production',basket,'test-txn',price,'PKR') or public.confirm_payfast_payment('payfast_sandbox',basket,'test-txn',price,'USD') then raise exception 'Wrong gateway or amount allowed';end if;
 begin
  update public.orders set status='confirmed' where id=oid;
  raise exception 'Unpaid order released';
 exception when sqlstate '22023' then if sqlerrm<>'PAYMENT_NOT_VERIFIED' then raise;end if;end;
 if not public.confirm_payfast_payment('payfast_sandbox',basket,'test-txn',price,'PKR') or not public.confirm_payfast_payment('payfast_sandbox',basket,'test-txn',price,'PKR') or public.confirm_payfast_payment('payfast_sandbox',basket,'different-txn',price,'PKR') then raise exception 'Confirmation/replay failed';end if;
 update public.orders set status='confirmed' where id=oid;
 if (select status from public.orders where id=oid)<>'confirmed' then raise exception 'Verified order not released';end if;
 if has_function_privilege('anon','public.take_payfast_session(uuid,text)','execute') or has_function_privilege('authenticated','public.confirm_payfast_payment(text,text,text,integer,text)','execute') or has_table_privilege('authenticated','public.payments','select') then raise exception 'Payment privilege leak';end if;
end $$;
select 'PASS: database gate, provider idempotency, one-time checkout, exact PKR verification, replay, unpaid hold, safe privileges' as result;
rollback;
