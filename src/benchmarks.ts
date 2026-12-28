function frameHint(m:Sample){
  if(m.busy==null||m.p50<=0)return '';
  if(m.busy>=m.p50*0.9)return ' · GPU busy near frame time. Test lower resolution.';
  if(m.cpuWait!=null&&m.cpuWait>=m.p50*0.4)return ' · High CPU wait. Check VSync and frame caps.';
  if(m.busy<m.p50*0.65)return ' · GPU headroom. Check frame caps and CPU load.';
  return '';
}
type Sample = { source:string; context?:string; busy?:number; cpuWait?:number; displayedFps?:number; p95?:number; gc?:number; gpu?:number; dropped?:number; heap?:number; startup?:number; stalls?:number; fps: number; low: number; tail: number; p50: number; p99: number };

function csv(line: string) {
  const values: string[] = [];
  let quoted = false, cell = '';
  for (let i=0;i<line.length;i++) {
    if (line[i] === '"') {
      if (quoted && line[i+1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (line[i] === ',' && !quoted) { values.push(cell.trim()); cell=''; }
    else cell += line[i];
  }
  if (quoted) throw new Error('Unclosed CSV field.');
  values.push(cell.trim());
  return values;
}

function positive(value: string) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) throw new Error('Expected positive frame measurements.');
  return num;
}

export function parseRun(text: string): Sample {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const fields = csv(header);
  if (fields.includes('avg_fps') && lines.length === 1) {
    const row = csv(lines[0]);
    const read = (key: string) => positive(row[fields.indexOf(key)]);
    const optional = (key:string) => {
      const v=row[fields.indexOf(key)];
      return v && Number.isFinite(Number(v)) && Number(v)>=0 ? Number(v) : undefined;
    };
    const contextFields=['scene','settings','render_distance','simulation_distance','resolution','shader_pack','game','gpu_driver','preset','target_fps'];
    const context=contextFields.map(k=>row[fields.indexOf(k)]||'');
    return {context:context.some(Boolean)?JSON.stringify(context):undefined,source: row[fields.indexOf('jfr')]==='true' ? 'Perch JFR' : 'Perch',
      p95:optional('p95_ms'),gc:optional('gc_ms'),
      heap:optional('peak_heap_mib'), startup:optional('startup_ms'), stalls:optional('stalls_50ms')==null ? undefined : optional('stalls_50ms')!*60*read('avg_fps')/read('frames'),fps:read('avg_fps'),low:read('low_1'),tail:read('low_0_1'),p50:read('p50_ms'),p99:read('p99_ms')};
  }
  if (!lines.length || lines.length > 240000) throw new Error('Expected 1 to 240000 frames.');
  let source = header;
  let busy:number|undefined, cpuWait:number|undefined, displayedFps:number|undefined;
  let gpu: number | undefined, dropped: number | undefined;
  let frames: number[];
  const interval = fields.findIndex(v => ['msbetweenpresents','frametime'].includes(v.toLowerCase()));
  if (interval >= 0) {
    source = fields[interval].toLowerCase();
    const indexes = ['ProcessID','SwapChainAddress'].map(k => fields.findIndex(f => f.toLowerCase()===k.toLowerCase()));
    if (indexes.includes(-1)) throw new Error('Missing PresentMon process or swap chain.');
    const column = (pattern:RegExp) => fields.findIndex(f=>pattern.test(f));
    const app = column(/^application$/i), drop = column(/^dropped$/i);
    const displayed = column(/^displayedtime$/i), type = column(/^frametype$/i);
    const gpuTime = column(/^(MsGPUTime|GPUTime)$/i), gpuBusy = column(/^(MsGPUBusy|MsGPUActive|GPUBusy)$/i);
    const wait = column(/^(MsCPUWait|CPUWait)$/i);
    const groups = new Map<string,{values:number[],gpu:number[],busy:number[],wait:number[],shown:number[],drops:number,java:boolean}>();
    const add = (list:number[],value:string) => {
      if (value && Number.isFinite(Number(value)) && Number(value)>=0) list.push(Number(value));
    };
    for (const line of lines) {
      const row = csv(line);
      if (row.length !== fields.length) throw new Error('Incomplete PresentMon row.');
      if (indexes.some(i=>!row[i])) throw new Error('Missing process or swap chain ID.');
      const id = indexes.map(i => row[i]).join('/');
      let group = groups.get(id);
      if (!group) {
        if (groups.size >= 256) throw new Error('Filter to the Minecraft process first.');
        const java = /^(javaw?|minecraft)(\.exe)?$/i.test(row[app]?.split(/[\\/]/).pop() || '');
        group = {values:[],gpu:[],busy:[],wait:[],shown:[],drops:0,java};
        groups.set(id,group);
      }
      if (row[type] && !/^(application|notset|unspecified|unknown|na|n\/a|0)$/i.test(row[type]))
        throw new Error('Separate generated frames before comparing application FPS.');
      if (!row[interval] || /^(NA|N\/A|0(\.0+)?)$/i.test(row[interval])) continue;
      group.values.push(positive(row[interval]));
      add(group.gpu,row[gpuTime]);
      add(group.busy,row[gpuBusy]);
      add(group.wait,row[wait]);
      if (Number(row[displayed])>0) add(group.shown,row[displayed]);
      if (row[drop]==='1' || /^n\/?a$/i.test(row[displayed])) group.drops++;
    }
    const active = [...groups.values()].filter(g=>g.values.length);
    const java = active.filter(g=>g.java);
    if ((java.length || active.length)!==1) throw new Error('Filter to one Minecraft process and swap chain.');
    const group = java[0] ?? active[0];
    frames = group.values;
    function median(values:number[]) {
      if (!values.length) return undefined;
      values.sort((a,b)=>a-b);
      return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
    }
    gpu=median(group.gpu);
    busy=median(group.busy);
    cpuWait=median(group.wait);
    if (group.shown.length) displayedFps=1000*group.shown.length/group.shown.reduce((a,b)=>a+b,0);
    if (drop>=0 || displayed>=0) dropped=group.drops;
  } else {
    if (!['frame_ns','frame_ms'].includes(header)) throw new Error('Choose a Perch, PresentMon or frame interval CSV.');
    const scale = header === 'frame_ns' ? 1e6 : 1;
    frames = lines.map(value => positive(value) / scale);
  }
  if (frames.length<1) throw new Error('No frames found.');
  const minutes=frames.reduce((a,b)=>a+b,0)/60000;
  frames.sort((a,b)=>a-b);
  function rate(n: number) {
    let ms = 0;
    for (let i=frames.length-n;i<frames.length;i++) ms += frames[i];
    return 1000*n/ms;
  }
  return { source,gpu,busy,cpuWait,displayedFps,dropped,p95:frames[Math.ceil(frames.length*.95)-1],stalls:frames.filter(v=>v>50).length/minutes, fps:rate(frames.length),low:rate(Math.ceil(frames.length/100)),tail:rate(Math.ceil(frames.length/1000)),
    p50:frames[Math.ceil(frames.length/2)-1],p99:frames[Math.ceil(frames.length*.99)-1] };
}

export function medianRun(runs: Sample[]): Sample {
  if (!runs.length) throw new Error('Choose a run first.');
  const source = runs[0].source;
  if (runs.some(v=>v.source!==source)) throw new Error('Use one measurement method per comparison.');
  if(runs.some(r=>r.context!==runs[0].context))throw Error('Use matching scenes and settings in each group.');
  function middle(key: Exclude<keyof Sample,'source'|'context'>) {
    const sorted = runs.map(run => run[key]!).sort((a,b) => a-b);
    return (sorted[Math.floor((runs.length-1)/2)]+sorted[Math.floor(runs.length/2)])/2;
  }
  const optional = (k:Exclude<keyof Sample,'source'|'context'>) => runs.every(v=>v[k]!=null) ? middle(k) : undefined;
  return {source,context:runs[0].context,busy:optional('busy'),cpuWait:optional('cpuWait'),displayedFps:optional('displayedFps'),p95:optional('p95'),gc:optional('gc'),gpu:optional('gpu'),dropped:optional('dropped'),heap:optional('heap'),startup:optional('startup'),stalls:optional('stalls'),fps:middle('fps'),low:middle('low'),tail:middle('tail'),p50:middle('p50'),p99:middle('p99')};
}

export function regressions(base: Sample, next: Sample) {
  if (base.context !== next.context) throw Error('Capture context differs. Match the scene, hardware and graphics settings.');
  if (base.source !== next.source) throw new Error('Match capture methods on both sides.');
  const flags:string[] = [];
  if (next.fps < base.fps*.97) flags.push('average FPS');
  if (next.low < base.low*.95) flags.push('1% low');
  if (next.p99 > base.p99*1.05) flags.push('P99');
  if (next.heap!=null && base.heap!=null && next.heap-base.heap>100) flags.push('heap');
  if (next.startup!=null && base.startup!=null && next.startup-base.startup>500) flags.push('startup');
  if (next.stalls!=null && base.stalls!=null && next.stalls-base.stalls>=2) flags.push('stalls per minute');
  return flags;
}

export function compareRuns(panel: HTMLElement) {
  const card = document.createElement('details');
  card.className = 'perch-tuning benchmark-files';
  card.innerHTML = '<summary>Compare benchmark runs</summary><p>Choose up to three CSVs per side for the same scene. Use Perch summaries, single frame_ms or frame_ns columns, or PresentMon CSVs filtered to Minecraft. Choose one Java process and swap chain. Match file types and test routes. Files stay local.</p>';
  const result = document.createElement('p');
  result.setAttribute('role','status');
  const samples: (Sample|undefined)[] = [];
  ['Baseline','Candidate'].forEach((label,i) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.multiple = true;
    const field = document.createElement('label');
    field.append(label,input);
    const line = document.createElement('p');
    card.append(field,line);
    input.onchange = async () => {
      samples[i] = undefined;
      line.textContent = result.textContent = '';
      const files = Array.from(input.files ?? []);
      if (!files.length) return;
      input.disabled = true;
      try {
        if (files.length > 3 || files.some(f => f.size > 32_000_000))
          throw new Error('Select up to three files of 32 MB or less each.');
        const runs: Sample[] = [];
        for (const file of files) runs.push(parseRun(await file.text()));
        const m = samples[i] = medianRun(runs);
        line.textContent = runs.length + ' run(s) · Median ' + m.fps.toFixed(2) + ' FPS · 1% low ' + m.low.toFixed(2)
          + ' · 0.1% low ' + m.tail.toFixed(2) + ' · P50 ' + m.p50.toFixed(2) + ' ms · P99 ' + m.p99.toFixed(2) + ' ms'
          + (m.p95==null?'':' · P95 '+m.p95.toFixed(2)+' ms')
          + (m.displayedFps==null?'':' · Displayed '+m.displayedFps.toFixed(1)+' FPS')
          + frameHint(m)
          + (m.busy==null?'':' · GPU busy '+m.busy.toFixed(2)+' ms')
          + (m.cpuWait==null?'':' · CPU wait '+m.cpuWait.toFixed(2)+' ms')
          + (m.heap==null?'':' · Peak heap '+m.heap.toFixed(0)+' MiB')
          + (m.gc==null?'':' · GC '+m.gc.toFixed(0)+' ms')
          + (m.startup==null?'':' · Startup '+m.startup.toFixed(0)+' ms')
          + (m.gpu==null?'':' · GPU median '+m.gpu.toFixed(2)+' ms')
          + (m.dropped==null?'':' · Dropped '+m.dropped)
          + (m.stalls==null?'':' · Stalls/min '+m.stalls.toFixed(2));
        const [base,next] = samples;
        if (base && next) {
          const flags = regressions(base,next);
          result.textContent = 'FPS cost ' + (100*(base.fps-next.fps)/base.fps).toFixed(2)
          + '% · P99 change ' + (next.p99-base.p99).toFixed(2) + ' ms. Negative values favor the candidate. ' + (flags.length ? 'Review '+flags.join(', ') : 'No thresholds exceeded.');
        }
      } catch (e) { line.textContent = String(e); }
      finally { input.disabled = false; }
    };
  });
  const input=document.createElement('input');
  input.type='file';input.accept='.csv';
  const caption=document.createElement('label');
  caption.append('Diagnostics',input);
  const details=document.createElement('div');
  input.onchange=async()=>{
    details.replaceChildren();
    const file=input.files?.[0];if(!file)return;
    input.disabled=true;
    try{
      if(file.size>5000000)throw Error('Choose a diagnostic CSV under 5 MB.');
      const {values,label}=diagnostics(await file.text());
      details.textContent=label;
      chart(details,values);
    }catch(e){details.textContent=String(e);}
    finally{input.disabled=false;}
  };
  card.append(result,caption,details);
  panel.append(card);
}

export function historyReport(records:[string,string][]) {
  const runs=records.flatMap(([file,text])=>{
    try {
      const [header,row]=text.trim().split(/\r?\n/).map(csv);
      const get=(name:string)=>row[header.indexOf(name)] ?? '';
      const sample=parseRun(text);
      const api=get('backend_active').toLowerCase();
      const gpu=get('gpu_driver'), game=get('game');
      const comparable=!!get('scene')&&!!get('settings')&&!!game&&!!gpu;
      const group=JSON.stringify([sample.context,sample.source,comparable?'matched':file]);
      return [{file,api,gpu,game,group,comparable,sample,release:get('perch_version'),allocated:get('allocated_mib_per_s')}];
    }catch{return [];}
  });
  const latest=runs[0];
  const matched=runs.filter(v=>v.group===latest?.group);
  const recent=(api:string)=>matched.filter(v=>v.api===api).slice(0,3).map(v=>v.sample);
  const a=recent('opengl'),b=recent('vulkan');
  let recommendation='';
  if (latest?.comparable && a.length===3 && b.length===3) {
    const gl=medianRun(a),vk=medianRun(b);
    const prefer=(best:Sample,other:Sample)=>best.p99<other.p99*.95 && best.low>=other.low*.98 && best.fps>=other.fps*.97;
    recommendation=prefer(vk,gl)?'vulkan':prefer(gl,vk)?'opengl':'tie';
  }
  const peers=matched.filter(r=>r.api===latest?.api);
  const prior=latest?.release?peers.find(r=>r.release && r.release!==latest.release)?.release:undefined;
  const previous=prior?peers.filter(r=>r.release===prior):[];
  const reference=previous.length>=3?previous.slice(0,3):peers.slice(1,4);
  const baseline=previous.length>=3?prior:'';
  const flags=reference.length===3?regressions(medianRun(reference.map(v=>v.sample)),latest.sample):[];
  let calibrated=0;
  if(latest?.comparable && peers.length>=3 && !flags.length && latest.sample.source==='Perch'){
    const typical=medianRun(peers.slice(0,3).map(v=>v.sample));
    const sustainable=Math.min(typical.fps*.9,typical.low,1000/typical.p99);
    calibrated=[240,165,144,120,60].find(v=>v<=sustainable)??0;
  }
  return {runs,recommendation,flags,baseline,calibrated,gl:a.length,vk:b.length};
}

function chart(panel:HTMLElement,values:number[]) {
  if(values.length<2)return;
  const canvas=document.createElement('canvas');
  canvas.width=900;canvas.height=150;canvas.style.width='100%';
  const ctx=canvas.getContext('2d'); if(!ctx)return;
  const peak=Math.max(16.7,values.reduce((a,b)=>Math.max(a,b),0));
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','Frame intervals, peak '+peak.toFixed(2)+' ms');
  ctx.fillStyle='#141820';ctx.fillRect(0,0,900,150);
  for(let i=0;i<900;i++){
    const start=Math.floor(values.length*i/900),end=Math.ceil(values.length*(i+1)/900);
    let value=0;
    for(let k=start;k<end;k++)value=Math.max(value,values[k]);
    const h=120*value/peak;
    ctx.fillStyle=value>50?'#ffbf6a':'#82d8c8';ctx.fillRect(i,150-h,1,h);
  }
  ctx.font='16px sans-serif';ctx.fillStyle='white';
  ctx.fillText('Frame time • peak '+peak.toFixed(2)+' ms • orange above 50 ms',12,20);
  panel.append(canvas);
}

export function diagnostics(text:string) {
  const [header,...lines]=text.trim().split(/\r?\n/);
  const cols=csv(header);
  if(header==='frame_ms'||header==='frame_ns'){
    parseRun(text);
    return {values:lines.map(v=>Number(v)/(header==='frame_ns'?1e6:1)),label:'Frame history'};
  }
  const rows=lines.map(csv);
  if(cols[0]==='slot'){
    const hot=rows.map(row=>({id:Number(row[0]),total:Number(row[3]),mean:Number(row[2]),slow:Number(row[5])}))
      .filter(v=>Number.isFinite(v.total) && Number.isFinite(v.mean)).sort((a,b)=>b.total-a.total).slice(0,5);
    return {values:[],label:'Most expensive widget submissions · '+hot.map(v=>'slot '+v.id+' · '+v.total+' ms total · '+v.mean+' µs mean'+(v.slow>0?' · '+v.slow+' above 100 µs':'')).join(' / ')};
  }
  if(cols[0]==='elapsed_ms' && cols.includes('used_heap_bytes')){
    const heap=rows.map(row=>positive(row[cols.indexOf('used_heap_bytes')])/1048576);
    return {values:[],label:'Heap · peak '+heap.reduce((a,b)=>Math.max(a,b),0).toFixed(1)+' MiB · change '+(heap[heap.length-1]-heap[0]).toFixed(1)+' MiB. A single run does not establish a memory leak.'};
  }
  throw Error('Select a frames, widgets or heap CSV.');
}
