'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'),{spawn}=require('node:child_process');
const origin='chrome-extension://'+require('./public-id.json').id;
const host='127.0.0.1',port=46188;
const inbox=path.join(__dirname,'inbox');
fs.mkdirSync(inbox,{recursive:true});
function recognize(pcm){
 return new Promise((ok,bad)=>{
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const child=spawn(exe,['-NoProfile','-NonInteractive','-File',path.join(__dirname,'recognize.ps1')],{windowsHide:true,timeout:35000});
  let content='';
  child.stdout.setEncoding('utf8');child.stdout.on('data',d=>content+=d);child.stderr.resume();
  child.on('error',bad);child.stdin.on('error',()=>{});
  child.on('close',code=>code?bad(Error('speech unavailable')):ok(content.trim()));
  child.stdin.end(pcm);
 });
}
let busy=false;
const app=http.createServer(async(req,res)=>{
 const done=(status,data={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=UTF-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
 if(req.headers.host!==host+':'+port)return done(403);
 if(['/','/second'].includes(req.url)&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'"});
  res.end('<!doctype html><html lang=zh-CN><meta charset=utf-8><title>Data Review · 校园示例</title><style>body{margin:0;background:#131520;display:grid;place-items:center;height:100vh}img{display:block;max-width:100%;max-height:100vh}</style><img alt="校园示例" src="data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'extension',req.url==='/second'?'steps.png':'campus.png')).toString('base64')+'">');
  return;
 }
 if(req.url==='/status'&&req.method==='GET'){
  res.setHeader('Access-Control-Allow-Origin',origin);return done(200,{v:1});
 }
 if(req.headers.origin!==origin)return done(403);
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','content-type,x-review');
 if(req.method==='OPTIONS')return done(204);
 if(req.url==='/status'&&req.method==='GET')return done(200,{v:1});
 if(req.method!=='POST'||req.headers['x-review']!=='1'||!['/speech','/finish'].includes(req.url))return done(403);
 const limit=req.url==='/speech'?32000*50:19*1024*1024;
 const size=Number(req.headers['content-length']);
 if(!size||size>limit)return done(413);
 try{
  const chunks=[];let n=0;
  for await(const piece of req){n+=piece.length;if(n>limit)return done(413);chunks.push(piece)}
  const buf=Buffer.concat(chunks);
  if(req.url==='/speech'){
    if(busy)return done(429);
    if(n<3200||n%2)return done(400);
    busy=true;
    try{return done(200,{text:await recognize(buf)})}finally{busy=false}
  }
  const review=require('./unpack.cjs')(buf);
  if(!review)return done(400);
  const name='review-'+review.id+'.png';
  const dest=path.join(inbox,name);
  if(fs.existsSync(dest)){
    if(!fs.readFileSync(dest).equals(buf))return done(409);
  }else{
    fs.writeFileSync(dest+'.part',buf,{flag:'wx'});
    fs.renameSync(dest+'.part',dest);
  }
  return done(200,{name,path:dest});
 }catch{return done(500)}
});
if(require.main===module){
 app.on('error',e=>{console.error(e.code);process.exitCode=1});
 app.listen(port,host,()=>console.log('Data Review | http://127.0.0.1:46188/ | Close window to stop.'));
}
module.exports=recognize;
