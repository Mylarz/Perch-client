// Modrinth index transport. Never unpack arbitrary paths or run code from a pack.
const indexFile='modrinth.index.json';
const maxIndex=1024*1024;
function checksum(bytes:Uint8Array){
  let n=-1;
  for(const byte of bytes){
    n^=byte;
    for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  }
  return (n^-1)>>>0;
}
export function archive(index:unknown){
  const encode=new TextEncoder(),name=encode.encode(indexFile),body=encode.encode(JSON.stringify(index));
  if(body.length>maxIndex)throw Error('Index too large');
  const start=30+name.length+body.length, end=start+46+name.length;
  const bytes=new Uint8Array(end+22),v=new DataView(bytes.buffer);
  const u=(i:number,n:number)=>v.setUint16(i,n,true);
  const d=(i:number,n:number)=>v.setUint32(i,n,true);
  const crc=checksum(body);
  d(0,0x04034b50);d(start,0x02014b50);u(start+4,20);
  for(const pos of [4,start+6]){
    u(pos,20);u(pos+8,33);d(pos+10,crc);d(pos+14,body.length);d(pos+18,body.length);u(pos+22,name.length);
  }
  bytes.set(name,30);bytes.set(body,30+name.length);bytes.set(name,start+46);
  d(end,0x06054b50);u(end+8,1);u(end+10,1);d(end+12,end-start);d(end+16,start);
  return new Blob([bytes],{type:'application/zip'});
}
export async function readPack(file:Blob){
  if(file.size>64*1024*1024||file.size<22)throw Error('Expected a pack up to 64 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);
  const u=(i:number)=>v.getUint16(i,true),d=(i:number)=>v.getUint32(i,true);
  let end=bytes.length-22;
  while(end>=0 && end>=bytes.length-65557 && d(end)!==0x06054b50)end--;
  if(end<0||d(end)!==0x06054b50||u(end+10)>4096)throw Error('Invalid pack directory.');
  const decode=new TextDecoder('utf-8',{fatal:true});
  let index:unknown;
  for(let n=0,p=d(end+16);n<u(end+10);n++){
    if(d(p)!==0x02014b50)throw Error('Invalid entry.');
    const name=decode.decode(bytes.subarray(p+46,p+46+u(p+28)));
    if(name===indexFile){
      const offset=d(p+42),size=d(p+24),method=u(p+10);
      if(index!==undefined||size>maxIndex||d(offset)!==0x04034b50||![0,8].includes(method)||u(p+8)&1)throw Error('Unsupported or duplicate index.');
      const from=offset+30+u(offset+26)+u(offset+28);
      if(from+d(p+20)>end)throw Error('Truncated pack.');
      const raw=file.slice(from,from+d(p+20));
      const stream=method===8?raw.stream().pipeThrough(new DecompressionStream('deflate-raw')):raw.stream();
      const reader=stream.getReader(),out=new Uint8Array(size);
      let count=0;
      try{while(true){
        const {value,done}=await reader.read();if(done)break;
        if(count+value.length>size)throw Error('Oversized pack index.');
        out.set(value,count);count+=value.length;
      }}finally{await reader.cancel();}
      if(count!==size||checksum(out)!==d(p+16))throw Error('Damaged pack index.');
      index=JSON.parse(decode.decode(out));
    }else if(!name.endsWith('/'))throw Error('Overrides and bundled files require manual review. Use a mods-only pack.');
    p+=46+u(p+28)+u(p+30)+u(p+32);
  }
  return index;
}
