// Safe to run while the portal is running. Copies the database and all files to backups/.
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../src/db.js';
import { FILES_DIR } from '../src/config.js';

const dir = path.resolve('backups', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(dir, { recursive: true });
run('VACUUM INTO ?', path.join(dir, 'ncc.db'));
fs.cpSync(FILES_DIR, path.join(dir, 'files'), { recursive: true });
console.log(`Backup saved in ${dir}\nIt holds private cadet records. Keep it somewhere safe.`);
