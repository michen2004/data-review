'use strict';
const $=id=>document.getElementById(id);
const el=(t,cls,txt)=>{const n=document.createElement(t);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};
const button=(s,fn)=>{const n=el('button','',s);n.onclick=fn;return n};
let groups=[],pictures=[],selected=new Set(),bundle=null,name='',saving=Promise.resolve(),detail=null;
const fields={reference:'参考建议',changes:'批改要求',keep:'保留事项',note:'本组原文'};
function status(s){$('state').textContent=s}
function edit(obj,key,node,isPic=false){
 node.value=obj[key]||'';
 node.oninput=()=>{
  obj[key]=node.value;status('保存中…');
  saving=saving.then(()=>put(isPic?'pictures':'groups',obj)).then(()=>status('✓ 已存至本机')).catch(()=>status('保存失败，请检查存储空间'));
 };
}
function title(g){return fmt(groups.indexOf(g)+1)+'  '+g.name}
function caption(p){return [p.sourceLabel,p.noteNumber?'批注 '+fmt(p.noteNumber):''].filter(Boolean).join(' · ')}
function update(){
 $('sections').replaceChildren();$('list').replaceChildren();
 for(const [i,g] of groups.entries()){
  const items=pictures.filter(p=>p.group===g.id),box=el('section');
  const jump=button(title(g)+' · '+items.length,()=>box.scrollIntoView({behavior:'smooth'}));$('list').append(jump);
  const row=el('div','row'),check=el('input');check.type='checkbox';check.checked=selected.has(g.id);check.title='打包此组';
  check.onchange=()=>check.checked?selected.add(g.id):selected.delete(g.id);
  const field=el('input','groupTitle');edit(g,'name',field);field.maxLength=50;
  field.onchange=()=>{jump.textContent=title(g)+' · '+items.length};
  row.append(check,el('span','tag','第 '+fmt(i+1)+' 组'),field,button('设为当前组',async()=>{await chrome.storage.local.set({chosenGroup:g.id});status('当前组 · '+g.name)}));
  if(items.length)row.append(button('打包本组',()=>pack([g])));
  else if(groups.length>1)row.append(button('删除空组',async()=>{if((await all('pictures')).some(p=>p.group===g.id))return refresh();await remove('groups',g.id);await refresh()}));
  box.append(row);
  const cards=el('div','cards');
  if(!items.length)cards.append(el('small','','到任意普通网页，按 Alt + Shift + D 截取这一屏，再选本组。'));
  for(const p of items){
   const a=el('article'),img=el('img');img.src=p.image;img.alt=p.label;
   img.onclick=()=>show(p.image,p.label+' · '+p.text,false);
   const r=el('div','flex'),move=el('select');move.title='移动到其他组';
   for(const z of groups)move.add(new Option(z.name,z.id,false,z.id===g.id));
   move.onchange=async()=>{p.group=move.value;await put('pictures',p);await refresh()};
   r.append(el('b','',p.label),move,button('移除',async()=>{if(confirm('移除 '+p.label+' 和其笔迹？')){await saving;await remove('pictures',p.id);await refresh()}}));
   const text=el('textarea');text.rows=2;text.placeholder='本图转写或说明';text.maxLength=1600;edit(p,'text',text,true);
   r.append(button('改批注',async()=>{await saving;await chrome.tabs.create({url:chrome.runtime.getURL('review.html#redo-'+p.id)})}));
   a.append(img,r);if(caption(p))a.append(el('small','',caption(p)));a.append(text);cards.append(a);
  }
  box.append(cards);
  for(const [k,v] of Object.entries(fields)){
   const label=el('label'),t=el('textarea');t.rows=1;t.placeholder='可选';t.maxLength=1200;edit(g,k,t);
   label.append(el('span','',v),t);box.append(label);
  }
  $('sections').append(box);
 }
 status(groups.length+' 组 · '+pictures.length+' 张  |  本机');
}
async function refresh(){
 await saving;const old=groups;groups=await ensureGroups();pictures=await all('pictures');
 for(const g of groups)if(!old.some(o=>o.id===g.id))selected.add(g.id);
 for(const [i,p] of pictures.entries())p.label='P'+fmt(i+1);
 update();
}
$('name').oninput=()=>chrome.storage.local.set({round:$('name').value});
$('plus').onclick=async()=>{await newGroup('第 '+fmt(groups.length+1)+' 组');await refresh();$('sections').lastChild.scrollIntoView();$('sections').lastChild.querySelector('.groupTitle').select()};
$('all').onclick=()=>{selected=new Set(groups.map(x=>x.id));update()};
$('open').textContent='＋ 本地补图';
const picker=el('input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp';picker.multiple=true;picker.hidden=true;picker.id='supplement';document.body.append(picker);
$('open').onclick=()=>picker.click();
picker.onchange=async()=>{
 const files=Array.from(picker.files);picker.value='';
 const id=(await chrome.storage.local.get('chosenGroup')).chosenGroup;
 const g=groups.find(x=>x.id===id)||groups[0];let count=0;
 for(const f of files){
  try{
   if(f.size>16*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type))continue;
   const bm=await createImageBitmap(f),c=el('canvas'),z=Math.min(1,3000/Math.max(bm.width,bm.height));
   c.width=Math.max(1,Math.round(bm.width*z));c.height=Math.max(1,Math.round(bm.height*z));
   c.getContext('2d').drawImage(bm,0,0,c.width,c.height);bm.close();
   const data=c.toDataURL('image/png');
   await put('pictures',{id:crypto.randomUUID(),created:Date.now(),group:g.id,capturedAt:Date.now(),size:[c.width,c.height],crop:[0,0,c.width,c.height],strokes:[],image:data,text:''});count++;
  }catch{}
 }
 await refresh();status('已补入 '+g.name+' · '+count+'/'+files.length+' 张'+(files.length>count?'，请检查图片格式或大小':''));
};
$('sample').onclick=async()=>{
 if(pictures.some(p=>p.example))return status('已导入示例');
 try{
 const demo=await (await fetch('demo.json')).json();
 if(!pictures.length&&groups.length===1&&groups[0].id==='base'&&groups[0].name==='第 01 组'&&Object.keys(fields).every(k=>!groups[0][k]))await remove('groups','base');
 for(const g of demo.groups)await put('groups',g);
 for(const p of demo.pictures)await put('pictures',{...p,example:true});
 $('name').value='校园验收 · 两组示例（合成语音）';$('name').oninput();await refresh();
 }catch{status('示例未加载')}
};
function show(src,caption,ready){
 $('path').value='';$('copyPath').hidden=$('path').hidden=true;
 $('file').src=src;$('result').textContent=caption;
 $('download').style.display=$('deliver').style.display=ready?'':'none';
 $('modal').showModal();$('preview').scrollTop=0;
}
$('back').onclick=()=>$('modal').close();
$('path').onclick=()=>$('path').select();
$('copyPath').onclick=async()=>{
 const p=$('path').value;if(!p)return;
 try{await navigator.clipboard.writeText(p);$('result').textContent='已复制文件路径。粘贴到 Dot，让它读取这一个文件。'}
 catch{$('path').select();$('result').textContent='文件路径已选中，按 Ctrl + C 复制。'}
};
$('deliver').onclick=async()=>{
 try{await navigator.clipboard.write([new ClipboardItem({'image/png':bundle})]);$('result').textContent='已复制。切换到桌面 Dot，按 Ctrl + V，确认图卡完整后发送。'}
 catch{$('result').textContent='请保存 PNG 后拖入 Dot。'}
};
$('download').onclick=()=>{const a=el('a');a.href=$('file').src;a.download=name;a.click()};
async function render(rows){
 const c=el('canvas'),ctx=c.getContext('2d'),w=1680,col=784,gap=32;
 const blocks=[];let y=38;
 function write(s,size,color,bold=false,x=40,width=w-80){
  const font=(bold?'bold ':'')+size+'px "Microsoft YaHei UI",sans-serif';ctx.font=font;
  for(const part of s.split('\n')){
   let buf='';
   const addLine=()=>{const str=buf,at=y+size;blocks.push(()=>{ctx.font=font;ctx.fillStyle=color;ctx.fillText(str,x,at)});y+=Math.round(size*1.45);buf=''};
   for(const ch of part){
    if(ctx.measureText(buf+ch).width>width)addLine();
    buf+=ch;
   }
   addLine();
  }
 }
 write($('name').value||'Data Review · 审核记录',44,'#272639',true);
 write('分组审核   /   '+rows.length+' 组    ·    '+rows.reduce((n,g)=>n+g.items.length,0)+' 张图',26,'#635f77');y+=28;
 for(const {g,items} of rows){
   const top=y;blocks.push(()=>{ctx.fillStyle='#6246e9';ctx.fillRect(40,top,w-80,4)});y+=18;
   write('第 '+fmt(groups.indexOf(g)+1)+' 组    '+g.name,36,'#593ada',true);y+=18;
   for(let i=0;i<items.length;i+=2){
    const pair=items.slice(i,i+2),width=pair.length===1?w-80:col;
    const photos=await Promise.all(pair.map(async p=>{const img=new Image();img.src=p.image;await img.decode();return img}));
    const height=Math.min(pair.length===1?820:630,Math.ceil(Math.max(...photos.map(a=>a.height*width/a.width))));
    const baseline=y;
    for(const [j,p] of pair.entries()){
      const x=40+(col+gap)*j,photo=photos[j],s=Math.min(width/photo.width,height/photo.height);
      blocks.push(()=>{
        ctx.fillStyle='#f1f2f6';ctx.fillRect(x,baseline,width,height);
        ctx.drawImage(photo,x+(width-photo.width*s)/2,baseline+(height-photo.height*s)/2,photo.width*s,photo.height*s);
      });
    }
    y+=height+10;
    const textY=y;let bottom=y;
    for(const [j,p] of pair.entries()){
      y=textY;
      if(caption(p))write(caption(p),24,'#5d5f77',false,40+(col+gap)*j,width-5);
      write(p.label+'  ·  '+(p.text||'无单图说明'),29,'#252735',false,40+(col+gap)*j,width-5);
      bottom=Math.max(y,bottom);
    }
    y=bottom+24;
   }
   for(const [key,tag] of Object.entries(fields))if(g[key]?.trim())write(tag+'  ｜  '+g[key].trim(),28,key==='changes'?'#ac2a35':'#314364',key==='changes');
   y+=32;
 }
 if(y>12000)throw Error('本次内容过长，请按组打包或将长组拆成两组。');
 c.width=w;c.height=y;ctx.fillStyle='white';ctx.fillRect(0,0,w,y);blocks.forEach(f=>f());
 return toBlob(c);
}
async function pack(which){
 if($('pack').disabled)return;
 await saving;
 const rows=which.map(g=>({g,items:pictures.filter(p=>p.group===g.id)})).filter(x=>x.items.length);
 if(!rows.length)return status('请勾选有图片的分组');
 try{
   $('pack').disabled=true;status('打包中…');
   const info={schema:'dot-review.v2',id:crypto.randomUUID(),time:new Date().toISOString(),title:$('name').value,
    groups:rows.map(({g,items})=>({...g,number:groups.indexOf(g)+1,items:items.map(({id,label,captureId,noteNumber,capturedAt,size,crop,text})=>({id,label,captureId,noteNumber,capturedAt,size,crop,text}))}))};
   const raw=await render(rows);bundle=attachNotes(raw,info);
   if(bundle.size>19*1024*1024)throw Error('超过 19 MB，请减少本次分组或拆分长组。');
   name='review-'+info.id+'.png';
   if(detail)URL.revokeObjectURL(detail);detail=URL.createObjectURL(bundle);
   show(detail,'单个 PNG 图文包已生成，可复制或另存。',true);
   try{
    const r=await post('/finish',bundle);
    if(!r.path||r.name!==name)throw Error('No local path');
    if($('file').src!==detail)return;
    $('path').value=r.path;$('path').hidden=$('copyPath').hidden=false;
    $('result').textContent='已保存到本机 inbox · '+rows.length+' 组。复制下方路径发给能访问本机的 Dot。';
   }
   catch{$('result').textContent='未连上本机收件夹，请另存 PNG 或直接复制图文。'}
   status('已打包 '+rows.length+' 组');
 }catch(e){status(e.message)}
 finally{$('pack').disabled=false}
}
$('pack').onclick=()=>pack(groups.filter(x=>selected.has(x.id)));
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.updated)refresh()});
chrome.storage.local.get('round').then(data=>{if(data.round)$('name').value=data.round;refresh()});
