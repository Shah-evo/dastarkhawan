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
// Guest tracking authenticates with a high-entropy, server-generated tracking
// capability. No names, phones, addresses, item details, or card/payment-provider secrets are exposed.
const portfolioOrigin = "https://shah-evo.github.io";
function allowedOrigin(){
 try {
   const raw=Deno.env.get("ORDER_ALLOWED_ORIGIN");
   if(!raw)return portfolioOrigin;
   const u=new URL(raw);
   if(u.protocol==="https:"&&u.origin===raw&&!/(^|\.)github\.io$/i.test(u.hostname)&&!u.username&&!u.password)return raw;
 }catch{}
 return null;
}
function readKeys(name){try{return JSON.parse(Deno.env.get(name)||"{}")}catch{return {}}}
const validCode=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses=["pending","confirmed","preparing","ready","out_for_delivery","delivered","cancelled"];
function response(status,body,origin=null){
 const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin)Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"});
 return new Response(status===204?null:JSON.stringify(body),{status,headers});
}
Deno.serve(async(req)=>{
 const origin=allowedOrigin();
 if(!origin)return response(503,{error:"Tracking is temporarily unavailable."});
 if(req.headers.get("origin")!==origin)return response(403,{error:"Origin not permitted."});
 const reply=(status,body)=>response(status,body,origin);
 if(req.method==="OPTIONS")return reply(204,null);
 if(req.method!=="POST")return reply(405,{error:"Method not allowed."});
 const keys=Object.values(readKeys("SUPABASE_PUBLISHABLE_KEYS"));
 const legacy=Deno.env.get("SUPABASE_ANON_KEY");if(legacy)keys.push(legacy);
 if(!keys.includes(req.headers.get("apikey")))return reply(401,{error:"Invalid API key."});
 try{
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply(415,{error:"JSON required."});
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Tracking code required."});
  const decoder=new TextDecoder();let data="",bytes=0;
  for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>256){await reader.cancel();return reply(413,{error:"Request too large."});}data+=decoder.decode(value,{stream:true});}
  data+=decoder.decode();
  let body;try{body=JSON.parse(data)}catch{return reply(400,{error:"Invalid JSON."})}
  if(!body||Array.isArray(body)||typeof body!=="object"||!(Object.keys(body).length===1||(Object.keys(body).length===2&&body.action==="payfast_checkout"))||typeof body.trackingCode!=="string"||!validCode.test(body.trackingCode))return reply(400,{error:"Enter the private tracking code from your receipt."});
  const secret=readKeys("SUPABASE_SECRET_KEYS").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),base=Deno.env.get("SUPABASE_URL");
  if(!secret||!base)return reply(503,{error:"Tracking is temporarily unavailable."});
  const headers={"apikey":secret,"Content-Type":"application/json"};
  if(!secret.startsWith("sb_secret_"))headers.Authorization="Bearer "+secret;
  if(body.action==="payfast_checkout"){
   const gateway=payfastConfig();
   if(origin===portfolioOrigin||!gateway)return reply(503,{error:"PayFast checkout is currently unavailable."});
   const result=await fetch(base+"/rest/v1/rpc/take_payfast_session",{method:"POST",headers,
     body:JSON.stringify({p_tracking_code:body.trackingCode.toLowerCase(),p_provider:gateway.provider}),signal:AbortSignal.timeout(8000)});
   if(!result.ok)return reply(503,{error:"Payment session unavailable."});
   const form=await result.json();
   if(!form||form.action!==gateway.action||form.fields?.MERCHANT_ID!==gateway.merchant||form.fields?.CURRENCY_CODE!=="PKR")return reply(404,{error:"Session expired or already opened. Check order tracking before paying again."});
   return reply(200,form);
  }
  const result=await fetch(base+"/rest/v1/rpc/track_order",{method:"POST",headers,
   body:JSON.stringify({p_tracking_code:body.trackingCode.toLowerCase()}),signal:AbortSignal.timeout(8000)});
  if(!result.ok)return reply(503,{error:"Tracking is temporarily unavailable."});
  const row=await result.json();
  if(row===null)return reply(404,{error:"Order not found or tracking code expired. Check your receipt."});
  if(!statuses.includes(row?.status)||!["pickup","delivery"].includes(row.fulfillment)
    ||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at))
    ||typeof row.status_updated_at!=="string"||!Number.isFinite(Date.parse(row.status_updated_at)))return reply(503,{error:"Tracking is temporarily unavailable."});
  if(!["cod","online"].includes(row.payment_method)||!["not_applicable","unpaid","verified","review"].includes(row.payment_status))return reply(503,{error:"Tracking is temporarily unavailable."});
  let checkout_url=null;
  if(origin!==portfolioOrigin&&row.payment_method==="online"&&row.payment_status==="unpaid"&&row.checkout_url){
    try{const u=new URL(row.checkout_url);if(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["getsafepay.com","sandbox.api.getsafepay.com"].includes(u.hostname)&&u.pathname==="/checkout/pay")checkout_url=u.href}catch{}
  }
  // Explicit projection protects against future changes to the SQL response.
  return reply(200,{status:row.status,fulfillment:row.fulfillment,created_at:row.created_at,status_updated_at:row.status_updated_at,payment_method:row.payment_method,payment_status:row.payment_status,checkout_url,...(origin!==portfolioOrigin&&row.payfast_ready===true&&payfastConfig()?{payfast_ready:true}:{})});
 }catch{return reply(503,{error:"Tracking is temporarily unavailable."})}
});
