// Customer-visible contact information is read from a dedicated public table.
// Links do not automatically send messages or carry an order/tracking code.
(() => {
'use strict';
const PHONE=/^[+][1-9][0-9]{7,14}$/;
const EMAIL=/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,63}$/;
function clean(value,pattern,max){
 if(typeof value!=='string')return null;
 const v=value.trim();return v.length<=max&&pattern.test(v)?v:null;
}
function normalizePhone(value){return clean(typeof value==='string'?value.replace(/[\s()-]/g,''):value,PHONE,16)}
function normalizeEmail(value){return clean(value,EMAIL,254)}
function normalizeAddress(value){return typeof value==='string'&&value.trim().length>=3&&value.trim().length<=250&&!/[\x00-\x1f\x7f]/.test(value)?value.trim():null}
function contactLinks(row){
 const result=[];
 const phone=normalizePhone(row?.public_phone),whatsapp=normalizePhone(row?.whatsapp_phone),email=normalizeEmail(row?.public_email);
 if(phone)result.push({label:'Call restaurant',detail:phone,href:'tel:'+phone});
 if(whatsapp)result.push({label:'WhatsApp',detail:whatsapp,href:'https://wa.me/'+whatsapp.slice(1),external:true});
 if(email)result.push({label:'Email restaurant',detail:email,href:'mailto:'+encodeURIComponent(email).replace('%40','@')});
 return result;
}
async function load(config,fetcher=fetch){
 if(!config?.enabled||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw new Error('Contact details unavailable.');
 const response=await fetcher(config.url+'/rest/v1/restaurant_contacts?select=public_phone,whatsapp_phone,public_email,public_address&id=eq.true',{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(10000),cache:'no-store',referrerPolicy:'no-referrer'});
 if(!response.ok)throw new Error('Contact details unavailable.');
 const rows=await response.json();
 if(!Array.isArray(rows)||rows.length!==1)throw new Error('Contact details unavailable.');
 return rows[0];
}
async function renderPublic(){
 const region=document.querySelector('[data-contact-region]');
 if(!region)return;
 const links=region.querySelector('[data-contact-links]'),status=region.querySelector('[data-contact-status]'),address=region.querySelector('[data-contact-address]');
 // Nothing is published until the restaurant explicitly configures a business contact.
 try{
  const row=await load(window.DastarkhawanConfig),list=contactLinks(row),location=normalizeAddress(row.public_address);
  links.replaceChildren();if(address){address.textContent=location||'';address.hidden=!location}
  if(!list.length&&!location){status.textContent='The restaurant has not published contact details yet.';return}
  status.textContent='';
  for(const item of list){
   const a=document.createElement('a'),label=document.createElement('strong'),detail=document.createElement('span');
   a.className='contact-option';a.href=item.href;if(item.external){a.target='_blank';a.rel='noopener noreferrer'}
   label.textContent=item.label;detail.textContent=item.detail;a.append(label,detail);links.append(a);
  }
 }catch{status.textContent='Contact details are temporarily unavailable.'}
}
const api={normalizePhone,normalizeEmail,normalizeAddress,contactLinks,load};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
window.DastarkhawanContacts=api;renderPublic();
})();
