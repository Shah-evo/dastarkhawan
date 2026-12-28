(()=>{
'use strict';
const codePattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const actions=['https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction','https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction'];
const fields=['MERCHANT_ID','MERCHANT_NAME','TOKEN','BASKET_ID','TXNAMT','CURRENCY_CODE','CUSTOMER_MOBILE_NO','ORDER_DATE','PROCCODE','SIGNATURE','VERSION','TXNDESC','TRAN_TYPE','SUCCESS_URL','FAILURE_URL','CHECKOUT_URL'];
function validateForm(data,origin,backend){
 if(!data||!actions.includes(data.action)||!data.fields||Object.keys(data.fields).length!==fields.length||fields.some(k=>typeof data.fields[k]!=='string'||data.fields[k].length>2048))return false;
 const f=data.fields;
 if(f.CURRENCY_CODE!=='PKR'||!/^\d{1,7}$/.test(f.TXNAMT)||Number(f.TXNAMT)<1||Number(f.TXNAMT)>1100000||!/^\d{1,20}$/.test(f.MERCHANT_ID)||!(/^[0-9a-f]{32}$/.test(f.BASKET_ID))||f.TOKEN.length<10||f.SUCCESS_URL!==origin+'/payment-return.html'||f.FAILURE_URL!==f.SUCCESS_URL)return false;
 try{const cb=new URL(f.CHECKOUT_URL);return cb.origin===backend&&cb.pathname==='/functions/v1/payfast-webhook'&&cb.searchParams.get('basket')===f.BASKET_ID&&/^[a-f0-9]{64}$/.test(cb.searchParams.get('proof')||'')}catch{return false}
}
if(typeof module!=='undefined'&&module.exports){module.exports={validateForm};return}
const form=document.getElementById('start-form'),status=document.getElementById('status'),button=document.getElementById('continue'),email=document.getElementById('email');
let code=location.hash.slice(1);try{history.replaceState(null,'',location.pathname)}catch{}
const c=window.DastarkhawanConfig;
if(!codePattern.test(code)||location.protocol!=='https:'||/(^|\.)github\.io$/i.test(location.hostname)||!c?.enabled||c.orderOrigin!==location.origin||c.checkoutEnabled!==true||c.onlinePaymentsEnabled!==true||c.payfastEnabled!==true||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(c.publishableKey)){code='';return}
form.hidden=false;status.textContent='Your payment method is selected on PayFast.';
form.addEventListener('submit',async event=>{
 event.preventDefault();if(button.disabled||!code)return;button.disabled=true;status.textContent='Opening secure checkout…';
 const saved=code;code='';
 try{
  const res=await fetch(c.url+'/functions/v1/track-order',{method:'POST',headers:{apikey:c.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({trackingCode:saved,action:'payfast_checkout'}),signal:AbortSignal.timeout(12000),cache:'no-store',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('No available session');
  const data=await res.json();if(!validateForm(data,location.origin,c.url))throw Error('Invalid form');
  const post=document.createElement('form');post.method='POST';post.action=data.action;post.hidden=true;
  for(const [key,value] of Object.entries({...data.fields,CUSTOMER_EMAIL_ADDRESS:email.value.trim()})){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=value;post.append(input)}
  email.value='';document.body.append(post);post.submit();
 }catch{form.hidden=true;email.value='';status.textContent='Payment session unavailable or already opened. Check the order status or contact the restaurant before trying another payment.'}
});
window.addEventListener('pagehide',()=>{code='';email.value='';form.hidden=true});
})();
