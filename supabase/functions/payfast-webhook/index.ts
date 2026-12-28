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
// Browser returns and callback bodies are never evidence of payment.
function keys(name){try{return JSON.parse(Deno.env.get(name)||"{}")}catch{return {}}}
function equal(a,b){if(typeof a!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<b.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
function reply(status){return new Response(status===200?"OK":"Payment confirmation unavailable",{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain"}})}
// Strict verification contract: merchant must confirm the inquiry endpoint returns
// these authoritative fields. Missing or conflicting data never releases an order.
function verifiedStatus(row,gateway,basket,expected){
 if(row.status_code!=="00"||row.code!=="00"||row.basket_id!==basket||String(row.merchant_id)!==gateway.merchant||row.currency_code!=="PKR"
 ||typeof row.transaction_id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(row.transaction_id))return null;
 const amount=row.transaction_amount;
 if(typeof amount!=="string"||!/^\d{1,7}(?:\.00)?$/.test(amount)||Number(amount)!==expected)return null;
 return row.transaction_id;
}
Deno.serve(async req=>{
 const gateway=payfastConfig(false);if(!gateway)return reply(503);
 if(!["GET","POST"].includes(req.method))return reply(405);
 try{
  const u=new URL(req.url),basket=u.searchParams.get("basket"),proof=u.searchParams.get("proof");
  if(!/^[0-9a-f]{32}$/.test(basket||"")||!equal(proof,await payfastMac(gateway,basket)))return reply(403);
  const base=Deno.env.get("SUPABASE_URL"),secret=keys("SUPABASE_SECRET_KEYS").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!base||!secret)return reply(503);
  const headers={apikey:secret,"Content-Type":"application/json"};if(!secret.startsWith("sb_secret_"))headers.Authorization="Bearer "+secret;
  const rpc=async(name,args)=>{const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});if(!r.ok)throw new Error("DB unavailable");return r.json()};
  const args={p_provider:gateway.provider,p_basket:basket};
  const record=await rpc("get_payfast_payment",args);if(!record||record.currency!=="PKR"||!Number.isSafeInteger(record.amount))return reply(404);
  if(record.status==="verified")return reply(200);
  const token=await payfastJson(gateway.statusBase+"/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:new URLSearchParams({merchant_id:gateway.merchant,secured_key:gateway.key,grant_type:"client_credentials",customer_ip:gateway.statusIp})});
  if(typeof token.access_token!=="string"||token.access_token.length<10||token.access_token.length>4096)return reply(503);
  const row=await payfastJson(gateway.statusBase+"/transaction/basket_id/"+basket,{headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"}});
  const id=verifiedStatus(row,gateway,basket,record.amount);
  if(!id)return reply(503);
  if(await rpc("confirm_payfast_payment",{...args,p_transaction_id:id,p_amount:record.amount,p_currency:"PKR"})!==true)return reply(503);
  return reply(200);
 }catch{return reply(503)}
});
