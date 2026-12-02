var MENU={
"Pizza":[["Diamond Pizza","Our signature. Hand-stretched dough, generous toppings and melted mozzarella, baked until golden. Pick your size.",[["Medium",1500],["Large",1800],["Family",2000]]]],
"Burgers":[["Jumbo Beef Special Burger","A thick beef patty with melted cheese, crisp lettuce and house sauce in a toasted jumbo bun.",600],["Zinger Burger","Crispy spiced fried chicken fillet with lettuce and mayo in a toasted bun.",450],["Zinger Cheese Burger","Zinger fillet with melted cheese and hot sauce.",520],["Chicken Burger","Juicy grilled chicken patty with cheese, lettuce and garlic mayo.",400]],
"Deals":[["Duo Deal","1 Medium Diamond Pizza + 2 Jumbo Beef Special Burgers",2500],["Family Feast","1 Family Diamond Pizza + 2 Jumbo Beef Special Burgers + 1.5L drink",2900],["Burger Pair","2 Jumbo Beef Special Burgers + 2 fries + 2 drinks",1450],["Student Deal","1 Jumbo Beef Special Burger + fries + drink",750]],
"Sides":[["Fries","Crisp, salted, with dip",250],["Onion rings","Golden batter, served hot",300],["Garlic mayo dip","Extra dip",80]],
"Drinks":[["Soft drink","Regular glass",100],["Soft drink 1.5L","For the table",250],["Mint margarita","Fresh mint and lime cooler",300]]};
var tabs=document.querySelector(".tabs"),list=document.getElementById("items");
function show(k){
  list.innerHTML=MENU[k].map(function(i){var z=Array.isArray(i[2]);return '<li'+(z?' class="big"':'')+'><div class="row"><span>'+i[0]+'</span>'+(z?'':'<span>Rs. '+i[2]+'</span>')+'</div><p>'+i[1]+'</p>'+(z?'<div class="sizes">'+i[2].map(function(s){return '<button class="add" data-n="'+i[0]+' ('+s[0]+')" data-p="'+s[1]+'">'+s[0]+': Rs. '+s[1]+' +</button>'}).join('')+'</div>':'<button class="add" style="margin-top:.6rem" data-n="'+i[0]+'" data-p="'+i[2]+'">Add to cart</button>')+'</li>'}).join('');
  tabs.querySelectorAll("button").forEach(function(b){b.setAttribute("aria-selected",b.textContent===k)});
}
Object.keys(MENU).forEach(function(k){
  var b=document.createElement("button");b.textContent=k;b.setAttribute("role","tab");
  b.onclick=function(){show(k)};tabs.appendChild(b);
});
show("Pizza");
document.querySelectorAll("[data-cat]").forEach(function(a){a.addEventListener("click",function(){show(a.dataset.cat)})});
var ls={g:function(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},s:function(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
var cart={},user=ls.g('dk_user'),$=function(i){return document.getElementById(i)};
var cd=$('cd'),ad=$('ad'),orf=$('orf'),af=$('af');
function rs(n){return 'Rs. '+n.toLocaleString('en-US')}
function fee(){return orf.m.value==='Delivery'?150:0}
function lab(){$('oa').textContent=user?user.n.split(' ')[0]:'Account'}
function draw(){
  var ks=Object.keys(cart),n=0,sub=0;
  $('ci').innerHTML=ks.length?ks.map(function(k){var c=cart[k];n+=c.q;sub+=c.q*c.p;return '<div class="ci"><div>'+c.n+'<br><small>'+rs(c.p)+' each</small></div><div class="q"><button data-d="-1" data-k="'+k+'" aria-label="Remove one">−</button>'+c.q+'<button data-d="1" data-k="'+k+'" aria-label="Add one">+</button></div></div>'}).join(''):'<p>Your cart is empty. Add something from the menu.</p>';
  var f=ks.length?fee():0;
  $('tt').innerHTML='<div><span>Subtotal</span><span>'+rs(sub)+'</span></div><div><span>Delivery</span><span>'+rs(f)+'</span></div><div class="g"><span>Total</span><span>'+rs(sub+f)+'</span></div>';
  $('cn').textContent=n;$('al').style.display=orf.m.value==='Delivery'?'':'none';
}
function hist(){
  af.n.value=user?user.n:'';af.p.value=user?user.p:'';af.e.value=user?user.e:'';af.a.value=user?user.a:'';
  $('so').style.display=user?'':'none';$('am').textContent='';
  var os=user?(ls.g('dk_orders')||[]):[];
  $('oh').innerHTML=os.length?os.slice().reverse().map(function(o){return '<div class="ci"><div><b>#'+o.id+'</b> '+o.t+'<br><small>'+o.items+'</small></div><div>'+rs(o.total)+'</div></div>'}).join(''):'<p class="note" style="margin:0">'+(user?'No orders yet.':'Save your account to see your order history.')+'</p>';
}
list.addEventListener('click',function(e){var b=e.target.closest('.add');if(!b)return;var k=b.dataset.n;cart[k]=cart[k]||{n:k,p:+b.dataset.p,q:0};cart[k].q++;draw();var t=b.textContent;b.textContent='Added ✓';setTimeout(function(){b.textContent=t},700)});
$('ci').addEventListener('click',function(e){var b=e.target.closest('[data-k]');if(!b)return;var c=cart[b.dataset.k];c.q+=+b.dataset.d;if(c.q<1)delete cart[b.dataset.k];draw()});
$('oc').onclick=function(){if(user){orf.n.value=orf.n.value||user.n;orf.p.value=orf.p.value||user.p;orf.a.value=orf.a.value||user.a||''}$('om').textContent='';draw();cd.showModal()};
$('oa').onclick=function(){hist();ad.showModal()};
document.querySelectorAll('[data-x]').forEach(function(b){b.onclick=function(){b.closest('dialog').close()}});
orf.m.onchange=draw;
af.addEventListener('submit',function(e){e.preventDefault();user={n:af.n.value,p:af.p.value,e:af.e.value,a:af.a.value};ls.s('dk_user',user);lab();hist();$('am').textContent='Account saved. Welcome, '+user.n+'.'});
$('so').onclick=function(){user=null;ls.s('dk_user',null);lab();hist()};
orf.addEventListener('submit',function(e){
  e.preventDefault();var ks=Object.keys(cart);
  if(!ks.length){$('om').textContent='Add at least one item first.';return}
  if(orf.m.value==='Delivery'&&!orf.a.value.trim()){$('om').textContent='Enter a delivery address.';return}
  var sub=0,items=ks.map(function(k){sub+=cart[k].q*cart[k].p;return cart[k].q+' × '+k}).join(', ');
  var o={id:Math.floor(1000+Math.random()*9000),t:new Date().toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}),items:items,total:sub+fee()};
  var os=ls.g('dk_orders')||[];os.push(o);ls.s('dk_orders',os);
  cart={};draw();
  $('om').textContent='Order #'+o.id+' placed, '+orf.n.value+'. Total '+rs(o.total)+'. Estimated time: 35 to 45 minutes. (Demo only: nothing is sent.)';
});
lab();draw();
var f=document.getElementById("rf");
f.querySelector('[name="d"]').min=new Date().toISOString().slice(0,10);
f.addEventListener("submit",function(e){
  e.preventDefault();
  var d=new FormData(f);
  document.getElementById("ok").textContent="Thank you, "+d.get("n")+". We’ve noted a table for "+d.get("g")+" on "+d.get("d")+" at "+d.get("t")+". (Demo only: no booking is sent.)";
  f.reset();
});
