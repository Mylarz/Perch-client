// Fixed-resolution pixel print. The transparent sky picks up the user's theme.
export function drawValley(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d');
  if (!c) return;
  let seed = 193;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const int = (n:number) => Math.floor(rand()*n);
  function rect(x:number,y:number,w:number,h:number,color:string) {
    c!.fillStyle=color;
    c!.fillRect(Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h));
  }
  for (let i=0;i<100;i++) rect(int(480),int(120),1,1,'#fff9d59a');
  for(let y=-39;y<=39;y++) {
    const d=Math.round(Math.sqrt(1521-y*y));
    rect(302-d,109+y,d*2,1,'#fff8c6');
  }
  for(let i=0;i<28;i++){
    const x=int(480)-40,y=36+int(100),size=10+int(80);
    rect(x,y,size,1,'#fff5cd9a');
    for(let j=0;j<size/4;j++){
      const n=2+int(13);
      rect(x+int(size-7),y-n,8+int(15),n,'#fff1c21c');
    }
  }
  // Layer crag silhouettes, with snow on the sunward slopes.
  for(let layer=0;layer<3;layer++){
    let noise=0;
    for(let x=0;x<480;x++){
      noise=noise*.91+rand()*4-2;
      const ridge= Math.abs(Math.sin(x*.021+layer*2)) * (44-layer*9);
      const y=114+layer*36+ridge+noise+22*Math.sin(x*.041+layer)+18*Math.cos(x*.012+3);
      rect(x,y,1,310,['#858b82','#526f66','#325954'][layer]);
      if(layer===0 && y<134) rect(x,y,1,(134-y)*rand()*.65+1,'#ede3c3');
      if(layer===1 && int(4)===1) rect(x,y,1,4+int(24),'#304d5133');
    }
  }
  function pine(x:number,y:number,h:number,ink:string) {
    rect(x,y-h,1,h,ink);
    for(let j=2;j<h*.92;j++) {
      const w=Math.floor(j*.21*(1-(j%Math.ceil(h/5))/h*2.7));
      rect(x-w,y-h+j,w*2+1,1,ink);
    }
  }
  for(let x=0;x<480;x++){
    const y=218+Math.sin(x*.036)*12+int(5);
    rect(x,y,1,180,'#274c42');
    if(int(4)===0) pine(x,y,9+int(30),'#274c42');
  }
  // Lake and reflection.
  for(let y=231;y<400;y++){
    rect(0,y,480,1,y<235?'#d2d69a':'#58877a');
    for(let i=0;i<27;i++) rect(int(480),y,1+int(19),1,rand()<.5?'#25444730':'#ccde9f44');
    rect(298+int(43)-23,y,int(20),1,'#ffecaa88');
  }
  for(let x=0;x<480;x+=4){
    const y=201+Math.floor(Math.abs(x-183)/8)*3+int(4);
    if(y>239)continue;
    rect(x,y,4,243-y,'#263f37');
    rect(x,y,4,3,'#b1bc5d');
    rect(x,243,4,int(17),'#29483988');
    if(int(4)===0)pine(x,y,12+int(25),'#203f38');
  }
  function tower(x:number,y:number,w:number,h:number,roof:number) {
    rect(x,y,w,h,'#81765d');
    rect(x+w*.6,y,w*.4,h,'#f5d894');
    for(let j=0;j<w*h/28;j++)rect(x+int(w-3),y+int(h),3,2,'#48373733');
    for(let j=6;j<h-3;j+=13){
      rect(x+3,y+j,2,5,'#372e32'); rect(x+w-5,y+j,2,5,'#694635');
    }
    rect(x-2,y,w+4,3,'#553c32');
    const mid=x+Math.floor(w/2);
    for(let j=0;j<roof;j++){
      const r=Math.floor((w/2+3)*(j/roof)**1.5);
      rect(mid-r,y-roof+j,r*2+1,1,'#273b3c');
      rect(mid+r*.35,y-roof+j,1+r*.65,1,'#49716a');
    }
    rect(mid,y-roof-12,1,14,'#41352c');
    rect(mid+1,y-roof-11,7,5,'#ca5634');
    rect(mid+8,y-roof-10,6,4,'#f18a48');
  }
  tower(166,127,23,82,41); tower(190,148,19,59,32);
  tower(143,159,18,55,33); tower(207,172,16,42,26);
  rect(145,182,72,25,'#958060');
  for(let x=145;x<217;x+=8)rect(x,178,5,5,'#d0b77a');
  tower(168,175,18,36,26);
  for(let x=103;x<245;x+=5)pine(x,217+int(11),14+int(25),'#1c3731');
  for(let i=0;i<8;i++){
    const x=234+int(47), y=68+int(38);
    rect(x,y,2,1,'#39483d'); rect(x+2,y+1,2,1,'#39483d'); rect(x+4,y,2,1,'#39483d');
  }
  for(let layer=0;layer<2;layer++){
    const ink=layer?'#0c201e':'#143a32';
    for(let x=0;x<480;x++){
      const y=312+layer*58-140*Math.pow(Math.abs(x-240)/240,2)+Math.sin(x/24)*9;
      rect(x,y,1,400,ink);
      if(int(8)===0)pine(x,y+3,16+int(88)*Math.abs(x-240)/210,ink);
    }
  }
}
