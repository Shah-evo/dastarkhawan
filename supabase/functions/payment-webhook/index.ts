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
function reply(status,body){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}})}
function readKeys(name){try{return JSON.parse(Deno.env.get(name)||"{}")}catch{return {}}}
async function verifiedSignature(data,signature,secret){
 if(!/^[a-f0-9]{128}$/i.test(signature||""))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-512"},false,["verify"]);
 const sig=Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16)));
 return crypto.subtle.verify("HMAC",key,sig,new TextEncoder().encode(JSON.stringify(data)));
}
Deno.serve(async req=>{
 const gateway=safepayConfig();
 if(!gateway)return reply(503,{error:"Payment verification is not configured."});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed."});
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply(415,{error:"JSON required."});
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Missing event."});
  const decoder=new TextDecoder();let raw="",count=0;
  for(;;){const {value,done}=await reader.read();if(done)break;count+=value.byteLength;if(count>65536){await reader.cancel();return reply(413,{error:"Event too large."})}raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();
  let event;try{event=JSON.parse(raw)}catch{return reply(400,{error:"Invalid JSON."})}
  const data=event?.data;
  if(!data||typeof data!=="object"||Array.isArray(data)||!await verifiedSignature(data,req.headers.get("x-sfpy-signature"),gateway.webhookSecret))
   return reply(403,{error:"Invalid signature."});
  // The legacy Safepay webhook signs data, not the outer envelope. Ignore all
  // unsigned fields, and independently fetch the tracker over verified TLS.
  if(data.state!=="TRACKER_ENDED")return reply(200,{received:true});
  const tracker=data.tracker;
  if(typeof tracker!=="string"||!trackerPattern.test(tracker))return reply(400,{error:"Invalid tracker."});
  const confirmed=await getTracker(gateway,tracker);
  if(confirmed.state!=="TRACKER_ENDED")return reply(503,{error:"Payment not yet verified."});
  const key=readKeys("SUPABASE_SECRET_KEYS").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),base=Deno.env.get("SUPABASE_URL");
  if(!key||!base)return reply(503,{error:"Verification unavailable."});
  const headers={"Content-Type":"application/json",apikey:key};if(!key.startsWith("sb_secret_"))headers.Authorization="Bearer "+key;
  const response=await fetch(base+"/rest/v1/rpc/confirm_online_payment",{method:"POST",headers,body:JSON.stringify({
   p_provider:gateway.provider,p_tracker:tracker,p_amount:confirmed.amount,p_currency:confirmed.currency}),signal:AbortSignal.timeout(8000)});
  if(!response.ok||await response.json()!==true)return reply(503,{error:"Reconciliation required."});
  return reply(200,{received:true});
 }catch{return reply(503,{error:"Verification unavailable."})}
});
