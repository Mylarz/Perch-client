// Orthographic voxel scene. Draw once, with a fixed seed so resizing never moves the terrain.
export function drawIsland(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let seed = 794;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  type Block = { x: number; y: number; z: number; color: number };
  const blocks = new Map<number, Block>();
  const key = (x: number, y: number, z: number) => x * 65536 + y * 256 + z;
  function put(x: number, y: number, z: number, color: number) {
    blocks.set(key(x, y, z), { x, y, z, color });
  }
  const pick = (colors: number[]) => colors[Math.floor(random() * colors.length)];
  const stone = [0x495878, 0x384766, 0x536689, 0x344564, 0x627797];
  const grass = [0x68bba2, 0x7dcbad, 0x96d5af, 0x60bba9];
  const water = [0x61dafa, 0x7deaff, 0x45c0ed];
  const wood = 0x955945;
  for (let x = -12; x <= 12; x++) {
    for (let y = -11; y <= 11; y++) {
      const r = Math.hypot(x, y * 1.12) + random() * 1.65;
      if (r > 12) continue;
      const river = Math.abs(x - 6 - Math.round(Math.sin(y / 3))) <= 1;
      const depth = Math.round((12 - r) * 1.05 + random() * 4);
      for (let z = -depth; z < 0; z++) put(x,y,z,pick(stone));
      put(x,y,0,river ? pick(water) : pick(grass));
      if (river && y >= 6) {
        for (let z = -1; z > -17 + random() * 6; z--) put(x,y,z,pick(water));
      } else if (!river && r > 7 && random() < .15) {
        put(x,y,1,pick([0xffce81,0xd78f7c,0x459889]));
      }
    }
  }
  function pine(x: number, y: number, h: number) {
    for (let i=1; i<=h; i++) put(x,y,i,wood);
    for (let i=3; i<=h+1; i++) {
      const width = Math.min(2, Math.floor((h+1-i)/2.5)) + (i%3 === 0 ? 0 : -.3);
      for (let a=-2; a<=2; a++) for (let b=-2; b<=2; b++) {
        if (Math.hypot(a,b) <= Math.max(0,width)) put(x+a,y+b,i,pick([0x287d72,0x409c8a,0x337b7f,0x398675]));
      }
    }
  }
  for (const [x,y,h] of [[-8,1,11],[-8,5,7],[-5,7,9],[-6,-5,8],[6,-6,9],[9,-1,7],[9,3,5],[-1,8,5]]) pine(x,y,h);
  // Stepped lighthouse, gallery and illuminated lantern room.
  for (let z=1; z<=19; z++) {
    const radius = z<=2 || z===12 || z===16 ? 3 : z<=6 ? 2 : z<=15 ? 1 : 19-z;
    for (let x=-radius; x<=radius; x++) for (let y=-radius; y<=radius; y++) {
      if (radius>1 && Math.abs(x)+Math.abs(y)===radius*2) continue;
      const light = z>=13 && z<=15;
      let color = z===12 || z>=16 || z<=2 ? 0x354c69 : z===5 || z===6 || z===10 ? 0xe37556 : 0xf6e8d2;
      if (light) color = x*y ? wood : 0xffdb79;
      if (z===8 && !x) color = 0x40516a;
      put(x-1,y-2,z,color);
    }
  }
  for (let x=3; x<=9; x++) for (let y=1; y<=2; y++) put(x,y,1,wood);
  const px = (x:number,y:number) => 450 + (x-y)*23;
  const py = (x:number,y:number,z:number) => 515 + (x+y)*10 - z*24;
  function face(points: number[], color:number, shade:number) {
    const channel = (n:number) => Math.round(((color >> n) & 255)*shade);
    ctx!.fillStyle = ctx!.strokeStyle = `rgb(${channel(16)},${channel(8)},${channel(0)})`;
    ctx!.beginPath();
    for(let i=0; i<points.length; i+=2) ctx!.lineTo(points[i],points[i+1]);
    ctx!.closePath();
    ctx!.stroke();
    ctx!.fill();
  }
  for (const {x,y,z,color} of [...blocks.values()].sort((a,b)=>a.x+a.y+a.z-b.x-b.y-b.z)) {
    const u=px(x,y), v=py(x,y,z);
    const lit=color===0xffdb79;
    if (!blocks.has(key(x,y+1,z))) face([u-23,v,u,v+10,u,v+34,u-23,v+24],color,lit?1:.78);
    if (!blocks.has(key(x+1,y,z))) face([u,v+10,u+23,v,u+23,v+24,u,v+34],color,lit?1:.49);
    if (!blocks.has(key(x,y,z+1))) face([u-23,v,u,v-10,u+23,v,u,v+10],color,1);
  }
  const glow=ctx.createRadialGradient(473,155,8,473,155,150);
  glow.addColorStop(0,'#ffec92aa');
  glow.addColorStop(1,'#ffac3200');
  ctx.fillStyle=glow;
  ctx.fillRect(320,0,310,310);
}
