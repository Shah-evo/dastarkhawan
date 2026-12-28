(() => {
'use strict';
const DELAY=15000;
function validateSummary(row){
 if(!row||typeof row.window_start!=='string'||!Number.isFinite(Date.parse(row.window_start))||
  !Number.isSafeInteger(row.placed_count)||row.placed_count<0||
  !Number.isSafeInteger(row.pending_count)||row.pending_count<0)throw new Error('Invalid alert summary');
 return {window_start:row.window_start,placed_count:row.placed_count,pending_count:row.pending_count};
}
function applySummary(previous,unread,raw){
 const row=validateSummary(raw);
 // First result is a baseline, not a flood of historical notifications.
 // Rebased or lower counts are never treated as new arrivals.
 const arrivals=previous&&Date.parse(row.window_start)===Date.parse(previous.window_start)
  ?Math.max(0,row.placed_count-previous.placed_count):0;
 return {row,arrivals,unread:unread+arrivals};
}
const apiExports={validateSummary,applySummary};
if(typeof module!=='undefined'&&module.exports){module.exports=apiExports;return}
const $=id=>document.getElementById(id);
let ctx=null,previous=null,unread=0,interval=null,generation=0,polling=false,contactBusy=false,contactLoaded=false;
const notifier=window.DastarkhawanNotifications.createNotifier(window);
function announcement(text,error=false){const el=$('alert-state');if(el.textContent!==text)el.textContent=text;el.classList.toggle('error',error)}
function contactMessage(text,error=false){const el=$('contact-admin-status');el.textContent=text;el.classList.toggle('error',error)}
function schedule(){clearTimeout(interval);interval=null;if(ctx?.isActive()&&!polling&&(!document.hidden||notifier.active()))interval=setTimeout(poll,DELAY)}
function renderAlert(row){
 $('alert-pending').textContent=String(row.pending_count);
 $('alert-unread').textContent=String(unread);$('alert-unread').classList.toggle('has-unread',unread>0);
 $('alert-ack').disabled=unread===0;
}
function syncNotificationButton(){
 const active=notifier.active();
 $('staff-notify-toggle').textContent=active?'Turn off browser alerts':'Enable browser alerts';
 $('staff-notify-toggle').setAttribute('aria-pressed',String(active));
}
function reset(){
 generation++;clearTimeout(interval);interval=null;ctx=null;previous=null;unread=0;polling=false;contactBusy=false;contactLoaded=false;
 notifier.disable();syncNotificationButton();$('staff-notify-toggle').disabled=false;$('staff-notify-state').textContent='';
 $('staff-alerts').hidden=true;$('alert-pending').textContent='—';$('alert-unread').textContent='0';$('alert-unread').classList.remove('has-unread');$('alert-ack').disabled=true;
 announcement('');for(const id of ['business-phone','business-whatsapp','business-email','business-address'])$(id).value='';
 $('contact-save').disabled=true;$('contact-refresh').disabled=false;$('contact-form').reset();contactMessage('');
}
function connect(options){reset();ctx=options;$('staff-alerts').hidden=false;announcement('Connecting to order alerts…');poll()}
async function poll(){
 if(!ctx?.isActive()||polling)return;
 clearTimeout(interval);interval=null;polling=true;const current=generation;
 try{
  let row;
  try{row=await ctx.api('/rest/v1/rpc/get_order_alert_summary',{method:'POST',body:{p_window_start:previous?.window_start||null}})}
  catch(e){
   // A very long-lived session may exceed the server window; rebaseline once.
   if(current!==generation||!ctx?.isActive())return;
   if(e.status!==400||!previous)throw e;
   row=await ctx.api('/rest/v1/rpc/get_order_alert_summary',{method:'POST',body:{p_window_start:null}});
  }
  if(current!==generation||!ctx?.isActive())return;
  const next=applySummary(previous,unread,row);previous=next.row;unread=next.unread;renderAlert(next.row);
  if(next.arrivals>0){
   const text=next.arrivals===1?'1 new order received.':next.arrivals+' new orders received.';
   announcement(text+' Review the latest orders.');
   if(notifier.active()&&!notifier.send('Dastarkhawan · New order',text+' Open the restaurant dashboard.','dastarkhawan-staff-arrivals')){
    syncNotificationButton();$('staff-notify-state').textContent='Browser alerts unavailable; in-page alerts remain active.';
   }
  }else if(!unread||$('alert-state').classList.contains('error'))announcement(unread?unread+' unacknowledged new '+(unread===1?'order.':'orders.'):'Monitoring incoming orders.');
 }catch(e){
  if(current!==generation)return;
  if(e.status===401||e.status===403){ctx?.onAuthError();return}
  announcement('Order alerts could not be refreshed. Last counts may be outdated.',true);
 }finally{if(current===generation){polling=false;schedule()}}
}
$('alert-ack').addEventListener('click',()=>{unread=0;if(previous)renderAlert(previous);announcement('Notifications acknowledged. Order statuses are unchanged.')});
$('alert-review').addEventListener('click',()=>ctx?.openOrders());
$('staff-notify-toggle').addEventListener('click',async()=>{
 if(!ctx?.isActive())return;
 const current=generation,btn=$('staff-notify-toggle');
 if(notifier.active()){notifier.disable();syncNotificationButton();$('staff-notify-state').textContent='In-page alerts remain active.';schedule();return}
 btn.disabled=true;
 const state=await notifier.enable();
 if(current!==generation){btn.disabled=false;return}
 btn.disabled=false;syncNotificationButton();
 $('staff-notify-state').textContent=state==='enabled'?'Browser alerts enabled for this open dashboard.':state==='denied'?'Browser permission denied. In-page alerts remain active.':'Browser alerts unavailable or not enabled. In-page alerts remain active.';
 schedule();
});
function displayContact(row){
 $('business-phone').value=row.public_phone||'';$('business-whatsapp').value=row.whatsapp_phone||'';$('business-email').value=row.public_email||'';$('business-address').value=row.public_address||'';
 const links=window.DastarkhawanContacts.contactLinks(row);
 contactMessage(links.length||row.public_address?links.length+' contact '+(links.length===1?'method':'methods')+' published'+(row.public_address?', plus business address.':'.'):'No business contact details are currently published.');
}
async function loadContact(force=false){
 if(!ctx?.isActive()||!ctx.canManage()||contactBusy||(contactLoaded&&!force))return;
 const current=generation;contactBusy=true;$('contact-save').disabled=true;$('contact-refresh').disabled=true;
 contactMessage('Loading contact settings…');
 try{
  const rows=await ctx.api('/rest/v1/restaurant_contacts?select=public_phone,whatsapp_phone,public_email,public_address&id=eq.true');
  if(current!==generation||!ctx?.isActive())return;
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('Settings unavailable');
  displayContact(rows[0]);contactLoaded=true;
 }catch(e){
  if(current!==generation)return;
  if(e.status===401||e.status===403){ctx?.onAuthError();return}
  contactMessage('Could not load contact settings. Refresh and try again.',true);contactLoaded=false;
 }finally{if(current===generation){contactBusy=false;$('contact-refresh').disabled=false;$('contact-save').disabled=!contactLoaded}}
}
async function saveContact(e){
 e.preventDefault();if(!ctx?.isActive()||!ctx.canManage()||!contactLoaded||contactBusy)return;
 const contact=window.DastarkhawanContacts;
 const phone=$('business-phone').value.trim(),wa=$('business-whatsapp').value.trim(),email=$('business-email').value.trim(),address=$('business-address').value.trim();
 const body={public_phone:contact.normalizePhone(phone),whatsapp_phone:contact.normalizePhone(wa),public_email:contact.normalizeEmail(email),public_address:contact.normalizeAddress(address)};
 if((phone&&!body.public_phone)||(wa&&!body.whatsapp_phone)){contactMessage('Enter business numbers in international format, beginning with + and country code.',true);return}
 if(address&&!body.public_address){contactMessage('Enter a business address between 3 and 250 characters.',true);return}
 if(email&&!body.public_email){contactMessage('Enter a valid public business email address.',true);return}
 const current=generation;contactBusy=true;$('contact-save').disabled=true;$('contact-refresh').disabled=true;
 contactMessage('Saving public business contacts…');
 try{
  const rows=await ctx.api('/rest/v1/restaurant_contacts?id=eq.true&select=public_phone,whatsapp_phone,public_email,public_address',{method:'PATCH',body,extra:{Prefer:'return=representation'}});
  if(current!==generation||!ctx?.isActive())return;
  if(!Array.isArray(rows)||rows.length!==1||Object.keys(body).some(k=>rows[0][k]!==body[k]))throw new Error('Settings not saved');
  displayContact(rows[0]);contactMessage('Saved. Customers will see published business contacts after refreshing.');
 }catch(e){
  if(current!==generation)return;
  if(e.status===401||e.status===403){ctx?.onAuthError();return}
  contactMessage('Could not save contact settings. Verify your access and try again.',true);
 }finally{if(current===generation){contactBusy=false;$('contact-save').disabled=false;$('contact-refresh').disabled=false}}
}
$('contact-form').addEventListener('submit',saveContact);
$('contact-refresh').addEventListener('click',()=>loadContact(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!notifier.active()){clearTimeout(interval);interval=null}else if(!document.hidden&&ctx?.isActive())poll()});
window.addEventListener('pagehide',reset);
window.DastarkhawanCommunication={connect,reset,loadContact};
})();
