'use strict';
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const byId = new Map(works.map(w => [w.id,w]));
const selection = ['p5','p16','p0','p8','d1','i0','p12','p35','d31','p1','i8','p2'].map(id=>byId.get(id)).filter(Boolean);
for(const w of works){if(selection.length>=12)break;if(!selection.includes(w))selection.push(w)}
const two = n => String(n).padStart(2,'0');
const mod = (n,m) => (n % m + m) % m;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const art = id => imagePath(id);
const thumb = id => imagePath(id,'thumb');
const media = (w,img=w.images[0]) => esc(w.medium)+' &nbsp;·&nbsp; '+esc(img.dim||w.dim);
const alt = (w,img) => w.title+', '+w.year+' — '+(img.desc || (img.label==='Full work'?w.medium:img.label+' of '+w.medium.toLowerCase()));
const icon = id => '<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const title = w => '<em>'+esc(w.title)+'</em><span>'+esc(w.year)+'</span>';
const gallery=$('gallery'), stage=$('stage'), viewer=$('viewer');
let page='', searchCat=-1, shown=0, filtered=[], viewerSet=[], viewIndex=0, photoIndex=0;
let zoomed=false,drag=null,deltaX=0,deltaY=0;

function setMenu(open){
  document.body.classList.toggle('menu-open',open);
  $('menu').setAttribute('aria-expanded',String(open));
  $('menu').setAttribute('aria-label',open?'Close menu':'Open menu');
  $('nav').inert=!open && matchMedia('(max-width:810px)').matches;
}
$('menu').onclick=()=>setMenu(!document.body.classList.contains('menu-open'));
$('nav').addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false)});
document.querySelector('.wordmark').onclick=()=>{setMenu(false);if(page==='home')scrollTo(0,0)};
const compact=matchMedia('(max-width:810px)');
compact.addEventListener('change',()=>setMenu(false));
setMenu(false);
function route(){
  const hash=location.hash.slice(1);
  if(hash==='main'){$('main').focus();return}
  const target=hash.startsWith('cv-')?'cv':hash;
  const next=['news','works','about','contact','cv'].includes(target)?target:'home';
  if(viewer.open)viewer.close();
  const changed=page!==next;
  page=next;
  document.body.dataset.page=page;
  setMenu(false);
  all('main > section').forEach(s=>s.hidden=s.id!==page);
  all('#nav a').forEach(a=>{
    if(a.getAttribute('href')==='#'+page)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  document.title='Dragana Crnjak — '+({cv:'Curriculum vitae',works:'Archive',home:'Recent paintings',gallery:'Spiral view'}[page]||page[0].toUpperCase()+page.slice(1));
  if(page==='gallery')spiral.enter();else spiral.leave();
  if(page==='works'&&!shown)filterWorks();
  if(page==='cv'&&!$('entries').children.length)renderCV();
  if(page==='home'&&!$('paintings').children.length)renderHome();
  if(page==='news'&&!$('stories').children.length)renderNews();
  if(page==='contact')feature(document.querySelector('#contact .feature'));
  if(hash.startsWith('cv-')&&$(hash))$(hash).scrollIntoView();
  else if(changed){if(page!=='gallery')scrollTo(0,0);$('main').focus({preventScroll:true})}
}
window.addEventListener('hashchange',route);

const spiral=mountSpiral({
  gallery,stage,selection,
  open:i=>openViewer(selection,i),asset:art,describe:alt,reduced:reduceMotion,
  caption:w=>'<span class="title">'+title(w)+'</span><small>'+media(w)+'</small>'
});

const filters=all('.filters button');
function yearOptions(){
  const current=$('year').value;
  const options=[...new Set(works.filter(w=>searchCat<0||w.cat===searchCat).map(w=>w.year))].sort().reverse();
  $('year').innerHTML='<option value="">All years</option>'+options.map(y=>'<option>'+esc(y)+'</option>').join('');
  if(options.includes(current))$('year').value=current;
}
function filterWorks(){
  const val=$('query').value.toLowerCase().trim();
  const year=$('year').value;
  filtered=works.filter(w=>(searchCat<0||searchCat===w.cat)&&(!year||w.year===year)&&[w.title,w.medium,w.year,w.venue].join(' ').toLowerCase().includes(val));
  filters.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.cat===searchCat)));
  $('collection').replaceChildren();shown=0;
  $('results').textContent=filtered.length+(filtered.length===1?' work':' works');
  $('empty').hidden=filtered.length>0;
  moreWorks();
}
function moreWorks(){
  const end=Math.min(shown+18,filtered.length);
  const frag=new DocumentFragment();
  for(let idx=shown;idx<end;idx++){
    const w=filtered[idx],img=w.images[0],button=document.createElement('button');
    button.type='button';button.className='tile';
    button.innerHTML='<span class="thumb"><img loading="lazy" decoding="async" src="'+thumb(img.id)+'" width="'+Number(img.w)+'" height="'+Number(img.h)+'" alt=""></span><span><strong>'+esc(w.title)+' <small>'+esc(w.year)+'</small></strong></span>';
    button.querySelector('img').alt=img.desc||w.medium;
    button.onclick=()=>openViewer(filtered,idx);
    frag.appendChild(button);
  }
  $('collection').appendChild(frag);shown=end;
  $('load').hidden=shown===filtered.length;
}
filters.forEach(b=>b.onclick=()=>{searchCat=+b.dataset.cat;yearOptions();filterWorks()});
$('year').onchange=filterWorks;
$('query').oninput=filterWorks;
$('load').onclick=()=>{const first=shown;moreWorks();$('collection').children[first]?.focus({preventScroll:true})};
document.querySelector('.reset').onclick=()=>{searchCat=-1;$('query').value='';yearOptions();$('year').value='';filterWorks()};
yearOptions();

const space=$('art-space'),large=$('large');
function zoom(on,point){
  zoomed=on;
  space.classList.toggle('zoomed',on);
  $('zoom-btn').title=on?'Zoom out':'Zoom in';
  $('zoom-btn').setAttribute('aria-label',$('zoom-btn').title);
  $('zoom-btn').innerHTML=icon(on?'out':'zoom');
  deltaX=deltaY=0;
  if(on&&point){
    const b=space.getBoundingClientRect();
    deltaX=(b.left+b.width/2-point.clientX)*1.3;
    deltaY=(b.top+b.height/2-point.clientY)*1.3;
  }
  moveImage();
}
function moveImage(){
  const width=Math.max((large.offsetWidth*2.3-space.clientWidth)/2,0);
  const height=Math.max((large.offsetHeight*2.3-space.clientHeight)/2,0);
  deltaX=Math.min(width,Math.max(-width,deltaX));deltaY=Math.min(height,Math.max(-height,deltaY));
  large.style.transform=zoomed?'translate('+deltaX+'px,'+deltaY+'px) scale(2.3)':'none';
}
function viewPhoto(i){
  const w=viewerSet[viewIndex],img=w.images[i];
  photoIndex=i;
  zoom(false);
  large.alt=alt(w,img);
  large.src=art(img.id);
  $('art-title').innerHTML=title(w);
  $('medium').innerHTML=media(w,img)+(i?' &nbsp;·&nbsp; '+img.label:'');
  $('location').textContent=w.venue;
  all('#views button').forEach((btn,index)=>btn.setAttribute('aria-pressed',String(index===i)));
}
function viewWork(idx,photo=0){
  viewIndex=mod(idx,viewerSet.length);
  const w=viewerSet[viewIndex];
  $('view-count').textContent=two(viewIndex+1)+' / '+two(viewerSet.length);
  $('inquire').href='mailto:'+site.profile.email+'?subject='+encodeURIComponent('Inquiry about '+w.title+' ('+w.year+')');
  $('view-prev').hidden=$('view-next').hidden=viewerSet.length<2;
  $('views').replaceChildren();
  if(w.images.length>1)w.images.forEach((img,i)=>{
    const btn=document.createElement('button');
    btn.innerHTML='<img src="'+thumb(img.id)+'" alt="">';
    btn.title=img.label;btn.setAttribute('aria-label',img.label);
    btn.onclick=()=>viewPhoto(i);
    $('views').appendChild(btn);
  });
  viewPhoto(photo);
  viewer.scrollTo(0,0);
}
function openViewer(set,idx,photo=0){
  viewerSet=set;drag=null;
  viewWork(idx,photo);viewer.showModal();
}
viewer.addEventListener('close',()=>{
  drag=null;
  if(page==='gallery')spiral.resume();
  large.removeAttribute('src');
});
$('close-view').onclick=()=>viewer.close();
$('view-prev').onclick=()=>viewWork(viewIndex-1);
$('view-next').onclick=()=>viewWork(viewIndex+1);
$('zoom-btn').onclick=()=>zoom(!zoomed);
space.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary)return;
  drag={x:e.clientX,y:e.clientY,tx:deltaX,ty:deltaY};space.setPointerCapture(e.pointerId);
  if(zoomed)space.classList.add('moving');
};
space.onpointermove=e=>{
  if(!drag||!zoomed)return;
  deltaX=drag.tx+e.clientX-drag.x;deltaY=drag.ty+e.clientY-drag.y;moveImage();
};
space.onpointerup=e=>{
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  space.classList.remove('moving');
  if(Math.hypot(dx,dy)<7)zoom(!zoomed,e);
  else if(!zoomed && Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy))viewWork(viewIndex-Math.sign(dx));
  drag=null;
};
space.onpointercancel=()=>{drag=null;space.classList.remove('moving')};
window.addEventListener('resize',()=>{if(viewer.open)zoom(false)});
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||/INPUT|SELECT/.test(e.target.tagName))return;
  if(document.body.classList.contains('menu-open')){
    if(e.key==='Escape'){setMenu(false);$('menu').focus()}
    return;
  }
  const dir=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
  if(viewer.open){
    if(dir){e.preventDefault();viewWork(viewIndex+dir)}
    if(e.key==='+'||e.key==='=')zoom(true);
    if(e.key==='-')zoom(false);
  }else if(page==='gallery'&&spiral.key(e.key))e.preventDefault();
});

function feature(box){
  if(box.children.length)return;
  let w=byId.get(box.dataset.work),idx=+box.dataset.view;
  if(!w||!w.images[idx]){w=works.find(x=>x.cat===0)||works[0];idx=0}
  if(!w)return;
  const img=w.images[idx];
  box.innerHTML='<button aria-label="View '+esc(w.title)+'"><img alt="" src="'+art(img.id)+'" width="'+Number(img.w)+'" height="'+Number(img.h)+'"></button><figcaption><em>'+esc(w.title)+'</em>, '+esc(w.year)+'<br>'+(esc(w.venue)||media(w))+'</figcaption>';
  box.querySelector('img').alt=alt(w,img);
  box.querySelector('button').onclick=()=>openViewer([w],0,idx);
}
function renderCV(){
  resume.forEach(({title,rows},i)=>{
    const anchor='cv-'+i;
    $('cv-nav').insertAdjacentHTML('beforeend','<a href="#'+anchor+'">'+esc(title)+'</a>');
    const section=document.createElement('section');section.id=anchor;
    section.innerHTML='<h2>'+esc(title)+'</h2>'+rows.map(row=>'<div class="cv-row">'+(row.year?'<span>'+esc(row.year)+'</span>':'')+'<div>'+row.entries.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div></div>').join('');
    $('entries').appendChild(section);
  });
}
$('print').onclick=()=>window.print();
$('copy-email').onclick=async()=>{
  let status=document.querySelector('.copy-status');
  const address=site.profile.email;
  try{await navigator.clipboard.writeText(address);status.textContent='Email address copied.'}
  catch{
    let range=document.createRange();
    range.selectNodeContents(document.querySelector('.contact-line a'));
    const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
    status.textContent=document.execCommand('copy')?'Email address copied.':'Address selected. Use Copy to save it.';
  }
  setTimeout(()=>status.textContent='',3200);
};
const details=site.profile;
if(sessionStorage.getItem('dc-admin')==='yes'||testDraft)$('edit-site').textContent='Studio editor';
if(testDraft){
  const note=document.createElement('p');note.className='test-note';
  note.innerHTML='You’re viewing your <strong>test changes</strong> (only in this browser). <a href="admin.html">Keep editing</a>';
  document.body.prepend(note);
}
if(Array.isArray(site.menu)){
  const insta=document.querySelector('#nav .insta'),names={works:'Archive',about:'About',news:'News',contact:'Contact',cv:'CV'};
  all('#nav a:not(.insta)').forEach(a=>a.remove());
  for(const key of site.menu)if(names[key])insta.insertAdjacentHTML('beforebegin','<a href="#'+key+'">'+names[key]+'</a>');
}
function paragraphs(id,value){
  $(id).innerHTML=value.split(/\n+/).filter(Boolean).map(p=>'<p>'+esc(p)+'</p>').join('');
}
paragraphs('biography',details.bio);
paragraphs('statement',details.statement);
$('statement-link').hidden=!safeUrl(details.statementUrl);
$('statement-link').href=safeUrl(details.statementUrl);
$('statement-link').textContent=details.attribution;
if(isPicture(details.portrait)){
  $('portrait').src=details.portrait;
  document.querySelector('.portrait figcaption').hidden=true;
}
all('.email,#contact [href^="mailto:"]').forEach(a=>{a.href='mailto:'+details.email;a.textContent=details.email});
all('.insta,.instagram,#contact [href*="instagram.com"]').forEach(a=>{
  a.href='https://www.instagram.com/'+encodeURIComponent(details.instagram)+'/';
  if(a.closest('#contact'))a.textContent='@'+details.instagram;
});
function renderHome(){
  const recent=works.filter(w=>w.cat===0&&w.home!==false).slice(0,12);
  recent.forEach((w,i)=>{
    const img=w.images[0],b=document.createElement('button');
    if(i%2===0){
      const row=document.createElement('div');row.className='paint-row';$('paintings').append(row);
    }
    b.className='painting';b.style.setProperty('--ratio',img.w/img.h);
    b.innerHTML='<img alt="" width="'+Number(img.w)+'" height="'+Number(img.h)+'"><span><em>'+esc(w.title)+'</em> <small>'+esc(w.year)+'</small></span>';
    const picture=b.firstElementChild;
    picture.alt=alt(w,img);picture.loading=i<2?'eager':'lazy';picture.src=art(img.id);
    b.onclick=()=>openViewer(recent,i);
    $('paintings').lastElementChild.append(b);
  });
}
function renderNews(){
  const dateFmt=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric'});
  for(const post of site.news){
    const a=document.createElement('a');
    a.className='story';a.href=safeUrl(post.url);a.target='_blank';a.rel='noopener noreferrer';
    const pic=document.createElement('span');pic.className='story-image';
    const img=new Image();img.alt='';img.loading='lazy';
    img.src=isPicture(post.photo)?post.photo:art(post.image);pic.append(img);
    if(post.poster){
      const poster=document.createElement('strong');poster.textContent=post.poster;pic.append(poster);
    }
    a.append(pic);
    const date=dateFmt.format(new Date(post.date+'T12:00:00'));
    a.insertAdjacentHTML('beforeend','<small>'+esc(post.type)+' <span>·</span> '+date+'</small><h2>'+esc(post.title)+'<span aria-hidden="true">↗</span></h2><p>'+esc(post.source)+'</p>');
    $('stories').append(a);
  }
}
route();


