// Customer details and the retry signature are held only in memory, never in browser storage.
(() => {
'use strict';
let pending=null;
function buildPayload(items,fulfillment,total,contact,challengeToken,makeUUID=()=>crypto.randomUUID(),paymentMethod="cod",paymentGateway=null){
 const selections=items.map(({id,size,extraIds,qty})=>({id,size:size??null,extraIds:[...extraIds],qty}));
 const body={items:selections,fulfillment,paymentMethod,expectedTotal:total,customerName:contact.customerName.trim(),phone:contact.phone.trim(),address:fulfillment==='delivery'?contact.address.trim():null,notes:contact.notes?.trim()||null};
 if(paymentMethod==="online"&&paymentGateway)body.paymentGateway=paymentGateway;
 const signature=JSON.stringify(body);
 if(pending?.signature!==signature)pending={signature,requestId:makeUUID()};
 return {...body,requestId:pending.requestId,challengeToken};
}
function clearPending(){pending=null}
function canOrder(config,menu,hostname=location.hostname,protocol=location.protocol,origin=globalThis.location?.origin??protocol+"//"+hostname){
 return config?.enabled&&config?.checkoutEnabled===true&&menu?.acceptingOrders===true&&protocol==='https:'&&hostname&&!/(^|\.)github\.io$/i.test(hostname)&&config.orderOrigin===origin&&origin===protocol+'//'+hostname&&typeof config.turnstileSiteKey==='string'&&config.turnstileSiteKey.length>0;
}
async function submit(config,payload,fetcher=fetch){
 if(!config?.enabled||config.checkoutEnabled!==true||!config.orderOrigin||(globalThis.location&&globalThis.location.origin!==config.orderOrigin)||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw new Error('Ordering is currently closed.');
 const response=await fetcher(config.url+'/functions/v1/submit-order',{method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(55000),cache:'no-store'});
 const json=await response.json();
 if(!response.ok)throw new Error(typeof json?.error==='string'?json.error:'Could not save your order. Try again.');
 if(!(/^[a-f0-9-]{36}$/i.test(json.order_id||''))||!Number.isInteger(json.total)||json.total!==payload.expectedTotal||typeof json.status!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(json.tracking_code||'')))throw new Error('Order confirmation was incomplete. Retry to recover your order.');
 if(json.payment_method!==payload.paymentMethod||!(payload.paymentMethod==="cod"?json.payment_status==="not_applicable":["unpaid","review","verified"].includes(json.payment_status)))throw new Error("Payment confirmation was incomplete. Retry safely.");
 return {...json,checkout_url:paymentLink(json.checkout_url),payfast_ready:payload.paymentGateway==="payfast"&&json.payfast_ready===true};
}
function paymentLink(value){
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&
  ["getsafepay.com","sandbox.api.getsafepay.com"].includes(u.hostname)&&u.pathname==="/checkout/pay"?u.href:null}catch{return null}
}
window.DastarkhawanOrderApi={buildPayload,clearPending,canOrder,submit,paymentLink};
})();
