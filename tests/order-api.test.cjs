const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http');
const root=path.join(__dirname,'..');
global.window={};require(path.join(root,'order-api.js'));const api=window.DastarkhawanOrderApi;
const config={enabled:true,checkoutEnabled:true,orderOrigin:'https://restaurant.example',url:'https://testing.supabase.co',publishableKey:'sb_publishable_test',turnstileSiteKey:'public-test'};
const origin='https://restaurant.example';
const items=[{id:'side-fries',size:null,qty:1,extraIds:[],price:1}];
const contact={customerName:'QA Customer',phone:'03990000001',address:'QA delivery address',notes:''};
const payload=api.buildPayload(items,'pickup',180,contact,'valid-token',()=>crypto.randomUUID());
const orders=new Map(),counts=new Map();
let backendCalls=0,peak=0,inflight=0;
const env={ORDER_ALLOWED_ORIGIN:origin,TURNSTILE_SECRET_KEY:'mock-only',SUPABASE_URL:config.url,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_test"}',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_mock"}'};
function handlerFor(overrides={}){
 let handler;
 vm.runInNewContext(fs.readFileSync(path.join(root,'supabase/functions/submit-order/index.ts'),'utf8'),{Deno:{env:{get:k=>({...env,...overrides})[k]},serve:f=>handler=f},URL,Response,Request,TextDecoder,AbortSignal,fetch:async(url,init)=>{
   if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify'){const p=JSON.parse(init.body);return Response.json({success:p.response.startsWith('valid'),hostname:'restaurant.example',action:'checkout'})}
   assert.equal(url,config.url+'/rest/v1/rpc/submit_payment_order');
   assert.equal(init.headers.apikey,'sb_secret_mock');
   const p=JSON.parse(init.body); assert.equal(typeof p.p_customer_name,'string');
   ++backendCalls;++inflight;peak=Math.max(peak,inflight);
   await new Promise(resolve=>setTimeout(resolve,10));--inflight;
   if(orders.has(p.p_request_id))return Response.json(orders.get(p.p_request_id));
   if(p.p_expected_total!==180)return Response.json({message:'PRICE_CHANGED'},{status:400});
   if((counts.get(p.p_phone)||0)>=5)return Response.json({message:'ORDER_RATE_LIMIT'},{status:400});
   counts.set(p.p_phone,(counts.get(p.p_phone)||0)+1);
   const result={order_id:crypto.randomUUID(),total:p.p_expected_total,status:'pending',tracking_code:crypto.randomUUID(),payment_status:'not_applicable',payment_method:'cod'};orders.set(p.p_request_id,result);return Response.json(result);
 }});
 return handler;
}
const req=(body,key='sb_publishable_test',site=origin)=>new Request(config.url+'/functions/v1/submit-order',{method:'POST',headers:{origin:site,apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)});
(async()=>{
 assert.equal(api.canOrder(config,{acceptingOrders:true},'restaurant.example','https:'),true);
 assert.equal(api.canOrder(config,{acceptingOrders:true},'shah-evo.github.io','https:'),false);
 assert.equal(api.canOrder(config,{acceptingOrders:true},'other.example','https:'),false);
 assert.equal(api.canOrder(config,{acceptingOrders:true},'restaurant.example','https:','https://restaurant.example:8443'),false);
 assert.equal(api.canOrder(config,{acceptingOrders:false},'restaurant.example','https:'),false);
 assert.equal(api.canOrder({...config,checkoutEnabled:false},{acceptingOrders:true},'restaurant.example','https:'),false);
 assert.equal(api.buildPayload(items,'pickup',180,contact,'valid-new').requestId,payload.requestId);
 assert.notEqual(api.buildPayload(items,'pickup',180,{...contact,customerName:'Other Name'},'valid-new').requestId,payload.requestId);
 assert.equal(payload.address,null);assert.equal(payload.items[0].price,undefined);
 const handler=handlerFor();
 assert.equal((await handlerFor({ORDER_ALLOWED_ORIGIN:undefined})(req(payload))).status,503);
 assert.equal((await handlerFor({ORDER_ALLOWED_ORIGIN:'https://shah-evo.github.io'})(req(payload))).status,503);
 assert.equal((await handler(req(payload,'wrong'))).status,401);
 assert.equal((await handler(req(payload,config.publishableKey,'https://bad.example'))).status,403);
 assert.equal((await handler(req({...payload,phone:'invalid'}))).status,400);
 assert.equal((await handler(req({...payload,challengeToken:'invalid'}))).status,400);
 assert.equal(backendCalls,0);
 const one=await handler(req(payload)),first=await one.json();assert.equal(one.status,200);
 const retry=await handler(req({...payload,challengeToken:'valid-retry'}));const recovered=await retry.json();assert.equal(recovered.order_id,first.order_id);assert.equal(recovered.tracking_code,first.tracking_code);
 assert.equal((await handler(req({...payload,requestId:crypto.randomUUID(),expectedTotal:1}))).status,409);
 const result=await api.submit(config,payload,async(url,init)=>{assert.equal(url,config.url+'/functions/v1/submit-order');return Response.json(first)});assert.equal(result.order_id,first.order_id);
 orders.clear();counts.clear();peak=0;backendCalls=0;
 // 500 concurrent independent HTTP client requests into the real Edge Function handler.
 // CAPTCHA and database are isolated mocks. No traffic to the real website or Supabase.
 const server=http.createServer(async(req,res)=>{try{
  let chunks=[];for await(const chunk of req)chunks.push(chunk);
  const response=await handler(new Request(config.url+'/functions/v1/submit-order',{method:'POST',headers:req.headers,body:Buffer.concat(chunks)}));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(500);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port,agent=new http.Agent({keepAlive:false,maxSockets:500});
 function send(i){return new Promise((resolve,reject)=>{
   const body=JSON.stringify({...payload,requestId:crypto.randomUUID(),phone:'0399'+String(i).padStart(7,'0'),challengeToken:'valid-'+i});
   const rq=http.request({hostname:'127.0.0.1',port,method:'POST',path:'/',agent,headers:{origin,apikey:config.publishableKey,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{
     const chunks=[];res.on('data',d=>chunks.push(d));res.on('end',()=>{try{resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks))})}catch(e){reject(e)}});
   });rq.on('error',reject);rq.end(body);
 })}
 let results;const start=performance.now();try{results=await Promise.all(Array.from({length:500},(_,i)=>send(i+1)));}finally{agent.destroy();await new Promise(resolve=>server.close(resolve))}
 const elapsed=Math.round(performance.now()-start),success=results.filter(x=>x.status===200);
 assert.equal(success.length,500);assert.equal(new Set(success.map(x=>x.data.order_id)).size,500);assert.equal(orders.size,500);assert.equal(new Set(success.map(x=>x.data.tracking_code)).size,500);
 console.log(JSON.stringify({scenario:'local 500 concurrent HTTP checkout requests; mocked challenge and database',attempts:500,accepted:success.length,uniqueOrders:orders.size,peakMockDbInFlight:peak,elapsedMs:elapsed,rejected:500-success.length}));
 console.log('PASS: checkout gates, authorization, invalid contacts, bot rejection, idempotency, price errors and 500 concurrent simulated requests');
})().catch(error=>{console.error(error);process.exitCode=1});
