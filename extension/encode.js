const toBlob=c=>new Promise((ok,bad)=>c.toBlob(b=>b?ok(b):bad(Error('无法生成图片')),'image/png'));
function attachNotes(raw,record){
 const encoder=new TextEncoder(),head=encoder.encode('iTXtReviewNotes\0\0\0\0\0');
 const data=encoder.encode(JSON.stringify(record));
 const chunk=new Uint8Array(8+head.length+data.length),view=new DataView(chunk.buffer);
 view.setUint32(0,data.length+head.length-4);chunk.set(head,4);chunk.set(data,4+head.length);
 let crc=-1;
 for(const x of chunk.subarray(4,-4)){crc^=x;for(let i=0;i<8;i++)crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1}
 view.setUint32(chunk.length-4,~crc);
 return new Blob([raw.slice(0,-12),chunk,raw.slice(-12)],{type:'image/png'});
}
