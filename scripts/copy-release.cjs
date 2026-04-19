// Copies the built NSIS installer into ./releases/ after tauri build
const fs = require('fs');
const path = require('path');

const BUNDLE_DIR = path.join(
  process.env.USERPROFILE || process.env.HOME,
  'AppData', 'Local', 'blossom-client', 'target', 'release', 'bundle', 'nsis'
);

const RELEASES_DIR = path.join(__dirname, '..', 'releases');

function run() {
  if (!fs.existsSync(BUNDLE_DIR)) {
    console.error('Bundle directory not found:', BUNDLE_DIR);
    console.error('Run "npm run tauri build" first.');
    process.exit(1);
  }

  const installers = fs.readdirSync(BUNDLE_DIR).filter(f => f.endsWith('-setup.exe'));
  if (installers.length === 0) {
    console.error('No installer found in', BUNDLE_DIR);
    process.exit(1);
  }

  fs.mkdirSync(RELEASES_DIR, { recursive: true });

  for (const file of installers) {
    const src = path.join(BUNDLE_DIR, file);
    const dest = path.join(RELEASES_DIR, file);
    fs.copyFileSync(src, dest);
    const sizeMB = (fs.statSync(dest).size / 1024 / 1024).toFixed(1);
    console.log(`✓ ${file} (${sizeMB} MB) → releases/`);
  }
}

run();
