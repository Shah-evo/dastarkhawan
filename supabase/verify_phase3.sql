-- Read-only access checks. Expected: false, false, true, false, true, false.
select has_function_privilege('anon','public.submit_demo_order(uuid,text,jsonb,integer)','EXECUTE') as anon_rpc,
 has_function_privilege('authenticated','public.submit_demo_order(uuid,text,jsonb,integer)','EXECUTE') as authenticated_rpc,
 has_function_privilege('service_role','public.submit_demo_order(uuid,text,jsonb,integer)','EXECUTE') as service_rpc,
 has_table_privilege('anon','public.orders','SELECT,INSERT,UPDATE,DELETE') as anon_orders,
 has_column_privilege('authenticated','public.orders','status','UPDATE') as signed_in_status_column,
 has_column_privilege('authenticated','public.orders','total','UPDATE') as signed_in_total_write;
-- Transactional sample (adjust expected price if your catalogue changed);
-- rollback leaves no additional rows.
begin;
set local role service_role;
select public.submit_demo_order('cc2b5aad-cb0a-4645-a7fa-e02f15612345','delivery',
 '[{"id":"pizza-fajita","size":"Medium","qty":2,"extraIds":["cheese"]},{"id":"deal-zinger-duo","size":null,"qty":1,"extraIds":[]}]',3520);
select public.submit_demo_order('cc2b5aad-cb0a-4645-a7fa-e02f15612345','delivery',
 '[{"id":"pizza-fajita","size":"Medium","qty":2,"extraIds":["cheese"]},{"id":"deal-zinger-duo","size":null,"qty":1,"extraIds":[]}]',3520);
select o.total,o.subtotal,o.delivery_fee,o.is_demo,
 (select count(*) from public.order_items i where i.order_id=o.id) as lines,
 (select count(*) from public.orders where request_id=o.request_id) as orders_for_request
 from public.orders o where o.request_id='cc2b5aad-cb0a-4645-a7fa-e02f15612345';
rollback;
