const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://restaurant.example',base='https://testing.supabase.co';
const order=crypto.randomUUID(),tracking=crypto.randomUUID(),payment=crypto.randomUUID(),tracker='track_'+crypto.randomUUID(),secret='isolated-test-only';
const env={ORDER_ALLOWED_ORIGIN:origin,TURNSTILE_SECRET_KEY:'mock',SUPABASE_URL:base,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_test"}',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_mock"}',SAFEPAY_MODE:'sandbox',SAFEPAY_API_KEY:'mock-merchant',SAFEPAY_WEBHOOK_SECRET:secret,SAFEPAY_CHECKOUT_ENABLED:'true'};
function makeHandler(name,fetcher,overrides={}){
 let handler;vm.runInNewContext(fs.readFileSync(path.join(root,'supabase/functions',name,'index.ts'),'utf8'),{Deno:{env:{get:k=>({...env,...overrides})[k]},serve:f=>handler=f},URL,Response,Request,TextEncoder,TextDecoder,Uint8Array,AbortSignal,crypto:crypto.webcrypto,fetch:fetcher});
 return handler;
}
let session='reserved',link=null,paymentStatus='unpaid',providerCreates=0,confirmCalls=0,claimed=0,providerAmount=80000,providerState='TRACKER_STARTED',providerMerchant=env.SAFEPAY_API_KEY,providerEnvironment='sandbox',failInit=false;
const checkoutBody={requestId:crypto.randomUUID(),fulfillment:'pickup',items:[{id:'pizza-fajita',size:'Small',extraIds:[],qty:1}],expectedTotal:800,customerName:'Isolated Test',phone:'03990000001',address:null,notes:null,challengeToken:'mock-token',paymentMethod:'online'};
const providerBase='https://sandbox.api.getsafepay.com';
const goodData=()=>({token:tracker,client:providerMerchant,environment:providerEnvironment,state:providerState,purchase_totals:{base_amount:{currency:'PKR',amount:providerAmount},quote_amount:{currency:'PKR',amount:providerAmount}}});
async function fetcher(url,init){
 const args=init.body?JSON.parse(init.body):{};
 if(url.includes('challenges.cloudflare.com'))return Response.json({success:true,hostname:'restaurant.example',action:'checkout'});
 if(url.endsWith('/submit_payment_order')){assert.equal(args.p_payment_method,'online');assert.equal(args.p_provider,'safepay_sandbox');return Response.json({order_id:order,tracking_code:tracking,status:'pending',total:800,payment_id:payment,payment_status:paymentStatus,session_state:session,checkout_url:link})}
 if(url.endsWith('/claim_payment_session')){if(session!=='reserved')return Response.json(false);session='creating';claimed++;return Response.json(true)}
 if(url.endsWith('/finish_payment_session')){assert.equal(args.p_tracker,tracker);assert.equal(new URL(args.p_url).searchParams.get('beacon'),tracker);assert.equal(new URL(args.p_url).searchParams.get('redirect_url'),origin+'/payment-return.html');session='created';link=args.p_url;return Response.json(true)}
 if(url.endsWith('/review_payment_session')){session='review';paymentStatus='review';return Response.json(true)}
 if(url===providerBase+'/order/v1/init'){providerCreates++;assert.equal(args.amount,800);assert.equal(args.currency,'PKR');assert.equal(args.client,env.SAFEPAY_API_KEY);if(failInit)throw new Error('ambiguous network failure');return Response.json({data:{token:tracker},status:{errors:[]}})}
 if(url===providerBase+'/order/v1/'+tracker)return Response.json({data:goodData(),status:{errors:[]}});
 if(url.endsWith('/confirm_online_payment')){confirmCalls++;assert.equal(args.p_provider,'safepay_sandbox');assert.equal(args.p_tracker,tracker);if(args.p_amount!==800||args.p_currency!=='PKR')return Response.json(false);paymentStatus='verified';return Response.json(true)}
 throw Error('Unexpected URL '+url);
}
const checkoutReq=(body=checkoutBody)=>new Request(base+'/functions/v1/submit-order',{method:'POST',headers:{origin,apikey:'sb_publishable_test','Content-Type':'application/json'},body:JSON.stringify(body)});
function eventReq(data,sig=crypto.createHmac('sha512',secret).update(JSON.stringify(data)).digest('hex')){return new Request(base+'/functions/v1/payment-webhook',{method:'POST',headers:{'Content-Type':'application/json','x-sfpy-signature':sig},body:JSON.stringify({data})})}
(async()=>{
 const submit=makeHandler('submit-order',fetcher);
 assert.equal((await makeHandler('submit-order',fetcher,{SAFEPAY_CHECKOUT_ENABLED:'false'})(checkoutReq())).status,503);
 assert.equal((await makeHandler('submit-order',fetcher,{SAFEPAY_API_KEY:undefined})(checkoutReq())).status,503);
 assert.equal((await submit(checkoutReq({...checkoutBody,paymentMethod:'invalid'}))).status,400);
 assert.equal(providerCreates,0);
 const responses=await Promise.all([submit(checkoutReq()),submit(checkoutReq())]);const receipts=await Promise.all(responses.map(r=>r.json()));
 assert.ok(receipts.some(x=>x.checkout_url));assert.equal(providerCreates,1);assert.equal(claimed,1);assert.equal(paymentStatus,'unpaid');
 const retry=await (await submit(checkoutReq())).json();assert.equal(retry.checkout_url,link);assert.equal(providerCreates,1);
 const webhook=makeHandler('payment-webhook',fetcher),paid={tracker,state:'TRACKER_ENDED'};
 assert.equal((await webhook(eventReq(paid,'0'.repeat(128)))).status,403);assert.equal(confirmCalls,0);
 assert.equal((await webhook(eventReq({tracker,state:'TRACKER_STARTED'}))).status,200);assert.equal(confirmCalls,0);
 assert.equal((await webhook(eventReq(paid))).status,503);assert.equal(confirmCalls,0); // signed but provider not paid
 providerState='TRACKER_ENDED';providerMerchant='wrong';assert.equal((await webhook(eventReq(paid))).status,503);assert.equal(confirmCalls,0);
 providerMerchant=env.SAFEPAY_API_KEY;providerEnvironment='production';assert.equal((await webhook(eventReq(paid))).status,503);assert.equal(confirmCalls,0);
 providerEnvironment='sandbox';providerAmount=79900;assert.equal((await webhook(eventReq(paid))).status,503);assert.equal(paymentStatus,'unpaid');
 providerAmount=80000;assert.equal((await webhook(eventReq(paid))).status,200);assert.equal(paymentStatus,'verified');
 assert.equal((await webhook(eventReq(paid))).status,200); // duplicate delivery safe SQL confirmation
 session='reserved';paymentStatus='unpaid';link=null;failInit=true;providerState='TRACKER_STARTED';
 const failed=await (await submit(checkoutReq())).json();assert.equal(failed.payment_status,'review');assert.equal(failed.checkout_url,null);
 await submit(checkoutReq());assert.equal(providerCreates,2); // no repeat on ambiguous error
 global.window={};require('../order-api.js');let api=window.DastarkhawanOrderApi;
 assert.equal(api.paymentLink('https://getsafepay.com.evil.example/checkout/pay'),null);
 assert.equal(api.paymentLink('javascript:alert(1)'),null);assert.ok(api.paymentLink(providerBase+'/checkout/pay?beacon='+tracker));
 const contact={customerName:'Test user',phone:'03990000001'};
 const a=api.buildPayload(checkoutBody.items,'pickup',800,contact,'mock',crypto.randomUUID,'cod');
 const b=api.buildPayload(checkoutBody.items,'pickup',800,contact,'mock',crypto.randomUUID,'online');assert.notEqual(a.requestId,b.requestId);
 console.log('PASS: gateway/config gates, concurrent session claim, exact amount, safe link, retry recovery, HMAC rejection, independent status, wrong merchant/environment/amount rejection, duplicate callback, uncertain request review, payment-method idempotency.');
})().catch(e=>{console.error(e);process.exitCode=1});
