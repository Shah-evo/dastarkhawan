// Local browser notifications are opt-in for this page session. No push
// subscriptions, messages, customer details, or tracking codes are transmitted.
(() => {
'use strict';
function createNotifier(env=globalThis){
 let enabled=false,revision=0;const open=new Set();
 const supported=()=>typeof env.Notification==='function'&&env.isSecureContext===true;
 const active=()=>enabled&&supported()&&env.Notification.permission==='granted';
 async function enable(){
  const current=++revision;
  if(!supported())return 'unsupported';
  try{
   const permission=env.Notification.permission==='default'?await env.Notification.requestPermission():env.Notification.permission;
   if(current!==revision)return 'off';
   enabled=permission==='granted';
   return enabled?'enabled':permission==='denied'?'denied':'off';
  }catch{return 'unsupported'}
 }
 function disable(){revision++;enabled=false;for(const n of open){try{n.close()}catch{}}open.clear()}
 function send(title,body,tag){
  if(!active())return false;
  try{
   for(const previous of open){try{previous.close()}catch{}}
   open.clear();
   const n=new env.Notification(title,{body,tag,renotify:true});
   open.add(n);
   n.onclose=()=>open.delete(n);
   n.onclick=()=>{try{env.focus()}catch{};try{n.close()}catch{}};
   return true;
  }catch{disable();return false}
 }
 return {supported,active,enable,disable,send};
}
const api={createNotifier};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else window.DastarkhawanNotifications=api;
})();
