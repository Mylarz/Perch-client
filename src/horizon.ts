// Fixed pixel grid. The sky color shines through each translucent ridge.
export function drawHorizon(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let seed = 937;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const { width, height } = canvas;
  for (let i=0; i<270; i++) {
    const x = Math.floor(random()*width);
    const y = Math.floor(random()*height*.51);
    ctx.fillStyle = 'rgba(255,255,255,' + random()*.65 + ')';
    ctx.fillRect(x,y,1,1);
    if (i%24===0) {
      ctx.fillRect(x-1,y,3,1);
      ctx.fillRect(x,y-1,1,3);
    }
  }
  for (let i=0; i<36; i++) {
    const x=Math.floor(random()*width), y=68+Math.floor(random()*104);
    for(let j=0;j<7;j++){
      ctx.fillStyle = j===0 ? '#ffd6bd38' : '#fce5ff0c';
      ctx.fillRect(x+Math.floor(random()*55),y-j,Math.floor(random()*55)+9,1);
    }
  }
  const layers = ['#41437055','#28386288','#182c4abc','#0c1a32da','#061223'];
  layers.forEach((color, i) => {
    ctx.fillStyle = color;
    let noise = 0;
    for (let x=0; x<width; x++) {
      noise = noise*.92 + (random()-.5)*4;
      const y = Math.round(158+i*24+noise+22*Math.sin(x/54+i*4)
        +8*Math.sin(x/14+i*9)-56*Math.pow(Math.abs(x/width-.5)*2,4));
      ctx.fillRect(x,y,1,height-y);
      if (i<2 || random()>.17) continue;
      const h = Math.round((4+random()**3*16)*(i-1));
      ctx.fillRect(x,y-h,1,h);
      for (let j=2; j<h; j++) {
        const half = Math.floor(j*.22*(1-j%6*.08));
        ctx.fillRect(x-half,y-h+j,half*2+1,1);
      }
    }
  });

  // Reflect the sky under the instance picker, with short pixel highlights.
  const lake = ctx.createLinearGradient(0,249,0,height);
  lake.addColorStop(0,'#061223');
  lake.addColorStop(.4,'#10203e77');
  lake.addColorStop(1,'#081222');
  ctx.clearRect(0,249,width,height-249);
  ctx.fillStyle=lake;
  ctx.fillRect(0,249,width,height-249);
  for (let i=0; i<680; i++) {
    const x = Math.floor(random()*width);
    const y = 257 + Math.floor(random()*100);
    ctx.fillStyle = Math.abs(x-462)<60 ? '#ffd9a749' : '#aad6ff1a';
    ctx.fillRect(x,y,Math.ceil(random()*19),1);
  }
}
