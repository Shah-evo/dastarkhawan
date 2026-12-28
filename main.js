(async () => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt=n=>'Rs. '+n.toLocaleString('en-PK');
const result=await window.DastarkhawanMenuApi.load(window.DastarkhawanMenu,window.DastarkhawanConfig);
const {SIZE,labels,products,deals,all,byId,extras,deliveryFee}=result.data;
const sourceStatus=$('#menu-source');const dealFilter=$('[data-filter=deals]');if(dealFilter)dealFilter.textContent=deals.length+' Deals';
sourceStatus.textContent=result.mode==='database'?'': 'Menu temporarily unavailable. Please refresh.';sourceStatus.hidden=result.mode==='database';
const checkoutReady=result.mode==='database'&&window.DastarkhawanOrderApi.canOrder(window.DastarkhawanConfig,result.data);
const sizesFor=p=>p.sizes||SIZE;
const defaultSize=p=>Object.hasOwn(sizesFor(p),'Medium')?'Medium':Object.keys(sizesFor(p))[0];
const currentSize=(p,size)=>Object.hasOwn(sizesFor(p),size)?size:defaultSize(p);
const priceOf=p=>p.category==='pizza'?sizesFor(p)[defaultSize(p)]:p.price;
// Each image is a view into a dedicated generated contact sheet. The rectangle
// maintains its native aspect ratio while CSS crops it to the card's frame.
function hasPhoto(item){return Boolean(item.photoPath)||Number.isInteger(item.index)}
function photo(item,cls='food-photo'){
 const outer=document.createElement('div');outer.className=cls;outer.setAttribute('role','img');outer.setAttribute('aria-label','Illustration of '+item.name);
 if(item.photoPath&&window.DastarkhawanMenuApi.safePhotoPath(item.photoPath)){
  const image=document.createElement('img');image.className='uploaded-menu-photo';image.alt=item.name;image.loading='lazy';image.decoding='async';
  image.src=window.DastarkhawanConfig.url+'/storage/v1/object/public/menu-photos/'+item.photoPath;
  image.addEventListener('error',()=>{image.remove();if(Number.isInteger(item.index)){const fallback=photo({...item,photoPath:undefined},cls);outer.replaceChildren(...fallback.childNodes)}else outer.append(element('span','menu-photo-fallback',item.name))},{once:true});
  outer.append(image);return outer;
 }
 const el=document.createElement('div');el.className='photo-cell';let url,cols,rows,row=0,ar;
 if(item.category==='pizza'){url='pizzas-grid.webp';cols=5;rows=1;ar=.60}
 else if(item.category==='burger'){url='burgers-grid.webp';cols=4;rows=1;ar=.75}
 else if(item.category==='sides'||item.category==='drinks'){url='sides-drinks-grid.webp';cols=5;rows=2;row=item.category==='drinks'?1:0;ar=1}
 else{url='wraps-grid.webp';cols=4;rows=2;row=item.category==='roll'?1:0;ar=1}
 el.style.setProperty('--cell-ar',ar);el.style.backgroundImage='url(assets/'+url+')';el.style.backgroundSize=(cols*100)+'% '+(rows*100)+'%';el.style.backgroundPosition=(item.index/(cols-1)*100)+'% '+(rows>1?row*100:50)+'%';outer.append(el);return outer
}
function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function makeBtn(text,cls,action){const el=element('button',cls,text);el.type='button';if(action)el.addEventListener('click',action);return el}
const selected={pizza:'pizza-fajita',burger:'burger-zinger',shawarma:'shawarma-zinger',roll:'roll-zinger'};
const categorySizes={pizza:'Medium'};
function sizeButtons(current,onChange,showPrices=true,options=SIZE){const row=element('div','size-row');row.setAttribute('role','group');row.setAttribute('aria-label','Pizza size');for(const [s,n] of Object.entries(options)){const b=makeBtn(s,'size-option'+(current===s?' active':''),()=>{for(const x of row.children){x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))}onChange(s)});b.setAttribute('aria-pressed',String(current===s));if(showPrices)b.append(element('b','',fmt(n)));row.append(b)}return row}
function drawProduct(category){
 const zone=$('[data-products="'+category+'"]');zone.replaceChildren();const choices=products.filter(x=>x.category===category);if(!choices.length){zone.append(element('p','empty','No items currently available in this collection.'));return;}if(!choices.some(p=>p.id===selected[category]))selected[category]=choices[0].id;const tabs=element('div','product-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Choose '+labels[category]);
 for(const p of choices){const tab=makeBtn('', 'product-tab',()=>{selected[category]=p.id;drawProduct(category);const viewer=$('[data-viewer="'+category+'"]');viewer.classList.add('model-change');window.foodStudios?.[category]?.nudge?.();setTimeout(()=>viewer.classList.remove('model-change'),280);const active=zone.querySelector('[aria-pressed=true]');active?.focus({preventScroll:true})});tab.append(element('span','',p.name));if(p.price)tab.append(element('small','',fmt(p.price)));tab.setAttribute('aria-pressed',String(selected[category]===p.id));tabs.append(tab)}
 const p=byId[selected[category]];if(category==='pizza')categorySizes.pizza=currentSize(p,categorySizes.pizza);const detail=element('div','selected-product'), info=element('div','selection-info'),price=element('span','selection-price',fmt(p.category==='pizza'?sizesFor(p)[categorySizes.pizza]:p.price));info.append(element('h3','',p.name),element('p','',p.desc),price);if(hasPhoto(p))detail.append(photo(p,'selected-photo'));detail.append(info);zone.append(tabs,detail);
 if(category==='pizza')zone.append(sizeButtons(categorySizes.pizza,s=>{categorySizes.pizza=s;price.textContent=fmt(sizesFor(p)[s])},true,sizesFor(p)));
 const actions=element('div','product-actions');actions.append(makeBtn('Customize & add','button primary',()=>openCustomize(p.id,category==='pizza'?categorySizes.pizza:null)));let full=element('a','button ghost','Full menu');full.href='#menu';full.addEventListener('click',()=>setFilter(category));actions.append(full);zone.append(actions)
}
for(const cat of ['pizza','burger','shawarma','roll'])drawProduct(cat);
let filter='all', query='', sort='featured', menuSizes={};
const grid=$('#menu-grid');$('[data-filter="deals"]').textContent=deals.length+' Deals';
function addTilt(card){if(reduced)return;card.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const b=card.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;card.style.setProperty('--rx',((.5-y)*10)+'deg');card.style.setProperty('--ry',((x-.5)*12)+'deg');card.style.setProperty('--lift','-4px');card.style.setProperty('--sx',(x*100)+'%');card.style.setProperty('--sy',(y*100)+'%')});card.addEventListener('pointerleave',()=>{card.style.setProperty('--rx','0deg');card.style.setProperty('--ry','0deg');card.style.setProperty('--lift','0px')})}
function menuCard(p,i){
 const card=element('article','menu-card');card.style.setProperty('--i',Math.min(i,9));card.append(element('div','card-shine'));const visual=element('div','menu-image');let tag=element('span','menu-tag',p.category==='deals'?(p.regular>p.price?'SAVE '+fmt(p.regular-p.price):'Deal'):labels[p.category]);visual.append(tag);
 if(p.category==='sides'||p.category==='drinks')visual.classList.add('menu-image-new');
 if(!hasPhoto(p)&&p.category!=='deals'){visual.classList.add('menu-image-text');visual.append(element('span','menu-category-label',labels[p.category]));}
 else if(p.category==='deals'){if(p.photoPath)visual.append(photo(p));else{for(const [id,q] of p.items.slice(0,3)){if(hasPhoto(byId[id])){visual.append(photo(byId[id]));if(p.items.length===1&&q>1)visual.append(photo(byId[id]))}}if(!visual.querySelector('.food-photo')){visual.classList.add('menu-image-text');visual.append(element('span','menu-category-label','Deal'))}}}
 else visual.append(photo(p));card.append(visual);
 const c=element('div','menu-card-content');c.append(element('h3','',p.name),element('p','menu-description',p.desc));const pr=element('div','price-row'),price=element('strong','',fmt(p.category==='pizza'?sizesFor(p)[currentSize(p,menuSizes[p.id])]:p.price));pr.append(price);
 if(p.category==='deals'&&p.regular>p.price){const saving=element('div','');saving.append(element('del','',fmt(p.regular)));pr.append(saving)}
 c.append(pr);
 if(p.category==='pizza'){const current=currentSize(p,menuSizes[p.id]);c.append(sizeButtons(current,s=>{menuSizes[p.id]=s;price.textContent=fmt(sizesFor(p)[s])},true,sizesFor(p)))}
 c.append(makeBtn((p.category==='pizza'||extras[p.category].length)?'Customize & add':'Add to cart','button primary',()=>(p.category==='pizza'||extras[p.category].length)?openCustomize(p.id,p.category==='pizza'?currentSize(p,menuSizes[p.id]):null):addToCart(p.id,null)));card.append(c);addTilt(card);return card
}
function renderMenu(){
 grid.replaceChildren();const q=query.trim().toLowerCase();const shown=all.filter(p=>(filter==='all'||p.category===filter)&&(!q||(p.name+' '+p.desc).toLowerCase().includes(q)));if(sort==='price-low')shown.sort((a,b)=>priceOf(a)-priceOf(b));
 if(sort==='price-high')shown.sort((a,b)=>priceOf(b)-priceOf(a));
 if(sort==='name')shown.sort((a,b)=>a.name.localeCompare(b.name));
 $('#menu-count').textContent=shown.length+' '+(shown.length===1?'item':'items')+(filter==='deals'?' · curated bundle prices':'');
 if(!shown.length)grid.append(element('div','empty','No matching items. Try a different filter or search.'));else shown.forEach((p,i)=>grid.append(menuCard(p,i)))
}
function setFilter(f){filter=f;$$('.filters button').forEach(b=>{const a=b.dataset.filter===f;b.classList.toggle('active',a);b.setAttribute('aria-pressed',String(a))});renderMenu()}
$$('.filters button').forEach(b=>b.addEventListener('click',()=>setFilter(b.dataset.filter)));$('#menu-search').addEventListener('input',e=>{query=e.target.value;renderMenu()});$('#menu-sort').addEventListener('change',e=>{sort=e.target.value;renderMenu()});renderMenu();
const nav=$('#nav'),navItems=$('.nav nav'),links=$$('.nav nav a'),toggle=$('.mobile-nav');
toggle.addEventListener('click',()=>{let open=navItems.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open))});links.forEach(a=>a.addEventListener('click',()=>{navItems.classList.remove('open');toggle.setAttribute('aria-expanded','false')}));
const chapters=$$('.chapter');let frame=false,activeChapter='pizza',progress={};
function scrollUpdate(){
 frame=false;let y=scrollY,max=document.documentElement.scrollHeight-innerHeight;$('.progress').style.width=(max>0?y/max*100:0)+'%';nav.classList.toggle('scrolled',y>35);
 let current='pizza';for(const section of chapters){const r=section.getBoundingClientRect(),pinned=getComputedStyle(section.querySelector('.chapter-sticky')).position==='sticky',range=Math.max(1,section.offsetHeight-innerHeight),p=Math.max(0,Math.min(1,pinned?-r.top/range:(innerHeight-r.top)/(innerHeight+r.height)));progress[section.id]=p;section.querySelector('.chapter-track div').style.width=(p*100)+'%';window.foodStudios?.[section.id]?.progress(p);section.style.setProperty('--visibility',r.top>innerHeight*.88?.92:1);if(r.top<innerHeight*.43)current=section.id}
 if($('#menu').getBoundingClientRect().top<innerHeight*.43)current='menu';activeChapter=current;links.forEach(a=>a.classList.toggle('active',a.hash==='#'+current))
}
function schedule(){if(!frame){frame=true;requestAnimationFrame(scrollUpdate)}}window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);scrollUpdate();
for(const viewer of $$('.viewer')){const category=viewer.dataset.viewer,motion=viewer.querySelector('.motion');let paused=reduced;function sync(){motion.textContent=paused?'▶':'Ⅱ';motion.setAttribute('aria-pressed',String(paused));motion.setAttribute('aria-label',(paused?'Resume ':'Pause ')+category+' motion');window.foodStudios?.[category]?.pause(paused)}motion.addEventListener('click',()=>{paused=!paused;sync()});sync();viewer.querySelectorAll('[data-rotate]').forEach(btn=>btn.addEventListener('click',()=>window.foodStudios?.[category]?.rotate(Number(btn.dataset.rotate))))}
if(!reduced){let targetX=0,targetY=0,x=0,y=0,raf=0;function step(){x+=(targetX-x)*.10;y+=(targetY-y)*.10;document.documentElement.style.setProperty('--px',(x*23).toFixed(2)+'px');document.documentElement.style.setProperty('--py',(y*16).toFixed(2)+'px');if(activeChapter!=='menu')window.foodStudios?.[activeChapter]?.pointer?.(x,y);if(Math.abs(x-targetX)+Math.abs(y-targetY)>.001){raf=requestAnimationFrame(step)}else raf=0}
 window.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;targetX=(e.clientX/innerWidth-.5)*2;targetY=(e.clientY/innerHeight-.5)*2;if(!raf)raf=requestAnimationFrame(step)},{passive:true});document.addEventListener('pointerleave',()=>{targetX=targetY=0;if(!raf)raf=requestAnimationFrame(step)})}
const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');observer.unobserve(e.target)}}),{threshold:.1});$$('.reveal').forEach(el=>observer.observe(el));

// A local cart stores only known product IDs and selections, never contact details.
const MAX_QTY=20, CART_KEY='dastarkhawan.cart.v2';
const dialog=$('#cart-dialog'), form=$('#checkout-form'), custom=$('#custom-dialog');
let cart={},toastTimer,customItem=null,customTrigger=null,cartTrigger=null,checkoutBusy=false;
function normalizeLine(id,size,selectedExtras=[],qty=1){
 const item=Object.hasOwn(byId,id)?byId[id]:null;
 if(!item||!Array.isArray(selectedExtras)||!Number.isInteger(qty)||qty<1||qty>MAX_QTY)return null;
 if(item.category==='pizza'&&!Object.hasOwn(item.sizes||SIZE,size))return null;
 if(item.category!=='pizza')size=null;
 const options=extras[item.category].filter(x=>selectedExtras.includes(x.id));
 const extraIds=options.map(x=>x.id);
 const price=(size?(item.sizes||SIZE)[size]:item.price)+options.reduce((sum,x)=>sum+x.price,0);
 const label=item.name+(size?' · '+size:'');
 return {id,size,extraIds,label,detail:options.map(x=>x.name).join(', '),price,qty};
}
function lineKey(item){return JSON.stringify([item.id,item.size,item.extraIds])}
function saveCart(){try{localStorage.setItem(CART_KEY,JSON.stringify(Object.values(cart).map(({id,size,extraIds,qty})=>({id,size,extraIds,qty}))))}catch{}}
function restoreCart(){
 try{const data=JSON.parse(localStorage.getItem(CART_KEY)||'[]');if(!Array.isArray(data))return;
 for(const row of data.slice(0,100)){
  if(!row||!Array.isArray(row.extraIds))continue;
  const item=normalizeLine(row.id,row.size,row.extraIds,row.qty);if(item)cart[lineKey(item)]=item;
 }}catch{}
}
function showToast(message,duration=5000){
 const toast=$('#toast');toast.textContent=message;toast.classList.add('show');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),duration);
}
function openCart(){if(!dialog.open){cartTrigger=document.activeElement;renderCart();dialog.showModal();if(checkoutReady)initChallenge()}else renderCart()}
function addToCart(id,size,selectedExtras=[],qty=1){
 if(checkoutBusy)return;
 const item=normalizeLine(id,size,selectedExtras,qty);if(!item)return;
 const key=lineKey(item),existing=cart[key];if(existing)existing.qty=Math.min(MAX_QTY,existing.qty+qty);else cart[key]=item;
 saveCart();openCart();
}
function openCustomize(id,size){
 const item=byId[id];if(!item)return;
 customTrigger=document.activeElement;customItem={id,size:item.category==='pizza'?currentSize(item,size):null};
 $('#custom-name').textContent=item.name;$('#custom-description').textContent=item.desc;
 $('#custom-size').replaceChildren();
 if(item.category==='pizza'){
  $('#custom-size').append(sizeButtons(customItem.size,s=>{customItem.size=s;updateCustomTotal()},true,sizesFor(item)));$('#custom-size').hidden=false;
 }else $('#custom-size').hidden=true;
 const optionList=$('#custom-extras');optionList.replaceChildren();
 for(const extra of extras[item.category]){
  const row=element('label','extra-row'),check=element('input');check.type='checkbox';check.value=extra.id;
  check.addEventListener('change',updateCustomTotal);
  row.append(check,element('span','',extra.name),element('strong','',fmt(extra.price)));optionList.append(row);
 }
 $('#custom-quantity').value='1';
 updateCustomTotal();custom.showModal();
}
function customOptions(){return [...$('#custom-extras').querySelectorAll('input:checked')].map(x=>x.value)}
function customQuantity(){return Math.max(1,Math.min(MAX_QTY,Number.parseInt($('#custom-quantity').value,10)||1))}
function updateCustomTotal(){if(!customItem)return;const line=normalizeLine(customItem.id,customItem.size,customOptions(),customQuantity());$('#custom-total').textContent=line?fmt(line.price*line.qty):fmt(0)}
$('#custom-quantity').addEventListener('input',updateCustomTotal);
$('#custom-close').addEventListener('click',()=>custom.close());
custom.addEventListener('click',e=>{if(e.target===custom)custom.close()});
custom.addEventListener('close',()=>{if(!dialog.open)customTrigger?.focus({preventScroll:true})});
$('#custom-form').addEventListener('submit',e=>{
 e.preventDefault();if(!customItem)return;
 const {id,size}=customItem,options=customOptions(),qty=customQuantity();
 custom.close();addToCart(id,size,options,qty);cartTrigger=customTrigger;
});
$('#open-bag').addEventListener('click',openCart);
for(const id of ['#close-bag','#continue-browsing'])$(id).addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>{if(cartTrigger?.isConnected)cartTrigger.focus({preventScroll:true});else $('#open-bag').focus({preventScroll:true})});
function totals(){
 const items=Object.values(cart);const subtotal=items.reduce((sum,item)=>sum+item.qty*item.price,0);
 const delivery=subtotal&&$('#fulfillment').value==='delivery'?deliveryFee:0;
 return {subtotal,delivery,total:subtotal+delivery,count:items.reduce((sum,item)=>sum+item.qty,0)};
}
function renderCart(){
 const list=$('#cart-list'),items=Object.entries(cart);list.replaceChildren();
 if(!items.length)list.append(element('p','cart-empty','Your cart is empty. Explore the menu and add something to your table.'));
 for(const [id,item] of items){
  const r=element('div','cart-row'),details=element('div','cart-item-details'),qty=element('div','qty');
  details.append(element('strong','',item.label));
  if(item.detail)details.append(element('small','cart-extras',item.detail));
  details.append(element('small','',fmt(item.price*item.qty)));
  const remove=makeBtn('Remove','remove-item',()=>{if(checkoutBusy)return;delete cart[id];saveCart();renderCart()});details.append(remove);
  const minus=makeBtn('−','',()=>{if(checkoutBusy)return;if(--cart[id].qty<1)delete cart[id];saveCart();renderCart()}),plus=makeBtn('+','',()=>{if(checkoutBusy)return;cart[id].qty=Math.min(MAX_QTY,cart[id].qty+1);saveCart();renderCart()});
  minus.setAttribute('aria-label','Decrease '+item.label);plus.setAttribute('aria-label','Increase '+item.label);plus.disabled=item.qty>=MAX_QTY;
  qty.append(minus,element('span','',item.qty),plus);r.append(details,qty);list.append(r);
 }
 const {subtotal,delivery,total,count}=totals();
 $('#bag-count').textContent=count;$('#cart-subtotal').textContent=fmt(subtotal);$('#cart-delivery').textContent=fmt(delivery);$('#cart-total').textContent=fmt(total);
 form.hidden=!count;$('#place-order').disabled=!count||checkoutBusy||!checkoutReady||!challengeToken;
}
const fulfillment=$('#fulfillment'),paymentMethod=$('#payment-method'),checkoutStatus=$('#checkout-status'),placeOrder=$('#place-order');
const fields=$('#customer-fields'),nameInput=$('#customer-name'),phoneInput=$('#customer-phone'),addressInput=$('#delivery-address'),notesInput=$('#order-notes');
let challengeToken='',widgetId=null,challengeLoading=false;
fields.hidden=!checkoutReady;
const onlineReady=checkoutReady&&window.DastarkhawanConfig.onlinePaymentsEnabled===true&&result.data.onlinePaymentsEnabled===true;
const payfastReady=onlineReady&&window.DastarkhawanConfig.payfastEnabled===true&&result.data.payfastEnabled===true;
paymentMethod.querySelector('[value="online"]').disabled=!onlineReady;
paymentMethod.querySelector('[value="payfast"]').disabled=!payfastReady;
$('#payment-note').textContent=onlineReady?'Payments are handled by the selected secure gateway. PayFast offers Easypaisa, JazzCash, bank cards and Raast when activated. Never enter card details here.':'Online payment is currently unavailable; cash on delivery or pickup is supported when ordering opens.';
function syncFulfillment(){
 const delivery=fulfillment.value==='delivery';
 $('#delivery-address-field').hidden=!delivery;
 for(const input of [nameInput,phoneInput,notesInput])input.disabled=!checkoutReady||checkoutBusy;
 addressInput.disabled=!checkoutReady||checkoutBusy||!delivery;addressInput.required=delivery;
 renderCart();
}
function resetChallenge(){challengeToken='';if(widgetId!==null&&window.turnstile)window.turnstile.reset(widgetId);renderCart()}
function initChallenge(){
 if(challengeLoading||widgetId!==null)return;challengeLoading=true;
 const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;
 script.onload=()=>{try{widgetId=window.turnstile.render('#checkout-challenge',{sitekey:window.DastarkhawanConfig.turnstileSiteKey,action:'checkout',callback:token=>{challengeToken=token;renderCart()},'expired-callback':()=>{challengeToken='';renderCart()},'error-callback':()=>{challengeToken='';checkoutStatus.textContent='Security check unavailable. Refresh and try again.';renderCart()}})}catch{checkoutStatus.textContent='Security check unavailable. Refresh and try again.'}};
 script.onerror=()=>{checkoutStatus.textContent='Security check unavailable. Refresh and try again.'};document.head.append(script);
}
fulfillment.addEventListener('change',()=>{if(!checkoutBusy&&checkoutReady)checkoutStatus.textContent='';syncFulfillment()});
function setBusy(busy){
 checkoutBusy=busy;fulfillment.disabled=busy;paymentMethod.disabled=busy||!checkoutReady;placeOrder.textContent=busy?'Sending order…':checkoutReady?'Place order':'Ordering closed';
 syncFulfillment();for(const btn of $('#cart-list').querySelectorAll('button'))if(busy)btn.disabled=true;
}
form.addEventListener('submit',async e=>{
 e.preventDefault();
 if(checkoutBusy||!checkoutReady||!challengeToken||!Object.values(cart).some(item=>item.qty>0))return;
 const summary=totals(),mode=fulfillment.value,items=Object.values(cart);
 if(summary.count>40||items.length>20){checkoutStatus.textContent='Please keep the order to 40 items and 20 different selections.';return}
 const phone=phoneInput.value.trim();
 if(!/^(?:03|[+]923|923)[0-9]{9}$/.test(phone.replace(/[\s-]/g,''))){checkoutStatus.textContent='Enter a valid Pakistani mobile number.';phoneInput.focus();return}
 const api=window.DastarkhawanOrderApi,payload=api.buildPayload(items,mode,summary.total,{customerName:nameInput.value,phone,address:addressInput.value,notes:notesInput.value},challengeToken,undefined,(paymentMethod.value==="online"&&onlineReady||paymentMethod.value==="payfast"&&payfastReady)?"online":"cod",paymentMethod.value==="payfast"&&payfastReady?"payfast":null);
 setBusy(true);checkoutStatus.textContent='Submitting your order…';
 try{
  const receipt=await api.submit(window.DastarkhawanConfig,payload);
  api.clearPending();cart={};saveCart();form.reset();checkoutStatus.textContent='';
  setBusy(false);resetChallenge();if(dialog.open)dialog.close();
  $('#receipt-summary').textContent=summary.count+' item(s) · '+fmt(receipt.total)+' · '+(mode==='pickup'?'Pickup':'Delivery');
  $('#receipt-reference').textContent='Order reference: '+receipt.order_id;
  const pay=$('#receipt-pay');pay.hidden=true;pay.removeAttribute('href');
  $('#receipt-payment').textContent=receipt.payment_method==='cod'?'The restaurant will review your order. No online payment was collected.':
    receipt.payment_status==='verified'?'Payment verified. The restaurant will review your order.':
    (receipt.checkout_url||receipt.payfast_ready)?'Save your private tracking code before paying. The restaurant will review your order only after payment is verified.':
    'Payment has not been verified. Check tracking for an existing payment link or contact the restaurant. Do not create another order just to retry payment.';
  if(receipt.payment_method==='online'&&receipt.payment_status==='unpaid'&&(receipt.checkout_url||receipt.payfast_ready)){pay.href=receipt.payfast_ready?'payfast-start.html#'+encodeURIComponent(receipt.tracking_code):receipt.checkout_url;pay.textContent=receipt.payfast_ready?'Pay with PayFast':'Pay with Safepay';pay.hidden=false;}
  $('#receipt-code').value=receipt.tracking_code;
   $('#receipt-track').href='track.html#'+encodeURIComponent(receipt.tracking_code);
   $('#receipt-copy-state').textContent='';
   $('#receipt-dialog').showModal();
 }catch(error){
  checkoutStatus.textContent=error instanceof Error?error.message:'Could not save your order. Retry.';
  setBusy(false);resetChallenge();
 }
});
restoreCart();setBusy(false);
if(!checkoutReady)checkoutStatus.textContent='Online ordering is currently closed. You can browse the menu and customize your cart.';

$('#receipt-copy').addEventListener('click',async()=>{
 const code=$('#receipt-code'),state=$('#receipt-copy-state');
 try{await navigator.clipboard.writeText(code.value);state.textContent='Tracking code copied.'}
 catch{code.focus();code.select();state.textContent='Select and copy your tracking code.'}
});
$('#receipt-close').addEventListener('click',()=>$('#receipt-dialog').close());
window.dastarkhawanCatalogue={pizzaSizes:SIZE,products,deals};
})();

