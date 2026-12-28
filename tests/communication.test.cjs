const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const contact=require('../contact.js'),{createNotifier}=require('../notifications.js'),{applySummary}=require('../admin-communication.js');
const stamp='2026-12-28T08:00:00+00:00';
const blank={public_phone:null,whatsapp_phone:null,public_email:null,public_address:null};
const rows=[{window_start:stamp,placed_count:100,pending_count:8},{window_start:stamp,placed_count:103,pending_count:11}];
const baseline=applySummary(null,0,rows[0]);assert.equal(baseline.arrivals,0);assert.equal(baseline.unread,0);
const next=applySummary(baseline.row,0,rows[1]);assert.equal(next.arrivals,3);assert.equal(next.unread,3);
assert.equal(applySummary(next.row,3,rows[1]).unread,3);
assert.equal(applySummary(next.row,3,{...rows[1],placed_count:95}).arrivals,0);
assert.equal(applySummary(next.row,3,{...rows[1],window_start:'2026-12-28T09:00:00Z'}).arrivals,0);
assert.throws(()=>applySummary(null,0,{...rows[0],pending_count:-1}));
assert.equal(contact.normalizePhone('+92 (300) 000-0000'),'+923000000000');
assert.equal(contact.normalizePhone('javascript:alert(1)'),null);
assert.equal(contact.normalizePhone('03000000000'),null);
assert.equal(contact.normalizeEmail('ada@example.com?subject=attack'),null);
assert.equal(contact.normalizeAddress('address\ncode'),null);
assert.equal(contact.normalizeAddress('  Quetta, Pakistan '),'Quetta, Pakistan');
assert.deepEqual(contact.contactLinks(blank),[]);
const safe=contact.contactLinks({public_phone:'+923000000000',whatsapp_phone:'+923000000001',public_email:'clinic%0a@example.com'});
assert.equal(safe[0].href,'tel:+923000000000');assert.equal(safe[1].href,'https://wa.me/923000000001');assert.equal(safe[2].href,'mailto:clinic%250a@example.com');
assert.ok(!safe.some(x=>x.href.includes('tracking')));
function mockNotification(){
 const sent=[];
 class N{
  static permission='default';static requests=0;
  static async requestPermission(){this.requests++;return this.permission='granted'}
  constructor(title,opts){this.title=title;this.opts=opts;this.closed=false;sent.push(this)}
  close(){this.closed=true}
 }
 return {window:{isSecureContext:true,Notification:N,focus(){}},N,sent};
}
const flush=()=>new Promise(r=>setImmediate(r));
class Element{
 constructor(){this.children=[];this.events={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.attrs={};this.classes=new Set();this.classList={toggle:(name,force)=>force?this.classes.add(name):this.classes.delete(name),contains:name=>this.classes.has(name),remove:name=>this.classes.delete(name)}}
 append(...a){this.children.push(...a)}replaceChildren(...a){this.children=a}setAttribute(k,v){this.attrs[k]=v}
 addEventListener(k,f){this.events[k]=f}focus(){}reset(){}
}
function mockDom(){
 const elements=new Map(),docEvents={},winEvents={},timers=new Map();let last=0;
 const document={hidden:false,getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)},createElement:()=>new Element(),addEventListener:(k,f)=>docEvents[k]=f};
 return {document,docEvents,winEvents,timers,el:id=>document.getElementById(id),setTimeout:f=>{timers.set(++last,f);return last},clearTimeout:i=>timers.delete(i),
 fire(){const f=[...timers.values()][0];assert.ok(f);f()}};
}
(async()=>{
 const m=mockNotification(),notifier=createNotifier(m.window);
 assert.equal(notifier.send('test','test','tag'),false);
 assert.equal(m.N.requests,0);assert.equal(await notifier.enable(),'enabled');assert.equal(m.N.requests,1);
 assert.equal(notifier.send('Restaurant','New order','tag'),true);assert.equal(m.sent.length,1);
 notifier.disable();assert.equal(m.sent[0].closed,true);assert.equal(notifier.send('test','test','tag'),false);
 assert.equal(await createNotifier({}).enable(),'unsupported');

 const d=mockDom(),n=mockNotification();
 const win={...n.window,DastarkhawanNotifications:{createNotifier},DastarkhawanContacts:contact,addEventListener:(k,f)=>d.winEvents[k]=f};
 vm.runInNewContext(fs.readFileSync(path.join(root,'admin-communication.js'),'utf8'),{window:win,document:d.document,setTimeout:d.setTimeout,clearTimeout:d.clearTimeout,Date});
 let state=rows[0],saved={...blank},reviewed=0,authErrors=0;
 win.DastarkhawanCommunication.connect({isActive:()=>true,canManage:()=>true,onAuthError:()=>authErrors++,openOrders:()=>reviewed++,api:async(url,options={})=>{
  if(url.includes('/rpc/'))return {...state};
  if(options.method==='PATCH'){saved=options.body;return [saved]}
  return [saved];
 }});
 await flush();assert.equal(d.el('staff-alerts').hidden,false);assert.equal(d.el('alert-pending').textContent,'8');assert.equal(d.el('alert-unread').textContent,'0');assert.equal(n.sent.length,0);
 await d.el('staff-notify-toggle').events.click();assert.equal(n.N.requests,1);assert.equal(d.el('staff-notify-toggle').attrs['aria-pressed'],'true');
 state=rows[1];d.fire();await flush();assert.equal(d.el('alert-pending').textContent,'11');assert.equal(d.el('alert-unread').textContent,'3');assert.equal(n.sent.length,1);assert.match(n.sent[0].opts.body,/3 new orders/);
 d.fire();await flush();assert.equal(n.sent.length,1);
 d.el('alert-ack').events.click();assert.equal(d.el('alert-unread').textContent,'0');
 d.el('alert-review').events.click();assert.equal(reviewed,1);
 await win.DastarkhawanCommunication.loadContact();assert.equal(d.el('contact-save').disabled,false);
 d.el('business-phone').value='not a phone';await d.el('contact-form').events.submit({preventDefault(){}});assert.equal(saved.public_phone,null);
 d.el('business-phone').value='+923000000000';d.el('business-address').value='Quetta, Pakistan';await d.el('contact-form').events.submit({preventDefault(){}});assert.equal(saved.public_phone,'+923000000000');assert.equal(saved.public_address,'Quetta, Pakistan');
 win.DastarkhawanCommunication.reset();assert.equal(d.el('staff-alerts').hidden,true);assert.equal(d.timers.size,0);assert.equal(d.el('business-phone').value,'');assert.ok(n.sent[0].closed);assert.equal(authErrors,0);

 // Actual guest tracking script with notification API mocked and no live orders.
 const g=mockDom(),cn=mockNotification();let code='00000000-0000-4000-8000-000000000000',status='pending';
 const cw={...cn.window,DastarkhawanNotifications:{createNotifier},DastarkhawanConfig:{enabled:true,url:'https://testing.supabase.co',publishableKey:'sb_publishable_test'},addEventListener:(k,f)=>g.winEvents[k]=f};
 vm.runInNewContext(fs.readFileSync(path.join(root,'track.js'),'utf8'),{window:cw,document:g.document,location:{hash:'',pathname:'/track.html',search:''},history:{replaceState(){}},setTimeout:g.setTimeout,clearTimeout:g.clearTimeout,fetch:async()=>Response.json({status,payment_method:'cod',payment_status:'not_applicable',fulfillment:'pickup',created_at:stamp,status_updated_at:stamp}),AbortSignal,Intl,Date});
 g.el('tracking-code').value=code;g.el('tracking-form').events.submit({preventDefault(){}});await flush();assert.equal(g.el('customer-status-alert').hidden,true);assert.equal(cn.sent.length,0);
 await g.el('customer-notify-toggle').events.click();assert.equal(cn.N.requests,1);
 g.document.hidden=true;g.docEvents.visibilitychange();assert.equal(g.timers.size,1);
 status='ready';g.fire();await flush();assert.equal(g.el('customer-status-alert').hidden,false);assert.match(g.el('customer-status-alert').textContent,/Ready for pickup/);assert.equal(cn.sent.length,1);assert.ok(!JSON.stringify(cn.sent[0]).includes(code));
 g.fire();await flush();assert.equal(cn.sent.length,1);
 status='delivered';g.fire();await flush();assert.equal(g.el('current-status').textContent,'Collected');assert.equal(g.timers.size,0);assert.equal(cn.sent.length,2);
 g.el('tracking-code').events.input();assert.equal(g.el('customer-status-alert').hidden,true);assert.equal(cn.sent[1].closed,true);
 console.log('PASS: aggregate arrivals, acknowledgment, safe contact links, local opt-in browser notifications, no duplicates, contact publishing/validation, logout clearing, guest in-page and optional background status updates.');
})().catch(e=>{console.error(e);process.exitCode=1})
