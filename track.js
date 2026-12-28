(() => {
'use strict';
const CODE=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const stages=['pending','confirmed','preparing','ready','out_for_delivery','delivered'];
const terminal=status=>['delivered','cancelled'].includes(status);
function steps(fulfillment){return fulfillment==='pickup'?stages.filter(s=>s!=='out_for_delivery'):stages}
function label(status,fulfillment){
 return {pending:'Order received',confirmed:'Confirmed',preparing:'Preparing your meal',ready:fulfillment==='pickup'?'Ready for pickup':'Ready for dispatch',out_for_delivery:'Out for delivery',delivered:fulfillment==='pickup'?'Collected':'Delivered',cancelled:'Cancelled'}[status];
}
function detail(status,fulfillment){
 return {pending:'The restaurant has received your order and will review it.',confirmed:'The restaurant has confirmed your order.',preparing:'The kitchen is preparing your order.',ready:fulfillment==='pickup'?'Your order is ready to collect from the restaurant.':'Your order is ready to leave the restaurant.',out_for_delivery:'Your meal is on its way.',delivered:fulfillment==='pickup'?'The restaurant has marked your order as collected.':'The restaurant has marked your order as delivered.',cancelled:'The restaurant has cancelled this order.'}[status];
}
function normalizeCode(value){return typeof value==='string'&&CODE.test(value.trim())?value.trim().toLowerCase():null}
function dateText(value){return new Intl.DateTimeFormat('en-PK',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Karachi'}).format(new Date(value))+' PKT'}
async function lookup(config,code,fetcher=fetch){
 if(!normalizeCode(code))throw Object.assign(new Error('Enter the private tracking code from your receipt.'),{status:400});
 if(!config?.enabled||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw new Error('Tracking is temporarily unavailable.');
 const response=await fetcher(config.url+'/functions/v1/track-order',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({trackingCode:normalizeCode(code)}),signal:AbortSignal.timeout(12000),cache:'no-store',referrerPolicy:'no-referrer'});
 const row=await response.json();
 if(!response.ok)throw Object.assign(new Error(response.status===404?'Order not found or tracking code expired. Check your receipt.':'Tracking is temporarily unavailable. Please try again.'),{status:response.status});
 if(!['pickup','delivery'].includes(row?.fulfillment)||!([...stages,'cancelled'].includes(row.status))||!Number.isFinite(Date.parse(row.created_at))||!Number.isFinite(Date.parse(row.status_updated_at)))throw new Error('Tracking is temporarily unavailable. Please try again.');
 return {status:row.status,fulfillment:row.fulfillment,created_at:row.created_at,status_updated_at:row.status_updated_at};
}
const api={normalizeCode,steps,label,detail,terminal,lookup,dateText};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
const $=id=>document.getElementById(id);
const form=$('tracking-form'),input=$('tracking-code'),submit=$('track-submit'),refresh=$('refresh-status'),result=$('tracking-result'),message=$('lookup-message');
let active=null,latest=null,pending=false,epoch=0,timer=null;
function notify(text,error=false){message.textContent=text;message.classList.toggle('error',error)}
function cancelTimer(){clearTimeout(timer);timer=null}
function schedule(){cancelTimer();if(active&&!document.hidden&&!pending&&(!latest||!terminal(latest.status)))timer=setTimeout(()=>update(),15000)}
function render(row){
 result.hidden=false;
 $('order-type').textContent=row.fulfillment==='pickup'?'Pickup order':'Delivery order';
 $('current-status').textContent=label(row.status,row.fulfillment);
 $('status-description').textContent=detail(row.status,row.fulfillment);
 $('placed-time').textContent=dateText(row.created_at);$('updated-time').textContent=dateText(row.status_updated_at);
 const list=$('status-steps');list.replaceChildren();
 const sequence=row.status==='cancelled'?['cancelled']:steps(row.fulfillment);
 const current=sequence.indexOf(row.status);
 for(let i=0;i<sequence.length;i++){
  const stage=sequence[i],li=document.createElement('li'),dot=document.createElement('span'),text=document.createElement('span');
  const state=stage==='cancelled'?'cancelled':i<current?'done':i===current?'current':'waiting';
  li.className=state;dot.className='step-dot';dot.setAttribute('aria-hidden','true');dot.textContent=state==='done'?'✓':state==='cancelled'?'×':String(i+1);
  text.className='step-label';text.textContent=label(stage,row.fulfillment)+(state==='done'?' — completed':'');
  if(i===current)li.setAttribute('aria-current','step');
  li.append(dot,text);list.append(li);
 }
 $('refresh-note').textContent=terminal(row.status)?'This order has reached its final status.':'Updates automatically every 15 seconds while this page is open and visible.';
}
function clear(){epoch++;active=null;latest=null;pending=false;cancelTimer();result.hidden=true;$('status-steps').replaceChildren();$('current-status').textContent='';$('status-description').textContent='';$('placed-time').textContent='';$('updated-time').textContent='';$('order-type').textContent='';$('refresh-note').textContent='';refresh.disabled=false;submit.disabled=false}
async function update(){
 if(!active||pending)return;
 cancelTimer();pending=true;const generation=epoch,code=active;
 refresh.disabled=true;submit.disabled=true;notify(latest?'Refreshing status…':'Looking up your order…');
 try{
  const row=await lookup(window.DastarkhawanConfig,code);
  if(epoch!==generation)return;
  latest=row;render(row);notify('');
 }catch(error){
  if(epoch!==generation)return;
  if(error.status===404||error.status===400||error.status===401||error.status===403){clear();notify(error.message,true);return}
  notify(error.message||'Could not update this order. Please try again.',true);
  if(latest)$('refresh-note').textContent='The last status shown may be outdated. Refresh to try again.';
  // Do not repeatedly poll when the first lookup didn't succeed.
  if(!latest)active=null;
 }finally{
  if(epoch===generation){pending=false;refresh.disabled=false;submit.disabled=false;schedule()}
 }
}
function start(){
 const code=normalizeCode(input.value);
 clear();
 if(!code){notify('Enter the private tracking code from your receipt.',true);input.focus();return}
 active=code;input.value=code;update();
}
form.addEventListener('submit',e=>{e.preventDefault();start()});
input.addEventListener('input',()=>{clear();notify('')});
refresh.addEventListener('click',()=>update());
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelTimer();else if(active&&latest&&!terminal(latest.status))update()});
window.addEventListener('pagehide',()=>{clear();input.value='';notify('')});
submit.disabled=false;
// A receipt's fragment never reaches the web server. Remove it immediately;
// keep the code only in the input and current page memory.
if(location.hash){
 let code=null;try{code=normalizeCode(decodeURIComponent(location.hash.slice(1)))}catch{}
 try{history.replaceState(null,'',location.pathname+location.search)}catch{}
 if(code){input.value=code;start()}
}
})();
