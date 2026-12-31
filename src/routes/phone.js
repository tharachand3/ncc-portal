// The portal as an app on a phone. It is the same website, opened from its own icon, so there is no second app to keep in step.
import { Router } from 'express';
import { DEMO } from '../config.js';
import { stamp, page } from '../layout.js';
import { html } from '../html.js';

const r = Router();
export default r;

const NAME = DEMO ? 'NCC demo' : 'NCC Portal'; // under the icon, where longer names are cut
const icon = (file, sizes, purpose) => ({ src: `/static/${file}?v=${stamp(file)}`, sizes, type: 'image/png', purpose });
/** What a phone reads before it installs the portal. The demo has its own name, so nobody mistakes it for the real one. */
r.get('/manifest.webmanifest', (_req, res) => res.type('application/manifest+json').set('Cache-Control', 'no-cache').send(JSON.stringify({
  id: '/', start_url: '/', scope: '/', display: 'standalone', lang: 'en-IN',
  name: DEMO ? 'NCC Portal demo' : 'NCC Portal', short_name: NAME,
  description: DEMO ? 'A demo with made-up cadets.' : 'Parades, attendance, points and camps of the unit.',
  background_color: '#f5f5f7', theme_color: '#f5f5f7',
  icons: [icon('icon-192.png', '192x192', 'any'), icon('icon-512.png', '512x512', 'any'), icon('icon-round-512.png', '512x512', 'maskable')],
})));

/** How to put the portal on a phone. It opens without a login, so a cadet can do this first. */
export const installPage = (req, res) => {
  const here = html`<strong>${req.headers.host}/app</strong>`;
  res.send(page(req, {
    title: 'Put the portal on your phone',
    body: html`<p class="lead">It opens from its own icon in full screen, with the same pages and the same login. It is always the newest version, so there is nothing to update.</p>
    <p data-install hidden><button type="button" class="btn primary">Install now</button></p>
    <h2>Android</h2><ol class="guide"><li>Open ${here} in Chrome.</li>
    <li>Press <strong>Install now</strong> on this page. If it is not there, open Chrome’s menu (three dots) and choose <strong>Add to Home screen</strong> or <strong>Install and create shortcut</strong>, then <strong>Install</strong>.</li>
    <li>Open <strong>${NAME}</strong> from your apps.</li></ol>
    <h2>iPhone</h2><ol class="guide"><li>Open ${here} in Safari.</li>
    <li>Press the Share button. On newer iPhones it is inside the three dots beside the address.</li>
    <li>Choose <strong>Add to Home Screen</strong>, keep <strong>Open as Web App</strong> on, and press <strong>Add</strong>.</li>
    <li>Open <strong>${NAME}</strong> from the Home Screen and log in there once. It does not share the login of Safari.</li></ol>
    <h2>Good to know</h2><ul class="guide"><li>If you came from a link in WhatsApp, open the address in Chrome or Safari first.</li>
    <li>It needs internet. Without it the app says so, and nothing is saved until it is back.</li>
    <li>It keeps no pages on the phone. If others use your phone too, press Log out when you finish.</li>
    <li>To take it off, remove it like any other app. Your records stay in the portal.</li></ul>
    ${!req.user && html`<p class="after"><a class="btn" href="/login">Go to login</a></p>`}`,
  }));
};
