'use strict';
// Studio editor. Loaded by content.js after the site content is ready.
// Login is checked by the studio server (preview.py), which keeps the password's
// scrypt hash in .env and gives this browser an HttpOnly session cookie.
const $=id=>document.getElementById(id);
const CATEGORIES=['Paintings','Drawings','Site-specific'];
const NEWS_TYPES=['Article','Exhibition','Group show','Grant','Video','Event'];
const PAGES={works:'Archive',about:'About',news:'News',contact:'Contact',cv:'CV'};
const DEFAULT_MENU=['works','about','news','contact'];
const HOME_COUNT=12;
const clone=x=>structuredClone(x);
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const today=()=>new Date().toLocaleDateString('sv-SE');
const opt=(v,t,cur)=>'<option value="'+esc(v)+'"'+(String(v)===String(cur)?' selected':'')+'>'+esc(t)+'</option>';
const GRIP='<button type="button" class="grip" aria-label="Drag to move, or use the arrow keys" title="Drag to move">⠿</button>';
const api=(path,body)=>fetch(path,{method:'POST',body:JSON.stringify(body||{}),credentials:'same-origin',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'local'}});

$('notice').hidden=true;
gate();

async function gate(){
  if(!serverEditable)return startEditor(true);   // test mode: nothing to protect
  const r=await fetch('api/session',{cache:'no-store'}).catch(()=>null);
  if(r&&r.status===204){sessionStorage.setItem('dc-admin','yes');return startEditor()}
  sessionStorage.removeItem('dc-admin');
  $('login').hidden=false;$('password').focus();
  $('login-form').onsubmit=async e=>{
    e.preventDefault();
    const button=e.target.querySelector('button');button.disabled=true;
    $('login-error').textContent='';
    try{
      const res=await api('api/login',{password:$('password').value});
      if(res.status===204){
        sessionStorage.setItem('dc-admin','yes');
        $('login').hidden=true;$('password').value='';
        return startEditor();
      }
      $('login-error').textContent=res.status===401?'That password is not correct.':res.status===429
        ?'Too many wrong tries. Wait '+Math.ceil(+res.headers.get('Retry-After')/60||15)+' minutes and try again.'
        :'Login is not set up on this computer yet (error '+res.status+').';
      $('password').select();
    }catch{$('login-error').textContent='Could not reach the website. Check your internet connection and try again.'}
    finally{button.disabled=false}
  };
}

/* ---------- Drag and drop (mouse, touch and keyboard) ---------- */
// Items are the direct children of `box` that carry data-id. They can be dragged by
// their grip, or anywhere on the item with a mouse when `whole` is set. Arrow keys on
// a focused grip move the item one place. onEnd receives the new order of data-ids.
function sortable(box,onEnd,{whole=false}={}){
  let s=null,suppress=0;
  const itemOf=t=>{const el=t.closest('[data-id]');return el&&el.parentElement===box?el:null};
  const order=()=>Array.from(box.children).filter(c=>c.dataset.id!=null).map(c=>c.dataset.id);
  box.addEventListener('pointerdown',e=>{
    if(e.button!==0||s)return;
    const el=itemOf(e.target);if(!el)return;
    const grip=e.target.closest('.grip');
    const onGrip=grip&&grip.closest('[data-id]')===el;
    if(!onGrip&&!(whole&&e.pointerType==='mouse'&&!e.target.closest('input,textarea,select,button,a,label')))return;
    if(onGrip)e.preventDefault();
    s={el,x:e.clientX,y:e.clientY,started:false,before:order().join()};
    addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up);
  });
  function move(e){
    if(!s)return;
    if(!s.started){
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)<6)return;
      const r=s.el.getBoundingClientRect();
      s.started=true;s.dx=s.x-r.left;s.dy=s.y-r.top;
      s.ghost=s.el.cloneNode(true);s.ghost.classList.add('ghost');s.ghost.removeAttribute('data-id');
      s.ghost.style.width=r.width+'px';s.ghost.style.height=r.height+'px';
      (s.el.closest('dialog')||document.body).append(s.ghost);
      s.el.classList.add('placeholder');document.body.classList.add('dragging');
    }
    e.preventDefault();
    s.ghost.style.transform='translate('+(e.clientX-s.dx)+'px,'+(e.clientY-s.dy)+'px)';
    const under=document.elementFromPoint(e.clientX,e.clientY);
    const over=under&&box.contains(under)?itemOf(under)||closestAncestorItem(under):null;
    if(over&&over!==s.el){
      const kids=Array.from(box.children);
      if(kids.indexOf(s.el)<kids.indexOf(over))over.after(s.el);else over.before(s.el);
    }
    const scroller=s.el.closest('#panel-body');
    const edge=60,speed=14;
    if(scroller){
      const r=scroller.getBoundingClientRect();
      if(e.clientY<r.top+edge)scroller.scrollTop-=speed;else if(e.clientY>r.bottom-edge)scroller.scrollTop+=speed;
    }else if(e.clientY<edge)scrollBy(0,-speed);else if(e.clientY>innerHeight-edge-70)scrollBy(0,speed);
  }
  function closestAncestorItem(node){
    let el=node.closest('[data-id]');
    while(el&&el.parentElement!==box)el=el.parentElement&&el.parentElement.closest('[data-id]');
    return el;
  }
  function up(){
    removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
    if(!s)return;
    const done=s;s=null;
    if(!done.started)return;
    done.ghost.remove();done.el.classList.remove('placeholder');document.body.classList.remove('dragging');
    suppress=Date.now();
    const now=order();
    if(now.join()!==done.before)onEnd(now);
  }
  box.addEventListener('click',e=>{if(Date.now()-suppress<300){e.stopPropagation();e.preventDefault()}},true);
  box.addEventListener('keydown',e=>{
    const grip=e.target.closest('.grip');if(!grip)return;
    const el=itemOf(grip);if(!el||grip.closest('[data-id]')!==el)return;
    const dir={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[e.key];if(!dir)return;
    e.preventDefault();
    const ids=order(),i=ids.indexOf(el.dataset.id),j=i+dir;
    if(j<0||j>=ids.length)return;
    ids.splice(j,0,ids.splice(i,1)[0]);
    const name=box.dataset.sort;
    onEnd(ids);
    requestAnimationFrame(()=>{
      const b=name?document.querySelector('[data-sort="'+name+'"]'):box;
      b?.children[j]?.querySelector('.grip')?.focus();
    });
  });
}
// Reorder an array given the new order of its indices as strings.
const byOrder=(arr,ids)=>ids.map(i=>arr[+i]);

/* ---------- Pictures ---------- */
async function readPicture(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error('“'+file.name+'” is not a JPG, PNG, or WebP picture.');
  if(file.size>30*1024**2)throw Error('“'+file.name+'” is larger than 30 MB.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const scale=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight));
    const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    canvas.getContext('2d').drawImage(img,0,0,w,h);
    let src=canvas.toDataURL('image/webp',.86);
    if(!src.startsWith('data:image/webp'))src=canvas.toDataURL('image/jpeg',.88);
    if(!isPicture(src))throw Error('That picture could not be read.');
    return {src,w,h};
  }finally{URL.revokeObjectURL(url)}
}

/* ---------- Editor ---------- */
function startEditor(testMode=false){
  let draft,dirty=false,writing=false,tab='art',artCat=-1,artQuery='',openCv=new Set(),panelClose=null;
  const view=$('view'),panel=$('panel'),body=$('panel-body');
  $('desk').hidden=false;$('savebar').hidden=false;$('logout').hidden=testMode;
  $('test-banner').hidden=!testMode;$('forget').hidden=!testMode;

  function reset(){
    draft={works:clone(works),news:clone(site.news),cv:clone(resume),profile:clone(site.profile),menu:clone(site.menu||DEFAULT_MENU)};
    dirty=false;openCv=new Set();state();
  }
  function changed(){dirty=true;state()}
  function state(text,kind=''){
    const el=$('state');
    el.textContent=text||(dirty?'You have unsaved changes.':'Everything is saved.');
    el.className=kind;
    document.body.classList.toggle('unsaved',dirty&&!kind);
    $('save').disabled=!dirty||writing;$('undo').disabled=!dirty||writing;
  }
  function storageNote(){
    $('storage-note').textContent=testMode
      ?'Test mode: Save changes keeps your edits in this browser only, so you can see them on the website here. Nobody else sees them. When you are happy, click Download site file and send that file to Sava.'
      :'Save changes updates the website straight away. Download the site file now and then to keep a backup.';
  }
  addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});

  /* Tabs */
  const tabs=document.querySelectorAll('#tabs button');
  tabs.forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render()});
  function render(){
    tabs.forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
    document.querySelector('a.preview').href='./'+({art:'#works',news:'#news',cv:'#cv',about:'#about',menu:''}[tab]);
    ({art:renderArt,news:renderNews,cv:renderCv,about:renderAbout,menu:renderMenu})[tab]();
  }

  /* Side panel */
  function openPanel(title,html,{del,onDelete,onClose}={}){
    $('panel-title').textContent=title;
    body.innerHTML=html;body.scrollTop=0;
    $('panel-delete').hidden=!del;$('panel-delete').textContent=del||'';
    $('panel-delete').onclick=onDelete||null;
    panelClose=onClose||null;
    if(!panel.open)panel.showModal();
  }
  $('panel-done').onclick=()=>panel.close();
  panel.addEventListener('close',()=>{const f=panelClose;panelClose=null;f&&f();render()});
  panel.addEventListener('click',e=>{if(e.target===panel)panel.close()});
  // Bind an input in the panel to a property of obj.
  function bind(name,obj,key=name,cast=v=>v){
    const el=body.querySelector('[name="'+name+'"]');
    el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',()=>{
      obj[key]=el.type==='checkbox'?el.checked:cast(el.value);changed();
    });
    return el;
  }
  const field=(name,label,value,attrs='',cls='')=>'<label class="'+cls+'">'+label+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
  const area=(name,label,value,rows=3,attrs='',cls='')=>'<label class="'+cls+'">'+label+'<textarea name="'+name+'" rows="'+rows+'" '+attrs+'>'+esc(value)+'</textarea></label>';
  const select=(name,label,items,value,cls='')=>'<label class="'+cls+'">'+label+'<select name="'+name+'">'+items.map(([v,t])=>opt(v,t,value)).join('')+'</select></label>';

  /* ----- Artworks ----- */
  function homeSet(){return new Set(draft.works.filter(w=>w.cat===0&&w.home!==false).slice(0,HOME_COUNT))}
  function renderArt(){
    const q=artQuery.toLowerCase().trim();
    const list=draft.works.filter(w=>(artCat<0||w.cat===artCat)&&(!q||[w.title,w.year,w.medium,w.venue].join(' ').toLowerCase().includes(q)));
    const home=homeSet();
    view.innerHTML='<div class="toolbar"><div class="chips">'+[[-1,'All'],...CATEGORIES.map((c,i)=>[i,c])].map(([v,t])=>'<button type="button" data-cat="'+v+'" aria-pressed="'+(artCat===v)+'">'+t+'</button>').join('')+
      '</div><input type="search" id="art-q" placeholder="Find a work" aria-label="Find a work by title, year or medium" value="'+esc(artQuery)+'"><span class="spacer"></span><button type="button" class="primary" id="add-art">+ Add artwork</button></div>'+
      '<p class="hint lead">'+(q?'Clear the search box to drag works into a new order. ':'Drag works to change the order visitors see in the Archive. The first '+HOME_COUNT+' paintings marked “Homepage” appear on the front page. ')+'Click a work to edit or delete it. '+list.length+(list.length===1?' work':' works')+'.</p>'+
      '<div class="grid" id="art-grid" data-sort="art">'+list.map(w=>{
        const img=w.images[0];
        return '<div class="card" data-id="'+esc(w.id)+'" tabindex="0" role="button" aria-label="Edit '+esc(w.title||'Untitled')+'">'+(q?'':GRIP)+
          '<span class="pic">'+(img?'<img loading="lazy" alt="" src="'+esc(imagePath(img.id,'thumb'))+'">':'')+'</span>'+
          (w.images.length>1?'<span class="num">'+w.images.length+' pictures</span>':'')+
          '<span class="name"><strong>'+esc(w.title||'Untitled')+'</strong><small>'+esc(w.year)+' · '+CATEGORIES[w.cat]+'</small>'+(home.has(w)?'<span class="badge">Homepage</span>':'')+'</span></div>';
      }).join('')+'</div>';
    view.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{artCat=+b.dataset.cat;renderArt()});
    const search=$('art-q');
    search.oninput=()=>{artQuery=search.value;renderArt();const s=$('art-q');s.focus();s.setSelectionRange(s.value.length,s.value.length)};
    $('add-art').onclick=addArt;
    const grid=$('art-grid');
    grid.onclick=e=>{const c=e.target.closest('.card');if(c&&!e.target.closest('.grip'))editArt(draft.works.find(w=>w.id===c.dataset.id))};
    grid.onkeydown=e=>{const c=e.target.closest('.card');if(c&&e.target===c&&(e.key==='Enter'||e.key===' ')){e.preventDefault();c.click()}};
    if(!q)sortable(grid,ids=>{
      // Only the visible works moved; slot them back among the hidden ones.
      const set=new Set(ids),map=new Map(draft.works.map(w=>[w.id,w]));let k=0;
      draft.works=draft.works.map(w=>set.has(w.id)?map.get(ids[k++]):w);
      changed();renderArt();
    },{whole:true});
  }
  function addArt(){
    const w={id:uid('w'),cat:artCat>=0?artCat:0,title:'',medium:'Acrylic on canvas',dim:'',year:String(new Date().getFullYear()),venue:'',images:[]};
    draft.works.unshift(w);changed();
    editArt(w,true);
  }
  function editArt(w,isNew=false){
    if(!w)return;
    const paint=()=>{
      openPanel(isNew?'New artwork':(w.title||'Untitled'),
        '<p class="hint">New works go to the top of the Archive. You can drag them anywhere afterwards.</p>'+
        field('title','Title',w.title,'maxlength="150" required')+
        field('year','Year',w.year,'inputmode="numeric" maxlength="9"','half')+
        select('cat','Collection',CATEGORIES.map((c,i)=>[i,c]),w.cat,'half')+
        field('medium','Medium',w.medium)+
        field('dim','Dimensions',w.dim,'placeholder="36 × 48 in"','half')+
        field('venue','Venue (optional)',w.venue,'','half')+
        '<label class="check" id="home-line"><input type="checkbox" name="home"'+(w.home===false?'':' checked')+'>Show on the homepage</label>'+
        '<div class="section-title"><h3>Pictures</h3><span class="hint">The first picture is the cover.</span></div>'+
        '<div class="pics" id="pics" data-sort="pics">'+w.images.map((img,i)=>
          '<div class="pic-item" data-id="'+i+'">'+GRIP+'<span'+(i?'':' class="cover"')+'><img alt="" src="'+esc(imagePath(img.id))+'"></span>'+
          '<div class="info"><input aria-label="Picture label" data-k="label" data-i="'+i+'" value="'+esc(img.label||'')+'" placeholder="'+(i?'Detail':'Full work')+'">'+
          '<textarea aria-label="Description for visitors using screen readers" data-k="desc" data-i="'+i+'" rows="2" placeholder="Short description (helps visitors using screen readers)">'+esc(img.desc||'')+'</textarea></div>'+
          '<button type="button" class="x" data-remove="'+i+'" aria-label="Remove this picture" title="Remove this picture">×</button></div>').join('')+'</div>'+
        '<label class="adder">+ Add pictures<input type="file" id="add-pics" accept="image/jpeg,image/png,image/webp" multiple></label>'+
        '<p class="hint" id="pic-msg">JPG, PNG or WebP. Large photos are resized automatically.</p>',
        {del:isNew?'Discard this artwork':'Delete artwork',onDelete:()=>{
          if(!isNew&&!confirm('Delete “'+(w.title||'Untitled')+'”? It will be removed from the website when you save.'))return;
          removeArt(w);panel.close();
        },onClose:()=>{if(isNew&&!w.title.trim()&&!w.images.length)removeArt(w)}});
      bind('title',w).addEventListener('input',e=>$('panel-title').textContent=e.target.value||'Untitled');
      bind('year',w,'year',v=>v.trim());bind('medium',w);bind('dim',w);bind('venue',w);bind('home',w);
      const homeLine=$('home-line');homeLine.hidden=w.cat!==0;
      bind('cat',w,'cat',Number).addEventListener('change',()=>homeLine.hidden=w.cat!==0);
      body.querySelectorAll('[data-k]').forEach(el=>el.oninput=()=>{w.images[+el.dataset.i][el.dataset.k]=el.value;changed()});
      body.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{
        if(w.images.length===1&&!isNew)return alert('An artwork needs at least one picture. Add another picture first, or delete the artwork.');
        w.images.splice(+b.dataset.remove,1);fixLabels(w);changed();keep(paint);
      });
      sortable($('pics'),ids=>{w.images=byOrder(w.images,ids);fixLabels(w);changed();keep(paint)});
      $('add-pics').onchange=async e=>{
        const files=Array.from(e.target.files);e.target.value='';
        $('pic-msg').textContent='Adding '+files.length+(files.length>1?' pictures…':' picture…');
        const errors=[];
        for(const file of files){
          try{
            const p=await readPicture(file),id=uid('u');
            uploaded.set(id,p.src);
            w.images.push({id,src:p.src,w:p.w,h:p.h,label:w.images.length?'Detail':'Full work',desc:''});
          }catch(err){errors.push(err.message)}
        }
        fixLabels(w);changed();keep(paint);
        if(errors.length)$('pic-msg').textContent=errors.join(' ');
      };
    };
    paint();
  }
  // Re-render the panel without losing its scroll position.
  function keep(paint){const y=body.scrollTop;paint();body.scrollTop=y}
  function fixLabels(w){if(w.images[0]&&!w.images[0].label)w.images[0].label='Full work'}
  function removeArt(w){
    draft.works=draft.works.filter(x=>x!==w);
    // News stories using one of its uploaded pictures keep a copy of it.
    for(const post of draft.news){
      const img=w.images.find(i=>i.id===post.image);
      if(img&&img.src&&!post.photo)post.photo=img.src;
    }
    changed();
  }

  /* ----- News ----- */
  function newsImage(post){return isPicture(post.photo)?post.photo:imagePath(post.image)}
  function renderNews(){
    view.innerHTML='<div class="toolbar"><p class="hint" style="flex:1">Stories appear on the News page in this order. Drag to rearrange, click to edit.</p><button type="button" class="primary" id="add-news">+ Add story</button></div>'+
      (draft.news.length?'':'<p class="hint">No stories yet.</p>')+
      '<div class="list" id="news-list" data-sort="news">'+draft.news.map((n,i)=>
        '<div class="row clickable" data-id="'+i+'">'+GRIP+'<img alt="" src="'+esc(newsImage(n))+'"><span class="text"><strong>'+esc(n.title||'Untitled story')+'</strong><small>'+esc(n.type)+' · '+esc(n.date)+' · '+esc(n.source)+'</small></span><span class="go">Edit →</span></div>').join('')+'</div>';
    $('add-news').onclick=()=>{
      const n={type:'Article',date:today(),title:'',source:'',url:'',image:(draft.works[0]?.images[0]?.id)||''};
      draft.news.unshift(n);changed();editNews(n,true);
    };
    const list=$('news-list');
    list.onclick=e=>{const r=e.target.closest('.row');if(r&&!e.target.closest('.grip'))editNews(draft.news[+r.dataset.id])};
    sortable(list,ids=>{draft.news=byOrder(draft.news,ids);changed();renderNews()},{whole:true});
  }
  function editNews(n,isNew=false){
    const paint=()=>{
      const choices=draft.works.map(w=>[w.images[0]?.id,w.title+' · '+w.year]).filter(c=>c[0]);
      if(n.image&&!choices.some(c=>c[0]===n.image))choices.unshift([n.image,'(current picture)']);
      openPanel(isNew?'New story':(n.title||'Untitled story'),
        field('title','Headline',n.title,'maxlength="150" required')+
        select('type','Category',NEWS_TYPES.map(t=>[t,t]),n.type,'half')+
        field('date','Date',n.date,'type="date" required','half')+
        field('source','Publication or venue',n.source)+
        field('url','Link to the story',n.url,'type="url" placeholder="https://"')+
        '<div class="section-title"><h3>Picture</h3></div>'+
        '<img class="preview-img" alt="" src="'+esc(newsImage(n))+'">'+
        (n.photo?'<button type="button" class="btn" id="use-archive">Use a picture from the archive instead</button>':select('image','Picture from the archive',choices,n.image))+
        '<label class="adder">Upload a different picture<input type="file" id="news-photo" accept="image/jpeg,image/png,image/webp"></label>'+
        area('poster','Text printed on the picture (optional)',n.poster||'',2,'maxlength="45"'),
        {del:isNew?'Discard this story':'Delete story',onDelete:()=>{
          if(!isNew&&!confirm('Delete “'+(n.title||'Untitled story')+'” from News?'))return;
          draft.news=draft.news.filter(x=>x!==n);changed();panel.close();
        },onClose:()=>{if(isNew&&!n.title.trim()&&!n.url.trim()){draft.news=draft.news.filter(x=>x!==n)}}});
      bind('title',n);bind('type',n);bind('date',n);bind('source',n);bind('url',n,'url',v=>v.trim());
      bind('poster',n,'poster',v=>v||undefined);
      if(n.photo)$('use-archive').onclick=()=>{delete n.photo;changed();keep(paint)};
      else bind('image',n).addEventListener('change',()=>keep(paint));
      $('news-photo').onchange=async e=>{
        const f=e.target.files[0];if(!f)return;
        try{n.photo=(await readPicture(f)).src;changed();keep(paint)}catch(err){alert(err.message)}
      };
    };
    paint();
  }

  /* ----- CV ----- */
  function renderCv(){
    view.innerHTML='<div class="toolbar"><p class="hint" style="flex:1">Drag sections and entries to reorder them. Click a section’s Open button to edit its entries.</p><button type="button" class="primary" id="add-section">+ Add section</button></div>'+
      '<div class="list" id="cv-list" data-sort="cv">'+draft.cv.map((sec,i)=>{
        const open=openCv.has(sec),count=sec.rows.reduce((n,r)=>n+r.entries.length,0);
        return '<section class="cv-card" data-id="'+i+'"><header>'+GRIP+
          '<input aria-label="Section title" data-title="'+i+'" value="'+esc(sec.title)+'">'+
          '<small>'+count+(count===1?' entry':' entries')+'</small>'+
          '<button type="button" class="btn" data-toggle="'+i+'" aria-expanded="'+open+'">'+(open?'Close':'Open')+'</button>'+
          '<button type="button" class="x" data-del="'+i+'" aria-label="Delete section" title="Delete section">×</button></header>'+
          (open?'<div class="body"><p class="hint">One entry per line. Leave the year empty for undated entries.</p><div class="list" data-rows="'+i+'" data-sort="rows-'+i+'">'+sec.rows.map((r,j)=>
            '<div class="cv-line" data-id="'+j+'">'+GRIP+'<input aria-label="Year" placeholder="Year" data-year="'+j+'" value="'+esc(r.year)+'">'+
            '<textarea aria-label="Entries" data-entries="'+j+'" rows="'+Math.min(8,Math.max(1,r.entries.length))+'" placeholder="One entry per line">'+esc(r.entries.join('\n'))+'</textarea>'+
            '<button type="button" class="x" data-drop="'+j+'" aria-label="Remove row" title="Remove row">×</button></div>').join('')+
          '</div><div><button type="button" class="btn" data-addrow="'+i+'">+ Add row</button></div></div>':'')+'</section>';
      }).join('')+'</div>';
    const list=$('cv-list');
    $('add-section').onclick=()=>{const sec={title:'New section',rows:[{year:String(new Date().getFullYear()),entries:[]}]};draft.cv.push(sec);openCv.add(sec);changed();renderCv();const t=view.querySelector('[data-title="'+(draft.cv.length-1)+'"]');t.focus();t.select()};
    list.querySelectorAll('[data-title]').forEach(el=>el.oninput=()=>{draft.cv[+el.dataset.title].title=el.value;changed()});
    list.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{const sec=draft.cv[+b.dataset.toggle];openCv.has(sec)?openCv.delete(sec):openCv.add(sec);renderCv()});
    list.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{
      const sec=draft.cv[+b.dataset.del];
      if(confirm('Delete the CV section “'+sec.title+'” and all of its entries?')){draft.cv.splice(+b.dataset.del,1);changed();renderCv()}
    });
    sortable(list,ids=>{draft.cv=byOrder(draft.cv,ids);changed();renderCv()});
    list.querySelectorAll('[data-rows]').forEach(box=>{
      const sec=draft.cv[+box.dataset.rows];
      box.querySelectorAll('[data-year]').forEach(el=>el.oninput=()=>{sec.rows[+el.dataset.year].year=el.value.trim();changed()});
      box.querySelectorAll('[data-entries]').forEach(el=>el.oninput=()=>{sec.rows[+el.dataset.entries].entries=el.value.split('\n').map(s=>s.trim()).filter(Boolean);changed()});
      box.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{sec.rows.splice(+b.dataset.drop,1);changed();renderCv()});
      sortable(box,ids=>{sec.rows=byOrder(sec.rows,ids);changed();renderCv()});
    });
    list.querySelectorAll('[data-addrow]').forEach(b=>b.onclick=()=>{
      const i=+b.dataset.addrow;draft.cv[i].rows.unshift({year:String(new Date().getFullYear()),entries:[]});changed();renderCv();
      view.querySelector('[data-rows="'+i+'"] [data-entries="0"]').focus();
    });
  }

  /* ----- About & contact ----- */
  function renderAbout(){
    const p=draft.profile;
    view.innerHTML='<div class="about"><div class="fields">'+
      '<label class="wide">Biography<textarea data-p="bio" rows="10">'+esc(p.bio)+'</textarea></label>'+
      '<label class="wide">Artist statement<textarea data-p="statement" rows="5">'+esc(p.statement)+'</textarea></label>'+
      '<label>Statement link text (optional)<input data-p="attribution" value="'+esc(p.attribution)+'"></label>'+
      '<label>Statement link (optional)<input data-p="statementUrl" type="url" placeholder="https://" value="'+esc(p.statementUrl)+'"></label>'+
      '<label>Email<input data-p="email" type="email" value="'+esc(p.email)+'"></label>'+
      '<label>Instagram username<input data-p="instagram" value="'+esc(p.instagram)+'"></label>'+
      '</div><div class="portrait-box"><h3>Portrait</h3><img alt="Portrait" src="'+esc(p.portrait)+'">'+
      '<label class="adder">Choose a new portrait<input type="file" id="portrait" accept="image/jpeg,image/png,image/webp"></label></div></div>';
    view.querySelectorAll('[data-p]').forEach(el=>el.oninput=()=>{p[el.dataset.p]=el.dataset.p==='instagram'?el.value.trim().replace(/^@/,''):el.value;changed()});
    $('portrait').onchange=async e=>{
      const f=e.target.files[0];if(!f)return;
      try{p.portrait=(await readPicture(f)).src;changed();renderAbout()}catch(err){alert(err.message)}
    };
  }

  /* ----- Menu ----- */
  function renderMenu(){
    const keys=[...draft.menu.filter(k=>PAGES[k]),...Object.keys(PAGES).filter(k=>!draft.menu.includes(k))];
    view.innerHTML='<p class="hint lead">Drag to change the order of the pages in the website’s top menu. Untick a page to hide it from the menu (the page still exists).</p>'+
      '<div class="list" id="menu-list" data-sort="menu" style="max-width:560px">'+keys.map(k=>{
        const on=draft.menu.includes(k);
        return '<div class="row'+(on?'':' off')+'" data-id="'+k+'">'+GRIP+'<span class="text"><strong>'+PAGES[k]+'</strong></span><label class="check"><input type="checkbox" data-k="'+k+'"'+(on?' checked':'')+'>Show in menu</label></div>';
      }).join('')+'</div>';
    const list=$('menu-list');
    const collect=ids=>{draft.menu=ids.filter(k=>list.querySelector('[data-k="'+k+'"]').checked);changed();renderMenu()};
    list.querySelectorAll('[data-k]').forEach(c=>c.onchange=()=>collect(keys));
    sortable(list,collect,{whole:true});
  }

  /* ---------- Saving ---------- */
  function problems(){
    for(const w of draft.works){
      const go=()=>{tab='art';render();editArt(w)};
      if(!w.title.trim())return ['An artwork has no title.',go];
      if(!w.images.length)return ['“'+w.title+'” needs at least one picture.',go];
      if(!/^\d{4}/.test(w.year))return ['“'+w.title+'” needs a year, such as 2026.',go];
    }
    for(const n of draft.news){
      const go=()=>{tab='news';render();editNews(n)};
      if(!n.title.trim())return ['A news story has no headline.',go];
      if(!safeUrl(n.url))return ['“'+n.title+'” needs a link starting with https://',go];
      if(!/^\d{4}-\d\d-\d\d$/.test(n.date))return ['“'+n.title+'” needs a date.',go];
    }
    for(const s of draft.cv){
      if(!s.title.trim())return ['A CV section has no title.',()=>{tab='cv';render()}];
    }
    const p=draft.profile,goAbout=()=>{tab='about';render()};
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))return ['Enter a valid email address under About & contact.',goAbout];
    if(!/^[A-Za-z0-9_.]+$/.test(p.instagram))return ['Enter a valid Instagram username under About & contact.',goAbout];
    if(p.statementUrl&&!safeUrl(p.statementUrl))return ['The statement link must start with https://',goAbout];
    return null;
  }
  function buildSite(){
    const copy=clone(site);
    copy.works=draft.works.map(w=>({...w,title:w.title.trim()}));
    copy.news=draft.news.map(n=>{const o={...n};if(!o.poster)delete o.poster;return o});
    copy.cv=draft.cv.map(s=>({title:s.title.trim(),rows:s.rows.filter(r=>r.entries.length)}));
    copy.profile=clone(draft.profile);
    copy.menu=draft.menu.slice();
    copy.edits={};
    return copy;
  }
  async function write(copy){
    if(writing)return false;
    writing=true;state('Saving…');$('desk').inert=true;
    try{
      copy.revision=Math.max(Date.now(),site.revision+1,fileRevision+1);
      const text=JSON.stringify(copy,null,2);
      if(new Blob([text]).size>49*1024**2)throw Error('The website content is too large. Try removing some uploaded pictures.');
      if(testMode){
        try{await localContent('put',copy)}catch{throw Error('This browser could not store your changes. Try removing some uploaded pictures.')}
      }else{
        const r=await fetch('content.json',{method:'POST',body:text,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Portfolio-Editor':'local','If-Match':String(fileRevision)}});
        if(r.status===401)throw Error('Your login has expired. Open the website in a new tab, log in again, then come back here and click Save.');
        if(r.status===409)throw Error('The website was changed in another window. Reload this page before saving again.');
        if(!r.ok)throw Error('The website could not be saved (error '+r.status+'). Your changes are still here.');
      }
      fileRevision=copy.revision;site=copy;
      works.splice(0,works.length,...clone(copy.works));
      resume.splice(0,resume.length,...clone(copy.cv));
      dirty=false;state();
      return true;
    }catch(err){
      state(err.message==='Failed to fetch'?'Could not reach the website. Check your internet connection, then click Save again. Your changes are still here.':err.message,'error');
      return false;
    }finally{writing=false;$('desk').inert=false;$('save').disabled=$('undo').disabled=!dirty}
  }
  $('save').onclick=async()=>{
    const issue=problems();
    if(issue){state(issue[0],'error');issue[1]();return}
    if(await write(buildSite()))state(testMode?'Saved in this browser. Click “View site” to see your changes.':'Saved. The website is updated.','ok');
  };
  $('undo').onclick=()=>{if(confirm('Undo all changes since you last saved?')){reset();render()}};
  $('export').onclick=()=>{
    if(dirty)return state('Save or undo your changes first, then download.','error');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(site,null,2)],{type:'application/json'}));
    a.download='content.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  };
  $('forget').onclick=async()=>{
    if(!confirm('Throw away all your test changes and go back to the original website?'))return;
    await localContent('delete').catch(()=>{});dirty=false;location.reload();
  };
  $('logout').onclick=async()=>{
    if(dirty&&!confirm('You have unsaved changes. Log out anyway?'))return;
    await api('api/logout').catch(()=>{});
    dirty=false;sessionStorage.removeItem('dc-admin');location.href='./';
  };

  reset();storageNote();render();
}
