// Browser client: sends cart selections only, no customer/contact fields or secrets.
(() => {
'use strict';
const requestKey='dastarkhawan.pendingDemoOrder.v1';
function buildPayload(items,fulfillment,total,storage=sessionStorage,makeUUID=()=>crypto.randomUUID()){
 const selections=items.map(({id,size,extraIds,qty})=>({id,size:size??null,extraIds:[...extraIds],qty}));
 const body={items:selections,fulfillment,expectedTotal:total};
 const signature=JSON.stringify(body);
 let requestId;
 try{const saved=JSON.parse(storage.getItem(requestKey));if(saved?.signature===signature&&/^[a-f0-9-]{36}$/i.test(saved.requestId))requestId=saved.requestId}catch{}
 if(!requestId)requestId=makeUUID();
 try{storage.setItem(requestKey,JSON.stringify({signature,requestId}))}catch{}
 return {...body,requestId};
}
function clearPending(storage=sessionStorage){try{storage.removeItem(requestKey)}catch{}}
async function submit(config,payload,fetcher=fetch){
 if(!config?.enabled||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw new Error('Database unavailable. Refresh and try again.');
 const response=await fetcher(config.url+'/functions/v1/submit-demo-order',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000),cache:'no-store'});
 const json=await response.json();
 if(!response.ok)throw new Error(typeof json?.error==='string'?json.error:'Could not save your test order. Try again.');
 if(json?.is_demo!==true||!(/^[a-f0-9-]{36}$/i.test(json.order_id||''))||!Number.isInteger(json.total)||json.total!==payload.expectedTotal)throw new Error('Order confirmation was incomplete. Retry to recover your order.');
 return json;
}
window.DastarkhawanOrderApi={buildPayload,clearPending,submit};
})();
