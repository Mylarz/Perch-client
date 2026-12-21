// Wrap the single Tauri NSIS payload in the Windows desktop setup UI.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'installer');
const config = require('../src-tauri/tauri.conf.json');
const framework = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const wpf = path.join(framework, 'WPF');
const target = process.argv[2] === '--check-ui' ? root : require('./build-tools.cjs').targetDir(root);
const release = path.join(target, process.argv[2] || process.env.CARGO_BUILD_TARGET || '', 'release');
const bundle = path.join(release, 'bundle', 'nsis');
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const checkOnly = process.argv[2] === '--check-ui';
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'perch-setup-'));
try {
  const files = [];
  const output = path.join(temp, 'Perch-setup.exe');
  const generated = path.join(temp, 'Package.cs');
  const args = ['/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    '/out:' + output, '/win32icon:' + path.join(root,'src-tauri/icons/icon.ico'),
    '/resource:' + path.join(source,'Window.xaml') + ',Window.xaml',
    '/r:System.Xaml.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    ...['WindowsBase','PresentationCore','PresentationFramework'].map(name => '/r:' + path.join(wpf,name + '.dll'))];
  let payload;
  if (!checkOnly) {
    const matches = fs.readdirSync(bundle).filter(name => name.endsWith('-setup.exe'));
    if (matches.length !== 1) throw Error('Expected one freshly built NSIS package');
    payload = path.join(bundle, matches[0]);
    args.push('/resource:' + payload + ',Package');
    files.push('perch-client.exe|' + require('./installed-hash.cjs')(fs.readFileSync(path.join(release,'perch-client.exe'))));
    for (const resource of config.bundle.resources) {
      if (resource !== 'resources/THIRD-PARTY-NOTICES.txt' && !/^resources\/[\w.-]+\.jar$/.test(resource)) throw Error('Unexpected resource ' + resource);
      files.push(resource + '|' + digest(path.join(root,'src-tauri',resource)));
    }
  }
  if (!/^\d+\.\d+\.\d+$/.test(config.version)) throw Error('Expected a numeric Perch version');
  fs.writeFileSync(generated, 'internal static class Package {\n' +
    ' public const string Version = "' + config.version + '";\n' +
    ' public const string Digest = "' + (payload ? digest(payload) : '') + '";\n' +
    ' public static readonly string[] Files = new string[]{' + files.map(f => JSON.stringify(f)).join(',') + '};\n}');
  execFileSync(path.join(framework, 'csc.exe'), [...args, generated, path.join(source,'Setup.cs')], {stdio:'inherit'});
  const preview = path.join(temp,'Setup.png');
  execFileSync(output, ['--check-ui',preview], {stdio:'inherit',timeout:30000});
  if (fs.statSync(preview).size < 5000) throw Error('Blank setup window');
  if (process.env.RUNNER_TEMP) fs.copyFileSync(preview, path.join(process.env.RUNNER_TEMP,'Perch-Setup.png'));
  if (!checkOnly) {
    const staged = payload + '.new';
    fs.copyFileSync(output,staged);
    fs.renameSync(staged,payload);
    console.log('Packaged Perch Setup',digest(payload));
  }
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
