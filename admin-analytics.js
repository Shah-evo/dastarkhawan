(() => {
'use strict';
const TZ='Asia/Karachi',DAY=86400000,STATUS_NAMES={pending:'Pending',confirmed:'Confirmed',preparing:'Preparing',ready:'Ready',out_for_delivery:'Out for delivery',delivered:'Completed',cancelled:'Cancelled'};
const dateFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
const shortDateFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
const compact=new Intl.NumberFormat('en-PK',{notation:'compact',maximumFractionDigits:1});
const integer=new Intl.NumberFormat('en-PK',{maximumFractionDigits:0});
const amount=new Intl.NumberFormat('en-PK',{maximumFractionDigits:2});
const money=n=>'Rs. '+amount.format(n);
function todayPK(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
function dayValue(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return NaN;const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:NaN}
function shift(s,days){return new Date(dayValue(s)+days*DAY).toISOString().slice(0,10)}
function preset(k,today=todayPK()){
 if(k==='today')return {start:today,end:today};
 if(k==='month')return {start:today.slice(0,7)+'-01',end:today};
 if(!['7','30','90'].includes(k))throw new Error('Invalid date preset.');
 return {start:shift(today,1-Number(k)),end:today};
}
function validateRange(start,end,today=todayPK()){
 const a=dayValue(start),b=dayValue(end);
 if(!Number.isFinite(a)||!Number.isFinite(b))throw new Error('Choose valid start and end dates.');
 if(a>b)throw new Error('The end date must be on or after the start date.');
 if(b>dayValue(today))throw new Error('The end date cannot be in the future.');
 if((b-a)/DAY>365)throw new Error('Choose a reporting period of at most 366 days.');
 return (b-a)/DAY+1;
}
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const nonNegative=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const numericSummary=['orders','completed','cancelled','open_orders','sales','merchandise','delivery_fees','discounts','open_value'];
function validateReport(d,start,end){
 const count=validateRange(start,end);
 if(!d||d.version!==1||d.start!==start||d.end!==end||d.currency!=='PKR'||d.timezone!==TZ||!d.summary||!numericSummary.every(k=>whole(d.summary[k]))||!nonNegative(d.summary.average_order))throw new Error('Invalid report returned by database.');
 const s=d.summary;
 if(s.orders!==s.completed+s.cancelled+s.open_orders||s.sales!==s.merchandise+s.delivery_fees-s.discounts||Math.abs(s.average_order-(s.completed?s.sales/s.completed:0))>0.011)throw new Error('Report totals do not reconcile.');
 if(!Array.isArray(d.daily)||d.daily.length!==count||!d.daily.every((r,i)=>r&&r.day===shift(start,i)&&['orders','completed','sales'].every(k=>whole(r[k]))&&r.completed<=r.orders))throw new Error('Invalid daily report.');
 for(const k of ['orders','completed','sales'])if(d.daily.reduce((n,x)=>n+x[k],0)!==s[k])throw new Error('Daily totals do not reconcile.');
 if(!Array.isArray(d.statuses)||d.statuses.length!==7||!d.statuses.every(r=>r&&Object.hasOwn(STATUS_NAMES,r.status)&&whole(r.orders))||new Set(d.statuses.map(r=>r.status)).size!==7||d.statuses.reduce((n,x)=>n+x.orders,0)!==s.orders||d.statuses.find(x=>x.status==='delivered').orders!==s.completed||d.statuses.find(x=>x.status==='cancelled').orders!==s.cancelled)throw new Error('Invalid status report.');
 if(!Array.isArray(d.fulfillment)||d.fulfillment.length!==2||!d.fulfillment.every(r=>r&&['delivery','pickup'].includes(r.fulfillment)&&['orders','completed','sales'].every(k=>whole(r[k]))&&r.completed<=r.orders)||new Set(d.fulfillment.map(x=>x.fulfillment)).size!==2||['orders','completed','sales'].some(k=>d.fulfillment.reduce((n,x)=>n+x[k],0)!==s[k]))throw new Error('Invalid fulfillment report.');
 if(!Array.isArray(d.top_items)||d.top_items.length>10||!d.top_items.every(r=>r&&typeof r.menu_id==='string'&&typeof r.item_name==='string'&&r.item_name.length<=500&&whole(r.quantity)&&r.quantity>0&&whole(r.item_value)))throw new Error('Invalid best sellers report.');
 return d;
}
function pct(n,total){return total?Math.round(n/total*100):0}
function csvCell(value){
 let s=String(value??'');
 // Prevent spreadsheet-formula execution from restaurant-edited item names.
 if(typeof value==='string'&&/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
function exportCSV(d){
 const s=d.summary,rows=[
  ['Dastarkhawan sales report'],['Start',d.start,'End',d.end,'Timezone',d.timezone,'Currency',d.currency],
  ['Basis','Order placement date; completed order value, not verified payment received.'],[],
  ['Metric','Value'],['Completed order value',s.sales],['Total orders',s.orders],['Completed orders',s.completed],['Average completed order',s.average_order],['Open orders',s.open_orders],['Open order value',s.open_value],['Cancelled orders',s.cancelled],['Food and extras',s.merchandise],['Delivery fees',s.delivery_fees],['Discounts',s.discounts],[],
  ['Date','Orders','Completed orders','Completed order value (PKR)'],...d.daily.map(x=>[x.day,x.orders,x.completed,x.sales]),[],
  ['Status','Orders'],...d.statuses.map(x=>[STATUS_NAMES[x.status],x.orders]),[],
  ['Fulfillment','Orders','Completed','Completed order value (PKR)'],...d.fulfillment.map(x=>[x.fulfillment,x.orders,x.completed,x.sales]),[],
  ['Top menu items','Quantity sold','Item value before delivery/discount (PKR)'],...d.top_items.map(x=>[x.item_name,x.quantity,x.item_value])
 ];
 return '\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
if(typeof module!=='undefined'&&module.exports){module.exports={todayPK,shift,preset,validateRange,validateReport,exportCSV,csvCell,pct};return}

const $=id=>document.getElementById(id),$$=s=>[...document.querySelectorAll(s)];
const e=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node};
const set=(id,v)=>{$(id).textContent=String(v)};
let session=null,seq=0,report=null,period='30',metric='sales',chartIndex=null;
function status(s,error=false){const el=$('analytics-status');el.textContent=s;el.className='message'+(error?' error':'')}
function applyPreset(k){period=k;const dates=preset(k);$('analytics-start').value=dates.start;$('analytics-end').value=dates.end;paintPresets()}
function paintPresets(){$$('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===period)))}
function setDatesMax(){const today=todayPK();$('analytics-start').max=today;$('analytics-end').max=today}
function clearResults(){
 report=null;$('analytics-results').hidden=true;$('analytics-export').disabled=true;
 for(const id of ['analytics-chart','analytics-daily','analytics-status-breakdown','analytics-best','analytics-methods'])$(id).replaceChildren();
 for(const id of ['analytics-sales','analytics-orders','analytics-completed','analytics-completion-rate','analytics-average','analytics-open','analytics-open-value','analytics-cancelled','analytics-cancel-rate','analytics-merchandise','analytics-delivery-fees','analytics-discounts','analytics-net','analytics-chart-detail'])set(id,'—');
 chartIndex=null;
}
function connect(options){reset();session=options;setDatesMax();applyPreset('30')}
function reset(){seq++;session=null;period='30';metric='sales';clearResults();set('analytics-period-label','');status('Select a reporting period.');$('analytics-reload').disabled=false;$$('[data-chart]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.chart===metric)))}
async function load(){
 if(!session?.isActive())return;
 setDatesMax();if(period!=='custom')applyPreset(period);
 let start=$('analytics-start').value,end=$('analytics-end').value;
 const call=++seq,ctx=session;clearResults();set('analytics-period-label','');
 try{validateRange(start,end)}catch(error){status(error.message,true);$('analytics-reload').disabled=false;return}
 $('analytics-reload').disabled=true;status('Loading report…');
 try{
  const raw=await ctx.api('/rest/v1/rpc/get_sales_analytics',{method:'POST',body:{p_start:start,p_end:end}});
  if(call!==seq||session!==ctx||!ctx.isActive())return;
  report=validateReport(raw,start,end);render();status('Updated '+new Date().toLocaleTimeString('en-PK',{timeZone:TZ}));
 }catch(error){
  if(call!==seq||session!==ctx)return;
  clearResults();
  if(error.status===401||error.status===403){ctx.onAuthError();return}
  status('Report unavailable. Check the connection and try again.',true);
 }finally{if(call===seq&&session===ctx)$('analytics-reload').disabled=false}
}
function breakdown(container,label,count,max,detail){
 const row=e('div',null,'analytics-bar-row'),header=e('div',null,'analytics-bar-label');
 header.append(e('span',label),e('strong',detail??integer.format(count)));
 const meter=e('progress');meter.max=Math.max(1,max);meter.value=count;meter.setAttribute('aria-label',label);row.append(header,meter);container.append(row);
}
function render(){
 const s=report.summary;
 $('analytics-results').hidden=false;$('analytics-empty').hidden=s.orders!==0;$('analytics-export').disabled=false;
 set('analytics-period-label',dateFormatter.format(dayValue(report.start))+' – '+dateFormatter.format(dayValue(report.end))+' · Pakistan time');
 set('analytics-sales',money(s.sales));set('analytics-orders',integer.format(s.orders));set('analytics-completed',integer.format(s.completed));set('analytics-average',money(s.average_order));set('analytics-open',integer.format(s.open_orders));set('analytics-cancelled',integer.format(s.cancelled));
 set('analytics-completion-rate',pct(s.completed,s.orders)+'% completed');set('analytics-open-value',money(s.open_value)+' in open orders');set('analytics-cancel-rate',pct(s.cancelled,s.orders)+'% cancelled');
 set('analytics-merchandise',money(s.merchandise));set('analytics-delivery-fees',money(s.delivery_fees));set('analytics-discounts',s.discounts?'−'+money(s.discounts):money(0));set('analytics-net',money(s.sales));
 const daily=$('analytics-daily');daily.replaceChildren();for(const d of report.daily){const row=e('tr');for(const field of [dateFormatter.format(dayValue(d.day)),integer.format(d.orders),integer.format(d.completed),money(d.sales)])row.append(e('td',field));daily.append(row)}
 const counts=$('analytics-status-breakdown');counts.replaceChildren();for(const [key,label] of Object.entries(STATUS_NAMES)){const count=report.statuses.find(x=>x.status===key).orders;breakdown(counts,label,count,s.orders,integer.format(count)+' · '+pct(count,s.orders)+'%')}
 const methods=$('analytics-methods');methods.replaceChildren();for(const f of report.fulfillment){breakdown(methods,f.fulfillment==='delivery'?'Delivery':'Pickup',f.orders,s.orders,integer.format(f.orders)+' · '+money(f.sales))}
 const top=$('analytics-best');top.replaceChildren();if(!report.top_items.length){const row=e('tr'),cell=e('td','No completed item sales yet.','muted');cell.colSpan=3;row.append(cell);top.append(row)}else{for(const item of report.top_items){const row=e('tr');row.append(e('td',item.item_name),e('td',integer.format(item.quantity)),e('td',money(item.item_value)));top.append(row)}}
 drawChart();
}
const SVG='http://www.w3.org/2000/svg';
function svgEl(tag,attrs,text){const n=document.createElementNS(SVG,tag);for(const [key,value] of Object.entries(attrs||{}))n.setAttribute(key,String(value));if(text!=null)n.textContent=text;return n}
function drawChart(){
 const host=$('analytics-chart');host.replaceChildren();chartIndex=null;if(!report)return;
 const rows=report.daily,values=rows.map(x=>x[metric]),w=760,h=264,x0=68,x1=w-20,y0=20,y1=h-36;
 const peak=Math.max(...values,0),step=Math.max(1,Math.pow(10,Math.floor(Math.log10(Math.max(peak/4,1))))),max=Math.max(4,Math.ceil(peak/(step*4))*step*4);
 const x=i=>rows.length===1?(x0+x1)/2:x0+(x1-x0)*i/(rows.length-1);
 const y=v=>y1-(y1-y0)*v/max;
 const graph=svgEl('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':metric==='sales'?'Daily completed order value in rupees':'Daily order counts'});
 for(let i=0;i<=4;i++){
  const v=max*i/4,yy=y(v);
  graph.append(svgEl('line',{x1:x0,x2:x1,y1:yy,y2:yy,class:'analytics-gridline'}),svgEl('text',{x:x0-9,y:yy+4,'text-anchor':'end',class:'analytics-axis'},metric==='sales'?'Rs '+compact.format(v):compact.format(v)));
 }
 const marks=[...new Set(Array.from({length:Math.min(6,rows.length)},(_,i)=>Math.round(i*(rows.length-1)/Math.max(1,Math.min(6,rows.length)-1))))];
 for(const i of marks)graph.append(svgEl('text',{x:x(i),y:h-10,'text-anchor':i===0&&rows.length>1?'start':i===rows.length-1&&rows.length>1?'end':'middle',class:'analytics-axis'},shortDateFormatter.format(dayValue(rows[i].day))));
 const points=values.map((v,i)=>x(i)+','+y(v));
 if(rows.length>1){graph.append(svgEl('polygon',{points:x(0)+','+y1+' '+points.join(' ')+' '+x(rows.length-1)+','+y1,class:'analytics-area'}),svgEl('polyline',{points:points.join(' '),class:'analytics-line'}))}
 const cursor=svgEl('circle',{cx:x(0),cy:y(values[0]),r:5,class:'analytics-point'});graph.append(cursor);host.append(graph);host.tabIndex=0;host.setAttribute('aria-label','Daily chart. Use left and right arrow keys to inspect days.');
 function select(index){index=Math.max(0,Math.min(rows.length-1,index));if(index===chartIndex)return;chartIndex=index;cursor.setAttribute('cx',x(index));cursor.setAttribute('cy',y(values[index]));const d=rows[index];set('analytics-chart-detail',dateFormatter.format(dayValue(d.day))+' · '+integer.format(d.orders)+' orders · '+integer.format(d.completed)+' completed · '+money(d.sales)+' completed value')}
 graph.addEventListener('pointermove',ev=>{const rect=graph.getBoundingClientRect(),pos=(ev.clientX-rect.left)*w/Math.max(1,rect.width);select(Math.round((pos-x0)/(x1-x0)*Math.max(0,rows.length-1)))});
 host.onkeydown=ev=>{if(!['ArrowLeft','ArrowRight'].includes(ev.key))return;ev.preventDefault();select((chartIndex??0)+(ev.key==='ArrowRight'?1:-1))};
 select(rows.length-1);
}
function download(){
 if(!report||!session?.isActive())return;
 const url=URL.createObjectURL(new Blob([exportCSV(report)],{type:'text/csv;charset=utf-8'}));const a=e('a');a.href=url;a.download='dastarkhawan-sales-'+report.start+'-to-'+report.end+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$$('[data-period]').forEach(b=>b.addEventListener('click',()=>{applyPreset(b.dataset.period);load()}));
for(const id of ['analytics-start','analytics-end'])$(id).addEventListener('change',()=>{period='custom';paintPresets();seq++;clearResults();$('analytics-reload').disabled=false;status('Apply the selected dates to update the report.')});
$('analytics-range').addEventListener('submit',ev=>{ev.preventDefault();period='custom';paintPresets();load()});
$('analytics-reload').addEventListener('click',load);
$('analytics-export').addEventListener('click',download);
$$('[data-chart]').forEach(b=>b.addEventListener('click',()=>{metric=b.dataset.chart;$$('[data-chart]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));drawChart()}));
window.DastarkhawanAnalytics={connect,reset,load};
})();
