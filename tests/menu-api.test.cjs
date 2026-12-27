const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
global.window={};
require(path.join(root,'tests/menu-fixture.js'));
require(path.join(root,'menu-api.js'));
const demo=window.DastarkhawanMenu,api=window.DastarkhawanMenuApi;
const seed={
 version:1,categories:Object.entries(demo.labels).map(([id,name])=>({id,name})),
 products:demo.products.map(p=>({...p,price:p.price??null,sizes:p.category==='pizza'?demo.SIZE:{}})),
 deals:demo.deals.map(d=>({id:d.id,name:d.name,price:d.price,items:d.items.map(([id,qty,size])=>[id,qty,size??null])})),
 extras:Object.entries(demo.extras).flatMap(([category,rows])=>rows.map(e=>({...e,category}))),
 delivery_fee:100,accepting_orders:true
};
(async()=>{
 const menu=api.adapt(seed,demo);
 assert.equal(menu.all.length,37);assert.equal(menu.acceptingOrders,true);
 assert.equal(menu.products.length,27);
 assert.equal(menu.deals.length,10);
 assert.equal(menu.byId['pizza-fajita'].sizes.Medium,1200);
 assert.equal(menu.byId['deal-fajita-zinger'].regular,1600);
 assert.equal(menu.extras.pizza.length,3);
 const photographed=structuredClone(seed);
 const photoPath='12345678-1234-4234-8234-123456789abc.webp';
 photographed.products[0].photo_path=photoPath;
 photographed.deals[0].photo_path=photoPath;
 photographed.products[1].photo_path='https://untrusted.example/photo.webp';
 photographed.products[2].photo_path='../private.webp';
 const photoMenu=api.adapt(photographed,demo);
 assert.equal(photoMenu.products[0].photoPath,photoPath);
 assert.equal(photoMenu.deals[0].photoPath,photoPath);
 assert.equal(photoMenu.products[1].photoPath,undefined);
 assert.equal(photoMenu.products[2].photoPath,undefined);

 const changed=structuredClone(seed);changed.products.find(p=>p.id==='pizza-fajita').sizes.Medium=1350;
 changed.products.find(p=>p.id==='burger-zinger').price=460;
 changed.delivery_fee=175;
 const changedMenu=api.adapt(changed,demo);
 assert.equal(changedMenu.byId['pizza-fajita'].sizes.Medium,1350);
 assert.equal(changedMenu.byId['burger-zinger'].price,460);
 assert.equal(changedMenu.byId['deal-fajita-zinger'].regular,1810);
 assert.equal(changedMenu.deliveryFee,175);
 const empty={version:1,categories:[],products:[],deals:[],extras:[],delivery_fee:0};
 assert.equal(api.adapt(empty,demo).all.length,0);
 const wrong=structuredClone(seed);wrong.products[0].sizes.Medium=-1;assert.throws(()=>api.adapt(wrong,demo));
 const badDeal=structuredClone(seed);badDeal.deals[0].items[0][0]='not-existing';assert.throws(()=>api.adapt(badDeal,demo));
 let calls=0;
 const config={enabled:true,url:'https://example.supabase.co',publishableKey:'sb_publishable_mock'};
 const fetcher=async(url,init)=>{calls++;assert.equal(url,'https://example.supabase.co/rest/v1/rpc/get_public_menu');assert.equal(init.headers.apikey,'sb_publishable_mock');assert.equal(init.method,'POST');return {ok:true,json:async()=>seed}};
 const offline=await api.load(demo,{enabled:false},fetcher);assert.equal(offline.mode,'unavailable');assert.equal(offline.data.all.length,0);assert.equal(offline.data.acceptingOrders,false);
 assert.equal(calls,0);
 assert.equal((await api.load(demo,config,fetcher)).mode,'database');
 assert.equal(calls,1);
 assert.equal((await api.load(demo,{...config,publishableKey:'sb_secret_DO_NOT_USE'},fetcher)).mode,'unavailable');
 assert.equal(calls,1);
 assert.equal((await api.load(demo,config,async()=>({ok:false,status:500}))).mode,'unavailable');
 assert.equal((await api.load(demo,config,async()=>({ok:true,json:async()=>({version:2})}))).mode,'unavailable');
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/202612260001_phase2.sql'),'utf8');
 assert.match(sql,/security invoker set search_path = ''/);
 assert.match(sql,/revoke all privileges on table public\.%I from PUBLIC, anon, authenticated/);
 assert.match(sql,/grant execute on function public\.get_public_menu\(\) to anon, authenticated, service_role/);
 assert.match(sql,/insert into public\.products/);
 assert.match(sql,/commit;\s*$/);
 console.log('PASS: database-menu adapter, price changes, invalid payload, fallback, public-key-only, API contract, and migration guard checks');
})().catch(error=>{console.error(error);process.exitCode=1});
