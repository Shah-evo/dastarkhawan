const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
global.window={};require(path.join(root,'order-api.js'));const api=window.DastarkhawanOrderApi;
const testId='cc2b5aad-cb0a-4645-a7fa-e02f15612345',secondId='dc2b5aad-cb0a-4645-a7fa-e02f15612345';
const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const input=[{id:'burger-zinger',size:null,qty:1,extraIds:[],name:'DO NOT SEND',phone:'DO NOT SEND',price:5}];
const expected={order_id:testId,total:400,status:'pending',is_demo:true};
const config={enabled:true,url:'https://testing.supabase.co',publishableKey:'sb_publishable_test'};
(async()=>{
 const payload=api.buildPayload(input,'pickup',400,storage,()=>testId);
 assert.deepEqual(payload.items,[{id:'burger-zinger',size:null,qty:1,extraIds:[]}]);
 assert.equal(api.buildPayload(input,'pickup',400,storage,()=>secondId).requestId,testId);
 assert.equal(api.buildPayload(input,'delivery',500,storage,()=>secondId).requestId,secondId);
 api.clearPending(storage);assert.equal(store.size,0);
 const response=await api.submit(config,payload,async(url,init)=>{
   assert.equal(url,'https://testing.supabase.co/functions/v1/submit-demo-order');assert.equal(init.headers.apikey,'sb_publishable_test');
   assert.deepEqual(JSON.parse(init.body),payload);return Response.json(expected);
 });assert.deepEqual(response,expected);
 await assert.rejects(()=>api.submit(config,payload,async()=>Response.json({error:'Price changed'},{status:409})),/Price changed/);
 await assert.rejects(()=>api.submit(config,payload,async()=>Response.json({...expected,total:1})),/incomplete/);
 await assert.rejects(()=>api.submit({...config,publishableKey:'sb_secret_no'},payload,async()=>{throw Error('Should not be called')}),/Database unavailable/);
 let handler,backendCalls=0;
 const source=fs.readFileSync(path.join(root,'supabase/functions/submit-demo-order/index.ts'),'utf8');
 vm.runInNewContext(source,{Deno:{env:{get:k=>({SUPABASE_URL:config.url,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_test"}',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_mock"}'})[k]},serve:f=>handler=f},Response,Request,TextDecoder,AbortSignal,fetch:async(url,init)=>{
   backendCalls++;assert.equal(url,config.url+'/rest/v1/rpc/submit_demo_order');assert.equal(init.headers.apikey,'sb_secret_mock');
   assert.deepEqual(JSON.parse(init.body),{p_request_id:testId,p_fulfillment:'pickup',p_items:payload.items,p_expected_total:400});return Response.json(expected);
 }});
 const req=(body,key='sb_publishable_test',origin='https://shah-evo.github.io')=>new Request('https://testing.supabase.co/functions/v1/submit-demo-order',{method:'POST',headers:{origin,apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await handler(req(payload))).status,200);assert.equal(backendCalls,1);
 assert.equal((await handler(req({...payload,phone:'not allowed'}))).status,400);
 assert.equal((await handler(req(payload,'wrong-key'))).status,401);
 assert.equal((await handler(req(payload,'sb_publishable_test','https://other.example'))).status,403);
 assert.equal((await handler(req({...payload,items:[{...payload.items[0],qty:500}]}))).status,400);
 assert.equal((await handler(req({...payload,items:[{...payload.items[0],extraIds:['cheese','cheese']}]}))).status,400);
 assert.equal(backendCalls,1);
 console.log('PASS: idempotent checkout, server-only order call, price response, no PII, API key and origin checks, malformed order rejection');
})().catch(error=>{console.error(error);process.exitCode=1});
