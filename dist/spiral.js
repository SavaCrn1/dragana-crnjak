'use strict';
function mountSpiral({gallery,stage,selection,open,asset,describe,caption,reduced}){
  const end=selection.length-1;
  const limit=x=>Math.max(0,Math.min(x,end));
  const el=id=>document.getElementById(id);
  let position=0,target=0,anchor=0,step=1,visible=-1,active=false,frame=0,prev=0,snap;
  const panels=selection.map((w,i)=>{
    const button=document.createElement('button');
    button.type='button';button.className='object';
    button.setAttribute('aria-label','Enlarge '+w.title);
    button.onclick=()=>open(i);
    stage.append(button);
    return button;
  });
  function draw(){
    const W=stage.clientWidth,H=stage.clientHeight;
    const small=W/H<1.18;
    const current=Math.round(position);
    if(current!==visible){
      visible=current;el('current').textContent=String(current+1).padStart(2,'0');
      el('caption-text').innerHTML=caption(selection[current]);
      el('previous').disabled=current===0;el('next-work').disabled=current===end;
      el('progress').style.transform='scaleX('+((current+1)/selection.length)+')';
    }
    panels.forEach((b,i)=>{
      const n=selection.length,d=(i-position+n*1.5)%n-n/2,dist=Math.abs(d);
      b.hidden=dist>=(small?2:4.1)||(reduced.matches&&i!==current);
      b.tabIndex=i===current?0:-1;
      if(b.hidden)return;
      const w=selection[i],image=w.images[0],ratio=image.w/image.h;
      if(!b.children.length){
        const pic=new Image();pic.alt=describe(w,image);pic.draggable=false;pic.src=asset(image.id);b.append(pic);
      }
      const width=Math.min(W*(small?.86:.556),H*(small?.59:.87)*ratio);
      const angle=d*1.23,radius=1-.035*d;
      const x=W*(small?.275:.41)*Math.sin(angle)*radius;
      const y=H*(small?.324:.103)*d;
      const scale=1/(1+.58*dist*dist+.65*Math.min(1,dist));
      const tilt=Math.sin(angle)*(small?-23:-42);
      b.style.width=width+'px';b.style.height=width/ratio+'px';
      b.style.zIndex=String(1000-Math.round(dist*120));
      b.style.opacity=String(Math.max(0,Math.min(1,(small?2:4.1)-dist,1.12-.185*dist)));
      b.style.transform='translate(-50%,-50%) translate3d('+x+'px,'+y+'px,0) scale3d('+scale+','+scale+','+scale+') perspective(1050px) rotateY('+tilt+'deg) rotateZ('+Math.sin(angle)*6+'deg)';
    });
  }
  function tick(now){
    frame=0;
    if(!active||document.querySelector('dialog[open]'))return;
    const dt=prev?Math.min(45,now-prev):16;
    prev=now;
    const diff=target-position;
    if(reduced.matches||Math.abs(diff)<.001)position=target;
    else position+=Math.sign(diff)*Math.min(Math.abs(diff)*(1-Math.exp(-dt*.013)),dt*.0055);
    draw();
    if(position!==target)refresh();else prev=0;
  }
  function refresh(){if(active&&!frame)frame=requestAnimationFrame(tick)}
  function go(n){
    clearTimeout(snap);anchor=target=limit(Math.round(n));
    window.scrollTo(0,target*step);
    refresh();
  }
  function fit(){
    if(!active)return;
    step=Math.max(320,Math.round(gallery.querySelector('.room').clientHeight*.74));
    gallery.style.setProperty('--journey',step*end+'px');
    go(target);draw();
  }
  window.addEventListener('scroll',()=>{
    if(!active||document.querySelector('dialog[open]'))return;
    target=limit(window.scrollY/step);refresh();
    clearTimeout(snap);
    const offset=target-Math.round(target);
    if(Math.abs(offset)<.0001)anchor=target;
    else snap=setTimeout(()=>{
      const next=Math.abs(target-anchor)>.12&&Math.abs(target-anchor)<.5?anchor+Math.sign(target-anchor):Math.round(target);
      go(next);
    },205);
  },{passive:true});
  new ResizeObserver(fit).observe(stage);
  el('previous').onclick=()=>go(target-1);el('next-work').onclick=()=>go(target+1);
  el('enlarge').onclick=()=>open(visible);
  return {
    enter(){active=true;fit()},
    leave(){active=false;prev=0;clearTimeout(snap)},
    resume(){refresh()},
    key(k){
      if(k==='Home')go(0);
      else if(k==='End')go(end);
      else if(['ArrowLeft','ArrowUp','PageUp'].includes(k))go(target-1);
      else if(['ArrowRight','ArrowDown','PageDown'].includes(k))go(target+1);
      else return false;
      return true;
    }
  };
}
