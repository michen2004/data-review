'use strict';
async function storeRow(table,method,arg){
 const prefix=table+':';
 if(method==='getAll'){
  const ids=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith(prefix));
  return Object.values(await chrome.storage.local.get(ids));
 }
 if(method==='get')return (await chrome.storage.local.get(prefix+arg))[prefix+arg];
 if(method==='delete')return chrome.storage.local.remove(prefix+arg);
 return chrome.storage.local.set({[prefix+arg.id]:arg});
}
const all=async t=>(await storeRow(t,'getAll')).sort((a,b)=>a.created-b.created);
const put=(table,x)=>storeRow(table,'put',x);
const remove=(table,id)=>storeRow(table,'delete',id);
async function newGroup(name){
 const g={id:crypto.randomUUID(),name:name.trim().slice(0,50)||'未命名',created:Date.now(),reference:'',changes:'',keep:'',note:''};
 await put('groups',g);await chrome.storage.local.set({chosenGroup:g.id});return g;
}
async function ensureGroups(){
 let groups=await all('groups');
 if(!groups.length){await put('groups',{id:'base',created:1,name:'第 01 组',reference:'',changes:'',keep:'',note:''});groups=await all('groups')}
 return groups;
}
const fmt=i=>String(i).padStart(2,'0');
const local='http://127.0.0.1:46188';
async function post(path,body){
 const res=await fetch(local+path,{method:'POST',headers:{'X-Review':'1','Content-Type':'application/octet-stream'},body,signal:AbortSignal.timeout(42000)});
 if(!res.ok)throw Error('本机助手未能处理请求 ('+res.status+')');
 return res.json();
}
async function emitChange(){await chrome.storage.local.set({updated:crypto.randomUUID()})}
