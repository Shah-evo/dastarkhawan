const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),path=require('node:path');
const root=path.join(__dirname,'..'),origin='https://restaurant.example',base='https://testing.supabase.co',host='https://ipguat.apps.net.pk',statusBase=host+'/api',order=crypto.randomUUID(),basket=order.replaceAll('-',''),tracking=crypto.randomUUID(),payment=crypto.randomUUID();
const env={ORDER_ALLOWED_ORIGIN:origin,TURNSTILE_SECRET_KEY:'test',SUPABASE_URL:base,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_test"}',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_mock"}',PAYFAST_MODE:'sandbox',PAYFAST_CHECKOUT_ENABLED:'true',PAYFAST_CONTRACT_CONFIRMED:'true',PAYFAST_MERCHANT_ID:'12345',PAYFAST_MERCHANT_NAME:'Test Merchant',PAYFAST_SECURED_KEY:'mock-only-server-key',PAYFAST_CALLBACK_SECRET:'local-test-secret-not-a-live-credential',PAYFAST_STATUS_BASE:statusBase,PAYFAST_STATUS_IP:'192.0.2.1'};
let state='reserved',stored=null,providerCalls=0,confirmed=0,paid=false,createFailed=false;
let inquiry={status_code:'00',code:'00',basket_id:basket,merchant_id:'12345',currency_code:'PKR',transaction_amount:'800.00',transaction_id:'test-txn'};
async function fetcher(url,init){
 url=String(url);const a=init.body instanceof URLSearchParams?Object.fromEntries(init.body):init.body?JSON.parse(init.body):{};
 if(url.includes('challenges.cloudflare.com'))return Response.json({success:true,hostname:'restaurant.example',action:'checkout'});
 if(url.endsWith('/submit_payment_order')){assert.equal(a.p_provider,'payfast_sandbox');return Response.json({order_id:order,total:800,status:'pending',tracking_code:tracking,payment_id:payment,payment_status:paid?'verified':'unpaid',session_state:state,payfast_ready:!!stored})}
 if(url.endsWith('/claim_payment_session')){if(state!=='reserved')return Response.json(false);state='creating';return Response.json(true)}
 if(url.endsWith('/GetAccessToken')){providerCalls++;assert.equal(a.SECURED_KEY,env.PAYFAST_SECURED_KEY);assert.equal(a.BASKET_ID,basket);assert.equal(a.TXNAMT,'800');assert.equal(a.CURRENCY_CODE,'PKR');if(createFailed)throw Error('timeout');return Response.json({MERCHANT_ID:'12345',ACCESS_TOKEN:'mock-ephemeral-access-token'})}
 if(url.endsWith('/finish_payfast_session')){assert.equal(a.p_provider,'payfast_sandbox');assert.equal(a.p_basket,basket);stored=a.p_payload;state='created';return Response.json(true)}
 if(url.endsWith('/review_payment_session')){state='review';return Response.json(true)}
 if(url.endsWith('/take_payfast_session')){assert.equal(a.p_tracking_code,tracking);const result=stored;stored=null;return Response.json(result)}
 if(url.endsWith('/track_order'))return Response.json({status:'pending',fulfillment:'pickup',created_at:new Date().toISOString(),status_updated_at:new Date().toISOString(),payment_method:'online',payment_status:'unpaid',payfast_ready:!!stored});
 if(url.endsWith('/get_payfast_payment'))return Response.json(a.p_basket===basket?{amount:800,currency:'PKR',status:paid?'verified':'pending'}:null);
 if(url===statusBase+'/token'){assert.equal(a.secured_key,env.PAYFAST_SECURED_KEY);return Response.json({access_token:'mock-status-access-token'})}
 if(url===statusBase+'/transaction/basket_id/'+basket){assert.equal(init.headers.Authorization,'Bearer mock-status-access-token');return Response.json(inquiry)}
 if(url.endsWith('/confirm_payfast_payment')){confirmed++;assert.equal(a.p_transaction_id,'test-txn');assert.equal(a.p_amount,800);assert.equal(a.p_currency,'PKR');paid=true;return Response.json(true)}
 throw new Error('Unexpected request '+url);
}
function handler(name,overrides={}){let h;vm.runInNewContext(fs.readFileSync(path.join(root,'supabase/functions',name,'index.ts'),'utf8'),{Deno:{env:{get:k=>({...env,...overrides})[k]},serve:f=>h=f},URL,URLSearchParams,Response,Request,TextEncoder,TextDecoder,Uint8Array,AbortSignal,crypto:crypto.webcrypto,fetch:fetcher});return h}
const body={requestId:crypto.randomUUID(),fulfillment:'pickup',items:[{id:'pizza-fajita',size:'Small',extraIds:[],qty:1}],expectedTotal:800,customerName:'Isolated test',phone:'03990000001',address:null,notes:null,challengeToken:'test',paymentMethod:'online',paymentGateway:'payfast'};
const req=(name,b)=>new Request(base+'/functions/v1/'+name,{method:'POST',headers:{origin,apikey:'sb_publishable_test','Content-Type':'application/json'},body:JSON.stringify(b)});
(async()=>{
 const submit=handler('submit-order'),track=handler('track-order'),webhook=handler('payfast-webhook');
 for(const overrides of [{PAYFAST_CHECKOUT_ENABLED:'false'},{PAYFAST_CONTRACT_CONFIRMED:'false'},{PAYFAST_STATUS_BASE:'https://evil.example/api'},{PAYFAST_SECURED_KEY:undefined}]){
  assert.equal((await handler('submit-order',overrides)(req('submit-order',body))).status,503);
 }
 assert.equal(providerCalls,0);
 const receipts=await Promise.all((await Promise.all([submit(req('submit-order',body)),submit(req('submit-order',body))])).map(x=>x.json()));
 assert.ok(receipts.some(x=>x.payfast_ready));assert.equal(providerCalls,1);
 assert.ok(!JSON.stringify(receipts).includes(env.PAYFAST_SECURED_KEY));assert.ok(!JSON.stringify(receipts).includes('mock-ephemeral-access-token'));
 const retry=await (await submit(req('submit-order',body))).json();assert.equal(retry.payfast_ready,true);assert.equal(providerCalls,1);
 const tracked=await (await track(req('track-order',{trackingCode:tracking}))).json();assert.equal(tracked.payfast_ready,true);assert.equal(tracked.fields,undefined);
 assert.equal((await handler('track-order',{ORDER_ALLOWED_ORIGIN:undefined})(req('track-order',{trackingCode:tracking,action:'payfast_checkout'}))).status,403);
 const taken=await (await track(req('track-order',{trackingCode:tracking,action:'payfast_checkout'}))).json();
 assert.equal(taken.action,host+'/Ecommerce/api/Transaction/PostTransaction');assert.equal(taken.fields.TOKEN,'mock-ephemeral-access-token');
 const {validateForm}=require('../payfast-start.js');assert.equal(validateForm(taken,origin,base),true);
 assert.equal(validateForm({...taken,action:'https://evil.example'},origin,base),false);
 assert.equal(validateForm({...taken,fields:{...taken.fields,SECURED_KEY:'leak'}},origin,base),false);
 assert.equal((await track(req('track-order',{trackingCode:tracking,action:'payfast_checkout'}))).status,404);
 const notify=taken.fields.CHECKOUT_URL,valid=new Request(notify,{method:'POST',body:'err_code=000'});
 assert.equal((await webhook(new Request(notify.replace(/proof=.*/,'proof='+'0'.repeat(64))))).status,403);
 const good={...inquiry};
 for(const bad of [{status_code:'001'},{code:'001'},{merchant_id:'9'},{currency_code:'USD'},{transaction_amount:'799.00'},{basket_id:'wrong'},{transaction_amount:undefined}]){
   inquiry={...good,...bad};assert.equal((await webhook(valid.clone())).status,503);assert.equal(confirmed,0);
 }
 inquiry=good;assert.equal((await webhook(valid.clone())).status,200);assert.equal(confirmed,1);assert.equal((await webhook(valid.clone())).status,200);assert.equal(confirmed,1);
 paid=false;state='reserved';stored=null;createFailed=true;
 const failed=await (await submit(req('submit-order',body))).json();assert.equal(failed.payment_status,'review');assert.equal(failed.payfast_ready,false);
 await submit(req('submit-order',body));assert.equal(providerCalls,2);
 console.log('PASS: PayFast disabled/config checks, exact basket and PKR amount, one provider session, one-time hosted form, secret isolation, callback proof, authenticated inquiry, merchant/amount/currency/status mismatch, duplicate webhook and uncertain session handling.');
})().catch(e=>{console.error(e);process.exitCode=1});
