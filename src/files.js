import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { FILES_DIR } from './config.js';
import { Oops } from './layout.js';

const memory = (mb, files) => multer({
  storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: mb * 1024 * 1024, files },
});
/** An upload that breaks off half way is the network's fault, not the portal's. Limits keep their own words, see app.js. */
const whole = (read) => (req, res, next) => read(req, res, (e) => next(!e || e instanceof multer.MulterError ? e : new Oops('The file did not arrive completely, so nothing was uploaded. Check the internet and try again.')));
export const uploadDocs = whole(memory(10, 5).array('files', 5));
export const uploadPhotos = whole(memory(8, 6).array('files', 6));
export const uploadSheet = whole(memory(3, 1).single('file'));
export const uploadBackup = whole(memory(100, 1).single('file'));

/** Look at the actual bytes, not the file name. */
export function sniff(b) {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 3) return 'office';
  return null;
}
export const DOC_EXT = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.docx': 'office', '.xlsx': 'office',
};
export const docAllowed = (f) => DOC_EXT[path.extname(f.originalname).toLowerCase()] === sniff(f.buffer);
export const cleanName = (s) => s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._()-]/gu, '_').replace(/^\.+/, '').slice(-120) || 'file';

/** Room on the server's disk, in bytes. */
export const room = () => { const s = fs.statfsSync(FILES_DIR); return { free: s.bavail * s.bsize, all: s.blocks * s.bsize }; };
// Uploads stop while there is still room to write attendance. A full disk would stop everything.
const SPARE = 60 * 1024 * 1024;

export function store(buffer) {
  if (room().free - buffer.length < SPARE) throw new Oops('The portal is almost out of storage, so nothing was uploaded. Tell the ANO. Everything else still works.', 507);
  const name = crypto.randomUUID();
  fs.writeFileSync(path.join(FILES_DIR, name), buffer, { flag: 'wx' });
  return name;
}
export const filePath = (stored) => path.join(FILES_DIR, path.basename(stored));
/** The path of a stored file that someone wants to open. A record whose file is gone is a fault of the portal. */
export function openFile(stored) {
  if (!fs.existsSync(filePath(stored))) throw new Oops('This file is missing on the server.', 500);
  return filePath(stored);
}
export const removeFiles = (names) => { for (const n of names) fs.rmSync(filePath(n), { force: true }); };
