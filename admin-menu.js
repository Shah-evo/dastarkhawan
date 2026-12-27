(() => {
'use strict';
const $=id=>document.getElementById(id);
const categories={pizza:'Pizza',burger:'Burgers',shawarma:'Shawarma',roll:'Rolls',sides:'Sides',drinks:'Drinks'};
const sizeNames=['Small','Medium','Large','Family'];
const pathOK=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$/.test(x);
const money=n=>'Rs. '+Number(n).toLocaleString('en-PK');
const isPrice=n=>Number.isInteger(n)&&n>=1&&n<=1000000;
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node};
const button=(text,fn,cls='ghost')=>{const node=el('button',text,cls);node.type='button';node.addEventListener('click',fn);return node};
const photoUrl=path=>pathOK(path)?window.DastarkhawanConfig.url+'/storage/v1/object/public/menu-photos/'+path:null;
let ctx=null,epoch=0,kind='products',rows={products:[],deals:[],extras:[]},loading=false,saving=false,editor=null;
const changed=new Set();
function message(id,text,type=''){const e=$(id);e.textContent=text;e.className='message'+(type?' '+type:'')}
function authError(error){if(error?.status===401||error?.status===403){ctx?.onAuthError?.();return true}return false}
function connect(newCtx){reset();ctx=newCtx}
function reset(){
 epoch++;ctx=null;kind='products';rows={products:[],deals:[],extras:[]};loading=false;saving=false;editor=null;changed.clear();
 $('menu-admin-list').replaceChildren();$('menu-editor-fields').replaceChildren();
 if($('menu-editor').open)$('menu-editor').close();
 $('menu-search-admin').value='';$('menu-availability-admin').value='all';$('menu-category-admin').value='all';$('menu-create').disabled=false;$('menu-refresh').disabled=false;setKind('products');
 message('menu-admin-status','');message('menu-editor-status','');
}
async function load(){
 if(!ctx?.isActive()||loading)return;const gen=epoch;loading=true;$('menu-refresh').disabled=true;$('menu-create').disabled=true;message('menu-admin-status','Loading catalogue…');
 try{
  const [products,deals,extras]=await Promise.all([
   ctx.api('/rest/v1/products?select=id,category_id,name,description,price,photo_index,photo_path,sort_order,available,product_variants(size,price,available)&order=sort_order.asc,id.asc&limit=1000'),
   ctx.api('/rest/v1/deals?select=id,name,price,photo_path,sort_order,available,deal_items(position,product_id,quantity,variant_size)&order=sort_order.asc,id.asc&limit=1000'),
   ctx.api('/rest/v1/category_extras?select=id,category_id,name,price,sort_order,available&order=category_id.asc,sort_order.asc&limit=1000')
  ]);
  if(gen!==epoch)return;
  if(![products,deals,extras].every(Array.isArray))throw new Error('Invalid catalogue data.');
  rows={products,deals,extras};render();message('menu-admin-status','Catalogue loaded. Current menu changes are live after storefront refresh.','success');
 }catch(error){if(gen===epoch&&!authError(error))message('menu-admin-status','Could not load the catalogue. Refresh to try again.','error')}
 finally{if(gen===epoch){loading=false;$('menu-refresh').disabled=false;$('menu-create').disabled=false;render()}}
}
function setKind(next){
 if(!['products','deals','extras'].includes(next))return;kind=next;
 $('menu-category-admin').disabled=kind==='deals';if(kind==='deals')$('menu-category-admin').value='all';
 $('menu-create').textContent='+ Add '+({products:'product',deals:'deal',extras:'extra'}[kind]);
 for(const b of document.querySelectorAll('[data-menu-kind]'))b.setAttribute('aria-pressed',String(b.dataset.menuKind===kind));render();
}
function productVariants(p){return (p.product_variants||[]).slice().sort((a,b)=>sizeNames.indexOf(a.size)-sizeNames.indexOf(b.size))}
function dealLineDescription(d){
 return (d.deal_items||[]).slice().sort((a,b)=>a.position-b.position).map(i=>i.quantity+' × '+(rows.products.find(p=>p.id===i.product_id)?.name||i.product_id)+(i.variant_size?' · '+i.variant_size:'')).join(' + ');
}
function dealAvailable(d){
 return !!d.available&&(d.deal_items||[]).length>0&&(d.deal_items||[]).every(i=>{
  const p=rows.products.find(x=>x.id===i.product_id);return p?.available&&(p.category_id!=='pizza'||productVariants(p).some(v=>v.size===i.variant_size&&v.available));
 });
}
function itemKey(r){return kind==='extras'?r.category_id+'/'+r.id:r.id}
function render(){
 const search=$('menu-search-admin').value.trim().toLowerCase(),category=$('menu-category-admin').value,availability=$('menu-availability-admin').value;
 const selected=rows[kind].filter(r=>(!search||(r.name+' '+(r.description||'')+' '+r.id).toLowerCase().includes(search))&&(kind==='deals'||category==='all'||r.category_id===category)&&(availability==='all'||r.available===(availability==='available')));
 const list=$('menu-admin-list');list.replaceChildren();$('menu-admin-empty').hidden=selected.length>0;
 for(const r of selected){
  const card=el('article',null,'catalogue-card');
  if(kind!=='extras'){
   const photo=el('div',null,'catalogue-thumb'),url=photoUrl(r.photo_path);
   if(url){const img=el('img');img.src=url;img.alt=r.name;img.loading='lazy';img.addEventListener('error',()=>{img.remove();photo.append(el('span','Photo unavailable'))},{once:true});photo.append(img)}
   else photo.append(el('span',kind==='deals'?'Deal':r.photo_index!=null?'Original photo':categories[r.category_id]||'Food'));
   card.append(photo);
  }
  const info=el('div',null,'catalogue-info');info.append(el('h3',r.name),el('p',kind==='deals'?dealLineDescription(r):categories[r.category_id]||'Extra','muted'));
  if(kind==='products'&&r.category_id==='pizza'){const v=productVariants(r);info.append(el('p',v.map(x=>x.size+' '+money(x.price)+(x.available?'':' (off)')).join(' · '),'catalogue-detail'))}
  else info.append(el('p',money(r.price),'catalogue-price'));
  if(kind==='deals'&&r.available&&!dealAvailable(r))info.append(el('p','Hidden on storefront: one or more components unavailable.','muted'));
  const state=el('div',null,'catalogue-actions');state.append(el('span',r.available?'Available':'Hidden','item-state '+(r.available?'on':'off')));
  const edit=button('Edit',()=>openEditor(r));const toggle=button(r.available?'Hide':'Restore',()=>toggleAvailability(r));
  edit.disabled=loading||changed.has(itemKey(r));toggle.disabled=loading||changed.has(itemKey(r));state.append(edit,toggle);card.append(info,state);list.append(card);
 }
}
function rowFilter(k,r){return k==='extras'?'category_id=eq.'+encodeURIComponent(r.category_id)+'&id=eq.'+encodeURIComponent(r.id):'id=eq.'+encodeURIComponent(r.id)}
function table(k){return k==='extras'?'category_extras':k}
async function toggleAvailability(r){
 if(!ctx?.isActive()||changed.has(itemKey(r)))return;
 if(kind==='products'&&r.category_id==='pizza'&&!r.available&&!productVariants(r).some(v=>v.available)){message('menu-admin-status','Enable at least one pizza size in the editor first.','error');return}
 const k=kind,key=itemKey(r),gen=epoch;changed.add(key);render();
 try{
  const data=await ctx.api('/rest/v1/'+table(k)+'?'+rowFilter(k,r)+'&select=id,available',{method:'PATCH',body:{available:!r.available},extra:{Prefer:'return=representation'}});
  if(gen!==epoch)return;if(!Array.isArray(data)||data.length!==1)throw Error('Update failed');
  r.available=data[0].available;message('menu-admin-status',r.name+(r.available?' restored.':' hidden from the public menu.'),'success');
 }catch(error){if(gen===epoch&&!authError(error))message('menu-admin-status','Could not change availability. Please retry.','error')}
 finally{if(gen===epoch){changed.delete(key);render()}}
}
function field(label,id,node,help){
 const wrap=el('div',null,'editor-field'),l=el('label',label);l.htmlFor=id;node.id=id;wrap.append(l,node);if(help)wrap.append(el('small',help,'muted'));return wrap;
}
function input(type,value='',opts={}){const i=el('input');i.type=type;i.value=value??'';Object.assign(i,opts);return i}
function select(entries,value){const s=el('select');for(const [v,label] of entries){const o=el('option',label);o.value=v;s.append(o)}if(value!=null)s.value=value;return s}
function priceInput(value){return input('number',value??'',{min:'1',max:'1000000',step:'1',required:true,inputMode:'numeric'})}
function checkedField(label,id,value){
 const l=el('label',null,'check-label'),i=input('checkbox');i.id=id;i.checked=Boolean(value);l.append(i,el('span',label));return l;
}
function photoFields(r){
 const wrap=el('div',null,'editor-photo');wrap.append(el('h3','Menu image'));
 const url=photoUrl(r?.photo_path);if(url){const img=el('img');img.src=url;img.alt='Current menu image';wrap.append(img)}
 else wrap.append(el('p',r?.photo_index!=null?'Current original photo will be retained unless replaced.':'Optional: add a custom photo.','muted'));
 const file=input('file');file.accept='image/jpeg,image/png,image/webp';
 wrap.append(field('Upload new food photograph','edit-photo',file,'JPG, PNG or WebP, up to 10 MB. Resized and converted to WebP before upload. Public menu images only.'));
 if(url)wrap.append(checkedField('Remove the custom image from the menu (original or placeholder remains)','clear-photo',false));
 return wrap;
}
function openEditor(r=null){
 if(!ctx?.isActive()||loading||saving)return;
 const k=kind,target=r||null,id=r?.id||(k==='deals'?'deal-':k==='extras'?'extra-':'food-')+crypto.randomUUID();
 editor={kind:k,target,id,photoPath:r?.photo_path??null};const fields=$('menu-editor-fields');fields.replaceChildren();
 $('menu-editor-title').textContent=(r?'Edit ':'Add ')+({products:'product',deals:'deal',extras:'extra'}[k]);$('menu-editor-save').textContent='Save '+({products:'product',deals:'deal',extras:'extra'}[k]);message('menu-editor-status','');
 const name=input('text',r?.name??'',{required:true,maxLength:150});fields.append(field('Name','edit-name',name));
 if(k!=='deals'){
  const c=select(Object.entries(categories),r?.category_id||'pizza');c.disabled=Boolean(r);fields.append(field('Category','edit-category',c,r?'Category is fixed to preserve existing references.':undefined));
 }
 if(k==='products'){
  const desc=el('textarea');desc.rows=3;desc.maxLength=1000;desc.value=r?.description??'';fields.append(field('Description','edit-description',desc));
  const priceGroup=el('div',null,'editor-field');priceGroup.id='product-price-group';fields.append(priceGroup);
  const drawPrice=()=>{
   priceGroup.replaceChildren();
   if($('edit-category').value==='pizza'){
    priceGroup.append(el('h3','Pizza size prices'),el('p','Enter all four size prices and select which sizes are available.','muted'));
    const group=el('div',null,'size-edit-grid');sizeNames.forEach(size=>{const old=r?.product_variants?.find(v=>v.size===size),box=el('div',null,'size-edit-cell');box.append(field(size+' (PKR)','size-price-'+size,priceInput(old?.price)),checkedField('Available','size-active-'+size,old?old.available:true));group.append(box)});priceGroup.append(group);
   }else priceGroup.append(field('Price (PKR)','edit-price',priceInput(r?.price)));
  };
  $('edit-category').addEventListener('change',drawPrice);drawPrice();
 }else fields.append(field('Price (PKR)','edit-price',priceInput(r?.price)));
 if(k==='deals'){
  const lineWrap=el('section',null,'deal-editor');lineWrap.append(el('h3','Included food'),el('p','Choose food, quantity and pizza size for each component. Unavailable components automatically hide the deal.','muted'));
  const container=el('div',null,'deal-line-list');container.id='deal-lines';lineWrap.append(container,button('+ Add component',()=>{if(container.children.length<12)addDealLine();else message('menu-editor-status','A deal may contain at most 12 components.','error')}));
  fields.append(lineWrap);
  const dealItems=(r?.deal_items||[]).slice().sort((a,b)=>a.position-b.position);if(dealItems.length)dealItems.forEach(addDealLine);else addDealLine();
 }
 fields.append(checkedField('Available for customers','edit-available',r?r.available:true));
 if(k!=='extras')fields.append(photoFields(r));
 $('menu-editor-save').disabled=false;$('menu-editor-close').disabled=false;$('menu-editor-cancel').disabled=false;$('menu-editor').showModal();
}
function addDealLine(existing){
 const container=$('deal-lines'),line=el('div',null,'deal-line');
 const product=select(rows.products.map(p=>[p.id,p.name+(p.available?'':' (hidden)')]),existing?.product_id),qty=input('number',existing?.quantity??1,{min:'1',max:'20',step:'1',required:true});
 product.className='deal-product';product.setAttribute('aria-label','Included product');product.required=true;qty.className='deal-qty';qty.setAttribute('aria-label','Quantity');
 const size=select([],null);size.className='deal-size';size.setAttribute('aria-label','Pizza size');
 function refreshSizes(){
  const p=rows.products.find(x=>x.id===product.value);size.replaceChildren();
  if(p?.category_id==='pizza'){for(const v of productVariants(p)){const o=el('option',v.size+(v.available?'':' (hidden)'));o.value=v.size;size.append(o)}size.hidden=false;size.required=true;if(existing?.product_id===p.id&&existing.variant_size)size.value=existing.variant_size}
  else{size.hidden=true;size.required=false}
 }
 product.addEventListener('change',refreshSizes);refreshSizes();
 line.append(product,qty,size,button('Remove',()=>{if(container.children.length>1)line.remove();else message('menu-editor-status','A deal needs at least one component.','error')}));container.append(line);
}
function gather(){
 const {kind:k,target,id,photoPath}=editor,name=$('edit-name').value.trim(),available=$('edit-available').checked;
 if(!name||name.length>150)throw new Error('Enter a valid name.');
 const category=k==='deals'?null:$('edit-category').value;
 if(k!=='deals'&&!Object.hasOwn(categories,category))throw new Error('Choose a category.');
 const price=k==='products'&&category==='pizza'?null:Number($('edit-price').value);
 if(price!==null&&!isPrice(price))throw new Error('Enter a valid whole-number price from 1 to 1,000,000 PKR.');
 let sizes=[],items=[];
 if(k==='products'&&category==='pizza'){
  sizes=sizeNames.map(size=>({size,price:Number($('size-price-'+size).value),available:$('size-active-'+size).checked}));
  if(sizes.some(v=>!isPrice(v.price)))throw new Error('Enter valid prices for all four sizes.');
  if(available&&!sizes.some(x=>x.available))throw new Error('Enable at least one size before publishing a pizza.');
 }
 if(k==='deals'){
  items=[...$('deal-lines').children].map(line=>{const product_id=line.querySelector('.deal-product').value,p=rows.products.find(x=>x.id===product_id),quantity=Number(line.querySelector('.deal-qty').value),variant_size=p?.category_id==='pizza'?line.querySelector('.deal-size').value:null;
   if(!p||!Number.isInteger(quantity)||quantity<1||quantity>20||(p.category_id==='pizza'&&!productVariants(p).some(x=>x.size===variant_size)))throw new Error('Complete all deal components with valid quantities and sizes.');
   return {product_id,quantity,variant_size};
  });
  if(!items.length||items.length>12)throw new Error('A deal needs between 1 and 12 components.');
 }
 return {k,target,id,name,category,price,available,sizes,items,description:k==='products'?$('edit-description').value.trim():null,
  photoPath:$('clear-photo')?.checked?null:photoPath,file:$('edit-photo')?.files?.[0]};
}
async function optimizeImage(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10485760||file.size<1)throw new Error('Choose a JPG, PNG or WebP image under 10 MB.');
 let image;try{image=await createImageBitmap(file)}catch{throw new Error('This file could not be opened as an image.')}
 try{
  if(!image.width||!image.height||image.width*image.height>40000000)throw new Error('Image is too large. Use an image under 40 megapixels.');
  const ratio=Math.min(1,1280/Math.max(image.width,image.height));const canvas=el('canvas');
  canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
  const context=canvas.getContext('2d');if(!context)throw new Error('Image conversion unavailable.');
  context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.84));
  if(!blob||blob.type!=='image/webp'||blob.size>2097152)throw new Error('Could not compress this image. Try a smaller photograph.');
  return blob;
 }finally{image.close()}
}
function editorBusy(state){saving=state;$('menu-editor-save').disabled=state;$('menu-editor-close').disabled=state;$('menu-editor-cancel').disabled=state;
 for(const input of $('menu-editor-fields').querySelectorAll('input,select,textarea,button')){
  if(state){input.dataset.wasDisabled=String(input.disabled);input.disabled=true}
  else if(input.dataset.wasDisabled!==undefined){input.disabled=input.dataset.wasDisabled==='true';delete input.dataset.wasDisabled}
 }
}
function closeEditor(){if(!saving&&$('menu-editor').open){$('menu-editor').close();editor=null;}}
async function save(e){
 e.preventDefault();if(!editor||saving||!ctx?.isActive())return;const gen=epoch;
 let data;try{data=gather()}catch(error){message('menu-editor-status',error.message,'error');return}
 editorBusy(true);message('menu-editor-status','Saving changes…');
 try{
  if(data.file){
   const signature=data.file.name+'|'+data.file.size+'|'+data.file.lastModified;
   if(editor.uploadSignature===signature&&editor.uploadPath)data.photoPath=editor.uploadPath;
   else{
    message('menu-editor-status','Preparing and uploading public menu photograph…');
    const blob=await optimizeImage(data.file);if(gen!==epoch)return;const path=crypto.randomUUID()+'.webp';
    data.photoPath=await ctx.upload(blob,path);if(gen!==epoch)return;editor.uploadSignature=signature;editor.uploadPath=data.photoPath;
   }
  }
  if(gen!==epoch)return;
  if(data.k==='products'){
   const result=await ctx.api('/rest/v1/rpc/admin_save_product',{method:'POST',body:{p_id:data.id,p_category:data.category,p_name:data.name,p_description:data.description,p_price:data.price,p_available:data.available,p_photo_path:data.photoPath,p_sizes:data.sizes}});
   if(result?.id!==data.id)throw Error('Product confirmation incomplete.');
  }else if(data.k==='deals'){
   const result=await ctx.api('/rest/v1/rpc/admin_save_deal',{method:'POST',body:{p_id:data.id,p_name:data.name,p_price:data.price,p_available:data.available,p_photo_path:data.photoPath,p_items:data.items}});
   if(result?.id!==data.id)throw Error('Deal confirmation incomplete.');
  }else{
   const base={name:data.name,price:data.price,available:data.available};let result;
   if(data.target)result=await ctx.api('/rest/v1/category_extras?'+rowFilter('extras',data.target)+'&select=id',{method:'PATCH',body:base,extra:{Prefer:'return=representation'}});
   else result=await ctx.api('/rest/v1/category_extras?select=id',{method:'POST',body:{...base,id:data.id,category_id:data.category,sort_order:rows.extras.length},extra:{Prefer:'return=representation'}});
   if(!Array.isArray(result)||result.length!==1||result[0].id!==data.id)throw Error('Extra confirmation incomplete.');
  }
  if(gen!==epoch)return;editorBusy(false);closeEditor();await load();if(gen===epoch)message('menu-admin-status',data.name+' saved successfully. Refresh the storefront to see the change.','success');
 }catch(error){if(gen===epoch&&!authError(error))message('menu-editor-status',error.message||'Could not save the item. Please retry.','error')}
 finally{if(gen===epoch&&saving)editorBusy(false)}
}
for(const [key,label] of Object.entries(categories)){const option=el('option',label);option.value=key;$('menu-category-admin').append(option)}
document.querySelectorAll('[data-menu-kind]').forEach(b=>b.addEventListener('click',()=>setKind(b.dataset.menuKind)));
$('menu-search-admin').addEventListener('input',render);$('menu-category-admin').addEventListener('change',render);$('menu-availability-admin').addEventListener('change',render);
$('menu-refresh').addEventListener('click',load);$('menu-create').addEventListener('click',()=>openEditor());
$('menu-editor-cancel').addEventListener('click',closeEditor);$('menu-editor-close').addEventListener('click',closeEditor);
$('menu-editor').addEventListener('cancel',e=>{if(saving)e.preventDefault();else editor=null});$('menu-editor-form').addEventListener('submit',save);
window.DastarkhawanMenuAdmin={connect,reset,load};
})();
