type Sample = { fps: number; low: number; tail: number; p50: number; p99: number };

function positive(value: string) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) throw new Error('Expected positive frame measurements.');
  return num;
}

export function parseRun(text: string): Sample {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const fields = header.split(',');
  if (fields.includes('avg_fps') && lines.length === 1) {
    const row = lines[0].split(',');
    const read = (key: string) => positive(row[fields.indexOf(key)]);
    return {fps:read('avg_fps'),low:read('low_1'),tail:read('low_0_1'),p50:read('p50_ms'),p99:read('p99_ms')};
  }
  if (!['frame_ns','frame_ms'].includes(header) || !lines.length || lines.length > 240000)
    throw new Error('Choose a Perch summary or a single frame_ms or frame_ns column.');
  const scale = header === 'frame_ns' ? 1e6 : 1;
  const frames = lines.map(value => positive(value) / scale).sort((a,b) => a-b);
  function rate(n: number) {
    let ms = 0;
    for (let i=frames.length-n;i<frames.length;i++) ms += frames[i];
    return 1000*n/ms;
  }
  return { fps:rate(frames.length),low:rate(Math.ceil(frames.length/100)),tail:rate(Math.ceil(frames.length/1000)),
    p50:frames[Math.ceil(frames.length/2)-1],p99:frames[Math.ceil(frames.length*.99)-1] };
}

export function medianRun(runs: Sample[]): Sample {
  if (!runs.length) throw new Error('Choose a run first.');
  function middle(key: keyof Sample) {
    const sorted = runs.map(run => run[key]).sort((a,b) => a-b);
    return (sorted[Math.floor((runs.length-1)/2)]+sorted[Math.floor(runs.length/2)])/2;
  }
  return {fps:middle('fps'),low:middle('low'),tail:middle('tail'),p50:middle('p50'),p99:middle('p99')};
}

export function compareRuns(panel: HTMLElement) {
  const card = document.createElement('details');
  card.className = 'perch-tuning benchmark-files';
  card.innerHTML = '<summary>Compare benchmark runs</summary><p>Choose up to three CSVs per side for the same scene. Use one Perch summary per run or a single frame_ms or frame_ns column from an external recorder. Files stay local.</p>';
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
        if (files.length > 3 || files.some(f => f.size > 5_000_000))
          throw new Error('Select up to three files of 5 MB or less each.');
        const runs: Sample[] = [];
        for (const file of files) runs.push(parseRun(await file.text()));
        const m = samples[i] = medianRun(runs);
        line.textContent = runs.length + ' run(s) · Median ' + m.fps.toFixed(2) + ' FPS · 1% low ' + m.low.toFixed(2)
          + ' · 0.1% low ' + m.tail.toFixed(2) + ' · P50 ' + m.p50.toFixed(2) + ' ms · P99 ' + m.p99.toFixed(2) + ' ms';
        const [base,next] = samples;
        if (base && next) result.textContent = 'FPS cost ' + (100*(base.fps-next.fps)/base.fps).toFixed(2)
          + '% · P99 change ' + (next.p99-base.p99).toFixed(2) + ' ms. Negative values favor the candidate.';
      } catch (e) { line.textContent = String(e); }
      finally { input.disabled = false; }
    };
  });
  card.append(result);
  panel.append(card);
}
