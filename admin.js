(() => {
'use strict';
const $=id=>document.getElementById(id),config=window.DastarkhawanConfig;
const money=n=>'Rs. '+Number(n).toLocaleString('en-PK');
const names={pending:'Pending',confirmed:'Confirmed',preparing:'Preparing',ready:'Ready',out_for_delivery:'Out for delivery',delivered:'Completed',cancelled:'Cancelled'};
const transitions={pending:['confirmed','cancelled'],confirmed:['preparing','cancelled'],preparing:['ready','cancelled'],out_for_delivery:['delivered','cancelled']};
const nextStates=o=>o.payment_method==='online'&&o.payment_status!=='verified'?[]:o.status==='ready'?[o.fulfillment==='pickup'?'delivered':'out_for_delivery','cancelled']:(transitions[o.status]||[]);
let token=null,profile=null,orders=[],timer=null,busy=false,epoch=0;
const updating=new Set();
function msg(el,text,type=''){el.textContent=text;el.className='message'+(type?' '+type:'')}
function el(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function isConfig(){return config?.enabled&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)}
async function api(path,{method='GET',body,auth=true,extra={}}={}){
 if(!isConfig())throw new Error('Database connection is not configured.');
 const headers={apikey:config.publishableKey,'Content-Type':'application/json',...extra};
 if(auth){if(!token)throw new Error('Please sign in again.');headers.Authorization='Bearer '+token}
 const response=await fetch(config.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000),cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!response.ok){const error=new Error(response.status===401?'Sign-in or session expired.':response.status===403?'Access denied.':'Request could not be completed.');error.status=response.status;throw error}
 return data;
}
function resetSession(message=''){
 window.DastarkhawanMenuAdmin?.reset();window.DastarkhawanAnalytics?.reset();window.DastarkhawanCommunication?.reset();showWorkspace('orders');$('menu-tab').hidden=true;$('analytics-tab').hidden=true;$('communication-tab').hidden=true;$('payments-tab').hidden=true;$('payment-records').replaceChildren();
 epoch++;token=null;profile=null;orders=[];busy=false;updating.clear();clearInterval(timer);timer=null;
 $('dashboard').hidden=true;$('logout').hidden=true;$('login-view').hidden=false;$('password').value='';$('orders').replaceChildren();
 for(const id of ['count-all','count-pending','count-active','count-completed'])$(id).textContent='—';
 msg($('login-error'),message,message?'error':'');
}
async function signIn(e){
 e.preventDefault();const button=$('sign-in');button.disabled=true;msg($('login-error'),'Signing in…');
 const email=$('email').value.trim(),password=$('password').value;let sessionToken;
 try{
  const session=await api('/auth/v1/token?grant_type=password',{method:'POST',auth:false,body:{email,password}});
  if(typeof session?.access_token!=='string'||typeof session?.user?.id!=='string')throw new Error('Invalid session.');
  token=session.access_token;sessionToken=token;
  const rows=await api('/rest/v1/profiles?select=user_id,display_name,role,active&user_id=eq.'+encodeURIComponent(session.user.id));
  const p=Array.isArray(rows)?rows[0]:null;
  if(!p?.active||!['owner','manager','staff'].includes(p.role))throw new Error('This account has no active restaurant staff access. Ask the project owner to assign a profile.');
  profile=p;epoch++;$('login-view').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('welcome').textContent='Signed in as '+p.display_name+' · '+p.role;
  msg($('login-error'),'');showWorkspace('orders');$('menu-tab').hidden=!['owner','manager'].includes(p.role);$('analytics-tab').hidden=$('menu-tab').hidden;$('communication-tab').hidden=$('menu-tab').hidden;$('payments-tab').hidden=$('menu-tab').hidden;
  if(!$('menu-tab').hidden)window.DastarkhawanMenuAdmin?.connect({api,upload:uploadMenuPhoto,isActive:()=>Boolean(token&&profile?.active&&['owner','manager'].includes(profile.role)),onAuthError:()=>resetSession('Session expired or access revoked. Please sign in again.')});
  if(!$('analytics-tab').hidden)window.DastarkhawanAnalytics?.connect({api,isActive:()=>Boolean(token&&profile?.active&&['owner','manager'].includes(profile.role)),onAuthError:()=>resetSession('Session expired or access revoked. Please sign in again.')});
  window.DastarkhawanCommunication?.connect({api,isActive:()=>Boolean(token&&profile?.active),
    canManage:()=>Boolean(token&&profile?.active&&['owner','manager'].includes(profile.role)),
    onAuthError:()=>resetSession('Session expired or access revoked. Please sign in again.'),
    openOrders:()=>{$('filter').value='all';$('search').value='';showWorkspace('orders');refresh()}});
  await refresh();
  if(token)timer=setInterval(()=>{if(!document.hidden&&!$('orders-view').hidden)refresh()},15000);
 }catch(error){
  if(sessionToken&&token===sessionToken){try{await api('/auth/v1/logout?scope=local',{method:'POST'})}catch{}}
  resetSession(error.message?.includes('no active')?error.message:'Unable to sign in. Check your credentials and account access.');
 }finally{$('password').value='';button.disabled=false;}
}
async function refresh(){
 if(!profile||busy)return;const generation=epoch;busy=true;$('refresh').disabled=true;
 try{
  const contactColumns=/(^|\.)github\.io$/i.test(location.hostname)?'':'customer_name,phone,delivery_address,notes,';
  const rows=await api('/rest/v1/orders?select=id,created_at,fulfillment,status,total,payment_method,payment_status,'+contactColumns+'order_items(item_name,variant_size,quantity,extras,line_total)&order=created_at.desc&limit=100');
  if(generation!==epoch)return;
  if(!Array.isArray(rows))throw new Error('Invalid orders response.');
  orders=rows.filter(x=>x&&typeof x.id==='string');render();msg($('dashboard-status'),'Updated '+new Date().toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi'}));
 }catch(error){if(generation!==epoch)return;if(error.status===401||error.status===403){resetSession('Session expired or access revoked. Please sign in again.');return}msg($('dashboard-status'),'Orders could not be refreshed. Please retry.','error');}
 finally{if(generation===epoch){busy=false;$('refresh').disabled=false;}}
}
function render(){
 $('count-all').textContent=orders.length;$('count-pending').textContent=orders.filter(o=>o.status==='pending'&&(o.payment_method!=='online'||o.payment_status==='verified')).length;$('count-active').textContent=orders.filter(o=>['confirmed','preparing','ready','out_for_delivery'].includes(o.status)).length;$('count-completed').textContent=orders.filter(o=>o.status==='delivered').length;
 const term=$('search').value.trim().toLowerCase(),filter=$('filter').value;
 const visible=orders.filter(o=>(filter==='all'||o.status===filter)&&(!term||o.id.toLowerCase().includes(term)||String(o.customer_name||'').toLowerCase().includes(term)||(o.order_items||[]).some(i=>String(i.item_name).toLowerCase().includes(term))));
 $('empty').hidden=visible.length!==0;const tbody=$('orders');tbody.replaceChildren();
 for(const o of visible){
  const row=el('tr'),reference=el('td');const ref=el('span',o.id.slice(0,8).toUpperCase(),'order-id');ref.title=o.id;reference.append(ref,el('small',new Date(o.created_at).toLocaleString('en-PK',{timeZone:'Asia/Karachi',dateStyle:'short',timeStyle:'short'})));
  const customer=el('td');if(!/(^|\.)github\.io$/i.test(location.hostname)){customer.append(el('strong',o.customer_name||'—'),el('small',o.phone||''));if(o.delivery_address)customer.append(el('small',o.delivery_address));if(o.notes)customer.append(el('small',o.notes))}else customer.append(el('span','Restricted on portfolio hosting.'));
  const food=el('td'),list=el('ul');for(const i of o.order_items||[]){const li=el('li',i.quantity+' × '+i.item_name+(i.variant_size?' · '+i.variant_size:''));if(Array.isArray(i.extras)&&i.extras.length)li.append(el('small',i.extras.map(x=>x.name).join(', ')));list.append(li)}food.append(list);
  const type=el('td',o.fulfillment==='pickup'?'Pickup':'Delivery');const total=el('td',money(o.total));total.append(el('small',o.payment_method==='online'?'Online · '+(o.payment_status==='verified'?'Verified':o.payment_status==='review'?'Review required':'Awaiting verification'):'Cash on delivery / pickup'));const status=el('td');status.append(el('span',names[o.status]||'Unknown','status-pill '+(Object.hasOwn(names,o.status)?o.status:'')));
  const action=el('td'),buttons=el('div',null,'status-controls');
  for(const next of nextStates(o)){const button=el('button',next==='delivered'?'Complete':next==='out_for_delivery'?'Send out':next==='cancelled'?'Cancel':'Mark '+names[next].toLowerCase());button.type='button';button.disabled=updating.has(o.id);button.addEventListener('click',()=>updateStatus(o,next));buttons.append(button)}
  if(!buttons.childElementCount)buttons.append(el('small',o.payment_method==='online'&&o.payment_status!=='verified'?'Awaiting verified payment':'Final status'));action.append(buttons);row.append(reference,customer,food,type,total,status,action);tbody.append(row);
 }
}
async function updateStatus(order,next){
 if(updating.has(order.id)||!nextStates(order).includes(next)||!token)return;
 if(next==='cancelled'&&!window.confirm(order.payment_method==='online'?'Cancel this paid order? This does not refund the customer. Reconcile and issue any refund in the payment gateway.':'Cancel this order?'))return;
 const generation=epoch;updating.add(order.id);render();msg($('dashboard-status'),'Saving status…');
 try{
  const rows=await api('/rest/v1/orders?id=eq.'+encodeURIComponent(order.id)+'&status=eq.'+encodeURIComponent(order.status)+'&select=id,status',{method:'PATCH',body:{status:next},extra:{Prefer:'return=representation'}});
  if(generation!==epoch)return;
  if(!Array.isArray(rows)||rows.length!==1||rows[0].status!==next)throw new Error('Order may have changed. Refresh and try again.');
  order.status=next;msg($('dashboard-status'),'Status saved.','success');
 }catch(error){if(generation!==epoch)return;if(error.status===401||error.status===403){resetSession('Session expired or access revoked. Please sign in again.');return}msg($('dashboard-status'),'Status could not be saved. Refresh and try again.','error');}
 finally{if(generation===epoch){updating.delete(order.id);render();}}
}
async function uploadMenuPhoto(blob,path){
 if(!token||!profile?.active||!['owner','manager'].includes(profile.role))throw new Error('Menu access denied.');
 if(!/^[0-9a-f-]{36}[.]webp$/.test(path)||blob.type!=='image/webp'||blob.size>2097152)throw new Error('Invalid image.');
 const response=await fetch(config.url+'/storage/v1/object/menu-photos/'+path,{
  method:'POST',headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,'Content-Type':'image/webp','x-upsert':'false'},body:blob,signal:AbortSignal.timeout(30000)});
 if(!response.ok){const error=new Error('Photo upload failed. Check the file or connection.');error.status=response.status;throw error}
 return path;
}
async function loadPayments(){
 if(!profile||!['owner','manager'].includes(profile.role))return;
 const generation=epoch;const refresh=$('payments-refresh');refresh.disabled=true;
 msg($('payment-status'),'Loading payment records…');
 try{
  const data=await api('/rest/v1/rpc/get_payment_summary',{method:'POST',body:{}});
  if(generation!==epoch)return;
  if(!data||!Array.isArray(data.records)||!Number.isFinite(data.verified_value))throw new Error('Invalid summary.');
  $('payment-availability').textContent=data.enabled?'Online payments enabled in database settings. PayFast: '+(data.payfast_enabled?'enabled':'disabled')+'. Gateway and commercial checkout must also be configured.':'Online payments disabled. PayFast supports Easypaisa, JazzCash, bank cards and Raast after merchant activation.';
  $('payment-verified-value').textContent=money(data.verified_value);$('payment-verified-count').textContent=data.verified_count;$('payment-awaiting-count').textContent=data.awaiting_count;
  const tbody=$('payment-records');tbody.replaceChildren();$('payment-empty').hidden=data.records.length!==0;
  for(const p of data.records){
   const tr=el('tr'),ref=el('td',String(p.order_id).slice(0,8).toUpperCase());ref.title=String(p.order_id);
   const provider=el('td',p.provider?.startsWith('payfast_')?'PayFast · '+(p.provider==='payfast_production'?'Live':'Sandbox'):p.provider==='safepay_production'?'Safepay · Live':'Safepay · Sandbox');
   const status=p.status==='verified'?'Verified':p.status!=='pending'?p.status:p.session_state==='review'||p.session_state==='creating'?'Reconciliation needed':p.session_state==='created'?'Awaiting payment':'Not initiated';
   const dates=el('td',new Date(p.created_at).toLocaleString('en-PK',{timeZone:'Asia/Karachi'}));if(p.verified_at)dates.append(el('small','Verified '+new Date(p.verified_at).toLocaleString('en-PK',{timeZone:'Asia/Karachi'})));
   tr.append(ref,provider,el('td',money(p.amount)),el('td',status),el('td',String(p.provider_reference).startsWith('local:')?'Not assigned':(p.provider_transaction_id||p.provider_reference)),dates);tbody.append(tr);
  }
  msg($('payment-status'),'Updated '+new Date().toLocaleTimeString('en-PK',{timeZone:'Asia/Karachi'}));
 }catch(e){if(generation!==epoch)return;if(e.status===403||e.status===401){resetSession('Session expired or access revoked. Please sign in again.');return}msg($('payment-status'),'Payment records unavailable. Try refreshing.','error')}
 finally{if(generation===epoch)refresh.disabled=false}
}
function showWorkspace(kind){
 const menu=kind==='menu'&&!$('menu-tab').hidden;
 const analytics=kind==='analytics'&&!$('analytics-tab').hidden;
 const communication=kind==='communication'&&!$('communication-tab').hidden;
 const payments=kind==='payments'&&!$('payments-tab').hidden;
 const ordersVisible=!menu&&!analytics&&!communication&&!payments;$('payments-view').hidden=!payments;$('payments-tab').setAttribute('aria-pressed',String(payments));
 $('orders-view').hidden=!ordersVisible;$('menu-view').hidden=!menu;$('analytics-view').hidden=!analytics;$('communication-view').hidden=!communication;$('refresh').hidden=!ordersVisible;
 $('orders-tab').setAttribute('aria-pressed',String(ordersVisible));$('menu-tab').setAttribute('aria-pressed',String(menu));$('analytics-tab').setAttribute('aria-pressed',String(analytics));$('communication-tab').setAttribute('aria-pressed',String(communication));
 $('workspace-heading').textContent=payments?'Online payments':communication?'Communication':analytics?'Sales analytics':menu?'Menu & catalogue':'Service overview';
 if(menu)window.DastarkhawanMenuAdmin?.load();
 if(analytics)window.DastarkhawanAnalytics?.load();
 if(communication)window.DastarkhawanCommunication?.loadContact();
 if(payments)loadPayments();
}
$('orders-tab').addEventListener('click',()=>{showWorkspace('orders');refresh()});$('menu-tab').addEventListener('click',()=>showWorkspace('menu'));
$('analytics-tab').addEventListener('click',()=>showWorkspace('analytics'));
$('communication-tab').addEventListener('click',()=>showWorkspace('communication'));
$('payments-tab').addEventListener('click',()=>showWorkspace('payments'));$('payments-refresh').addEventListener('click',loadPayments);
$('login-form').addEventListener('submit',signIn);$('refresh').addEventListener('click',refresh);$('search').addEventListener('input',render);$('filter').addEventListener('change',render);
$('logout').addEventListener('click',async()=>{if(token){try{await api('/auth/v1/logout?scope=local',{method:'POST'})}catch{}}resetSession()});
})();
