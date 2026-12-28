const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.join(__dirname,'..'),api=require('../track.js');
const code=crypto.randomUUID(),other=crypto.randomUUID(),origin='https://restaurant.example',config={enabled:true,url:'https://testing.supabase.co',publishableKey:'sb_publishable_test'};
const timestamp='2026-12-28T14:00:00.000Z';
const backendRow={status:'preparing',payment_method:'cod',payment_status:'not_applicable',fulfillment:'delivery',created_at:timestamp,status_updated_at:timestamp,customer_name:'DO NOT RETURN',phone:'DO NOT RETURN',tracking_code:'DO NOT RETURN'};
let dbCalls=0;
function edge(overrides={}){
 let handler;
 const env={ORDER_ALLOWED_ORIGIN:origin,SUPABASE_URL:config.url,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_test"}',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_mock"}',...overrides};
 vm.runInNewContext(fs.readFileSync(path.join(root,'supabase/functions/track-order/index.ts'),'utf8'),{Deno:{env:{get:k=>env[k]},serve:f=>handler=f},URL,Response,Request,TextDecoder,AbortSignal,fetch:async(url,init)=>{
  assert.equal(url,config.url+'/rest/v1/rpc/track_order');
  assert.equal(init.headers.apikey,'sb_secret_mock');
  const input=JSON.parse(init.body);assert.deepEqual(Object.keys(input),['p_tracking_code']);dbCalls++;
  return Response.json(input.p_tracking_code===code?backendRow:null);
 }});
 return handler;
}
const req=(body,site=origin,key=config.publishableKey,method='POST')=>new Request(config.url+'/functions/v1/track-order',{method,headers:{origin:site,apikey:key,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})});
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 assert.equal(api.normalizeCode(code.toUpperCase()),code);assert.equal(api.normalizeCode('123'),null);
 assert.deepEqual(api.steps('pickup'),['pending','confirmed','preparing','ready','delivered']);assert.equal(api.label('delivered','pickup'),'Collected');
 assert.equal(api.label('ready','delivery'),'Ready for dispatch');assert.equal(api.terminal('cancelled'),true);
 const handler=edge();
 assert.equal((await handler(req({trackingCode:code},'https://bad.example'))).status,403);
 assert.equal((await handler(req({trackingCode:code},origin,'bad'))).status,401);
 assert.equal((await handler(req({trackingCode:code},origin,config.publishableKey,'GET'))).status,405);
 assert.equal((await handler(req({trackingCode:'invalid'}))).status,400);
 assert.equal((await handler(req({trackingCode:code,name:'extra'}))).status,400);
 assert.equal((await handler(req({trackingCode:'x'.repeat(300)}))).status,413);
 assert.equal(dbCalls,0);
 const preflight=await handler(req(null,origin,config.publishableKey,'OPTIONS'));
 assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
 const valid=await handler(req({trackingCode:code}));
 assert.equal(valid.status,200);assert.equal(valid.headers.get('cache-control'),'no-store');
 const projected=await valid.json();assert.deepEqual(Object.keys(projected).sort(),['checkout_url','created_at','fulfillment','payment_method','payment_status','status','status_updated_at']);
 assert.equal(projected.status,'preparing');assert.equal((await handler(req({trackingCode:other}))).status,404);
 assert.equal((await edge({ORDER_ALLOWED_ORIGIN:undefined})(req({trackingCode:other},'https://shah-evo.github.io'))).status,404);
 assert.equal((await edge({ORDER_ALLOWED_ORIGIN:'https://shah-evo.github.io'})(req({trackingCode:code},'https://shah-evo.github.io'))).status,503);
 assert.equal((await handler(req({trackingCode:code},'https://shah-evo.github.io'))).status,403);
 const read=await api.lookup(config,code,async(url,init)=>{assert.equal(url,config.url+'/functions/v1/track-order');assert.equal(init.method,'POST');assert.equal(init.cache,'no-store');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(JSON.parse(init.body).trackingCode,code);return Response.json(backendRow)});
 assert.equal(read.status,'preparing');assert.equal(read.customer_name,undefined);
 await assert.rejects(()=>api.lookup(config,other,async()=>Response.json({error:'missing'},{status:404})),e=>e.status===404);

 // Minimal DOM simulation of the actual frontend: no fake records on live site.
 class Element{
  constructor(){this.children=[];this.events={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.attrs={};this.classList={toggle:()=>{}}}
  append(...a){this.children.push(...a)}replaceChildren(...a){this.children=a}setAttribute(k,v){this.attrs[k]=v}
  addEventListener(k,f){this.events[k]=f}focus(){}
 }
 const elements=new Map(),docEvents={},winEvents={};
 const document={hidden:false,getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)},createElement:()=>new Element(),addEventListener:(k,f)=>docEvents[k]=f};
 const el=id=>document.getElementById(id);el('tracking-result').hidden=true;
 let removedFragment=false,timers=new Map(),lastTimer=0,status='preparing',calls=0;
 let fetcher=async()=>{calls++;return Response.json({...backendRow,status})};
 vm.runInNewContext(fs.readFileSync(path.join(root,'track.js'),'utf8'),{
  window:{DastarkhawanConfig:config,addEventListener:(k,f)=>winEvents[k]=f},document,
  location:{hash:'#'+code,pathname:'/track.html',search:''},history:{replaceState:(_,__,url)=>{assert.equal(url,'/track.html');removedFragment=true}},
  setTimeout:f=>{timers.set(++lastTimer,f);return lastTimer},clearTimeout:id=>timers.delete(id),fetch:(...a)=>fetcher(...a),AbortSignal,Intl,Date,
 });
 await flush();assert.equal(removedFragment,true);assert.equal(el('tracking-result').hidden,false);assert.equal(el('current-status').textContent,'Preparing your meal');
 assert.equal(el('status-steps').children.length,6);assert.equal(timers.size,1);assert.equal(calls,1);
 status='out_for_delivery';const first=[...timers.values()][0];first();await flush();assert.equal(el('current-status').textContent,'Out for delivery');
 document.hidden=true;docEvents.visibilitychange();assert.equal(timers.size,0);
 status='delivered';document.hidden=false;docEvents.visibilitychange();await flush();assert.equal(el('current-status').textContent,'Delivered');assert.equal(timers.size,0);
 el('tracking-code').value=other;el('tracking-code').events.input();assert.equal(el('tracking-result').hidden,true);
 fetcher=async()=>Response.json(null,{status:404});el('tracking-form').events.submit({preventDefault(){}});await flush();assert.equal(el('tracking-result').hidden,true);assert.match(el('lookup-message').textContent,/not found/);assert.equal(timers.size,0);
 winEvents.pagehide();assert.equal(el('tracking-code').value,'');
 console.log('PASS: tracking capability, origin/key validation, bounded input, privacy, missing code, no cached results, automatic refresh, terminal state, pickup labels, code removal and stale data clearing.');
})().catch(e=>{console.error(e);process.exitCode=1});
