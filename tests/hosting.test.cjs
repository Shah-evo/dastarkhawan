const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('DASTARKHAWAN_')&&k!=='CONTEXT'&&k!=='URL'));
function build(vars={},ok=true){const p=spawnSync(process.execPath,['scripts/build-site.mjs'],{cwd:root,env:{...clean,...vars},encoding:'utf8'});assert.equal(p.status===0,ok,p.stdout+p.stderr);if(!ok)return;const ctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dist,'supabase-config.js'),'utf8'),ctx);return ctx.window.DastarkhawanConfig}
const fake={DASTARKHAWAN_SUPABASE_URL:'https://stagingtest123.supabase.co',DASTARKHAWAN_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_isolated_test',DASTARKHAWAN_ORDER_ORIGIN:'https://restaurant.example',DASTARKHAWAN_TURNSTILE_SITE_KEY:'0xMockPublicOnly',DASTARKHAWAN_CHECKOUT_ENABLED:'true'};
const preview=build();assert.equal(preview.checkoutEnabled,false);assert.equal(preview.onlinePaymentsEnabled,false);assert.equal(preview.payfastEnabled,false);assert.equal(preview.orderOrigin,'');
assert.equal(fs.existsSync(path.join(dist,'README.md')),false);assert.equal(fs.existsSync(path.join(dist,'supabase')),false);assert.equal(fs.existsSync(path.join(dist,'tests')),false);assert.equal(fs.existsSync(path.join(dist,'.git')),false);
for(const file of ['index.html','admin.html','track.html','payfast-start.html','payment-return.html','404.html','_headers','robots.txt'])assert.ok(fs.existsSync(path.join(dist,file)));
for(const name of ['index.html','admin.html','track.html','payfast-start.html','payment-return.html','404.html']){
 const html=fs.readFileSync(path.join(dist,name),'utf8');
 for(const match of html.matchAll(/(?:src|href)="([^"#?]+)(?:[?#][^"]*)?"/g)){
  const ref=match[1];if(!ref.startsWith('http')&&ref!=='/')assert.ok(fs.existsSync(path.join(dist,ref.replace(/^\//,''))),name+' missing '+ref);
 }
}
let headers=fs.readFileSync(path.join(dist,'_headers'),'utf8');assert.match(headers,/frame-ancestors 'none'/);assert.match(headers,/script-src 'self' https:\/\/challenges.cloudflare.com/);assert.doesNotMatch(headers,/script-src[^;]*unsafe-inline/);assert.match(headers,/X-Robots-Tag: noindex, nofollow/);assert.match(headers,/\/supabase-config.js\n  Cache-Control: no-store/);
const seo={DASTARKHAWAN_GOOGLE_VERIFY:'test_public_site_verification_only',DASTARKHAWAN_SEO_ORIGIN:'https://dastarkhawan-djnv.netlify.app',URL:'https://dastarkhawan-djnv.netlify.app'};
const read=name=>fs.readFileSync(path.join(dist,name),'utf8');
for(const vars of [{...seo,CONTEXT:'deploy-preview'},{...seo,CONTEXT:'branch-deploy'},{...seo,CONTEXT:'production',URL:'https://different.netlify.app'},{}]){
 const closed=build(vars);
 assert.equal(closed.checkoutEnabled,false);
 assert.match(read('index.html'),/name="robots" content="noindex,nofollow"/);
 assert.doesNotMatch(read('index.html'),/google-site-verification/);
 assert.match(read('_headers').split('/supabase-config.js')[0],/X-Robots-Tag: noindex, nofollow/);
 assert.equal(fs.existsSync(path.join(dist,'sitemap.xml')),false);
}
const portfolio=build({...seo,CONTEXT:'production'});
assert.equal(portfolio.checkoutEnabled,false);assert.equal(portfolio.onlinePaymentsEnabled,false);
assert.match(read('index.html'),/name="robots" content="index,follow"/);
assert.match(read('index.html'),/rel="canonical" href="https:\/\/dastarkhawan-djnv\.netlify\.app\/"/);
assert.match(read('index.html'),/Restaurant Website Portfolio/);
assert.match(read('index.html'),/name="google-site-verification" content="test_public_site_verification_only"/);
assert.match(read('index.html'),/Checkout is closed/);
assert.doesNotMatch(read('_headers').split('/supabase-config.js')[0],/X-Robots-Tag/);
for(const route of ['admin','admin.html','track','track.html','payfast-start','payfast-start.html','payment-return','payment-return.html','404.html']){
 assert.ok(read('_headers').includes('/'+route+'\n  X-Robots-Tag: noindex, nofollow'));
}
for(const page of ['admin.html','track.html','payfast-start.html','payment-return.html','404.html'])assert.match(read(page),/name="robots" content="noindex/);
assert.equal((read('sitemap.xml').match(/<loc>/g)||[]).length,1);
assert.ok(read('sitemap.xml').includes('<loc>'+seo.URL+'/</loc>'));
assert.ok(read('robots.txt').includes('Sitemap: '+seo.URL+'/sitemap.xml'));
assert.doesNotMatch(read('robots.txt'),/Disallow/);
assert.equal(build({...fake,CONTEXT:'deploy-preview'}).checkoutEnabled,false);
let c=build({...fake,CONTEXT:'production'});assert.equal(c.checkoutEnabled,true);assert.equal(c.onlinePaymentsEnabled,false);assert.equal(c.orderOrigin,'https://restaurant.example');
assert.match(fs.readFileSync(path.join(dist,'payfast-start.html'),'utf8'),/connect-src https:\/\/stagingtest123\.supabase\.co/);
assert.doesNotMatch(fs.readFileSync(path.join(dist,'payfast-start.html'),'utf8'),/ncdvnfffsywqcuigyqhy/);
assert.doesNotMatch(fs.readFileSync(path.join(dist,'admin.html'),'utf8'),/\*\.supabase\.co/);
c=build({...fake,CONTEXT:'production',DASTARKHAWAN_PROFILE:'premium',DASTARKHAWAN_ONLINE_PAYMENTS_ENABLED:'true',DASTARKHAWAN_PAYFAST_ENABLED:'true'});assert.equal(c.onlinePaymentsEnabled,true);assert.equal(c.payfastEnabled,true);
for(const vars of [
 {DASTARKHAWAN_CHECKOUT_ENABLED:'true',CONTEXT:'production'},
 {DASTARKHAWAN_SEO_ORIGIN:'https://evil.example/path',CONTEXT:'production'},
 {DASTARKHAWAN_GOOGLE_VERIFY:'invalid" value',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_ORDER_ORIGIN:'https://shah-evo.github.io',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_ORDER_ORIGIN:'https://restaurant.example/',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_ORDER_ORIGIN:'https://restaurant.example:8443',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_SUPABASE_PUBLISHABLE_KEY:'sb_secret_never_allowed',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_SUPABASE_URL:'https://ncdvnfffsywqcuigyqhy.supabase.co',CONTEXT:'production'},
 {...fake,DASTARKHAWAN_ONLINE_PAYMENTS_ENABLED:'true',CONTEXT:'production'},
 {DASTARKHAWAN_PAYFAST_ENABLED:'true'},
 {DASTARKHAWAN_SUPABASE_URL:'https://stagingtest123.supabase.co'}
])build(vars,false);
global.window={};require('../order-api.js');const api=window.DastarkhawanOrderApi;
assert.equal(api.canOrder(c,{acceptingOrders:true},'restaurant.example','https:'),true);
assert.equal(api.canOrder(c,{acceptingOrders:true},'preview--restaurant.netlify.app','https:'),false);
assert.equal(api.canOrder(c,{acceptingOrders:true},'restaurant.example','http:'),false);
assert.equal(api.canOrder(c,{acceptingOrders:true},'restaurant.example','https:','https://restaurant.example:8443'),false);
assert.equal(api.canOrder(preview,{acceptingOrders:true},'restaurant.example','https:'),false);
build(); // Leave the actual artifact in read-only mode, never with test configuration.
console.log('PASS: static allowlist, linked assets, header rules, exact origin, closed preview, profile and payment flags, separate backend, public-key-only settings, and canonical SEO, sitemap, per-route noindex and safe deployment build.');
