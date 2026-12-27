-- Phase 4: read-only owner/manager analytics. All values are integer PKR except averages.
-- Reports are based on order placement date (Asia/Karachi) and current order status.
-- Completed order value includes delivery and discounts; it is NOT payment reconciliation.
begin;
create index if not exists orders_created_at_idx on public.orders(created_at);
create or replace function public.get_sales_analytics(p_start date,p_end date)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare report jsonb;
begin
 if not coalesce(public.can_manage_menu(),false) then
   raise exception using errcode='42501',message='ANALYTICS_ACCESS_DENIED';
 end if;
 if p_start is null or p_end is null or p_end<p_start or (p_end-p_start)>365
    or p_end>(now() at time zone 'Asia/Karachi')::date then
   raise exception using errcode='22023',message='INVALID_REPORT_RANGE';
 end if;
 with scoped as materialized (
   select id,(created_at at time zone 'Asia/Karachi')::date as day,
          status,fulfillment,total,subtotal,delivery_fee,discount
   from public.orders
   where created_at >= (p_start::timestamp at time zone 'Asia/Karachi')
     and created_at < ((p_end+1)::timestamp at time zone 'Asia/Karachi')
 ), totals as (
   select count(*) as orders,
    count(*) filter(where status='delivered') as completed,
    count(*) filter(where status='cancelled') as cancelled,
    count(*) filter(where status not in ('delivered','cancelled')) as open_orders,
    coalesce(sum(total) filter(where status='delivered'),0) as sales,
    coalesce(sum(subtotal) filter(where status='delivered'),0) as merchandise,
    coalesce(sum(delivery_fee) filter(where status='delivered'),0) as delivery_fees,
    coalesce(sum(discount) filter(where status='delivered'),0) as discounts,
    coalesce(round(avg(total) filter(where status='delivered'),2),0) as average_order,
    coalesce(sum(total) filter(where status not in ('delivered','cancelled')),0) as open_value
   from scoped
 ), day_agg as (
   select day,count(*) as orders,count(*) filter(where status='delivered') as completed,
          coalesce(sum(total) filter(where status='delivered'),0) as sales
   from scoped group by day
 ), daily as (
   select p_start+n as day,coalesce(d.orders,0) as orders,
          coalesce(d.completed,0) as completed,coalesce(d.sales,0) as sales
   from generate_series(0,p_end-p_start) n left join day_agg d on d.day=p_start+n
 ), status_counts as (
   select s.status,count(o.id) as orders
   from (values ('pending'),('confirmed'),('preparing'),('ready'),('out_for_delivery'),('delivered'),('cancelled')) s(status)
   left join scoped o on o.status=s.status group by s.status
 ), methods as (
   select f.fulfillment,count(o.id) as orders,
          count(o.id) filter(where o.status='delivered') as completed,
          coalesce(sum(o.total) filter(where o.status='delivered'),0) as sales
   from (values ('delivery'),('pickup')) f(fulfillment)
   left join scoped o on o.fulfillment=f.fulfillment group by f.fulfillment
 ), items as (
   select i.menu_id,i.item_name,
          sum(i.quantity) as quantity,sum(i.line_total) as item_value
   from scoped o join public.order_items i on i.order_id=o.id
   where o.status='delivered'
   group by i.menu_id,i.item_name
   order by sum(i.quantity) desc,sum(i.line_total) desc,i.menu_id,i.item_name
   limit 10
 )
 select jsonb_build_object(
   'version',1,'start',p_start,'end',p_end,'timezone','Asia/Karachi','currency','PKR',
   'summary',(select to_jsonb(t) from totals t),
   'daily',(select coalesce(jsonb_agg(to_jsonb(d) order by day),'[]'::jsonb) from daily d),
   'statuses',(select coalesce(jsonb_agg(to_jsonb(s) order by status),'[]'::jsonb) from status_counts s),
   'fulfillment',(select coalesce(jsonb_agg(to_jsonb(f) order by fulfillment),'[]'::jsonb) from methods f),
   'top_items',(select coalesce(jsonb_agg(to_jsonb(i) order by quantity desc,item_value desc,menu_id,item_name),'[]'::jsonb) from items i)
 ) into report;
 return report;
end;
$$;
revoke all on function public.get_sales_analytics(date,date) from PUBLIC,anon,authenticated;
grant execute on function public.get_sales_analytics(date,date) to authenticated;
commit;
