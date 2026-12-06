#!/usr/bin/env node
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const argv = process.argv.slice(2);
const value = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
const outputArg = value('output');
if (!outputArg) throw new Error('Usage: export.js --output <directory> [--custom-dir <directory>] [--env-file <file>] [--config <file>]');
const output = path.resolve(outputArg);
const payload = path.join(output, 'payload');
if (fs.existsSync(output)) throw new Error(`Output already exists: ${output}`);
fs.mkdirSync(payload, { recursive: true, mode: 0o700 });
const files = [];
function copyFile(source, name) {
  const target = path.join(payload, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  const data = fs.readFileSync(target);
  files.push({ path: `payload/${name.replaceAll('\\', '/')}`, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') });
}
const customDir = value('custom-dir');
if (customDir) for (const entry of fs.readdirSync(customDir, { withFileTypes: true })) if (entry.isFile()) copyFile(path.join(customDir, entry.name), `custom/${entry.name}`);
const envFile = value('env-file');
if (envFile) copyFile(envFile, 'dashboard.env');
const configFile = value('config');
if (configFile) copyFile(configFile, 'config.json');
const manifest = { schemaVersion: 1, project: 'dashboard', createdAt: new Date().toISOString(), gitCommit: process.env.GIT_COMMIT || 'unknown', files };
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
fs.writeFileSync(path.join(output, 'checksums.sha256'), files.map(file => `${file.sha256}  ${file.path}`).join('\n') + (files.length ? '\n' : ''), { mode: 0o600 });
console.log(output);
