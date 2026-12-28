// PayFast hosted checkout; merchant must verify exact status contract before activation.
function payfastConfig(forNewSession=true){
 const mode=Deno.env.get("PAYFAST_MODE"),merchant=Deno.env.get("PAYFAST_MERCHANT_ID"),key=Deno.env.get("PAYFAST_SECURED_KEY"),name=Deno.env.get("PAYFAST_MERCHANT_NAME"),callbackSecret=Deno.env.get("PAYFAST_CALLBACK_SECRET"),statusBase=Deno.env.get("PAYFAST_STATUS_BASE"),statusIp=Deno.env.get("PAYFAST_STATUS_IP");
 if(!["sandbox","production"].includes(mode)||!/^\d{1,20}$/.test(merchant||"")||!key||!name||!callbackSecret||callbackSecret.length<32||!statusBase||!statusIp||Deno.env.get("PAYFAST_CONTRACT_CONFIRMED")!=="true"||(forNewSession&&Deno.env.get("PAYFAST_CHECKOUT_ENABLED")!=="true"))return null;
 // UAT host is in the official hosted checkout guide. Production and inquiry
 // details require written merchant confirmation before enabling.
 const host=mode==="sandbox"?"ipguat.apps.net.pk":"ipg1.apps.net.pk";
 let u;try{u=new URL(statusBase);if(u.origin!=="https://"+host||u.username||u.password||u.search||u.hash||!/^\/[A-Za-z0-9/_-]*$/.test(u.pathname)||statusBase.endsWith("/"))return null}catch{return null}
 const root="https://"+host+"/Ecommerce/api/Transaction";
 return {mode,merchant,key,name,callbackSecret,statusBase,statusIp,provider:"payfast_"+mode,tokenUrl:root+"/GetAccessToken",action:root+"/PostTransaction"};
}
async function payfastMac(gateway,basket){
 const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode(gateway.callbackSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const result=await crypto.subtle.sign("HMAC",key,enc.encode(gateway.provider+":"+basket));
 return Array.from(new Uint8Array(result),x=>x.toString(16).padStart(2,"0")).join("");
}
async function payfastJson(url,init){
 const res=await fetch(url,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw new Error("PayFast unavailable");
 const row=await res.json();if(!row||typeof row!=="object"||Array.isArray(row))throw new Error("Invalid PayFast response");return row;
}

async function createPayfastCheckout(gateway,orderId,amount,returnOrigin,phone,base){
 const basket=orderId.replace(/-/g,"");
 if(!/^[0-9a-f]{32}$/.test(basket)||!Number.isSafeInteger(amount)||amount<1||amount>1100000)throw new Error("Invalid order");
 const body=new URLSearchParams({MERCHANT_ID:gateway.merchant,SECURED_KEY:gateway.key,BASKET_ID:basket,TXNAMT:String(amount),CURRENCY_CODE:"PKR"});
 const token=await payfastJson(gateway.tokenUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body});
 if(String(token.MERCHANT_ID)!==gateway.merchant||typeof token.ACCESS_TOKEN!=="string"||token.ACCESS_TOKEN.length<10||token.ACCESS_TOKEN.length>2048)throw new Error("Invalid PayFast session");
 const returnUrl=returnOrigin+"/payment-return.html";
 const notify=new URL(base+"/functions/v1/payfast-webhook");notify.searchParams.set("basket",basket);notify.searchParams.set("proof",await payfastMac(gateway,basket));
 return {basket,payload:{action:gateway.action,fields:{
  MERCHANT_ID:gateway.merchant,MERCHANT_NAME:gateway.name,TOKEN:token.ACCESS_TOKEN,BASKET_ID:basket,TXNAMT:String(amount),CURRENCY_CODE:"PKR",
  CUSTOMER_MOBILE_NO:phone.replace(/[\s-]/g,""),ORDER_DATE:new Date().toISOString().slice(0,10),PROCCODE:"00",
  SIGNATURE:crypto.randomUUID(),VERSION:"DASTARKHAWAN-1.0",TXNDESC:"Restaurant order",TRAN_TYPE:"ECOMM_PURCHASE",
  SUCCESS_URL:returnUrl,FAILURE_URL:returnUrl,CHECKOUT_URL:notify.href
 }}};
}
// Safepay v1 hosted checkout protocol, based on the provider's official
// getsafepay/safepay-node SDK and WHMCS status lookup. API init takes rupees;
// confirmation strictly requires provider base/quote amounts in minor units.
const trackerPattern=/^track_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function safepayConfig(){
 const mode=Deno.env.get("SAFEPAY_MODE"),apiKey=Deno.env.get("SAFEPAY_API_KEY"),webhookSecret=Deno.env.get("SAFEPAY_WEBHOOK_SECRET");
 if(!["sandbox","production"].includes(mode)||!apiKey||!webhookSecret)return null;
 return {mode,apiKey,webhookSecret,provider:"safepay_"+mode,
  base:mode==="sandbox"?"https://sandbox.api.getsafepay.com":"https://api.getsafepay.com",
  checkout:mode==="sandbox"?"https://sandbox.api.getsafepay.com/checkout/pay":"https://getsafepay.com/checkout/pay"};
}
async function providerJson(url,init={}){
 const res=await fetch(url,{...init,redirect:"error",signal:AbortSignal.timeout(8000),cache:"no-store"});
 if(!res.ok)throw new Error("Provider unavailable");
 const json=await res.json();
 if(!json?.data||!Array.isArray(json.status?.errors)||json.status.errors.length!==0)throw new Error("Invalid provider response");
 return json.data;
}
async function getTracker(gateway,tracker){
 if(!trackerPattern.test(tracker))throw new Error("Invalid tracker");
 const data=await providerJson(gateway.base+"/order/v1/"+encodeURIComponent(tracker),{headers:{Accept:"application/json"}});
 const row=data.tracker||data;
 const client=typeof row.client==="string"?row.client:row.client?.api_key;
 const base=row.purchase_totals?.base_amount,quote=row.purchase_totals?.quote_amount;
 if(row.token!==tracker||row.environment!==gateway.mode||client!==gateway.apiKey
  ||base?.currency!=="PKR"||quote?.currency!=="PKR"||!Number.isSafeInteger(base?.amount)
  ||base.amount<100||base.amount%100!==0||quote.amount!==base.amount||base.amount>110000000)
  throw new Error("Provider amount, environment or merchant mismatch");
 return {state:row.state,amount:base.amount/100,currency:"PKR"};
}
async function createProviderCheckout(gateway,orderId,amount,returnOrigin){
 if(!Number.isInteger(amount)||amount<1||amount>1100000)throw new Error("Invalid total");
 const data=await providerJson(gateway.base+"/order/v1/init",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
  client:gateway.apiKey,amount,currency:"PKR",environment:gateway.mode})});
 const tracker=data.token;
 if(typeof tracker!=="string"||!trackerPattern.test(tracker))throw new Error("Invalid provider token");
 // Do not publish a checkout link unless the provider confirms the exact price.
 const checked=await getTracker(gateway,tracker);
 if(checked.amount!==amount||checked.state!=="TRACKER_STARTED")throw new Error("Provider checkout mismatch");
 const url=new URL(gateway.checkout);
 const back=returnOrigin+"/payment-return.html";
 for(const [key,value] of Object.entries({beacon:tracker,cancel_url:back,env:gateway.mode,order_id:orderId,redirect_url:back,source:"custom",webhooks:"true"}))url.searchParams.set(key,value);
 return {tracker,url:url.href};
}

// Production checkout. Fail closed until a commercial HTTPS origin and
// Cloudflare Turnstile are configured; service credentials remain server-side.
function commercialOrigin() {
  try {
    const raw=Deno.env.get("ORDER_ALLOWED_ORIGIN"), u=new URL(raw);
    if(u.protocol!=="https:"||u.origin!==raw||u.hostname==="github.io"||u.hostname.endsWith(".github.io")||u.username||u.password) return null;
    return u.origin;
  } catch { return null; }
}
const origin = commercialOrigin();
function readKeys(name) { try { return JSON.parse(Deno.env.get(name) || "{}"); } catch { return {}; } }
function reply(status, body, allowed=true) {
  const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
  if(allowed && origin) Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"});
  return new Response(status===204?null:JSON.stringify(body),{status,headers});
}
const messages = {
  INVALID_ORDER:"Invalid order details.", REQUEST_MISMATCH:"The request no longer matches your cart. Refresh and try again.",
  ORDERING_CLOSED:"Ordering is currently closed.", ORDER_RATE_LIMIT:"Too many orders from this phone. Please wait 15 minutes.", INVALID_CONTACT:"Please check your name, Pakistani mobile number and delivery address.",
  ITEM_UNAVAILABLE:"An item is no longer available. Refresh the menu before ordering.",
  PRICE_CHANGED:"The menu price changed. Refresh to see the latest prices.",
  ORDER_TOO_LARGE:"Please reduce your cart to at most 40 items.", ONLINE_PAYMENT_CLOSED:"Online payment is currently unavailable. Choose cash instead."
};
Deno.serve(async (req) => {
  const requestOrigin=req.headers.get("origin");
  const challengeSecret=Deno.env.get("TURNSTILE_SECRET_KEY");
  if(!origin||!challengeSecret) return reply(503,{error:"Ordering is currently closed."},false);
  if(requestOrigin!==origin) return reply(403,{error:"Origin not permitted."},false);
  if(req.method==="OPTIONS") return reply(204,null);
  if(req.method!=="POST") return reply(405,{error:"Method not allowed."});
  const publishableKeys=Object.values(readKeys("SUPABASE_PUBLISHABLE_KEYS"));
  const legacyAnon=Deno.env.get("SUPABASE_ANON_KEY");if(legacyAnon)publishableKeys.push(legacyAnon);
  if(!publishableKeys.includes(req.headers.get("apikey"))) return reply(401,{error:"Invalid API key."});
  try{
    if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply(415,{error:"JSON required."});
    // Bound the byte stream before parsing, even if Content-Length is missing.
    const reader=req.body?.getReader(); if(!reader)return reply(400,{error:"Missing order."});
    const decoder=new TextDecoder();let input="",bytes=0;
    for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16000){await reader.cancel();return reply(413,{error:"Order is too large."});}input+=decoder.decode(value,{stream:true});}
    input+=decoder.decode();
    let body;try{body=JSON.parse(input)}catch{return reply(400,{error:"Invalid JSON."})}
    if(!body||Array.isArray(body)||typeof body!=="object"||Object.keys(body).some(k=>!["requestId","fulfillment","items","expectedTotal","customerName","phone","address","notes","challengeToken","paymentMethod","paymentGateway"].includes(k))||
       typeof body.requestId!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId))||
       !["delivery","pickup"].includes(body.fulfillment)||!Array.isArray(body.items)||body.items.length<1||body.items.length>20||
       !Number.isInteger(body.expectedTotal)||body.expectedTotal<1||body.expectedTotal>1100000)
      return reply(400,{error:"Invalid order details."});
    const method=body.paymentMethod??"cod";
    if(!["cod","online"].includes(method))return reply(400,{error:"Invalid payment method."});
    const choice=body.paymentGateway??(method==="online"?"safepay":null);
    if((method==="online"&&!["safepay","payfast"].includes(choice))||(method==="cod"&&choice!==null))return reply(400,{error:"Invalid payment gateway."});
    const gateway=method==="online"?(choice==="payfast"?payfastConfig():safepayConfig()):null;
    if(method==="online"&&(!gateway||(choice==="safepay"&&Deno.env.get("SAFEPAY_CHECKOUT_ENABLED")!=="true")))
      return reply(503,{error:"Online payments are currently unavailable. Choose cash instead."});
    const allowedItemKeys=["id","size","extraIds","qty"];
    if(body.items.some(i=>!i||typeof i!=="object"||Array.isArray(i)||Object.keys(i).some(k=>!allowedItemKeys.includes(k))||
      typeof i.id!=="string"||!(/^[a-z0-9-]{1,120}$/.test(i.id))||!(i.size===null||["Small","Medium","Large","Family"].includes(i.size))||
      !Number.isInteger(i.qty)||i.qty<1||i.qty>20||!Array.isArray(i.extraIds)||i.extraIds.length>8||
      i.extraIds.some(x=>typeof x!=="string"||!(/^[a-z0-9-]{1,120}$/.test(x)))||
      new Set(i.extraIds).size!==i.extraIds.length)) return reply(400,{error:"Invalid cart item."});
    if(typeof body.customerName!=="string"||body.customerName.trim().length<2||body.customerName.length>100||
       typeof body.phone!=="string"||body.phone.length>25||!(/^(?:03|[+]923|923)[0-9]{9}$/.test(body.phone.replace(/[\s-]/g,"")))||
       !(body.address===null||typeof body.address==="string"&&body.address.length<=500)||
       (body.fulfillment==="delivery"&&(typeof body.address!=="string"||body.address.trim().length<5))||
       !(body.notes===null||typeof body.notes==="string"&&body.notes.length<=300)||
       typeof body.challengeToken!=="string"||body.challengeToken.length<1||body.challengeToken.length>2048)
      return reply(400,{error:"Check your contact details and complete the security check."});
    // Validate the single-use token server-side. A publishable key and CORS alone do not stop bots.
    const verification=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({secret:challengeSecret,response:body.challengeToken}),signal:AbortSignal.timeout(8000)
    });
    const challenge=await verification.json();
    if(!verification.ok||challenge.success!==true||challenge.hostname!==new URL(origin).hostname||challenge.action!=="checkout")
      return reply(400,{error:"Security check expired or failed. Please complete it again."});
    const secret=readKeys("SUPABASE_SECRET_KEYS").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const base=Deno.env.get("SUPABASE_URL");
    if(!secret||!base)return reply(503,{error:"Order service unavailable."});
    const headers={"apikey":secret,"Content-Type":"application/json"};
    if(!secret.startsWith("sb_secret_"))headers.Authorization="Bearer "+secret;
    const response=await fetch(base+"/rest/v1/rpc/submit_payment_order",{method:"POST",headers,body:JSON.stringify({
      p_request_id:body.requestId,p_fulfillment:body.fulfillment,p_items:body.items,p_expected_total:body.expectedTotal,
      p_customer_name:body.customerName,p_phone:body.phone,p_address:body.address,p_notes:body.notes,
      p_payment_method:method,p_provider:gateway?.provider??null
    }),signal:AbortSignal.timeout(10000)});
    const result=await response.json();
    if(!response.ok){const code=typeof result?.message==="string"?result.message:"";return Object.hasOwn(messages,code)?reply(code==="ORDER_RATE_LIMIT"?429:code==="ORDERING_CLOSED"?503:409,{error:messages[code],code}):reply(503,{error:"Could not save order. Try again."});}
    if(typeof result?.order_id!=="string"||!Number.isInteger(result.total)||typeof result.status!=="string"||typeof result.tracking_code!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.tracking_code)))return reply(503,{error:"Could not verify order. Retry safely."});
    const receipt={order_id:result.order_id,total:result.total,status:result.status,tracking_code:result.tracking_code,
      payment_method:method,payment_status:result.payment_status,checkout_url:null,payfast_ready:false};
    if(method==="online"){
      const rpc=async(name,args)=>{
        const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});
        if(!r.ok)throw new Error("Payment service unavailable");return await r.json();
      };
      const args={p_payment_id:result.payment_id,p_provider:gateway.provider};
      try{
        if(receipt.payment_status==="unpaid"&&result.session_state==="created"){
          if(choice==="payfast")receipt.payfast_ready=result.payfast_ready===true;else{const u=new URL(result.checkout_url);if(u.origin===new URL(gateway.checkout).origin&&u.pathname==="/checkout/pay")receipt.checkout_url=u.href;}
        }else if(receipt.payment_status==="unpaid"&&result.session_state==="reserved"&&await rpc("claim_payment_session",args)===true){
          try{
            if(choice==="payfast"){
              const session=await createPayfastCheckout(gateway,result.order_id,result.total,origin,body.phone,base);
              if(await rpc("finish_payfast_session",{...args,p_basket:session.basket,p_payload:session.payload})!==true)throw new Error("Session not recorded");
              receipt.payfast_ready=true;
            }else{
            const session=await createProviderCheckout(gateway,result.order_id,result.total,origin);
            if(await rpc("finish_payment_session",{...args,p_tracker:session.tracker,p_url:session.url})!==true)throw new Error("Session not recorded");
            receipt.checkout_url=session.url;
            }
          }catch{
            // An uncertain provider request must never be automatically repeated.
            try{if(await rpc("review_payment_session",args)===true)receipt.payment_status="review"}catch{}
          }
        }
      }catch{/* Order already exists. Return the receipt and let tracking recover. */}
    }
    return reply(200,receipt);
  }catch{return reply(503,{error:"Could not save order. Try again."});}
});
