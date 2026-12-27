const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const helper=require('../admin-analytics.js');
const {preset,todayPK,validateRange,validateReport,exportCSV,shift,csvCell}=helper;
assert.equal(todayPK(new Date('2026-12-27T19:30:00Z')),'2026-12-28');
assert.equal(todayPK(new Date('2026-12-27T18:59:00Z')),'2026-12-27');
assert.deepEqual(preset('7','2026-01-02'),{start:'2025-12-27',end:'2026-01-02'});
assert.deepEqual(preset('month','2026-02-28'),{start:'2026-02-01',end:'2026-02-28'});
assert.deepEqual(preset('today','2026-03-01'),{start:'2026-03-01',end:'2026-03-01'});
assert.throws(()=>validateRange('2026-02-30','2026-03-02','2026-12-28'));
assert.throws(()=>validateRange('2026-12-28','2026-12-27','2026-12-28'));
assert.throws(()=>validateRange('2026-12-28','2026-12-29','2026-12-28'));
assert.throws(()=>validateRange('2025-01-01','2026-12-28','2026-12-28'));
assert.equal(validateRange('2026-01-01','2026-12-31','2026-12-31'),365);
assert.equal(csvCell('=SUM(1,2)'),'"\'=SUM(1,2)"');
assert.equal(csvCell('  @formula'),'"\'  @formula"');
assert.equal(csvCell('a,"b"'),'"a,""b"""');
const today=todayPK(),end=today,start=shift(end,-2);
function fixture(start,end,zero=false){
 const n=validateRange(start,end),summary={orders:zero?0:4,completed:zero?0:2,cancelled:zero?0:1,open_orders:zero?0:1,sales:zero?0:1550,merchandise:zero?0:1500,delivery_fees:zero?0:100,discounts:zero?0:50,average_order:zero?0:775,open_value:zero?0:900};
 return {version:1,start,end,timezone:'Asia/Karachi',currency:'PKR',summary,daily:Array.from({length:n},(_,i)=>({day:shift(start,i),orders:zero||i>0?0:4,completed:zero||i>0?0:2,sales:zero||i>0?0:1550})),statuses:['pending','confirmed','preparing','ready','out_for_delivery','delivered','cancelled'].map(status=>({status,orders:zero?0:({pending:1,delivered:2,cancelled:1}[status]||0)})),fulfillment:[{fulfillment:'delivery',orders:zero?0:1,completed:zero?0:1,sales:zero?0:1050},{fulfillment:'pickup',orders:zero?0:3,completed:zero?0:1,sales:zero?0:500}],top_items:zero?[]:[{menu_id:'test-fries',item_name:'=Formula fake food',quantity:3,item_value:700}]};
}
const sample=fixture(start,end);assert.equal(validateReport(sample,start,end),sample);
assert.equal(validateReport(fixture(start,end,true),start,end).summary.sales,0);
const invalid=structuredClone(sample);invalid.summary.sales=1600;assert.throws(()=>validateReport(invalid,start,end));
const badDays=structuredClone(sample);badDays.daily.pop();assert.throws(()=>validateReport(badDays,start,end));
const csv=exportCSV(sample);assert.match(csv,/Completed order value/);assert.match(csv,/"1550"/);assert.ok(csv.includes('"\'=Formula fake food"'));assert.ok(csv.includes('Asia/Karachi'));

// Exercise actual browser script using an isolated minimal DOM; no live account or fake sales.
class Node {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.attributes={};this.events={};this.textContent='';this.dataset={};this.value='';this.hidden=false;this.disabled=false;this.className='';}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this.attributes[k]=String(v)}
 addEventListener(k,fn){this.events[k]=fn}
 remove(){}
 click(){this.events.click?.({preventDefault(){}})}
 getBoundingClientRect(){return {left:0,width:760}}
}
const html=fs.readFileSync(path.join(root,'admin.html'),'utf8');
const ids=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Node()]));
const buttons=['today','7','30','90','month'].map(k=>{const b=new Node('button');b.dataset.period=k;return b});
const chartBtns=['sales','orders'].map(k=>{const b=new Node('button');b.dataset.chart=k;return b});
const document={body:new Node('body'),getElementById:id=>{assert.ok(ids[id],'Missing markup ID '+id);return ids[id]},querySelectorAll:s=>s==='[data-period]'?buttons:s==='[data-chart]'?chartBtns:[],createElement:tag=>new Node(tag),createElementNS:(ns,tag)=>new Node(tag)};
const ctx=vm.createContext({document,window:{},Intl,Date,Blob,URL,setTimeout,console});
vm.runInContext(fs.readFileSync(path.join(root,'admin-analytics.js'),'utf8'),ctx);
(async()=>{
 const app=ctx.window.DastarkhawanAnalytics;let calls=0,authorized=true,authError=false;
 app.connect({isActive:()=>authorized,onAuthError:()=>{authError=true},api:async(url,options)=>{assert.equal(url,'/rest/v1/rpc/get_sales_analytics');assert.equal(options.method,'POST');calls++;return fixture(options.body.p_start,options.body.p_end,calls>1)}});
 assert.equal(ids['analytics-start'].value,preset('30').start);
 await app.load();assert.equal(calls,1);assert.equal(ids['analytics-results'].hidden,false);assert.equal(ids['analytics-sales'].textContent,'Rs. 1,550');assert.equal(ids['analytics-orders'].textContent,'4');assert.equal(ids['analytics-best'].children.length,1);assert.equal(ids['analytics-daily'].children.length,30);assert.equal(ids['analytics-export'].disabled,false);
 chartBtns[1].click();assert.equal(chartBtns[1].attributes['aria-pressed'],'true');assert.equal(ids['analytics-chart'].children.length,1);
 await app.load();assert.equal(ids['analytics-empty'].hidden,false);assert.equal(ids['analytics-sales'].textContent,'Rs. 0');
 app.reset();assert.equal(ids['analytics-results'].hidden,true);assert.equal(ids['analytics-export'].disabled,true);assert.equal(ids['analytics-daily'].children.length,0);
 authorized=false;await app.load();assert.equal(calls,2);assert.equal(authError,false);
 app.connect({isActive:()=>true,onAuthError:()=>{authError=true},api:async()=>{const e=Error('Denied');e.status=403;throw e}});
 await app.load();assert.equal(authError,true);assert.equal(ids['analytics-results'].hidden,true);
 console.log('PASS: date/timezone boundaries, reconciliation, status and item report validation, CSV formula safety, mocked DOM render, chart toggle, zero state, logout and denied access.');
})().catch(error=>{console.error(error);process.exitCode=1});
