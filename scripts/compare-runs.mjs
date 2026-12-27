import { readFileSync, statSync } from 'node:fs';
import { parseRun, medianRun, regressions } from '../src/benchmarks.ts';

const args = process.argv.slice(2);
const split = args.indexOf('--');
function load(files) {
  if (files.length < 1 || files.length > 3) throw Error('Use 1 to 3 files per side.');
  return medianRun(files.map(path => {
    if (statSync(path).size > 32000000) throw Error('File exceeds 32 MB');
    return parseRun(readFileSync(path,'utf8'));
  }));
}
try {
  if (split < 1 || args.length !== 2*split+1) throw Error('Use equal groups, e.g. node scripts/compare-runs.mjs before.csv -- after.csv');
  const baseline = load(args.slice(0,split));
  const candidate = load(args.slice(split+1));
  const flags = regressions(baseline,candidate);
  console.log(JSON.stringify({baseline,candidate,flags},null,2));
  if (flags.length) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
