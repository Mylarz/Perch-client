// Copies exactly one Tauri NSIS installer from the known Cargo target output.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TARGET_DIR = path.resolve(
  ROOT,
  process.env.CARGO_TARGET_DIR || path.join('src-tauri', 'target')
);
const TARGET_TRIPLE = process.argv[2]
  || process.env.TAURI_ENV_TARGET_TRIPLE
  || process.env.CARGO_BUILD_TARGET
  || null;
const RELEASES_DIR = path.join(ROOT, 'releases');

function getBundleDirectories() {
  const relative = path.join('release', 'bundle', 'nsis');
  if (TARGET_TRIPLE) {
    return [
      path.join(TARGET_DIR, TARGET_TRIPLE, relative),
      path.join(TARGET_DIR, relative),
    ];
  }
  return [path.join(TARGET_DIR, relative)];
}

function run() {
  const bundleDirs = getBundleDirectories().filter(directory => fs.existsSync(directory));
  if (bundleDirs.length === 0) {
    throw new Error(
      'Tauri NSIS output directory not found. Expected one of:\n' +
      getBundleDirectories().join('\n')
    );
  }

  const installers = bundleDirs.flatMap(directory =>
    fs.readdirSync(directory)
      .filter(file => file.endsWith('-setup.exe'))
      .map(file => path.join(directory, file))
  );

  if (installers.length !== 1) {
    throw new Error(`Expected exactly one NSIS installer, found ${installers.length}:\n${installers.join('\n')}`);
  }

  const source = installers[0];
  const stat = fs.statSync(source);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Installer is empty or invalid: ${source}`);
  }

  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  const destination = path.join(RELEASES_DIR, path.basename(source));
  fs.copyFileSync(source, destination);

  const sizeMb = (fs.statSync(destination).size / 1024 / 1024).toFixed(1);
  console.log(`Copied ${path.basename(source)} (${sizeMb} MB) to releases/`);
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
