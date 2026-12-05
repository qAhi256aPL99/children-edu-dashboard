#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const argv = process.argv.slice(2);
const value = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
const input = value('input') && path.resolve(value('input'));
const output = value('output') && path.resolve(value('output'));
if (!input || !output) throw new Error('Usage: restore.js --input <snapshot> --output <new-directory>');
if (fs.existsSync(output)) throw new Error(`Output already exists: ${output}`);
const verified = spawnSync(process.execPath, [path.join(__dirname, 'verify.js'), '--input', input], { stdio: 'inherit' });
if (verified.status !== 0) throw new Error(`Snapshot verification failed with status ${verified.status ?? 'unknown'}`);
fs.cpSync(path.join(input, 'payload'), output, { recursive: true, errorOnExist: true, force: false });
fs.writeFileSync(path.join(output, 'restore-receipt.json'), JSON.stringify({ schemaVersion: 1, project: 'dashboard', restoredAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
console.log(output);
