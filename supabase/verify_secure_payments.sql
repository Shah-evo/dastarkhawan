-- Run only on a staging database or in an explicitly authorized rollback-only test.
-- All order and payment fixtures and configuration changes are rolled back.
begin;
do $$
declare
 item jsonb; product jsonb; price integer; item_size text;
 req uuid:=gen_random_uuid(); receipt jsonb; retry_receipt jsonb; pid uuid; oid uuid;
 reference text:='track_'||gen_random_uuid()::text; v text; verified boolean;
begin
 select value into strict product from jsonb_array_elements(public.get_public_menu()->'products') where value->>'category'<>'pizza' limit 1;
 price:=(product->>'price')::integer;
 item:=jsonb_build_array(jsonb_build_object('id',product->>'id','size',null,'qty',1,'extraIds','[]'::jsonb));
 -- Existing disabled state must reject online orders.
 begin
  perform public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','safepay_sandbox');
  raise exception 'Disabled payment gate failed';
 exception when sqlstate '22023' then if sqlerrm<>'ONLINE_PAYMENT_CLOSED' then raise;end if;end;
 update public.restaurant_settings set accepting_orders=true,online_payments_enabled=true where id;
 receipt:=public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','safepay_sandbox');
 oid:=(receipt->>'order_id')::uuid;pid:=(receipt->>'payment_id')::uuid;
 if receipt->>'payment_status'<>'unpaid' then raise exception 'Expected unpaid';end if;
 retry_receipt:=public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'online','safepay_sandbox');
 if retry_receipt->>'payment_id'<>pid::text or (select count(*) from public.payments where order_id=oid)<>1 then raise exception 'Duplicate payment';end if;
 begin
  perform public.submit_payment_order(req,'pickup',item,price,'Rollback Test','03990000001',null,null,'cod',null);
  raise exception 'Payment method retry mismatch allowed';
 exception when sqlstate '22023' then if sqlerrm<>'REQUEST_MISMATCH' then raise;end if;end;
 begin
  update public.orders set status='confirmed' where id=oid;
  raise exception 'Unpaid status advancement allowed';
 exception when sqlstate '22023' then if sqlerrm<>'PAYMENT_NOT_VERIFIED' then raise;end if;end;
 if not public.claim_payment_session(pid,'safepay_sandbox') or public.claim_payment_session(pid,'safepay_sandbox') then raise exception 'Session claim failed';end if;
 if not public.finish_payment_session(pid,'safepay_sandbox',reference,'https://sandbox.api.getsafepay.com/checkout/pay?beacon='||reference) then raise exception 'Session recording failed';end if;
 if public.confirm_online_payment('safepay_production',reference,price,'PKR') or public.confirm_online_payment('safepay_sandbox',reference,price+1,'PKR') or public.confirm_online_payment('safepay_sandbox',reference,price,'USD') then raise exception 'Mismatch payment accepted';end if;
 if not public.confirm_online_payment('safepay_sandbox',reference,price,'PKR') or not public.confirm_online_payment('safepay_sandbox',reference,price,'PKR') then raise exception 'Verification/replay failed';end if;
 select payment_status into v from public.orders where id=oid;
 if v<>'verified' then raise exception 'Payment state not updated';end if;
 if public.track_order((receipt->>'tracking_code')::uuid)->>'checkout_url' is not null then raise exception 'Paid session still exposed';end if;
 update public.orders set status='confirmed' where id=oid;
 if (select status from public.orders where id=oid)<>'confirmed' then raise exception 'Verified order not released';end if;
 raise notice 'PASS: disabled gate, duplicate order, method mismatch, unpaid status lock, single session, provider/amount/currency mismatch, verification and replay, paid link removal, verified order release';
end $$;
rollback;
