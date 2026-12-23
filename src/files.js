import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { FILES_DIR } from './config.js';

const memory = (mb, files) => multer({
  storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: mb * 1024 * 1024, files },
});
export const uploadDocs = memory(10, 5).array('files', 5);
export const uploadPhotos = memory(8, 6).array('files', 6);
export const uploadSheet = memory(3, 1).single('file');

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

export function store(buffer) {
  const name = crypto.randomUUID();
  fs.writeFileSync(path.join(FILES_DIR, name), buffer, { flag: 'wx' });
  return name;
}
export const filePath = (stored) => path.join(FILES_DIR, path.basename(stored));
export const removeFiles = (names) => { for (const n of names) fs.rmSync(filePath(n), { force: true }); };
