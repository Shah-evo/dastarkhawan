// Commercial static release: copy only public assets, never deploy backend source,
// tests, credentials or the repository root. No third-party build dependencies.
import { readFile, writeFile, mkdir, rm, copyFile, lstat } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const out=join(root,'dist');
const files=[
 'index.html','admin.html','track.html','payfast-start.html','payment-return.html',
 'styles.css','admin.css','track.css','contact.css','menu-photos.css',
 'catalogue.js','menu-api.js','order-api.js','scene3d.js','main.js','contact.js',
 'admin.js','admin-menu.js','admin-analytics.js','admin-communication.js','notifications.js','track.js','payfast-start.js',
 'assets/burger.webp','assets/burgers-grid.webp','assets/pizza.webp','assets/pizzas-grid.webp',
 'assets/roll.webp','assets/shawarma.webp','assets/sides-drinks-grid.webp','assets/wraps-grid.webp'
];
const env=process.env;
function fail(msg){throw new Error(msg)}
function flag(name){const value=env[name];if(value!==undefined&&!['true','false',''].includes(value))fail(name+' must be true or false');return value==='true'}
function safeOrigin(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value&&!u.port&&!u.username&&!u.password&&u.hostname.includes('.')&&!/(^|\.)github\.io$/i.test(u.hostname)&&!/(^|\.)localhost$/i.test(u.hostname)&&!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)?value:null}catch{return null}
}
function publicConfig(){
 const suppliedUrl=env.DASTARKHAWAN_SUPABASE_URL||'',suppliedKey=env.DASTARKHAWAN_SUPABASE_PUBLISHABLE_KEY||'';
 if(Boolean(suppliedUrl)!==Boolean(suppliedKey))fail('Provide the public Supabase URL and publishable key together');
 const url=suppliedUrl||'https://ncdvnfffsywqcuigyqhy.supabase.co';
 // This key is the existing public portfolio key; no service-role key is ever accepted.
 const publishableKey=suppliedKey||'sb_publishable_D1uloJamK23qEr42I2zfQA__ipBEAO4';
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!/^sb_publishable_[A-Za-z0-9_-]{10,200}$/.test(publishableKey))fail('Only a Supabase HTTPS project URL and publishable key are allowed');
 const requested=flag('DASTARKHAWAN_CHECKOUT_ENABLED');
 const online=flag('DASTARKHAWAN_ONLINE_PAYMENTS_ENABLED'),payfast=flag('DASTARKHAWAN_PAYFAST_ENABLED');
 const profile=env.DASTARKHAWAN_PROFILE||'professional';
 if(!['professional','premium'].includes(profile))fail('Profile must be professional or premium');
 if((online&&!requested)||(payfast&&!online)||(online&&profile!=='premium'))fail('Payment flags require Premium checkout; PayFast requires online payments');
 const rawOrigin=env.DASTARKHAWAN_ORDER_ORIGIN||'';
 const origin=rawOrigin?safeOrigin(rawOrigin):'';
 if(rawOrigin&&!origin)fail('Order origin must be exactly one non-GitHub HTTPS hostname, without a trailing slash, port, wildcard or path');
 const key=env.DASTARKHAWAN_TURNSTILE_SITE_KEY||'';
 if(key&&!/^[A-Za-z0-9_-]{10,200}$/.test(key))fail('Invalid public Turnstile site key');
 // Netlify branch and deploy-preview builds are never allowed to collect payments/orders.
 const productionContext=env.CONTEXT==='production';
 if(requested&&(!origin||!key||!suppliedUrl||!suppliedKey||url==='https://ncdvnfffsywqcuigyqhy.supabase.co'))fail('Checkout requires a separate client/staging Supabase project, exact HTTPS origin, and Turnstile public site key');
 const checkoutEnabled=requested&&productionContext;
 return {enabled:true,url,publishableKey,orderOrigin:origin||'',checkoutEnabled,onlinePaymentsEnabled:checkoutEnabled&&online,payfastEnabled:checkoutEnabled&&payfast,turnstileSiteKey:checkoutEnabled?key:'',profile,deployment:checkoutEnabled?'commercial':'closed-preview'};
}
const config=publicConfig(); // validate before removing an existing successful release
// SEO is independent of checkout. Explicitly select the primary HTTPS origin per site.
// Netlify supplies URL, the primary site URL (not an individual deploy URL).
const requestedSeoOrigin=env.DASTARKHAWAN_SEO_ORIGIN||'';
if(requestedSeoOrigin&&!safeOrigin(requestedSeoOrigin))fail('SEO origin must be an exact public HTTPS origin');
const seoOrigin=env.CONTEXT==='production'&&requestedSeoOrigin===env.URL?requestedSeoOrigin:'';
const indexable=Boolean(seoOrigin);
// Ownership verification tags are public in HTML, but must belong to this site only.
const googleVerify=env.DASTARKHAWAN_GOOGLE_VERIFY||'';
if(googleVerify&&!/^[A-Za-z0-9_-]{20,150}$/.test(googleVerify))fail('Invalid Google site verification token');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const file of files){
 const path=join(root,file),stat=await lstat(path);
 if(!stat.isFile()||stat.isSymbolicLink())fail('Invalid public asset: '+file);
 const dest=join(out,file);await mkdir(dirname(dest),{recursive:true});await copyFile(path,dest);
}
const source='// Generated public deployment settings. Never put server secrets here.\nwindow.DastarkhawanConfig = Object.freeze('+JSON.stringify(config,null,2)+');\n';
await writeFile(join(out,'supabase-config.js'),source);
// CSP must follow a newly created client-owned Supabase project exactly.
for(const file of ['admin.html','track.html','payfast-start.html']){
 const path=join(out,file),html=await readFile(path,'utf8');
 await writeFile(path,html.replaceAll('https://*.supabase.co',config.url).replaceAll('https://ncdvnfffsywqcuigyqhy.supabase.co',config.url));
}
// Preview deployment is a showcase, not a claim that the restaurant is open.
const indexPath=join(out,'index.html');
let html=await readFile(indexPath,'utf8');
html=html.replace('University portfolio project · Illustrative food imagery and 3D models',
 config.checkoutEnabled?'Illustrative menu imagery where supplied photographs are unavailable':'Restaurant website preview · Real checkout is closed · Illustrative food imagery');
if(indexable){
 const canonical=seoOrigin+'/';
 const seoTitle=config.checkoutEnabled?'Dastarkhawan | Restaurant Menu & Ordering':'Dastarkhawan | Interactive Restaurant Website Portfolio';
 const seoDescription=config.checkoutEnabled?'Explore Dastarkhawan’s pizzas, burgers, shawarmas, rolls, sides, drinks and meal deals.':'Explore Dastarkhawan’s interactive 3D restaurant website portfolio, featuring pizzas, burgers, shawarmas, rolls, sides, drinks and meal deals. Checkout is closed.';
 html=html.replace('<meta name="robots" content="noindex,nofollow">','<meta name="robots" content="index,follow">')
   .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="'+seoDescription+'">')
   .replace(/<title>[^<]+<\/title>/,'<title>'+seoTitle+'</title>')
   .replace('</head>',[
     '<link rel="canonical" href="'+canonical+'">',
     '<meta property="og:type" content="website">',
     '<meta property="og:site_name" content="Dastarkhawan">',
     '<meta property="og:title" content="'+seoTitle+'">',
     '<meta property="og:description" content="'+seoDescription+'">',
     '<meta property="og:url" content="'+canonical+'">',
     '<meta property="og:image" content="'+seoOrigin+'/assets/pizza.webp">',
     '<meta property="og:image:alt" content="Illustrative Dastarkhawan pizza">',
     '<meta name="twitter:card" content="summary_large_image">',
     ...(googleVerify?['<meta name="google-site-verification" content="'+googleVerify+'">']:[]),
     '</head>'
   ].join('\n'));
 await writeFile(join(out,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+canonical+'</loc></url></urlset>\n');
}
await writeFile(indexPath,html);
const headers=`/*
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000
  Cache-Control: no-cache, max-age=0, must-revalidate
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${config.url}; connect-src 'self' ${config.url} https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://ipguat.apps.net.pk https://ipg1.apps.net.pk
${indexable?'':'  X-Robots-Tag: noindex, nofollow\n'}
/supabase-config.js
  Cache-Control: no-store
/admin
  X-Robots-Tag: noindex, nofollow
/admin.html
  X-Robots-Tag: noindex, nofollow
/track
  X-Robots-Tag: noindex, nofollow
/track.html
  X-Robots-Tag: noindex, nofollow
/payfast-start
  X-Robots-Tag: noindex, nofollow
/payfast-start.html
  X-Robots-Tag: noindex, nofollow
/payment-return
  X-Robots-Tag: noindex, nofollow
/payment-return.html
  X-Robots-Tag: noindex, nofollow
/404.html
  X-Robots-Tag: noindex, nofollow
`;
await writeFile(join(out,'_headers'),headers);
// Let compliant crawlers see the noindex headers on protected/login/payment pages.
await writeFile(join(out,'robots.txt'),'User-agent: *\nAllow: /\n'+(indexable?'Sitemap: '+seoOrigin+'/sitemap.xml\n':''));
await writeFile(join(out,'404.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Dastarkhawan</title><link rel="stylesheet" href="/track.css"></head><body><main class="tracking-shell"><section class="panel current"><p class="eyebrow">DASTARKHAWAN</p><h1>Page not found</h1><p>This page does not exist or may have moved.</p><a class="payment-return-action" href="/">Back to menu</a><p><a href="/track.html">Track an order</a></p></section></main></body></html>');
console.log('Static release built: '+config.deployment+'; '+(files.length+4+(indexable?1:0))+' files; indexing '+(indexable?'enabled':'closed')+'; checkout '+(config.checkoutEnabled?'enabled':'closed')+'.');
