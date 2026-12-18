const fs = require('node:fs');
const path = require('node:path');

const { bundle } = require('../src-tauri/tauri.conf.json');

for (const resource of bundle.resources.filter(file => file.endsWith('.jar'))) {
  const jarPath = path.resolve(__dirname, '..', 'src-tauri', resource);
  if (!fs.existsSync(jarPath)) {
    console.error(`Required Fabric mod JAR is missing: ${jarPath}`);
    process.exit(1);
  }

  const stat = fs.statSync(jarPath);
  if (!stat.isFile() || stat.size < 4) {
    console.error('Required Fabric mod JAR is empty or invalid');
    process.exit(1);
  }

  const fd = fs.openSync(jarPath, 'r');
  const signature = Buffer.alloc(4);
  try {
    fs.readSync(fd, signature, 0, signature.length, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
    console.error('Required Fabric mod artifact is not a ZIP/JAR file');
    process.exit(1);
  }

  console.log(`Verified required mod JAR (${stat.size} bytes)`);
}
