// Public demo-only Edge Function. No real PII accepted; privileged keys stay in Deno env.
const origin = "https://shah-evo.github.io";
function readKeys(name) { try { return JSON.parse(Deno.env.get(name) || "{}"); } catch { return {}; } }
function reply(status, body, allowed=true) {
  const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
  if(allowed) Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"});
  return new Response(status===204?null:JSON.stringify(body),{status,headers});
}
const messages = {
  INVALID_ORDER:"Invalid order details.", REQUEST_MISMATCH:"The request no longer matches your cart. Refresh and try again.",
  DEMO_CLOSED:"Demo ordering is temporarily closed.", DEMO_LIMIT:"Demo order limit reached. Try again later.",
  ITEM_UNAVAILABLE:"An item is no longer available. Refresh the menu before ordering.",
  PRICE_CHANGED:"The menu price changed. Refresh to see the latest prices.",
  ORDER_TOO_LARGE:"Please reduce your cart to at most 40 items."
};
Deno.serve(async (req) => {
  const requestOrigin=req.headers.get("origin");
  if(requestOrigin && requestOrigin!==origin) return reply(403,{error:"Origin not permitted."},false);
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
    if(!body||Array.isArray(body)||typeof body!=="object"||Object.keys(body).some(k=>!["requestId","fulfillment","items","expectedTotal"].includes(k))||
       typeof body.requestId!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId))||
       !["delivery","pickup"].includes(body.fulfillment)||!Array.isArray(body.items)||body.items.length<1||body.items.length>20||
       !Number.isInteger(body.expectedTotal)||body.expectedTotal<1||body.expectedTotal>1100000)
      return reply(400,{error:"Invalid order details."});
    const allowedItemKeys=["id","size","extraIds","qty"];
    if(body.items.some(i=>!i||typeof i!=="object"||Array.isArray(i)||Object.keys(i).some(k=>!allowedItemKeys.includes(k))||
      typeof i.id!=="string"||!(/^[a-z0-9-]{1,120}$/.test(i.id))||!(i.size===null||["Small","Medium","Large","Family"].includes(i.size))||
      !Number.isInteger(i.qty)||i.qty<1||i.qty>20||!Array.isArray(i.extraIds)||i.extraIds.length>8||
      i.extraIds.some(x=>typeof x!=="string"||!(/^[a-z0-9-]{1,120}$/.test(x)))||
      new Set(i.extraIds).size!==i.extraIds.length)) return reply(400,{error:"Invalid cart item."});
    const secret=readKeys("SUPABASE_SECRET_KEYS").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const base=Deno.env.get("SUPABASE_URL");
    if(!secret||!base)return reply(503,{error:"Order service unavailable."});
    const headers={"apikey":secret,"Content-Type":"application/json"};
    if(!secret.startsWith("sb_secret_"))headers.Authorization="Bearer "+secret;
    const response=await fetch(base+"/rest/v1/rpc/submit_demo_order",{method:"POST",headers,body:JSON.stringify({
      p_request_id:body.requestId,p_fulfillment:body.fulfillment,p_items:body.items,p_expected_total:body.expectedTotal
    }),signal:AbortSignal.timeout(10000)});
    const result=await response.json();
    if(!response.ok){const code=typeof result?.message==="string"?result.message:"";return Object.hasOwn(messages,code)?reply(code==="DEMO_LIMIT"?429:409,{error:messages[code],code}):reply(503,{error:"Could not save order. Try again."});}
    return reply(200,result);
  }catch{return reply(503,{error:"Could not save order. Try again."});}
});
