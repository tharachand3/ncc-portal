// Help: whom to tell when something does not work, and what to send. Broken scripts in a browser are reported here too.
import { Router } from 'express';
import { SUPPORT } from '../config.js';
import { html } from '../html.js';
import { page } from '../layout.js';
import { only } from '../auth.js';
import { browserError, isRef, roleOf, testAlert } from '../errors.js';

const r = Router();
export default r;

/** The code of a fault, large enough to read out. */
export const refBox = (ref) => html`<p class="refbox"><span>Code</span><strong class="ref">${ref}</strong></p>`;
/** Whom to tell. The contact is someone's own, so only people with a login see it. */
export function whom(req, ref = '') {
  const { name, email, phone } = SUPPORT;
  if (!req.user) return html`<p>Tell the ANO${ref && ', and give the code'}.</p>`;
  if (!email && !phone) return html`<p>Tell ${name ? html`<strong>${name}</strong>` : 'the person who looks after the portal'}${ref && ', and give the code'}.</p>`;
  return html`<p>Tell ${name ? html`<strong>${name}</strong>` : 'the person who looks after the portal'}${ref && ', and give the code'}: ${[phone, email].filter(Boolean).join(' or ')}</p>
  <div class="actions">${phone && html`<a class="btn" href="tel:${phone.replace(/[^+\d]/g, '')}">Call</a>`}${email && html`<a class="btn" href="mailto:${email}?subject=${encodeURIComponent(`NCC portal${ref && `, code ${ref}`}`)}">Write an email</a>`}</div>`;
}

r.get('/', (req, res) => {
  const ref = isRef(req.query.code) ? req.query.code : '';
  res.send(page(req, {
    title: 'Help',
    body: html`<h2>Something does not work</h2>${ref && refBox(ref)}${whom(req, ref)}
    <p>It helps to send these three things:</p>
    <ol class="guide"><li>The <strong>code</strong> on the page, if there is one.</li><li>What you <strong>pressed</strong> just before.</li><li>A <strong>screenshot</strong>, without the details of other cadets.</li></ol>
    <h2>Try this first</h2>
    <dl class="needs"><div><dt>Forgot your password</dt><dd>The ANO can give you a new one.</dd></div>
    <div><dt>A mark or a detail is wrong</dt><dd>Speak to the ANO, who can correct it.</dd></div>
    <div><dt>The portal cannot be reached</dt><dd>Check the internet. If you had just pressed Save, open that page again and look before you enter it once more.</dd></div></dl>
    ${req.user?.role === 'ano' && html`<h2>Check the alerts</h2><p>When a page breaks, the person above gets an alert. Send a test to see that it arrives. Nothing in the records changes.</p>
    <form method="post" action="/help/test"><button class="btn">Send a test alert</button></form>`}`,
  }));
});
r.post('/test', only('ano'), (_req, res) => res.done('/help', `Test alert sent, with the code ${testAlert()}.`));
r.post('/problem', (req, res) => res.json({ ref: browserError(req.body, roleOf(req.user)) }));
