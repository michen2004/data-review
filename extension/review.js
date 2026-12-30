'use strict';
const $=id=>document.getElementById(id);
const ink=$('ink'), ctx=ink.getContext('2d'), image=$('picture');
let W,H,KEY,activeKey,existing=null,sourceLabel='';
let committing=false,exitAfterSave=false,saved=null;
let captureId=crypto.randomUUID(),noteNumber=0,reviewTotal=0,editX=0,editY=0;
function miniStatus(){
 const choice=$('group').selectedOptions[0];
 $('miniGroup').textContent=choice?.textContent||'选择分组';
 $('miniColor').style.backgroundColor=mode==='erase'?'#999':color;
 $('miniTool').textContent=({draw:'画笔',arrow:'箭头',erase:wholeErase?'整笔擦':'局部擦'})[mode]+' '+$('width').value+' px';
 $('miniMic').textContent=voiceState==='busy'?'转写中':voiceState==='listening'?'● 停止讲解':helper?'按住 V':'听写未连接';
 $('miniMic').disabled=!helper||voiceState==='busy';
 $('miniMic').classList.toggle('live',voiceState==='listening');
 $('miniCount').textContent='已存 '+reviewTotal+' 条'+(changed()?' · 待存':'');
}
async function recount(){
 reviewTotal=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith('pictures:')).length;
 miniStatus();
}
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&Object.keys(changes).some(k=>k.startsWith('pictures:')))recount();
});
function rememberSave(){
 saved={lines,group:$('group').value,words:$('words').value,crop:$('crop').checked};
}
function changed(){
 return !saved?!!(lines.length||$('words').value):saved.lines!==lines||saved.group!==$('group').value||
   saved.words!==$('words').value||saved.crop!==$('crop').checked;
}
const focusInk=()=>ink.focus({preventScroll:true});
ink.tabIndex=-1;
ink.style.outline='none';
if(window!==top)document.body.classList.add('onsite');
$('flip').onclick=()=>document.body.classList.toggle('flipped');
const palette=['#ff3049','#ffcf19','#00c687','#265cff','#ffffff'];
const past=[],future=[];
let lines=[], mode='draw', color=palette[0], active=null, ready=false, viewing=false;
let wholeErase=false,brushSize=9,eraserSize=32;
const ring=$('brushRing');
let hover=null,previewTimer;
function preview(showSize=false){
 const area=ink.getBoundingClientRect(),box=viewport.getBoundingClientRect();
 const showSample=showSize||ring.hasAttribute('data-size');
 if(!ready||!W||drag||spaceDown||zDown||(!hover&&!showSample)){
  ring.hidden=true;return;
 }
 const sample=hover||{x:box.left+box.width/2,y:box.top+box.height/2};
 const diameter=$('width').valueAsNumber;
 ring.style.left=(sample.x-box.left)+'px';
 ring.style.top=(sample.y-box.top)+'px';
 ring.style.width=diameter*area.width/W+'px';
 ring.style.height=diameter*area.height/H+'px';
 ring.style.backgroundColor=mode==='erase'?'#ffffff18':color+'32';
 ring.dataset.erase=String(mode==='erase');
 ring.hidden=false;
 if(showSize){
  ring.dataset.size=diameter+' px';
  clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>{delete ring.dataset.size;preview()},750);
 }
}
function trackCursor(e){
 if(e.pointerType==='touch'&&!e.buttons)return;
 hover={x:e.clientX,y:e.clientY};
 preview();
}
function hideCursor(){hover=null;delete ring.dataset.size;ring.hidden=true}
for(const t of ['pointerenter','pointermove','pointerdown'])ink.addEventListener(t,trackCursor);
for(const t of ['pointerleave','pointercancel'])ink.addEventListener(t,hideCursor);
window.addEventListener('blur',hideCursor);
let persisted=true, timer=0, nativeActive=false;
function toast(message,ms=3600){
  $('notice').textContent=message;
  $('notice').hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>$('notice').hidden=true,ms);
}
function tool(t){
  mode=t;
  for(const n of ['draw','arrow','erase']){
    $(n).classList.toggle('active',n===t);
    $(n).setAttribute('aria-pressed',String(n===t));
  }
  const erasing=t==='erase';
  $('swatches').hidden=erasing;$('eraseModes').hidden=!erasing;
  $('areaErase').setAttribute('aria-pressed',String(!wholeErase));
  $('wholeErase').setAttribute('aria-pressed',String(wholeErase));
  $('width').max=erasing?160:24;
  $('width').value=erasing?eraserSize:brushSize;
  $('size').textContent=$('width').value+' px';
  preview();
  controls();
}
function chooseErase(whole){
 if(active||drag)return;
 wholeErase=whole;tool('erase');focusInk();
}
$('areaErase').onclick=()=>chooseErase(false);
$('wholeErase').onclick=()=>chooseErase(true);

let sessionTime=Date.now(), voiceState='idle', helper=false;
function controls(){
  miniStatus();
  $('browse').disabled=!ready||committing||voiceState!=='idle';
  document.body.classList.toggle('voice-active',voiceState!=='idle');
  $('undo').disabled=!past.length;
  $('redo').disabled=!future.length;
  $('clear').disabled=!lines.length;
  $('save').disabled=committing||!ready||voiceState!=='idle';
  $('load').disabled=voiceState!=='idle';
  $('mic').disabled=!helper||!ready||voiceState==='busy';
  const clean=existing&&!changed();
  $('save').textContent=committing?'保存中…':clean?'已保存 ✓':existing?'更新批注 ↵':'保存本条 ↵';
  $('status').textContent=!ready?'请选择一张图':lines.filter(s=>s.tool!=='cut').length+' 笔 · '+(clean?'已保存':persisted?'尚未保存':'仅内存');
  $('hint').textContent=voiceState==='busy'?'麦克风已关闭，正在本机转写…':
    voiceState==='listening'?'正在听写，点击停止即关闭麦克风。每段最多 45 秒。':
    helper?'按住 V 讲解，松开本机转写。回车保存一条，按 H 精简工具。':
    '本机听写助手未连接。双击「启动审图插件.cmd」再点图标，或手动打字并下载图卡。';
}
function persist(){
  if(KEY&&ready)chrome.storage.session.set({[KEY+'-notes']:{lines,words:$('words').value,crop:$('crop').checked}})
    .catch(()=>{persisted=false;controls()});
  controls();
}

function strokePath(s){
  const path=new Path2D(),p=s.points;
  const [x,y]=p[0], [u,v]=p[p.length-1];
  path.moveTo(x,y);
  if(p.length===1||s.tool==='arrow'&&Math.hypot(x-u,y-v)<1)path.lineTo(x+.01,y);
  else if(s.tool==='cut'){
    for(let i=1;i<p.length;i++)path.lineTo(...p[i]);
  }
  else if(s.tool==='arrow'){
    const a=Math.atan2(v-y,u-x),len=Math.min(6*s.width+6,Math.hypot(x-u,y-v)*.47);
    path.lineTo(u,v);
    for(const delta of [-.48,.48]){
      path.moveTo(u,v);
      path.lineTo(u-len*Math.cos(a+delta),v-len*Math.sin(a+delta));
    }
  }else{
    for(let i=1;i<p.length-1;i++){
      const [a,b]=p[i],[c,d]=p[i+1];
      path.quadraticCurveTo(a,b,(a+c)/2,(b+d)/2);
    }
    path.lineTo(u,v);
  }
  return path;
}
function drawStroke(s,target=ctx){
  // Replay erasures in order on the transparent ink layer only.
  target.lineCap=target.lineJoin='round';
  target.lineWidth=s.width;
  target.globalCompositeOperation=s.tool==='cut'?'destination-out':'source-over';
  target.strokeStyle=s.tool==='cut'?'#000':s.color;
  target.stroke(strokePath(s));
  target.globalCompositeOperation='source-over';
}
function paint(){
  ctx.clearRect(0,0,W,H);
  for(const s of lines)drawStroke(s);
  if(active?.stroke)drawStroke(active.stroke);
}
function commit(old){
  past.push(old);
  if(past.length>90)past.shift();
  future.length=0;
  paint();
  persist();
}
function changeHistory(from,to){
  if(active||viewing||!from.length)return;
  to.push(lines);
  lines=from.pop();
  paint();
  persist();
}
function position(e){
  const r=ink.getBoundingClientRect();
  const coord=(z,max)=>Math.round(10*Math.max(0,Math.min(max,z)))/10;
  return [coord((e.clientX-r.left)*W/r.width,W),coord((e.clientY-r.top)*H/r.height,H)];
}
// The bitmap and ink always keep the original screenshot dimensions.
const viewport=$('frame');
let zoom=1,dx=0,dy=0,zDown=false,spaceDown=false,drag=null;
function viewAt(scale,x,y){
 // Leave enough of the image on screen to grab it again, including at 100%.
 const bound=(offset,size)=>{
  const visible=Math.min(1,scale)*size*.25;
  return Math.max(visible-scale*size,Math.min(size-visible,offset));
 };
 zoom=scale;
 dx=bound(x,viewport.clientWidth);
 dy=bound(y,viewport.clientHeight);
 image.style.transform=ink.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
 $('zoom').textContent='Z · '+Math.round(zoom*100)+'%';
}
function cursor(){
 preview();
 viewport.classList.toggle('zooming',drag?drag.zooming:zDown&&!spaceDown);
 viewport.classList.toggle('hand',spaceDown&&!drag);
 viewport.classList.toggle('panning',!!drag&&!drag.zooming);
}
function stopDrag(){
 const id=drag?.id;drag=null;
 if(id!=null&&viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
 cursor();
}
viewport.addEventListener('pointerdown',e=>{
 if(!ready||committing||active||drag||!(e.button===1||((spaceDown||zDown)&&e.button===0)))return;
 e.preventDefault();e.stopPropagation();focusInk();
 const box=viewport.getBoundingClientRect();
 const hand=spaceDown&&e.button===0;
 drag={id:e.pointerId,hand,zooming:e.button===0&&!hand,x:e.clientX,y:e.clientY,ax:e.clientX-box.left,ay:e.clientY-box.top,zoom,dx,dy};
 viewport.setPointerCapture(e.pointerId);cursor();
},true);
function dragView(e){
 const d=drag;if(!d||d.id!==e.pointerId)return;
 const mx=e.clientX-d.x;
 if(!d.zooming)return viewAt(d.zoom,d.dx+mx,d.dy+e.clientY-d.y);
 const scale=Math.max(.25,Math.min(8,d.zoom*2**(mx/180)));
 viewAt(scale,d.ax-(d.ax-d.dx)*scale/d.zoom,d.ay-(d.ay-d.dy)*scale/d.zoom);
}
viewport.addEventListener('pointermove',dragView);
for(const type of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(type,e=>{
 if(drag?.id!==e.pointerId)return;
 if(type==='pointerup')dragView(e);
 stopDrag();
});
window.addEventListener('blur',()=>{zDown=spaceDown=false;stopDrag()});
window.addEventListener('resize',()=>{if(ready)viewAt(zoom,dx,dy)});
$('zoom').onclick=()=>{if(!active&&!drag)viewAt(1,0,0)};
function toggleTools(){
 if(!ready||committing||active||drag)return;
 const hidden=document.body.classList.toggle('hide-tools');
 $('hideTools').setAttribute('aria-pressed',String(hidden));
 focusInk();
}
$('hideTools').onclick=toggleTools;
$('expand').onclick=toggleTools;
$('miniMic').onclick=()=>{$('mic').click();focusInk()};
async function browsePage(){
 if(window===top||committing||!ready||active||drag)return;
 if(voiceState!=='idle')return toast('请先结束讲解并等待转写完成');
 if(changed())return toast('本条还没保存，请先按回车，再按 N 换图');
 const prefs={mode,color,brushSize,eraserSize,wholeErase,group:$('group').value,crop:$('crop').checked,
  flipped:document.body.classList.contains('flipped'),compact:document.body.classList.contains('hide-tools')};
 committing=true;
 try{
  if(!await chrome.runtime.sendMessage({op:'browse',key:KEY,prefs}))throw Error();
 }catch{
  committing=false;controls();focusInk();toast('此网页无法切换，按 Esc 退出后用 Alt + Shift + D 重新采集。');
 }
}
$('browse').onclick=browsePage;
document.addEventListener('keyup',e=>{
 if(e.code==='KeyV'&&rec?.hold&&voiceState==='listening')stopVoice();
 if(e.code==='Space'||e.key===' '){
  spaceDown=false;
  if(drag?.hand)stopDrag();else cursor();
 }
 if(e.code==='KeyZ'||e.key.toLowerCase()==='z'){zDown=false;cursor()}
});
document.addEventListener('keydown',e=>{
 if(!ready||committing||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.keyCode===229||
    e.target.closest('textarea,input:not([type=range]),select,[contenteditable]'))return;
 if(e.shiftKey&&e.code==='KeyE'){
  e.preventDefault();if(!e.repeat)chooseErase(!wholeErase);return;
 }
 if(!e.shiftKey&&e.code==='KeyV'&&e.isTrusted){
  e.preventDefault();
  if(!e.repeat&&voiceState==='idle')startVoice(true);
  return;
 }
 if(!e.shiftKey&&!active&&!drag&&!zDown&&!spaceDown){
  if(e.code==='KeyN'&&window!==top){
   e.preventDefault();
   if(!e.repeat)browsePage();
   return;
  }
  if(e.code==='KeyH'){
   e.preventDefault();
   if(!e.repeat)toggleTools();
   return;
  }
  const name=({KeyB:'draw',KeyE:'erase',KeyA:'arrow'})[e.code];
  const change=e.code==='BracketLeft'?-1:e.code==='BracketRight'?1:0;
  if(name||change){
   e.preventDefault();
   if(name){
    if(!e.repeat)tool(name);
   }else{
    const width=$('width');
    width.valueAsNumber+=change;
    width.dispatchEvent(new Event('input',{bubbles:true}));
   }
   focusInk();
   return;
  }
 }
 if(e.target.matches('input[type=range]'))return;
 if(!e.shiftKey&&(e.code==='Space'||e.key===' ')&&!e.target.closest('button')){
  e.preventDefault();
  if(!e.repeat&&!active){spaceDown=true;cursor()}
  return;
 }
 if(!e.shiftKey&&(e.code==='KeyZ'||e.key.toLowerCase()==='z')){
  e.preventDefault();zDown=true;cursor();return;
 }
 const hit=e.shiftKey&&/^(?:Digit|Numpad)([1-9])$/.exec(e.code);
 if(!hit)return;
 e.preventDefault();
 if(e.repeat)return;
 const n=Number(hit[1]),g=$('group');
 g.querySelector('option[data-pending]')?.remove();
 if(n>g.options.length){
  const option=new Option('第 '+fmt(n)+' 组（待建）','pending-'+n);
  option.dataset.pending=String(n);g.add(option);g.value=option.value;
  toast('回车保存时补建到第 '+fmt(n)+' 组');
 }else{
  g.selectedIndex=n-1;
  toast('已切换到 '+g.selectedOptions[0].textContent);
 }
 controls();focusInk();
},true);
// A whole-stroke hit through an already erased gap must leave both ends intact.
const probe=document.createElement('canvas'),probeCtx=probe.getContext('2d',{willReadFrequently:true});
function visibleHit(s,index,x,y,radius){
  if(!lines.slice(index+1).some(t=>t.tool==='cut'))return true;
  const size=Math.ceil(radius)*2+4,mid=size/2;
  if(probe.width!==size)probe.width=probe.height=size;
  probeCtx.clearRect(0,0,size,size);probeCtx.save();
  probeCtx.translate(mid-x,mid-y);
  drawStroke(s,probeCtx);
  for(let i=index+1;i<lines.length;i++)if(lines[i].tool==='cut')drawStroke(lines[i],probeCtx);
  probeCtx.restore();
  const pixels=probeCtx.getImageData(0,0,size,size).data;
  for(let i=3;i<pixels.length;i+=4){
   if(pixels[i]<=8)continue;
   const j=i>>2,a=j%size+.5-mid,b=Math.floor(j/size)+.5-mid;
   if(a*a+b*b<=radius*radius)return true;
  }
  return false;
}
function eraseAt([x,y]){
  ctx.lineCap=ctx.lineJoin='round';
  const radius=eraserSize/2;
  const keep=lines.filter((s,i)=>{
    if(s.tool==='cut')return true;
    ctx.lineWidth=s.width+2*radius;
    return !ctx.isPointInStroke(strokePath(s),x,y)||!visibleHit(s,i,x,y,radius);
  });
  if(keep.length!==lines.length){
   const first=keep.findIndex(s=>s.tool!=='cut');
   lines=first<0?[]:keep.slice(first);
  }
}
function move(e){
  if(active?.id!==e.pointerId)return;
  const p=position(e),s=active.stroke,last=active.last;
  const d=Math.hypot(p[0]-last[0],p[1]-last[1]);
  if(d<.5)return;
  if(!s){
    const n=Math.ceil(d/Math.min(9,eraserSize/2));
    for(let i=1;i<=n;i++)eraseAt([last[0]+(p[0]-last[0])*i/n,last[1]+(p[1]-last[1])*i/n]);
  }else if(s.tool==='arrow')s.points[1]=p;
  else s.points.push(p);
  active.last=p;
  paint();
}
ink.addEventListener('pointerdown',e=>{
  if(!ready||active||drag||viewing||committing||e.button!==0)return;
  e.preventDefault();
  focusInk();
  ink.setPointerCapture(e.pointerId);
  const p=position(e);
  if(mode==='erase'&&!lines.length)return;
  const kind=mode==='erase'?'cut':mode;
  active={id:e.pointerId,last:p,old:lines,stroke:mode==='erase'&&wholeErase?null:{tool:kind,width:+$('width').value,color,points:[p]}};
  if(!active.stroke)eraseAt(p);
  paint();
});
ink.addEventListener('pointermove',move);
function finish(e){
  if(active?.id!==e.pointerId)return;
  if(e.type==='pointerup')move(e);
  const {stroke,old}=active;
  active=null;
  if(stroke?.tool==='cut'){
   // Ignore a pass over blank space. Only inspect pixels under the eraser's bounds.
   const rect=strokeBounds(stroke),after=ctx.getImageData(...rect).data;
   paint();
   const before=ctx.getImageData(...rect).data;
   let touched=false;
   for(let i=3;i<before.length;i+=4)if(before[i]!==after[i]){touched=true;break}
   if(!touched)return;
  }
  if(stroke)lines=[...lines,stroke];
  if(lines!==old&&lines.some(s=>s.tool==='cut')&&(stroke?.tool==='cut'||!stroke)){
   paint();
   if(!inkBounds(true))lines=[];
  }
  if(lines!==old)commit(old);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])ink.addEventListener(event,finish);
for(const n of ['draw','erase','arrow'])$(n).onclick=()=>tool(n);
palette.forEach((c,i)=>{
  const b=document.createElement('button');
  b.className='sw';b.style.setProperty('--c',c);
  b.title=['红色','黄色','绿色','蓝色','白色'][i];
  b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-pressed',String(!i));
  b.onclick=()=>{
    color=c;
    miniStatus();preview();
    for(const other of $('swatches').children)other.setAttribute('aria-pressed',String(other===b));
    if(mode==='erase')tool('draw');
  };
  $('swatches').append(b);
});
$('width').oninput=()=>{
 if(mode==='erase')eraserSize=$('width').valueAsNumber;else brushSize=$('width').valueAsNumber;
 $('size').textContent=$('width').value+' px';miniStatus();preview(true);
};
$('width').addEventListener('pointerup',focusInk);
$('undo').onclick=()=>changeHistory(past,future);
$('redo').onclick=()=>changeHistory(future,past);
$('clear').onclick=()=>{if(!active&&lines.length){const old=lines;lines=[];commit(old)}};
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea,select')||viewing||nativeActive||(!e.ctrlKey&&!e.metaKey))return;
  const k=e.key.toLowerCase();
  if(!['z','y','s'].includes(k))return;
  e.preventDefault();
  if(k==='s')toast('回到画布按回车保存批注');
  else if(k==='y'||e.shiftKey)$('redo').click();
  else $('undo').click();
});
const base=image;

function strokeBounds(s){
 let x=W,y=H,u=0,v=0;
 const r=s.width/2+1;
 for(const [a,b] of s.points){
  x=Math.min(x,a-r);y=Math.min(y,b-r);u=Math.max(u,a+r);v=Math.max(v,b+r);
 }
 x=Math.max(0,Math.floor(x));y=Math.max(0,Math.floor(y));
 return [x,y,Math.min(W,Math.ceil(u))-x,Math.min(H,Math.ceil(v))-y];
}
function inkBounds(any=false){
 let left=W,top=H,right=-1,bottom=-1;
 for(let row=0;row<H;row+=128){
  const bytes=ctx.getImageData(0,row,W,Math.min(H-row,128)).data;
  for(let i=3;i<bytes.length;i+=4){
   if(bytes[i]<=2)continue;
   if(any)return true;
   const pixel=i>>2,x=pixel%W,y=row+Math.floor(pixel/W);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 return right<0?null:[left,top,right+1,bottom+1];
}
function cropRect(){
 if(!$('crop').checked||!lines.length)return [0,0,W,H];
 if(lines.some(s=>s.tool==='cut')){
  const box=inkBounds();if(!box)return [0,0,W,H];
  const margin=Math.max(50,Math.round(Math.min(W,H)*.065));
  const x=Math.max(0,box[0]-margin),y=Math.max(0,box[1]-margin);
  return [x,y,Math.min(W,box[2]+margin)-x,Math.min(H,box[3]+margin)-y];
 }
 let a=W,b=H,c=0,d=0;
 for(const s of lines)for(const [x,y] of s.points){
  const m=Math.max(50,s.width*3,Math.round(Math.min(W,H)*.065));
  a=Math.min(a,x-m);b=Math.min(b,y-m);c=Math.max(c,x+m);d=Math.max(d,y+m);
 }
 a=Math.max(0,Math.floor(a));b=Math.max(0,Math.floor(b));
 return [a,b,Math.min(W,Math.ceil(c))-a,Math.min(H,Math.ceil(d))-b];
}
const closeView=()=>chrome.runtime.sendMessage({op:'close'});
function leave(){
 committing=true;session++;
 if(rec)release(rec);
 if(KEY)chrome.storage.session.remove(KEY.startsWith('shot-')?[KEY,KEY+'-notes']:[KEY+'-notes']).catch(()=>{});
 closeView();
}
document.addEventListener('click',e=>{
 if(e.detail>0&&e.target.closest('#tools button,#flip,#mic,#add')&&ready)focusInk();
});
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented)return;
 const cancel=e.key==='Escape';
 if(e.key===' '&&e.target===$('save')){e.preventDefault();return}
 if(!cancel&&e.key!=='Enter')return;
 if(e.target.matches('select')||(!cancel&&e.target.closest('input,textarea,button,[contenteditable]')))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(e.repeat)return;
 if(committing){if(cancel)exitAfterSave=true;return}
 if(cancel)return leave();
 if(!ready||active||drag||zDown||spaceDown)return;
 if(voiceState!=='idle')return toast('请先停止讲解，等转写完成后再保存');
 if(!existing&&!lines.length&&!$('words').value.trim())return toast('先画一笔或填写意见。只保存截图请点「保存本条」。');
 $('save').click();
},true);
$('exit').onclick=()=>{if(voiceState!=='idle')return toast('请先停止讲解');if(!changed()||confirm('放弃上次保存后尚未保存的修改？'))leave()};
$('board').onclick=()=>chrome.runtime.sendMessage({op:'board'});
async function refreshGroups(id){
 const groups=await ensureGroups(),g=$('group');
 const chosen=id||(await chrome.storage.local.get('chosenGroup')).chosenGroup;
 g.replaceChildren(...groups.map((x,i)=>new Option(x.name==='第 '+fmt(i+1)+' 组'?x.name:fmt(i+1)+' · '+x.name,x.id)));
 if(groups.some(x=>x.id===chosen))g.value=chosen;
}
$('group').onchange=()=>{
 const g=$('group');
 if(!g.selectedOptions[0]?.dataset.pending)g.querySelector('option[data-pending]')?.remove();
 controls();focusInk();
};
$('add').onclick=async()=>{
 const name=$('newName').value.trim();if(!name)return $('newName').focus();
 const g=await newGroup(name);await refreshGroups(g.id);$('newName').value='';controls();await emitChange();
};
$('save').onclick=async()=>{
 if(committing||!ready||active||drag||voiceState!=='idle')return;
 if(existing&&!changed()){toast('已保存 · 可继续画，Esc 退出',1200);focusInk();return}
 committing=true;exitAfterSave=false;
 let group=$('group').value;
 const requested=Number($('group').selectedOptions[0]?.dataset.pending);
 try{
  controls();
  $('exit').disabled=true;
  document.body.inert=true;
  const crop=cropRect(),[x,y,w,h]=crop,canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  for(const source of [image,ink])canvas.getContext('2d').drawImage(source,x,y,w,h,0,0,w,h);
  const changes={};
  if(requested){
   const groups=await all('groups');
   if(groups.length>=requested)throw Error('分组已更新，请重新选择');
   let created=Math.max(Date.now(),groups.at(-1)?.created||0);
   for(let i=groups.length+1;i<=requested;i++){
    group=crypto.randomUUID();
    changes['groups:'+group]={id:group,name:'第 '+fmt(i)+' 组',created:++created,reference:'',changes:'',keep:'',note:''};
   }
  }else if(!await storeRow('groups','get',group))throw Error('分组已更新，请重新选择');
  const originalPart=document.createElement('canvas');
  originalPart.width=w;originalPart.height=h;originalPart.getContext('2d').drawImage(image,x,y,w,h,0,0,w,h);
  const original=existing?.original&&w===W&&h===H?image.src:originalPart.toDataURL('image/jpeg',.94);
  // The editable bitmap can be a cropped portion. Keep all stored points in screenshot space.
  const points=editX||editY?lines.map(s=>({...s,points:s.points.map(([a,b])=>[a+editX,b+editY])})):lines;
  const item={id:existing?.id||crypto.randomUUID(),group,created:existing?.created||Date.now(),capturedAt:sessionTime,size:existing?.size||[W,H],crop:[x+editX,y+editY,w,h],sourceLabel,
    captureId:existing?.captureId||captureId,noteNumber:existing?existing.noteNumber||1:noteNumber+1,original,
    image:canvas.toDataURL('image/jpeg',.95),strokes:points,text:$('words').value.trim()};
  await chrome.storage.local.set({...changes,['pictures:'+item.id]:item,chosenGroup:group,updated:crypto.randomUUID()});
  if(requested){
   const select=$('group');
   select.querySelector('option[data-pending]')?.remove();
   for(const entry of Object.values(changes))select.add(new Option(entry.name,entry.id));
   select.value=group;
  }
  if(existing){
   existing=item;rememberSave();
  }else{
   noteNumber=item.noteNumber;
   lines=[];past.length=future.length=0;$('words').value='';
   paint();persist();
  }
  if(exitAfterSave)return leave();
  toast(existing?'已更新本条批注':'本图第 '+fmt(noteNumber)+' 条已保存 · '+(window!==top?'继续画或按 N 换图':'可以继续画'),1500);
 }catch(e){
  exitAfterSave=false;
  toast('未保存。'+e.message);
  await refreshGroups(group).catch(()=>{});
 }finally{
  if(!exitAfterSave){
   committing=false;document.body.inert=false;$('exit').disabled=false;controls();focusInk();
  }
 }
};
$('words').addEventListener('input',persist);$('crop').onchange=persist;
$('load').onclick=()=>$('pick').click();
$('pick').onchange=e=>{
 const f=e.target.files[0];if(!f)return;
 if(changed()&&!confirm('换图会清空未保存的标记，是否继续？'))return;
 if(f.size>16*1024*1024)return toast('图片过大，请使用小于 16 MB 的图片');
 $('pick').value='';const reader=new FileReader;reader.onerror=()=>toast('读取图片失败');reader.onload=()=>{sourceLabel='';existing=saved=null;captureId=crypto.randomUUID();noteNumber=0;loadImage({image:reader.result,time:Date.now()})};reader.readAsDataURL(f);
};
function loadImage(data,notes={}){
 if(!data?.image){$('frame').classList.add('blank');controls();return}
 sessionTime=data.time;
 base.onload=()=>{
  $('frame').classList.remove('blank');
  W=ink.width=image.naturalWidth;H=ink.height=image.naturalHeight;
  $('frame').style.aspectRatio=W+'/'+H;$('frame').style.width='min(100cqw, '+(100*W/H)+'cqh)';
  ready=true;past.length=future.length=0;lines=notes.lines||[];
  for(let i=Math.max(0,lines.length-90);i<lines.length;i++)past.push(lines.slice(0,i));
  $('words').value=notes.words||'';$('crop').checked=!!(notes.crop??data.prefs?.crop);
  const p=data.prefs;
  if(p){
   if([...$('group').options].some(x=>x.value===p.group))$('group').value=p.group;
   brushSize=p.brushSize||9;eraserSize=p.eraserSize||32;wholeErase=!!p.wholeErase;
   $('swatches').children[palette.indexOf(p.color)]?.click();
   if(['draw','arrow','erase'].includes(p.mode))tool(p.mode);
   document.body.classList.toggle('flipped',p.flipped);
   if(p.compact)toggleTools();
  }
  if(existing)rememberSave();
  viewAt(1,0,0);paint();controls();focusInk();
 };
 base.src=data.image;
}
async function init(){
 KEY=location.hash.slice(1)||'manual-'+(await chrome.tabs.getCurrent())?.id;
 if(window!==top&&!await chrome.runtime.sendMessage({op:'check',key:KEY})){document.body.replaceChildren();return}
 await Promise.all([refreshGroups(),recount()]);
 if(KEY.startsWith('redo-')){
  existing=await storeRow('pictures','get',KEY.slice(5));
  if(!existing){toast('原批注已被移除');return}
  $('group').value=existing.group;
  $('load').hidden=true;$('save').textContent='更新批注';
  const [x,y]=existing.crop||[0,0];
  editX=x;editY=y;
  $('save').title='回车更新这条批注，不会新建一条';
  $('where').textContent='复审 · '+(existing.noteNumber?'批注 '+fmt(existing.noteNumber):'改批注');
  const strokes=(existing.original?existing.strokes:[]).map(s=>({...s,points:s.points.map(([a,b])=>[a-x,b-y])}));
  sourceLabel=existing.sourceLabel||'';
  loadImage({image:existing.original||existing.image,time:existing.capturedAt},{lines:strokes,words:existing.text});
 }else{
 const obj=await chrome.storage.session.get([KEY,KEY+'-notes']);
 sourceLabel=obj[KEY]?.sourceLabel||'';
 $('where').textContent=sourceLabel;$('where').title=sourceLabel;
 loadImage(obj[KEY],obj[KEY+'-notes']);
 }
 try{helper=await chrome.runtime.sendMessage({op:'status'})}catch{}
 controls();
}
init();


// Explicit browser permission only. PCM is handled in memory by the loopback recognizer.
let rec=null,session=0;
function release(r){
  clearTimeout(r.timer);r.stream?.getTracks().forEach(t=>t.stop());
  if(r.ctx?.state!=='closed')r.ctx?.close().catch(()=>{});
}
function voiceIdle(){
  rec=null;voiceState='idle';$('mic').classList.remove('live');$('mic').querySelector('span').textContent='讲解 V';controls();
}
async function stopVoice(){
 const r=rec;if(!r||voiceState!=='listening')return;
 r.stream?.getTracks().forEach(t=>t.stop());
 clearTimeout(r.timer);
 if(!r.pipe){session++;release(r);voiceIdle();toast('麦克风还未就绪，请授权后重新按住 V 讲解');return}
 voiceState='busy';controls();$('mic').querySelector('span').textContent='转写中';
 try{
   r.pipe.port.postMessage('flush');await Promise.race([r.drain,new Promise(ok=>setTimeout(ok,250))]);
   release(r);
   const input=new Blob([new Int16Array(4000),...r.chunks,new Int16Array(7000)]);
   const body=await new Promise((ok,bad)=>{const fr=new FileReader();fr.onload=()=>ok(fr.result.split(',')[1]);fr.onerror=bad;fr.readAsDataURL(input)});
   const {text}=await chrome.runtime.sendMessage({op:'speech',body});
   if(r.token!==session)return;
   if(!text)throw Error('没有识别到清晰语音，请重试或打字。');
   $('words').value+=($('words').value?'\n':'')+text;
   if(document.body.classList.contains('hide-tools'))toast('转写 · '+text.slice(0,90)+'　按 H 校对',4200);
   persist();
 }catch(e){toast(e.message+' 可手动输入。')}
 finally{if(r.token===session)voiceIdle()}
}
$('mic').onclick=()=>rec?stopVoice():startVoice(false);
async function startVoice(hold){
 if(!helper)return toast('本机听写助手未连接。请启动「常用浏览器听写助手.cmd」，再重新进入批注。');
 if(!ready||committing||voiceState!=='idle'||rec)return;
 const token=++session,r=rec={chunks:[],hold,token};
 voiceState='listening';$('mic').classList.add('live');$('mic').querySelector('span').textContent='停止讲解';controls();
 try{
   r.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true}});
   if(token!==session){release(r);return}
   r.ctx=new AudioContext({sampleRate:16000});
   await r.ctx.audioWorklet.addModule(chrome.runtime.getURL('pcm.js'));
   if(token!==session){release(r);return}
   r.pipe=new AudioWorkletNode(r.ctx,'audio-collector');
   r.drain=new Promise(ok=>r.pipe.port.onmessage=e=>e.data===null?ok():r.chunks.push(e.data));
   r.ctx.createMediaStreamSource(r.stream).connect(r.pipe);r.pipe.connect(r.ctx.destination);
   await r.ctx.resume();
   if(token!==session||voiceState!=='listening')return;
   r.timer=setTimeout(()=>{if(rec===r)stopVoice()},45000);
 }catch{release(r);if(token===session){voiceIdle();toast('当前页未获麦克风许可，请在本图下手动输入。')}}
}
window.addEventListener('blur',()=>{if(rec?.hold&&voiceState==='listening')stopVoice()});
window.addEventListener('pagehide',()=>{session++;if(rec)release(rec)});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&rec&&voiceState==='listening')stopVoice()});
