const crypto = require('node:crypto');

// Tauri patches the first bundle token before NSIS packaging, then restores
// the unsigned build output. Compute the hash of the installed bytes in memory.
module.exports = function installedHash(bytes) {
  const marker = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK');
  const packaged = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_NSS');
  const offset = bytes.indexOf(marker);
  if (offset < 0) throw Error('Missing Tauri bundle marker. Verify the bundler before publishing.');
  return crypto.createHash('sha256')
    .update(bytes.subarray(0, offset))
    .update(packaged)
    .update(bytes.subarray(offset + marker.length))
    .digest('hex');
};
