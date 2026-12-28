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
 if(!['cod','online'].includes(row.payment_method)||!['not_applicable','unpaid','verified','review'].includes(row.payment_status))throw new Error('Tracking is temporarily unavailable. Please try again.');
 let checkout_url=null;
 try{const u=new URL(row.checkout_url);if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['getsafepay.com','sandbox.api.getsafepay.com'].includes(u.hostname)&&u.pathname==='/checkout/pay')checkout_url=u.href}catch{}
 return {status:row.status,fulfillment:row.fulfillment,created_at:row.created_at,status_updated_at:row.status_updated_at,payment_method:row.payment_method,payment_status:row.payment_status,checkout_url,payfast_ready:row.payfast_ready===true};
}
const api={normalizeCode,steps,label,detail,terminal,lookup,dateText};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
const $=id=>document.getElementById(id);
const notifier=window.DastarkhawanNotifications?.createNotifier(window);
const form=$('tracking-form'),input=$('tracking-code'),submit=$('track-submit'),refresh=$('refresh-status'),result=$('tracking-result'),message=$('lookup-message');
let active=null,latest=null,pending=false,epoch=0,timer=null;
function notify(text,error=false){message.textContent=text;message.classList.toggle('error',error)}
function cancelTimer(){clearTimeout(timer);timer=null}
function schedule(){cancelTimer();if(active&&(!document.hidden||notifier?.active())&&!pending&&(!latest||!terminal(latest.status)))timer=setTimeout(()=>update(),15000)}
function syncNotification(){
 const turnedOn=Boolean(notifier?.active());
 $('customer-notify-toggle').textContent=turnedOn?'Turn off browser updates':'Enable browser updates';
 $('customer-notify-toggle').setAttribute('aria-pressed',String(turnedOn));
}
function disableNotifications(){
 notifier?.disable();syncNotification();$('customer-notify-toggle').disabled=false;
 $('customer-notify-state').textContent='Optional: receive privacy-safe status alerts while this tracking page stays open. Browser support varies.';
}
function render(row){
 result.hidden=false;
 $('order-type').textContent=row.fulfillment==='pickup'?'Pickup order':'Delivery order';
 $('current-status').textContent=label(row.status,row.fulfillment);
 $('status-description').textContent=detail(row.status,row.fulfillment);
 const unpaid=row.payment_method==='online'&&row.payment_status!=='verified';
 if(unpaid&&row.status==='pending'){$('current-status').textContent='Awaiting payment';$('status-description').textContent=row.payment_status==='review'?'Payment session needs reconciliation. Contact the restaurant before attempting another payment.':'Payment is not verified. The restaurant will not prepare this order until verified.'}
 $('tracking-payment').textContent=row.payment_method==='cod'?'Payment: cash on delivery / pickup':row.payment_status==='verified'?'Online payment: verified':'Online payment: not verified';
 const pay=$('tracking-pay');pay.hidden=!(unpaid&&(row.checkout_url||row.payfast_ready));if(!pay.hidden){pay.href=row.payfast_ready?'payfast-start.html#'+encodeURIComponent(active):row.checkout_url;pay.textContent=row.payfast_ready?'Continue to PayFast':'Continue to Safepay';}else pay.removeAttribute?.('href');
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
 $('refresh-note').textContent=terminal(row.status)?'This order has reached its final status.':notifier?.active()?'Checks for status changes approximately every 15 seconds while this page is open. Background browsing may delay updates.':'Updates automatically every 15 seconds while this page is open and visible.';
 $('customer-notify-controls').hidden=terminal(row.status);
}
function clear(){epoch++;disableNotifications();$('customer-status-alert').hidden=true;$('customer-status-alert').textContent='';active=null;latest=null;pending=false;cancelTimer();result.hidden=true;$('status-steps').replaceChildren();$('current-status').textContent='';$('status-description').textContent='';$('placed-time').textContent='';$('updated-time').textContent='';$('order-type').textContent='';$('refresh-note').textContent='';refresh.disabled=false;submit.disabled=false}
async function update(){
 if(!active||pending)return;
 cancelTimer();pending=true;const generation=epoch,code=active;
 refresh.disabled=true;submit.disabled=true;notify(latest?'Refreshing status…':'Looking up your order…');
 try{
  const row=await lookup(window.DastarkhawanConfig,code);
  if(epoch!==generation)return;
  const changed=Boolean(latest&&(latest.status!==row.status||latest.payment_status!==row.payment_status));
  latest=row;render(row);notify('');
  if(changed){
   const statusAlert=$('customer-status-alert');
   statusAlert.textContent=row.payment_method==='online'&&row.payment_status==='verified'&&row.status==='pending'?'Payment verified. Order awaiting restaurant confirmation.':'Order update: '+label(row.status,row.fulfillment)+'.';
   statusAlert.hidden=false;
   if(notifier?.active()&&!notifier.send('Dastarkhawan · Order status updated','Your order has a new status. Open the tracking page for details.','dastarkhawan-customer-update')){
    syncNotification();$('customer-notify-state').textContent='Browser updates unavailable. Follow the in-page status instead.';
   }
  }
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
$('customer-notify-toggle').addEventListener('click',async()=>{
 if(!latest||terminal(latest.status)||!notifier)return;
 const generation=epoch,btn=$('customer-notify-toggle');
 if(notifier.active()){disableNotifications();render(latest);schedule();return}
 btn.disabled=true;const state=await notifier.enable();
 if(generation!==epoch){btn.disabled=false;return}
 btn.disabled=false;syncNotification();
 $('customer-notify-state').textContent=state==='enabled'?'Browser updates are enabled for this open tracking page.':state==='denied'?'Browser permission denied; follow updates here instead.':'Browser updates are unavailable or not enabled. Follow updates here instead.';
 render(latest);schedule();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!notifier?.active())cancelTimer();else if(!document.hidden&&active&&latest&&!terminal(latest.status))update()});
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
