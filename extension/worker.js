// MV3 activeTab. Only on demand. The isolated iframe contains no host-page script.
async function board(){
 const url=chrome.runtime.getURL('board.html');
 const all=await chrome.tabs.query({url});
 if(all.length){await chrome.windows.update(all[0].windowId,{focused:true});await chrome.tabs.update(all[0].id,{active:true});return}
 await chrome.windows.create({type:'popup',url,width:1090,height:820});
}
chrome.commands.onCommand.addListener(cmd=>{if(cmd==='board')board()});
// Only injected during explicit browsing. The site receives no image or review text.
function browseBar(token){
 if(document.getElementById('huiting-browse'))return;
 const box=document.createElement('div'),root=box.attachShadow({mode:'closed'});
 box.id='huiting-browse';
 box.style.cssText='all:initial!important;position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important';
 const style=document.createElement('style');
 style.textContent='div{background:#242637;color:#fff;display:flex;align-items:center;gap:9px;padding:6px 9px 6px 13px;font:13px "Microsoft YaHei",sans-serif;border-radius:12px;box-shadow:0 3px 18px #13142644}button{border:none;border-radius:7px;padding:7px 9px;font:inherit;cursor:pointer;color:white;background:#ffffff1a}button:first-of-type{background:#6751ef}button:hover{filter:brightness(1.2)}';
 const row=document.createElement('div'),resume=document.createElement('button'),cancel=document.createElement('button');
 row.textContent='浏览中';resume.textContent='继续批注 N';cancel.textContent='退出 Esc';
 row.append(resume,cancel);root.append(style,row);
 const events=new AbortController();
 const clear=()=>{events.abort();box.remove();delete globalThis.__htBrowseOff};
 globalThis.__htBrowseOff=clear;
 const finish=(e,again)=>{
  if(!e.isTrusted||!box.isConnected)return;
  e.preventDefault();e.stopImmediatePropagation();clear();
  chrome.runtime.sendMessage({op:'browseEnd',again,token}).catch(()=>{});
 };
 resume.onclick=e=>finish(e,true);cancel.onclick=e=>finish(e,false);
 window.addEventListener('keydown',e=>{
  const field=e.composedPath()[0];
  if(e.repeat||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey||e.isComposing||e.keyCode===229||
    field?.isContentEditable||field?.closest?.('input,textarea,select,[role="textbox"]'))return;
  if(e.code==='KeyN'||e.key==='Escape')finish(e,e.code==='KeyN');
 },{capture:true,signal:events.signal});
 document.getElementById('huiting-doodle-frame')?.remove();
 document.documentElement.appendChild(box);
}
const originOf=url=>new URL(url).origin;
async function browseMode(msg,sender){
 const tabId=sender.tab.id,tab=await chrome.tabs.get(tabId);
 const shot=(await chrome.storage.session.get(msg.key))[msg.key];
 if(!sender.frameId||!tab.active||shot?.owner!==tabId||!msg.key.startsWith('shot-'))return false;
 const state={token:crypto.randomUUID(),origin:originOf(tab.url),prefs:msg.prefs};
 await chrome.storage.session.set({['browse-'+tabId]:state});
 await chrome.scripting.executeScript({target:{tabId},func:browseBar,args:[state.token]});
 await chrome.storage.session.remove([msg.key,msg.key+'-notes']);
 return true;
}
async function finishBrowsing(msg,sender){
 const tabId=sender.tab.id,k='browse-'+tabId;
 const state=(await chrome.storage.session.get(k))[k];
 if(!state||state.token!==msg.token||sender.frameId!==0)return;
 await chrome.storage.session.remove(k);
 if(!msg.again)return;
 await new Promise(done=>setTimeout(done,110));
 const tab=await chrome.tabs.get(tabId);
 if(tab.active&&tab.url&&originOf(tab.url)===state.origin)await capture(tab,state.prefs);
}
chrome.tabs.onUpdated.addListener(async(tabId,info,tab)=>{
 if(info.status!=='complete')return;
 const key='browse-'+tabId,state=(await chrome.storage.session.get(key))[key];
 if(!state)return;
 if(!tab.url||originOf(tab.url)!==state.origin)return chrome.storage.session.remove(key);
 await chrome.scripting.executeScript({target:{tabId},func:browseBar,args:[state.token]})
   .catch(()=>chrome.storage.session.remove(key));
});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg.op==='browseEnd'&&sender.tab&&sender.id===chrome.runtime.id){finishBrowsing(msg,sender).catch(()=>{});return}
 if(!sender.url?.startsWith(chrome.runtime.getURL('review.html')))return;
 if(msg.op==='browse'){browseMode(msg,sender).then(reply).catch(()=>reply(false));return true}
 if(msg.op==='board'){board();return}
 if(msg.op==='status'){
   fetch('http://127.0.0.1:46188/status',{headers:{'X-Review':'1'},signal:AbortSignal.timeout(2500)}).then(r=>r.json()).then(x=>reply(x.v===1)).catch(()=>reply(false));return true;
 }
 if(msg.op==='speech'){
   const bytes=Uint8Array.from(atob(msg.body),c=>c.charCodeAt(0));
   fetch('http://127.0.0.1:46188/speech',{method:'POST',headers:{'X-Review':'1','Content-Type':'application/octet-stream'},body:bytes,signal:AbortSignal.timeout(42000)})
     .then(r=>r.ok?r.json():{}).then(reply).catch(()=>reply({}));return true;
 }
 if(msg.op==='check'){
   if(!/^shot-[0-9a-f-]{36}$/.test(msg.key)){reply(false);return}
   chrome.storage.session.get(msg.key).then(o=>reply(o[msg.key]?.owner===sender.tab.id));
   return true;
 }
 if(msg.op==='close'){
   if(sender.frameId===0){chrome.tabs.remove(sender.tab.id);return}
   chrome.scripting.executeScript({target:{tabId:sender.tab.id},func:()=>{document.getElementById('huiting-doodle-frame')?.remove()}});
 }
});
function overlay(url){
 const current=document.getElementById('huiting-doodle-frame');
 if(current)return false;
 const frame=document.createElement('iframe');
 frame.setAttribute('allow','microphone');frame.title='Data Review';frame.id='huiting-doodle-frame';
 frame.style.cssText='position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;border:none!important;margin:0!important;max-width:none!important;max-height:none!important;z-index:2147483647!important;background:white!important';
 frame.src=url;document.documentElement.appendChild(frame);frame.focus({preventScroll:true});return true;
}
async function capture(tab,prefs=null){
 if(!tab?.id||!/^(https?|file):/.test(tab.url||'')){await board();return}
 const key='shot-'+crypto.randomUUID(),url=chrome.runtime.getURL('review.html#'+key);
 let data;
 try{
  const urlBefore=tab.url;
  const page=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
    const byId=id=>document.getElementById(id)?.textContent?.trim()||'';
    const title=byId('plateTitle')||byId('imageTitle');
    const label=[title&&(byId('plateGroup')||byId('pictureID')),title||document.title].filter(Boolean).join(' · ').replace(/\s+/g,' ').trim().slice(0,110);
    return {open:!!document.getElementById('huiting-doodle-frame'),label};
   }}).catch(()=>[]);
  if(page[0]?.result?.open)return;
  const shot=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'jpeg',quality:95});
  const after=(await chrome.tabs.query({windowId:tab.windowId,active:true}))[0];
  if(after?.id!==tab.id||after.url!==urlBefore)throw Error('changed tab');
  data={owner:tab.id,image:shot,time:Date.now(),sourceLabel:page[0]?.result?.label||'',prefs};
  const oldKey='tab-'+tab.id;
  const old=(await chrome.storage.session.get(oldKey))[oldKey];
  if(old)await chrome.storage.session.remove([old,old+'-notes']);
  await chrome.storage.session.set({[key]:data,[oldKey]:key});
 }catch{await chrome.tabs.create({url:chrome.runtime.getURL('review.html')});return}
 try{
  const answer=await chrome.scripting.executeScript({target:{tabId:tab.id},func:overlay,args:[url]});
  if(answer[0]?.result)return;
 }catch{}
 await chrome.storage.session.set({[key]:{...data,owner:null}});
 await chrome.tabs.create({url});
}
chrome.action.onClicked.addListener(async tab=>{
 const k='browse-'+tab.id,state=(await chrome.storage.session.get(k))[k];
 if(state){
  await chrome.storage.session.remove(k);
  await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>globalThis.__htBrowseOff?.()}).catch(()=>{});
  await new Promise(done=>setTimeout(done,110));
 }
 await capture(tab,state?.prefs);
});
chrome.tabs.onRemoved.addListener(async id=>{
 await chrome.storage.session.remove('browse-'+id);
 const k='tab-'+id,r=(await chrome.storage.session.get(k))[k];
 if(r)await chrome.storage.session.remove([k,r,r+'-notes']);
});
