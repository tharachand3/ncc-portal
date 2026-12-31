// The portal as an app on a phone. It is the same website, opened from its own icon, so there is no second app to keep in step.
import { Router } from 'express';
import { DEMO } from '../config.js';
import { stamp } from '../layout.js';

const r = Router();
export default r;

const icon = (file, sizes, purpose) => ({ src: `/static/${file}?v=${stamp(file)}`, sizes, type: 'image/png', purpose });
/** What a phone reads before it installs the portal. The demo has its own name, so nobody mistakes it for the real one. */
r.get('/manifest.webmanifest', (_req, res) => res.type('application/manifest+json').set('Cache-Control', 'no-cache').send(JSON.stringify({
  id: '/', start_url: '/', scope: '/', display: 'standalone', lang: 'en-IN',
  name: DEMO ? 'NCC Portal demo' : 'NCC Portal', short_name: DEMO ? 'NCC demo' : 'NCC Portal',
  description: DEMO ? 'A demo with made-up cadets.' : 'Parades, attendance, points and camps of the unit.',
  background_color: '#f5f5f7', theme_color: '#f5f5f7',
  icons: [icon('icon-192.png', '192x192', 'any'), icon('icon-512.png', '512x512', 'any'), icon('icon-round-512.png', '512x512', 'maskable')],
})));
