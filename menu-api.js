// The live database is the menu source of truth. On outage, no sample prices are rendered.
(() => {
'use strict';
const sizes=['Small','Medium','Large','Family'];
const photoLimits={pizza:4,burger:3,shawarma:3,roll:3,sides:4,drinks:4};
const safePhotoPath=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$/.test(x);
const safeId=x=>typeof x==='string'&&/^[a-z0-9-]{1,120}$/.test(x);
const posMoney=x=>Number.isInteger(x)&&x>0&&x<=1000000;
const nonNegativeMoney=x=>Number.isInteger(x)&&x>=0&&x<=100000;
const validText=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max;
function adapt(payload,demo){
 if(!payload||payload.version!==1||
  !['categories','products','deals','extras'].every(k=>Array.isArray(payload[k]))||
  !nonNegativeMoney(payload.delivery_fee)) throw new Error('Invalid menu payload');
 const labels={...demo.labels};
 for(const c of payload.categories){
  if(!Object.hasOwn(labels,c.id)||!validText(c.name,150))throw new Error('Invalid category');
  labels[c.id]=c.name;
 }
 const products=[], lookup=Object.create(null), extras=Object.fromEntries(Object.keys(labels).map(c=>[c,[]]));
 for(const p of payload.products){
  if(!safeId(p.id)||Object.hasOwn(lookup,p.id)||!Object.hasOwn(photoLimits,p.category)||
    !validText(p.name,150)||typeof p.desc!=='string'||p.desc.length>1000)throw new Error('Invalid product');
  if(p.index!==null&&p.index!==undefined&&(!Number.isInteger(p.index)||p.index<0||p.index>photoLimits[p.category]))throw new Error('Invalid image index');
  const item={id:p.id,category:p.category,name:p.name,desc:p.desc,index:p.index??undefined,photoPath:safePhotoPath(p.photo_path)?p.photo_path:undefined};
  if(p.category==='pizza'){
   const choices={};
   for(const s of sizes){if(Object.hasOwn(p.sizes||{},s)){if(!posMoney(p.sizes[s]))throw new Error('Invalid size price');choices[s]=p.sizes[s]}}
   if(!Object.keys(choices).length)throw new Error('Pizza has no available size');
   item.sizes=choices;
  }else{
   if(!posMoney(p.price))throw new Error('Invalid price');item.price=p.price;
  }
  products.push(item);lookup[item.id]=item;
 }
 for(const e of payload.extras){
  if(!Object.hasOwn(photoLimits,e.category)||!safeId(e.id)||!validText(e.name,150)||!posMoney(e.price)||extras[e.category].some(x=>x.id===e.id))throw new Error('Invalid extra');
  extras[e.category].push({id:e.id,name:e.name,price:e.price});
 }
 const deals=[];
 for(const d of payload.deals){
  if(!safeId(d.id)||Object.hasOwn(lookup,d.id)||!validText(d.name,150)||!posMoney(d.price)||!Array.isArray(d.items)||!d.items.length)throw new Error('Invalid deal');
  let regular=0;const descriptions=[];
  const items=d.items.map(([id,qty,size])=>{
   const p=lookup[id];
   if(!p||p.category==='deals'||!Number.isInteger(qty)||qty<1||qty>20)throw new Error('Invalid deal component');
   const price=p.category==='pizza'?p.sizes[size]:p.price;
   if(!posMoney(price)||(p.category!=='pizza'&&size!=null))throw new Error('Invalid variant');
   regular+=qty*price;descriptions.push((qty>1?qty+' × ':'')+(size?size+' ':'')+p.name);
   return size?[id,qty,size]:[id,qty];
  });
  const item={id:d.id,category:'deals',name:d.name,price:d.price,regular,photoPath:safePhotoPath(d.photo_path)?d.photo_path:undefined,desc:descriptions.join(' + '),items};
  deals.push(item);lookup[item.id]=item;
 }
 return {SIZE:demo.SIZE,labels,products,deals,all:[...products,...deals],byId:lookup,extras,deliveryFee:payload.delivery_fee,acceptingOrders:payload.accepting_orders===true,payfastEnabled:payload.payfast_enabled===true,onlinePaymentsEnabled:payload.online_payments_enabled===true};
}
async function load(demo,config,fetcher=fetch){
 const fallback={SIZE:demo.SIZE,labels:demo.labels,products:[],deals:[],all:[],byId:Object.create(null),extras:Object.fromEntries(Object.keys(demo.labels).map(k=>[k,[]])),deliveryFee:0,acceptingOrders:false,payfastEnabled:false,onlinePaymentsEnabled:false};
 if(!config?.enabled)return {data:fallback,mode:'unavailable'};
 let timer;
 try{
  const url=new URL(config.url);
  if(url.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
     typeof config.publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)){
   throw new Error('Invalid public Supabase configuration');
  }
  const controller=new AbortController();timer=setTimeout(()=>controller.abort(),8000);
  const response=await fetcher(url.origin+'/rest/v1/rpc/get_public_menu',{
   method:'POST',headers:{apikey:config.publishableKey,'Content-Type':'application/json'},body:'{}',
   signal:controller.signal,cache:'no-store'
  });
  if(!response.ok)throw new Error('Menu unavailable ('+response.status+')');
  return {data:adapt(await response.json(),demo),mode:'database'};
 }catch(error){
  console.warn('Dastarkhawan menu connection unavailable; menu temporarily unavailable.');
  return {data:fallback,mode:'unavailable'};
 }finally{clearTimeout(timer)}
}
window.DastarkhawanMenuApi={adapt,load,safePhotoPath};
})();
