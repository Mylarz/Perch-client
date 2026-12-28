'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(file, 'utf8').trim();
const target = 'x86_64-pc-windows-msvc';
const output = path.join(root, 'src-tauri/resources/THIRD-PARTY-NOTICES.txt');

// Use the resolved normal dependency graph, including transitive dependencies.
// Extra entries are possible when Cargo unifies optional features.
function cargoPackages(metadata) {
  const {resolve, packages} = metadata;
  if (!resolve?.root) throw Error('Missing Cargo resolution for the Perch binary');
  const nodes = new Map(resolve.nodes.map(n => [n.id,n]));
  const queue = new Set([resolve.root]);
  for (const id of queue) {
    for (const dep of nodes.get(id).deps) {
      if (dep.dep_kinds.some(k => k.kind == null || k.kind === 'normal')) queue.add(dep.pkg);
    }
  }
  return packages.filter(p => p.id !== resolve.root && queue.has(p.id));
}

function npmPackages(root) {
  const result = [];
  const seen = new Set();
  function visit(base,name) {
    let dir = base;
    while (!fs.existsSync(path.join(dir,'node_modules',name,'package.json'))) {
      if (dir === root || path.dirname(dir) === dir) throw Error('Missing npm dependency ' + name);
      dir = path.dirname(dir);
    }
    const folder = path.join(dir,'node_modules',name);
    if (seen.has(folder)) return;
    seen.add(folder);
    const manifest_path = path.join(folder,'package.json');
    const pkg = JSON.parse(read(manifest_path));
    result.push({...pkg, manifest_path, npm:true});
    for (const child of Object.keys(pkg.dependencies || {})) visit(folder,child);
  }
  for (const name of Object.keys(JSON.parse(read(path.join(root,'package.json'))).dependencies)) visit(root,name);
  return result;
}

function assemble(packages, preface) {
  const index = [], texts = new Map(), review = [];
  for (const p of packages.sort((a,b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))) {
    const dir = path.dirname(p.manifest_path);
    const label = p.name + ' ' + p.version;
    const url = p.npm ? 'https://www.npmjs.com/package/' + p.name + '/v/' + p.version :
      'https://crates.io/api/v1/crates/' + p.name + '/' + p.version + '/download';
    const files = new Set();
    function scan(folder, all = false) {
      for (const item of fs.readdirSync(folder,{withFileTypes:true})) {
        const file = path.join(folder,item.name);
        if (!all && !/^(licen[cs]es?|notices?|copying|copyright|authors|unlicense|third[-_]party[-_]notices)([-_. ]|$)/i.test(item.name)) continue;
        if (item.isDirectory() && !all) scan(file,true);
        else if (item.isFile()) files.add(file);
      }
    }
    scan(dir);
    if (p.license_file) {
      const file = path.resolve(dir,p.license_file);
      if (file.startsWith(dir + path.sep) && fs.existsSync(file)) files.add(file);
    }
    const refs = [];
    let license = false;
    for (const file of files) {
      const content = read(file);
      if (!content || content.includes('\0')) continue;
      if (!texts.has(content)) texts.set(content,texts.size+1);
      refs.push('[' + texts.get(content) + ']');
      if (/licen[cs]e|copying|unlicense/i.test(path.basename(file)) &&
          !/\.spdx$/i.test(file) && content.length > 300) license = true;
    }
    // Tauri npm archives sometimes contain only SPDX metadata. Keep their attribution
    // and supply the license text independently of the installed API package.
    if (p.npm && ['@tauri-apps/api','@tauri-apps/plugin-dialog'].includes(p.name) &&
        p.license?.includes('Apache-2.0')) {
      const apache = read(path.join(root,'licenses/Apache-2.0.txt'));
      if (!texts.has(apache)) texts.set(apache,texts.size+1);
      refs.push('['+texts.get(apache)+']');
      license = true;
    }
    if (!license || !p.license || /(^|\s)(?:A?GPL|LGPL|MPL|EPL|CDDL|LicenseRef)/i.test(p.license)) review.push(label);
    index.push([label,p.license || 'See package',refs.join(' '),url].join('  '));
  }
  const body = Array.from(texts,([content,id]) => '[' + id + ']\n' + content).join('\n\n');
  return {review, text:preface + '\n\n' + index.join('\n') + '\n\n' + body + '\n'};
}

if (require.main === module) {
  const metadata = JSON.parse(execFileSync('cargo',['metadata','--format-version','1','--filter-platform',target,
    '--manifest-path','src-tauri/Cargo.toml'],{cwd:root,encoding:'utf8',maxBuffer:128*1024*1024}));
  const preface = [
    'Perch Client | PerchClient project | https://github.com/Mylarz/blossom-client-releases/issues',
    'Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.',
    'The MIT grant below covers the Perch Fabric mod and its Sodium companion only.',
    read(path.join(root,'mod/LICENSE')),
    'Fabric API (Apache-2.0) is nested in each mod. See LICENSE-fabric-api inside the Fabric API JAR.',
    'Hotwire and Sodium are separate projects. They are not included.',
    'Launcher dependencies, license references and source packages'
  ].join('\n\n');
  const {review,text} = assemble([...npmPackages(root), ...cargoPackages(metadata)],preface);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,text);
  fs.writeFileSync(path.join(root, 'src-tauri/target-notices-review.txt'), review.join('\n') + '\n');
  if (review.length) console.warn('Check source terms or missing license files before distribution:', review.join(', '));
}
module.exports = {cargoPackages,npmPackages,assemble};
