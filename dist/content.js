'use strict';
// The original archive stays unchanged. Local edits are applied by artwork id.
const editor=!!document.getElementById('editor');
let site, fileRevision, serverEditable, testDraft=false;
function safeUrl(value){
  try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.href:''}catch{return ''}
}
const isPicture=value=>/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value);
const esc=str=>String(str??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const uploaded=new Map();
function imagePath(id,dir='art'){
  return uploaded.get(id)||dir+'/'+encodeURIComponent(id)+'.webp';
}
// Test mode: on hosts without the gallery server (e.g. Vercel), the editor keeps
// its saved changes in this browser only. Nothing on the live site changes.
function localContent(action,doc){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('dragana-crnjak',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('portfolio');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction('portfolio',action==='get'?'readonly':'readwrite');
      const table=tx.objectStore('portfolio');
      const query=action==='put'?table.put(doc,'test'):table[action]('test');
      tx.oncomplete=()=>{db.close();resolve(query.result)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}
async function boot(){
  const r=await fetch('content.json',{cache:'no-store'});
  if(!r.ok)throw Error('Cannot load content.json');
  site=await r.json();fileRevision=site.revision;
  // Only the gallery server (preview.py) sends this header, and only for its own addresses.
  serverEditable=r.headers.get('X-Portfolio-Editor')==='local';
  if(!serverEditable){
    const draft=await localContent('get').catch(()=>null);
    if(draft&&draft.format===site.format){site=draft;testDraft=true}
  }
  if(site.cv)resume.splice(0,resume.length,...site.cv);
  if(Array.isArray(site.works))works.splice(0,works.length,...site.works);
  else{
    for(const [id,work] of Object.entries(site.edits||{})){
      const idx=works.findIndex(w=>w.id===id);
      if(idx!==-1)works[idx]=work;else works.unshift(work);
      if(work.photo&&isPicture(work.photo))uploaded.set(id,work.photo);
    }
    // Default order: newest first (stable, so collections stay grouped within a year).
    works.sort((a,b)=>b.year-a.year);
  }
  for(const work of works)for(const img of work.images||[])if(isPicture(img.src))uploaded.set(img.id,img.src);
  const script=document.createElement('script');
  script.src=editor?'admin.js':'app.js';document.head.append(script);
}
boot().catch(error=>{
  console.error(error);
  const p=document.createElement('p');p.className='sheet';
  p.textContent='The portfolio could not load. Please refresh the page or reopen the local gallery.';
  document.querySelector('main').prepend(p);
});
