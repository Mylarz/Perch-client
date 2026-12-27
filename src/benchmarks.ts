type Sample = { source:string; gpu?:number; dropped?:number; heap?:number; startup?:number; stalls?:number; fps: number; low: number; tail: number; p50: number; p99: number };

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
    return {source: row[fields.indexOf('jfr')]==='true' ? 'JFR' : 'frames',
      heap:optional('peak_heap_mib'), startup:optional('startup_ms'), stalls:optional('stalls_50ms'),fps:read('avg_fps'),low:read('low_1'),tail:read('low_0_1'),p50:read('p50_ms'),p99:read('p99_ms')};
  }
  if (!lines.length || lines.length > 240000) throw new Error('Expected 1 to 240000 frames.');
  let source = 'frames';
  let gpu: number | undefined, dropped: number | undefined;
  let frames: number[];
  const interval = fields.findIndex(v => ['msbetweenpresents','frametime'].includes(v.toLowerCase()));
  if (interval >= 0) {
    source = fields[interval].toLowerCase();
    const indexes = ['ProcessID','SwapChainAddress'].map(k => fields.findIndex(f => f.toLowerCase()===k.toLowerCase()));
    if (indexes.includes(-1)) throw new Error('Missing PresentMon process or swap chain.');
    const gpuIndex = fields.findIndex(f => /^(msGPUActive|GPUTime)$/i.test(f));
    const dropIndex = fields.findIndex(f => /^Dropped$/i.test(f));
    const groups = new Map<string,{values:number[],gpu:number[],drops:number}>();
    for (const line of lines) {
      const row = csv(line);
      if (row.length !== fields.length) throw new Error('Incomplete PresentMon row.');
      const id = indexes.map(i => row[i]).join('/');
      let group = groups.get(id);
      if (!group) {
        if (groups.size >= 256) throw new Error('Filter to the Minecraft process first.');
        group = {values:[],gpu:[],drops:0};
        groups.set(id,group);
      }
      if (!row[interval] || /^(NA|N\/A|0(\.0+)?)$/i.test(row[interval])) continue;
      group.values.push(positive(row[interval]));
      if (Number(row[gpuIndex]) > 0) group.gpu.push(positive(row[gpuIndex]));
      if (row[dropIndex] === '1') group.drops++;
    }
    const sorted = [...groups.values()].sort((a,b) => b.values.length-a.values.length);
    const group = sorted[0];
    frames = group.values;
    if (!frames.length || sorted[1]?.values.length >= frames.length/2)
      throw new Error('Select one active process and swap chain.');
    if (group.gpu.length) gpu = group.gpu.sort((a,b)=>a-b)[Math.floor((group.gpu.length-1)/2)];
    if (dropIndex >= 0) dropped = group.drops;
  } else {
    if (!['frame_ns','frame_ms'].includes(header)) throw new Error('Choose a Perch, PresentMon or frame interval CSV.');
    const scale = header === 'frame_ns' ? 1e6 : 1;
    frames = lines.map(value => positive(value) / scale);
  }
  frames.sort((a,b)=>a-b);
  function rate(n: number) {
    let ms = 0;
    for (let i=frames.length-n;i<frames.length;i++) ms += frames[i];
    return 1000*n/ms;
  }
  return { source,gpu,dropped,stalls:frames.filter(v=>v>50).length, fps:rate(frames.length),low:rate(Math.ceil(frames.length/100)),tail:rate(Math.ceil(frames.length/1000)),
    p50:frames[Math.ceil(frames.length/2)-1],p99:frames[Math.ceil(frames.length*.99)-1] };
}

export function medianRun(runs: Sample[]): Sample {
  if (!runs.length) throw new Error('Choose a run first.');
  const source = runs[0].source;
  if (runs.some(v=>v.source!==source)) throw new Error('Use one measurement method per comparison.');
  function middle(key: Exclude<keyof Sample,'source'>) {
    const sorted = runs.map(run => run[key]!).sort((a,b) => a-b);
    return (sorted[Math.floor((runs.length-1)/2)]+sorted[Math.floor(runs.length/2)])/2;
  }
  const optional = (k:Exclude<keyof Sample,'source'>) => runs.every(v=>v[k]!=null) ? middle(k) : undefined;
  return {source,gpu:optional('gpu'),dropped:optional('dropped'),heap:optional('heap'),startup:optional('startup'),stalls:optional('stalls'),fps:middle('fps'),low:middle('low'),tail:middle('tail'),p50:middle('p50'),p99:middle('p99')};
}

export function regressions(base: Sample, next: Sample) {
  if (base.source !== next.source) throw new Error('Match capture methods on both sides.');
  const flags:string[] = [];
  if (next.fps < base.fps*.97) flags.push('average FPS');
  if (next.low < base.low*.95) flags.push('1% low');
  if (next.p99 > base.p99*1.05) flags.push('P99');
  if (next.heap!=null && base.heap!=null && next.heap-base.heap>100) flags.push('heap');
  if (next.startup!=null && base.startup!=null && next.startup-base.startup>500) flags.push('startup');
  if (next.stalls!=null && base.stalls!=null && next.stalls-base.stalls>=2) flags.push('frames over 50 ms');
  return flags;
}

export function compareRuns(panel: HTMLElement) {
  const card = document.createElement('details');
  card.className = 'perch-tuning benchmark-files';
  card.innerHTML = '<summary>Compare benchmark runs</summary><p>Choose up to three CSVs per side for the same scene. Use Perch summaries, single frame_ms or frame_ns columns, or PresentMon CSVs filtered to Minecraft. PresentMon uses the busiest swap chain and application intervals. Files stay local.</p>';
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
          + (m.gpu==null?'':' · GPU median '+m.gpu.toFixed(2)+' ms')
          + (m.dropped==null?'':' · Dropped '+m.dropped)
          + (m.stalls==null?'':' · Over 50 ms '+m.stalls);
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
  card.append(result);
  panel.append(card);
}
