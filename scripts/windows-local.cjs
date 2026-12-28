'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const gradle='9.5.1';
const digest='bafc141b619ad6350fd975fc903156dd5c151998cc8b058e8c1044ab5f7b031f';
function run(name,args,capture=false){
  return execFileSync(name,args,{cwd:root,encoding:'utf8',stdio:capture?'pipe':'inherit'});
}
function verified(file){
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')===digest;
}
function prepareGradle(){
  const cache=path.join(process.env.LOCALAPPDATA,'PerchBuild');
  const folder='gradle-'+gradle;
  const bin=path.join(cache,folder,'bin');
  fs.mkdirSync(cache,{recursive:true});
  if(!fs.existsSync(path.join(bin,'gradle.bat'))){
    const temp=fs.mkdtempSync(path.join(cache,'prepare-'));
    const zip=path.join(temp,folder+'.zip');
    try{
      console.log('Downloading Gradle '+gradle+' from services.gradle.org for local builds.');
      run('curl.exe',['--fail','--location','--retry','2','--proto','=https','--proto-redir','=https','--output',zip,
        'https://services.gradle.org/distributions/'+folder+'-bin.zip']);
      if(!verified(zip))throw Error('Gradle checksum mismatch. Stopped before extraction.');
      run('tar.exe',['-xf',zip,'-C',temp]);
      fs.renameSync(path.join(temp,folder),path.join(cache,folder));
    }finally{fs.rmSync(temp,{recursive:true,force:true});}
  }
  process.env.PATH=bin+';'+process.env.PATH;
}
function check(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Use Windows x64 with Node 24 x64.');
  const issues=[];
  if(Number(process.versions.node.split('.')[0])!==24)issues.push('Install Node.js 24 x64 with npm.');
  try{
    const {findJdk}=require('./build-tools.cjs');
    const base=path.join(process.env.ProgramFiles || 'C:\\Program Files','Eclipse Adoptium');
    const homes=[process.env.JAVA_HOME,''];
    if(fs.existsSync(base))homes.push(...fs.readdirSync(base).filter(x=>/^jdk-25[.+-]/.test(x)).map(x=>path.join(base,x)));
    let jdk;
    for(const home of homes){
      try{
        const candidate=findJdk(home);
        if(/^javac 25[.\s]/m.test(run(candidate.javac,['-version'],true))){jdk=candidate;break;}
      }catch{ /* Try the next JDK. */ }
    }
    if(!jdk)throw Error('Missing JDK 25');
    process.env.JAVA_HOME=path.dirname(path.dirname(jdk.javac));
    process.env.PATH=path.join(process.env.JAVA_HOME,'bin')+';'+process.env.PATH;
  }catch{issues.push('Install JDK 25 and set JAVA_HOME to the JDK folder.');}
  try{
    run('cargo',['--version'],true);
    if(!run('rustc',['-vV'],true).includes('host: x86_64-pc-windows-msvc'))throw Error();
  }catch{issues.push('Install Rust with rustup and select stable-x86_64-pc-windows-msvc.');}
  const vswhere=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Microsoft Visual Studio','Installer','vswhere.exe');
  const tools=spawnSync(vswhere,['-latest','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'],{encoding:'utf8'});
  if(!tools.stdout?.trim() && spawnSync('where.exe',['cl.exe']).status!==0)
    issues.push('Install Visual Studio Build Tools with Desktop development with C++ and Windows SDK.');
  if(!fs.existsSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')))
    issues.push('Install the .NET Framework 4.x desktop runtime.');
  for(const name of ['curl.exe','tar.exe','npm.cmd'])if(spawnSync('where.exe',[name]).status!==0)issues.push('Missing '+name+' on PATH.');
  if(issues.length)throw Error(issues.join('\n'));
}
function main(){
  check();
  prepareGradle();
  console.log('Building the 13 game targets and Windows setup. Keep this window open.');
  run(process.env.ComSpec||'cmd.exe',['/d','/c','npm run build:windows:local']);
  console.log('Local build completed. The output folder contains the setup file, checksum and unpacked application.');
  spawnSync('explorer.exe',[path.join(root,'releases')],{timeout:3000});
}
module.exports={verified,check};
if(require.main===module){
  try{main();}catch(e){console.error(e.message);process.exitCode=1;}
}
