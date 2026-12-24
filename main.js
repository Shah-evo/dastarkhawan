(() => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt=n=>'Rs. '+n.toLocaleString('en-PK');
const SIZE={Small:800,Medium:1200,Large:1600,Family:2000};
const labels={pizza:'Pizza',burger:'Burger',shawarma:'Shawarma',roll:'Roll',deals:'Deal'};
const products=[
 {id:'pizza-fajita',category:'pizza',name:'Fajita Pizza',desc:'Colourful peppers, onions and chicken with melted cheese.',index:0},
 {id:'pizza-bbq',category:'pizza',name:'BBQ Pizza',desc:'Smoky barbecue flavour, chicken and golden cheese.',index:1},
 {id:'pizza-diamond',category:'pizza',name:'Diamond Pizza',desc:'Our diamond-shaped pizza with a golden, cheesy crust.',index:2},
 {id:'pizza-crown',category:'pizza',name:'Crown Crust Pizza',desc:'An indulgent pizza with a raised crown-shaped crust.',index:3},
 {id:'pizza-special',category:'pizza',name:"Dastarkhawan's Special Pizza",desc:'A generously loaded house-special pizza.',index:4},
 {id:'burger-zinger',category:'burger',name:'Zinger Burger',price:400,desc:'Crispy chicken, fresh greens and creamy sauce.',index:0},
 {id:'burger-patty',category:'burger',name:'Chicken Patty Burger',price:300,desc:'A juicy chicken patty in a toasted bun.',index:1},
 {id:'burger-tower',category:'burger',name:'Tower Burger',price:500,desc:'A towering, satisfying stack of crispy chicken.',index:2},
 {id:'burger-special',category:'burger',name:"Dastarkhawan's Special Burger",price:450,desc:'The house signature with rich, generously layered flavour.',index:3},
 {id:'shawarma-zinger',category:'shawarma',name:'Zinger Shawarma',price:280,desc:'Crispy chicken, fresh vegetables and creamy sauce in flatbread.',index:0},
 {id:'shawarma-chicken',category:'shawarma',name:'Chicken Shawarma',price:220,desc:'Classic chicken filling wrapped in warm flatbread.',index:1},
 {id:'shawarma-bbq',category:'shawarma',name:'BBQ Shawarma',price:250,desc:'Smoky barbecue chicken and vegetables in flatbread.',index:2},
 {id:'shawarma-mayo',category:'shawarma',name:'Mayo Garlic Shawarma',price:250,desc:'Chicken with creamy garlic mayo in a warm wrap.',index:3},
 {id:'roll-zinger',category:'roll',name:'Zinger Roll',price:320,desc:'Crispy chicken wrapped in a golden paratha.',index:0},
 {id:'roll-chicken',category:'roll',name:'Chicken Roll',price:280,desc:'Seasoned chicken and fresh fillings in flaky paratha.',index:1},
 {id:'roll-bbq',category:'roll',name:'BBQ Roll',price:300,desc:'Smoky BBQ chicken with a toasted paratha wrap.',index:2},
 {id:'roll-mayo',category:'roll',name:'Mayo Garlic Roll',price:300,desc:'Chicken and rich garlic mayo wrapped in paratha.',index:3}
];
const productById=Object.fromEntries(products.map(p=>[p.id,p]));
const deals=[
 {id:'deal-zinger-duo',name:'Zinger Duo',price:720,items:[['burger-zinger',2]]},
 {id:'deal-chicken-combo',name:'Chicken Combo',price:530,items:[['burger-patty',1],['roll-chicken',1]]},
 {id:'deal-tower-feast',name:'Tower Feast',price:750,items:[['burger-tower',1],['roll-zinger',1]]},
 {id:'deal-shawarma-duo',name:'Shawarma Duo',price:400,items:[['shawarma-chicken',2]]},
 {id:'deal-bbq-pair',name:'BBQ Pair',price:499,items:[['shawarma-bbq',1],['roll-bbq',1]]},
 {id:'deal-garlic-mayo',name:'Garlic Mayo Pair',price:500,items:[['shawarma-mayo',1],['roll-mayo',1]]},
 {id:'deal-fajita-zinger',name:'Fajita & Zinger',price:1499,items:[['pizza-fajita',1,'Medium'],['burger-zinger',1]]},
 {id:'deal-diamond-family',name:'Diamond Family Feast',price:2399,items:[['pizza-diamond',1,'Family'],['burger-patty',2]]},
 {id:'deal-crown-party',name:'Crown Crust Party',price:1999,items:[['pizza-crown',1,'Large'],['shawarma-zinger',2]]},
 {id:'deal-special-table',name:'Dastarkhawan Special Table',price:2999,items:[['pizza-special',1,'Family'],['burger-special',1],['burger-tower',1],['roll-bbq',1]]}
].map(d=>({...d,category:'deals',regular:d.items.reduce((sum,[id,q,s])=>sum+q*(s?SIZE[s]:productById[id].price),0),desc:d.items.map(([id,q,s])=>(q>1?q+' × ':'')+(s?s+' ':'')+productById[id].name).join(' + ')}));
const all=[...products,...deals], byId=Object.fromEntries(all.map(p=>[p.id,p]));
// Each image is a view into a dedicated generated contact sheet. The rectangle
// maintains its native aspect ratio while CSS crops it to the card's frame.
function photo(item,cls='food-photo'){
 const outer=document.createElement('div');outer.className=cls;outer.setAttribute('role','img');outer.setAttribute('aria-label','Illustration of '+item.name);
 const el=document.createElement('div');el.className='photo-cell';let url,cols,rows,row=0,ar;
 if(item.category==='pizza'){url='pizzas-grid.webp';cols=5;rows=1;ar=.60}
 else if(item.category==='burger'){url='burgers-grid.webp';cols=4;rows=1;ar=.75}
 else{url='wraps-grid.webp';cols=4;rows=2;row=item.category==='roll'?1:0;ar=1}
 el.style.setProperty('--cell-ar',ar);el.style.backgroundImage='url(assets/'+url+')';el.style.backgroundSize=(cols*100)+'% '+(rows*100)+'%';el.style.backgroundPosition=(item.index/(cols-1)*100)+'% '+(rows>1?row*100:50)+'%';outer.append(el);return outer
}
function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function makeBtn(text,cls,action){const el=element('button',cls,text);el.type='button';if(action)el.addEventListener('click',action);return el}
const selected={pizza:'pizza-fajita',burger:'burger-zinger',shawarma:'shawarma-zinger',roll:'roll-zinger'};
const categorySizes={pizza:'Medium'};
function sizeButtons(current,onChange,showPrices=true){const row=element('div','size-row');row.setAttribute('role','group');row.setAttribute('aria-label','Pizza size');for(const [s,n] of Object.entries(SIZE)){const b=makeBtn(s,'size-option'+(current===s?' active':''),()=>{for(const x of row.children){x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))}onChange(s)});b.setAttribute('aria-pressed',String(current===s));if(showPrices)b.append(element('b','',fmt(n)));row.append(b)}return row}
function drawProduct(category){
 const zone=$('[data-products="'+category+'"]');zone.replaceChildren();const tabs=element('div','product-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Choose '+labels[category]);
 for(const p of products.filter(x=>x.category===category)){const tab=makeBtn('', 'product-tab',()=>{selected[category]=p.id;drawProduct(category);const viewer=$('[data-viewer="'+category+'"]');viewer.classList.add('model-change');window.foodStudios?.[category]?.nudge?.();setTimeout(()=>viewer.classList.remove('model-change'),280);const active=zone.querySelector('[aria-pressed=true]');active?.focus({preventScroll:true})});tab.append(element('span','',p.name));if(p.price)tab.append(element('small','',fmt(p.price)));tab.setAttribute('aria-pressed',String(selected[category]===p.id));tabs.append(tab)}
 const p=byId[selected[category]], detail=element('div','selected-product'), info=element('div','selection-info'),price=element('span','selection-price',fmt(p.price||SIZE[categorySizes.pizza]));info.append(element('h3','',p.name),element('p','',p.desc),price);detail.append(photo(p,'selected-photo'),info);zone.append(tabs,detail);
 if(category==='pizza')zone.append(sizeButtons(categorySizes.pizza,s=>{categorySizes.pizza=s;price.textContent=fmt(SIZE[s])}));
 const actions=element('div','product-actions');actions.append(makeBtn('Add to cart','button primary',()=>addToCart(p.id,category==='pizza'?categorySizes.pizza:null)));let full=element('a','button ghost','Full menu');full.href='#menu';full.addEventListener('click',()=>setFilter(category));actions.append(full);zone.append(actions)
}
for(const cat of ['pizza','burger','shawarma','roll'])drawProduct(cat);
let filter='deals', query='', menuSizes={};
const grid=$('#menu-grid');
function addTilt(card){if(reduced)return;card.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const b=card.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;card.style.setProperty('--rx',((.5-y)*10)+'deg');card.style.setProperty('--ry',((x-.5)*12)+'deg');card.style.setProperty('--lift','-4px');card.style.setProperty('--sx',(x*100)+'%');card.style.setProperty('--sy',(y*100)+'%')});card.addEventListener('pointerleave',()=>{card.style.setProperty('--rx','0deg');card.style.setProperty('--ry','0deg');card.style.setProperty('--lift','0px')})}
function menuCard(p,i){
 const card=element('article','menu-card');card.style.setProperty('--i',Math.min(i,9));card.append(element('div','card-shine'));const visual=element('div','menu-image');let tag=element('span','menu-tag',p.category==='deals'?'SAVE '+fmt(p.regular-p.price):labels[p.category]);visual.append(tag);
 if(p.category==='deals'){for(const [id,q] of p.items.slice(0,3)){visual.append(photo(byId[id]));if(p.items.length===1&&q>1)visual.append(photo(byId[id]))}}
 else visual.append(photo(p));card.append(visual);
 const c=element('div','menu-card-content');c.append(element('h3','',p.name),element('p','menu-description',p.desc));const pr=element('div','price-row'),price=element('strong','',fmt(p.price||SIZE[menuSizes[p.id]||'Medium']));pr.append(price);
 if(p.category==='deals'){const saving=element('div','');saving.append(element('del','',fmt(p.regular)));pr.append(saving)}
 c.append(pr);
 if(p.category==='pizza'){const current=menuSizes[p.id]||'Medium';c.append(sizeButtons(current,s=>{menuSizes[p.id]=s;price.textContent=fmt(SIZE[s])}))}
 c.append(makeBtn('Add to cart','button primary',()=>addToCart(p.id,p.category==='pizza'?(menuSizes[p.id]||'Medium'):null)));card.append(c);addTilt(card);return card
}
function renderMenu(){
 grid.replaceChildren();const q=query.trim().toLowerCase();const shown=all.filter(p=>(filter==='all'||p.category===filter)&&(!q||(p.name+' '+p.desc).toLowerCase().includes(q)));$('#menu-count').textContent=shown.length+' '+(shown.length===1?'item':'items')+(filter==='deals'?' · curated bundle prices':'');
 if(!shown.length)grid.append(element('div','empty','No matching items. Try a different filter or search.'));else shown.forEach((p,i)=>grid.append(menuCard(p,i)))
}
function setFilter(f){filter=f;$$('.filters button').forEach(b=>{const a=b.dataset.filter===f;b.classList.toggle('active',a);b.setAttribute('aria-pressed',String(a))});renderMenu()}
$$('.filters button').forEach(b=>b.addEventListener('click',()=>setFilter(b.dataset.filter)));$('#menu-search').addEventListener('input',e=>{query=e.target.value;renderMenu()});renderMenu();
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
// Cart, delivery details and demonstration checkout.
let cart={},toastTimer;
const dialog=$('#cart-dialog'), form=$('#checkout-form');
function showToast(message,duration=5000){
 const toast=$('#toast');toast.textContent=message;toast.classList.add('show');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),duration);
}
function openCart(){renderCart();if(!dialog.open)dialog.showModal()}
function addToCart(id,size){
 const item=byId[id],key=item.category==='pizza'?id+'-'+size:id,label=item.name+(size?' · '+size:'');
 const price=size?SIZE[size]:item.price;
 if(!cart[key])cart[key]={label,price,qty:0};
 cart[key].qty++;openCart();
}
$('#open-bag').addEventListener('click',openCart);
for(const id of ['#close-bag','#continue-browsing'])$(id).addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>$('#open-bag').focus({preventScroll:true}));
function renderCart(){
 const list=$('#cart-list'),items=Object.entries(cart).filter(([,v])=>v.qty>0);
 let total=0,count=0;list.replaceChildren();
 if(!items.length)list.append(element('p','cart-empty','Your cart is empty. Explore the menu and add something to your table.'));
 for(const [id,item] of items){
  total+=item.price*item.qty;count+=item.qty;
  const r=element('div','cart-row'),details=element('div'),qty=element('div','qty');
  details.append(element('strong','',item.label),element('small','',fmt(item.price*item.qty)));
  const minus=makeBtn('−','',()=>{cart[id].qty--;renderCart()}),plus=makeBtn('+','',()=>{cart[id].qty++;renderCart()});
  minus.setAttribute('aria-label','Decrease '+item.label);plus.setAttribute('aria-label','Increase '+item.label);
  qty.append(minus,element('span','',item.qty),plus);r.append(details,qty);list.append(r);
 }
 $('#bag-count').textContent=count;$('#cart-total').textContent=fmt(total);
 form.hidden=!count;
 $('#place-order').disabled=!count;
}
const nameInput=$('#customer-name'),phoneInput=$('#customer-phone'),locationInput=$('#customer-location');
for(const input of [nameInput,phoneInput,locationInput])input.addEventListener('input',()=>input.setCustomValidity(''));
form.addEventListener('submit',e=>{
 e.preventDefault();
 if(!Object.values(cart).some(item=>item.qty>0))return;
 nameInput.setCustomValidity(nameInput.value.trim().length<2?'Please enter your full name.':'');
 const digits=phoneInput.value.replace(/\D/g,'');
 phoneInput.setCustomValidity(digits.length<10||digits.length>15||!/^[+\d\s().-]+$/.test(phoneInput.value)?'Please enter a valid phone number.':'');
 locationInput.setCustomValidity(locationInput.value.trim().length<5?'Please enter a delivery address.':'');
 if(!form.reportValidity())return;
 // Demo only: discard personal details and use a temporary confirmation flag.
 cart={};form.reset();renderCart();dialog.close();
 try{sessionStorage.setItem('dastarkhawan.orderConfirmed','1')}catch{}
 // The marker also permits confirmation when session storage is unavailable.
 const url=new URL(location.href);url.searchParams.set('order','confirmed');
 history.replaceState(null,'',url);location.reload();
});
renderCart();
const confirmationURL=new URL(location.href);
let confirmed=confirmationURL.searchParams.get('order')==='confirmed';
try{confirmed=confirmed||sessionStorage.getItem('dastarkhawan.orderConfirmed')==='1';sessionStorage.removeItem('dastarkhawan.orderConfirmed')}catch{}
if(confirmed){
 confirmationURL.searchParams.delete('order');history.replaceState(null,'',confirmationURL);
 setTimeout(()=>showToast('Thanks! Your order is on the way — demo confirmation.',9000),250);
}
// Read-only catalogue for project verification and future maintenance.
window.dastarkhawanCatalogue={pizzaSizes:SIZE,products,deals};
})();
