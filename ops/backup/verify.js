#!/usr/bin/env node
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const i = process.argv.indexOf('--input');
if (i < 0 || !process.argv[i + 1]) throw new Error('Usage: verify.js --input <directory>');
const input = path.resolve(process.argv[i + 1]);
const manifest = JSON.parse(fs.readFileSync(path.join(input, 'manifest.json'), 'utf8'));
if (manifest.schemaVersion !== 1 || manifest.project !== 'dashboard' || !Array.isArray(manifest.files)) throw new Error('Invalid dashboard backup manifest');
const expectedChecksums = manifest.files.map(file => `${file.sha256}  ${file.path}`).join('\n') + (manifest.files.length ? '\n' : '');
if (fs.readFileSync(path.join(input, 'checksums.sha256'), 'utf8') !== expectedChecksums) throw new Error('Checksum index does not match manifest');
for (const file of manifest.files) {
  const target = path.resolve(input, file.path);
  if (!target.startsWith(input + path.sep)) throw new Error(`Unsafe path: ${file.path}`);
  const data = fs.readFileSync(target);
  if (data.length !== file.bytes || crypto.createHash('sha256').update(data).digest('hex') !== file.sha256) throw new Error(`Checksum mismatch: ${file.path}`);
}
console.log(`Verified dashboard snapshot with ${manifest.files.length} files`);
