const {crc32}=require('node:zlib');
function unpack(b) {
 if(!b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return null;
 let obj;
 for(let i=8;i+12<=b.length;){
  const n=b.readUInt32BE(i),end=i+8+n;
  if(end+4>b.length||crc32(b.subarray(i+4,end))!==b.readUInt32BE(end))return null;
  const type=b.toString('ascii',i+4,i+8);
  const d=b.subarray(i+8,end);
  if(type==='iTXt'&&d.subarray(0,16).equals(Buffer.from('ReviewNotes\0\0\0\0\0')))obj=JSON.parse(d.subarray(16).toString('utf8'));
  if(type==='IEND')return end+4===b.length&&obj?.schema==='dot-review.v2'&&/^[0-9a-f-]{36}$/.test(obj.id)&&Array.isArray(obj.groups)&&obj.groups.every(g=>Array.isArray(g.items))?obj:null;
  i=end+4;
 }
 return null;
}
module.exports=unpack;
if(require.main===module){
 const fs=require('node:fs'),p=require('node:path'),dir=p.join(__dirname,'inbox');
 const latest=fs.readdirSync(dir).filter(n=>/^review-.*\.png$/.test(n)).map(f=>p.join(dir,f)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0];
 const file=process.argv[2]||latest;
 if(!file)console.log('No review available.');
 else{const x=unpack(fs.readFileSync(file));if(!x)throw Error('Invalid card');console.log(JSON.stringify({...x,file}))}
}
