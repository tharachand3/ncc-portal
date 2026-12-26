import path from 'node:path';
import fs from 'node:fs';

export const TIME_ZONE = 'Asia/Kolkata';
// Railway names the folder of its lasting storage here. Everything outside that folder is lost at each update.
export const LASTING_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
export const ON_RAILWAY = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
export const DATA_DIR = path.resolve(process.env.DATA_DIR || LASTING_DIR || 'data');
export const FILES_DIR = path.join(DATA_DIR, 'files');
export const PORT = Number(process.env.PORT || 3000);
// The demo lets visitors in without a password, so it only works in a folder named for it.
export const DEMO = process.env.DEMO === '1' && DATA_DIR.endsWith('demo');
// Set HTTPS=1 when the site is served over https, so login cookies are https-only.
export const HTTPS = process.env.HTTPS === '1';
// Set TRUST_PROXY=1 when running behind nginx, Caddy or a hosting provider's proxy.
export const TRUST_PROXY = process.env.TRUST_PROXY === '1';

// A secret the owner of the server types on the host's own page. It opens /setup once, see src/routes/setup.js.
export const SETUP_KEY = (process.env.SETUP_KEY || '').trim();

fs.mkdirSync(FILES_DIR, { recursive: true });
