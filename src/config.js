import path from 'node:path';
import fs from 'node:fs';

export const TIME_ZONE = 'Asia/Kolkata';
// Railway names the folder of its lasting storage here. Everything outside that folder is lost at each update.
export const LASTING_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
export const ON_RAILWAY = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
export const DATA_DIR = path.resolve(process.env.DATA_DIR || LASTING_DIR || 'data');
export const FILES_DIR = path.join(DATA_DIR, 'files');
// Bump this, and add a step to upgrade() in db.js, when a table changes shape.
export const DB_VERSION = 2;
/** Which version of the code this is: the commit on Railway, or the number in package.json. */
export const APP_VERSION = process.env.RAILWAY_GIT_COMMIT_SHA || JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
export const PORT = Number(process.env.PORT || 3000);
// The demo lets visitors in without a password, so it only works in a folder named for it.
export const DEMO = process.env.DEMO === '1' && DATA_DIR.endsWith('demo');
// Set HTTPS=1 when the site is served over https, so login cookies are https-only.
export const HTTPS = process.env.HTTPS === '1';
// Set TRUST_PROXY=1 when running behind nginx, Caddy or a hosting provider's proxy.
export const TRUST_PROXY = process.env.TRUST_PROXY === '1';

// A secret the owner of the server types on the host's own page. It opens /setup once, see src/routes/setup.js.
export const SETUP_KEY = (process.env.SETUP_KEY || '').trim();

/** Whom to tell when something breaks. Set on the host's own page, never in the code, because the code is public. */
const contact = (process.env.SUPPORT_CONTACT || '').split(/[,;\n]/).map((x) => x.trim());
export const SUPPORT = {
  name: (process.env.SUPPORT_NAME || '').trim().slice(0, 60),
  email: contact.find((x) => /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(x)) || '',
  phone: contact.find((x) => /^\+?[\d ()-]{7,20}$/.test(x)) || '',
};

fs.mkdirSync(FILES_DIR, { recursive: true });
