// Copies the database and all files to backups/ inside the data folder. Safe while the portal is running.
// The ANO can do the same, and download a copy, in Settings, Backups.
import { backup } from '../src/db.js';
import { folder } from '../src/backups.js';

console.log(`Backup saved in ${folder(backup('asked'))}\nIt holds private cadet records. Keep it somewhere safe.`);
