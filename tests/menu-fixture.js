// Demo catalogue; replace with a database adapter in Phase 2.
(() => {
'use strict';
const SIZE={Small:800,Medium:1200,Large:1600,Family:2000};
const labels={pizza:'Pizza',burger:'Burger',shawarma:'Shawarma',roll:'Roll',deals:'Deal',sides:'Sides',drinks:'Drinks'};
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
 {id:'roll-mayo',category:'roll',name:'Mayo Garlic Roll',price:300,desc:'Chicken and rich garlic mayo wrapped in paratha.',index:3},
 {id:'side-fries',category:'sides',name:'Classic Fries',price:180,desc:'Golden salted potato fries.',index:0},
 {id:'side-loaded',category:'sides',name:'Loaded Fries',price:350,desc:'Fries with creamy cheese and seasoned chicken.',index:1},
 {id:'side-nuggets',category:'sides',name:'Chicken Nuggets',price:320,desc:'Six bite-sized pieces of crispy chicken.',index:2},
 {id:'side-garlic',category:'sides',name:'Garlic Bread',price:250,desc:'Toasted bread brushed with garlic butter.',index:3},
 {id:'side-wings',category:'sides',name:'BBQ Wings',price:450,desc:'Six chicken wings tossed in smoky BBQ sauce.',index:4},
 {id:'drink-cola',category:'drinks',name:'Cola',price:100,desc:'Chilled classic soft drink.',index:0},
 {id:'drink-lemon',category:'drinks',name:'Lemon Soda',price:120,desc:'Refreshing lemon-flavoured soda.',index:1},
 {id:'drink-water',category:'drinks',name:'Mineral Water',price:70,desc:'Chilled bottled water.',index:2},
 {id:'drink-chocolate',category:'drinks',name:'Chocolate Shake',price:320,desc:'Creamy chocolate milkshake.',index:3},
 {id:'drink-strawberry',category:'drinks',name:'Strawberry Shake',price:320,desc:'Creamy strawberry milkshake.',index:4}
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

const extras={
 pizza:[{id:'cheese',name:'Extra cheese',price:150},{id:'olives',name:'Extra olives',price:80},{id:'chicken',name:'Extra chicken',price:180}],
 burger:[{id:'cheese',name:'Extra cheese',price:80},{id:'patty',name:'Extra chicken patty',price:150},{id:'sauce',name:'Extra sauce',price:40}],
 shawarma:[{id:'chicken',name:'Extra chicken',price:100},{id:'sauce',name:'Extra sauce',price:40}],
 roll:[{id:'chicken',name:'Extra chicken',price:100},{id:'sauce',name:'Extra sauce',price:40}],
 sides:[],drinks:[],deals:[]
};
window.DastarkhawanMenu={SIZE,labels,products,deals,all,byId,extras};
})();

