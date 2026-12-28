const fs = require('node:fs');
const {jdk} = require('./build-tools.cjs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {buildCompanion, nestCompanion} = require('./build-sodium.cjs');
const root = path.resolve(__dirname, '..');
const modDir = path.join(root, 'mod');
const propertiesPath = path.join(modDir, 'gradle.properties');

function readProperty(name) {
  const line = fs.readFileSync(propertiesPath, 'utf8')
    .split(/\r?\n/)
    .find(entry => entry.trim().startsWith(name + '='));
  if (!line) throw new Error(`Missing ${name} in mod/gradle.properties`);
  return line.slice(line.indexOf('=') + 1).trim();
}

function assertJar(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`Gradle did not produce the expected JAR: ${filePath}`);
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size < 4) throw new Error('Built mod JAR is missing or empty');

  const fd = fs.openSync(filePath, 'r');
  const signature = Buffer.alloc(4);
  try {
    fs.readSync(fd, signature, 0, signature.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
    throw new Error('Built mod artifact is not a ZIP/JAR file');
  }
}

const targets = {
  '1.21.6': '0.128.2+1.21.6',
  '1.21.7': '0.129.0+1.21.7',
  '1.21.8': '0.136.1+1.21.8',
  '1.21.9': '0.134.1+1.21.9',
  '1.21.10': '0.138.4+1.21.10',
  '1.21.11': '0.141.7+1.21.11',
  '26.3': '0.170.0+26.3',
  '26.4': '0.169.4+26.4',
  '26.4.1': '0.170.1+26.4.1',
  '26.2': '0.153.0+26.2',
  '26.1.1': '0.145.4+26.1.1',
  '26.1': '0.145.0+26.1',
  [readProperty('minecraft_version')]: readProperty('fabric_version'),
};

function build(minecraft, api, companion, refresh = false) {
  const gradleCommand = process.platform === 'win32' ? 'gradle.bat' : 'gradle';
  console.log(`Building Perch for Fabric ${minecraft}`);

  const result = spawnSync(gradleCommand, ['build', ...(process.env.PERCH_VERIFY_HUD==='1'?['verifyPerchHud']:[]), '--rerun-tasks', '--stacktrace', ...(refresh ? ['--refresh-dependencies', '--info'] : []),
    '-Pminecraft_version=' + minecraft, '-Pfabric_version=' + api], {
    cwd: modDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) throw new Error(`Could not start Gradle: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`Gradle build for Minecraft ${minecraft} failed with exit status ${result.status ?? 'unknown'}`);
  }

  const archiveName = readProperty('archives_base_name');
  const version = readProperty('mod_version');
  const builtJar = path.join(modDir, 'build', 'libs', `${archiveName}-${version}.jar`);
  assertJar(builtJar);
  const listing = spawnSync(jdk().jar, ['tf', builtJar], { encoding: 'utf8' });
  if (listing.status !== 0) throw new Error('Unable to inspect the mod with the JDK jar tool');
  const entries = listing.stdout.split(/\r?\n/);
  for (const required of ['LICENSE_' + archiveName, 'fabric.mod.json', 'com/perch/client/PerchClient.class',
    'perch.mixins.json', 'assets/perch-client/icon.png', 'assets/perch-client/lang/en_us.json',
    'assets/perch-client/lang/de_de.json', 'assets/perch/textures/gui/studio.png', 'assets/perch/textures/gui/studio.png.mcmeta', 'LICENSE-Inter.txt',
    'com/perch/client/gui/PerchMenuScreen.class', 'com/perch/client/gui/HotwirePanel.class']) {
    if (!entries.includes(required)) throw new Error('Missing mod entry: ' + required);
  }
  if (entries.some(entry => /^(net\/minecraft|assets\/minecraft|data\/minecraft)\//.test(entry) ||
      (/\.jar$/i.test(entry) && entry !== 'META-INF/jars/fabric-api-' + api + '.jar')))
    throw Error('Unexpected game content or bundled dependency in ' + builtJar);
  if (entries.some(entry => /(^|\/)dev\/moon\/hotwire\/|hotwire[^/]*\.jar$/i.test(entry))) {
    throw new Error('Hotwire must remain player-installed. Remove bundled Hotwire files.');
  }
  if (!entries.some(entry => /^META-INF\/jars\/fabric-api-.*\.jar$/.test(entry))) {
    throw new Error('Bundled mod is missing Fabric API');
  }

  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'perch-'));
  try {
    const nested = 'META-INF/jars/fabric-api-' + api + '.jar';
    const extract = spawnSync(jdk().jar, ['xf', builtJar, 'fabric.mod.json', nested], { cwd: temp });
    if (extract.status !== 0) throw new Error('Unable to read Fabric metadata');
    const license = spawnSync(jdk().jar, ['xf', nested, 'LICENSE-fabric-api'], { cwd: temp });
    if (license.status !== 0 || !fs.readFileSync(path.join(temp,'LICENSE-fabric-api'),'utf8').includes('Apache License'))
      throw Error('Missing Fabric API license for ' + minecraft);
    const manifest = JSON.parse(fs.readFileSync(path.join(temp, 'fabric.mod.json'), 'utf8'));
    if (manifest.id !== 'perch-client' || !manifest.entrypoints?.client?.includes('com.perch.client.PerchClient') ||
        !manifest.mixins?.includes('perch.mixins.json') || !entries.includes(manifest.icon)) {
      throw Error('Perch identity or resources missing for ' + minecraft);
    }
    if (manifest.depends.minecraft !== minecraft ||
        manifest.depends.java !== (minecraft.startsWith('1.21.') ? '>=21' : '>=25') ||
        !manifest.jars?.some(({ file }) => file === 'META-INF/jars/fabric-api-' + api + '.jar' && entries.includes(file))) {
      throw new Error('Incorrect game or Fabric API in JAR for ' + minecraft);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const resourceDir = path.join(root, 'src-tauri', 'resources');
  const filename = minecraft === readProperty('minecraft_version')
    ? 'perch-client-mod.jar' : `perch-${minecraft}.jar`;
  const resourceJar = path.join(resourceDir, filename);
  fs.mkdirSync(resourceDir, { recursive: true });
  fs.copyFileSync(builtJar, resourceJar);
  const work = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'perch-package-'));
  try { nestCompanion(resourceJar, companion, work); }
  finally { fs.rmSync(work, {recursive:true, force:true}); }
  assertJar(resourceJar);

  console.log(`Mod build succeeded: ${path.relative(root, resourceJar)} (${fs.statSync(resourceJar).size} bytes)`);
}

try {
  const [mode, mc, option, ...extra] = process.argv.slice(2);
  if (mode === '--api' && !option && extra.length === 0) {
    if (!Object.hasOwn(targets, mc)) throw new Error('Unsupported Fabric target');
    console.log(targets[mc]);
  } else {
    const single = mode === '--target' && Object.hasOwn(targets, mc) &&
      (option === undefined || option === '--refresh-dependencies') && extra.length === 0;
    if (mode !== undefined && !single) {
      throw Error('Usage: node scripts/build-mod.cjs [--api <version> | --target <version> [--refresh-dependencies]]');
    }
    const selected = single ? [[mc, targets[mc]]] : Object.entries(targets);
    const companion = path.join(modDir, 'build', 'companion', 'perch-sodium.jar');
    buildCompanion(companion);
    for (const [version, api] of selected) build(version, api, companion, option === '--refresh-dependencies');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
