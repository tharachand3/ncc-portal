// When the portal cannot be reached. The file that runs in the browser is loaded here with a make-believe browser around it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { base, stop } from './helper.js';

after(stop);
const code = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
/** Starts the file and gives back a way to open pages through it. */
function browser(fetch) {
  const on = {};
  const asked = [];
  const self = { addEventListener: (name, fn) => { on[name] = fn; }, skipWaiting() {}, clients: { claim() {} }, registration: { navigationPreload: { enable() {} } } };
  // Anything it kept on the phone would show up here.
  const caches = new Proxy({}, { get(_t, name) { throw new Error(`it used caches.${String(name)}`); } });
  vm.runInNewContext(code, { self, caches, crypto, Response, URL, fetch: (r) => { asked.push(r.url); return fetch(r); } });
  return {
    asked,
    /** The answer it gives, or undefined when it leaves the browser to do its usual work. */
    async open(request, preloadResponse) {
      let answer;
      on.fetch({ request: { method: 'GET', mode: 'navigate', url: `${base}/me`, ...request }, preloadResponse, respondWith: (x) => { answer = x; } });
      return answer;
    },
  };
}
const down = () => Promise.reject(new TypeError('Failed to fetch'));

test('the browser gets this file at the top of the site, and asks for it again each time', async () => {
  const res = await fetch(`${base}/sw.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.match(res.headers.get('cache-control'), /no-cache/);
});
test('a page that cannot be opened says so plainly, and does not look like the portal', async () => {
  const res = await browser(down).open({});
  assert.equal(res.status, 503);
  const page = await res.text();
  assert.match(page, /The portal cannot be reached/);
  assert.match(page, /check that it was saved/);
  assert.match(page, />Try again</);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
});
test('with a connection every page is the one the server gives', async () => {
  const fromServer = new Response('fresh');
  assert.equal(await browser(() => Promise.resolve(fromServer)).open({}), fromServer);
  // The browser may have asked already while this file was starting. Then nothing is asked twice.
  const b = browser(down);
  assert.equal(await b.open({}, Promise.resolve(fromServer)), fromServer);
  assert.deepEqual(b.asked, []);
  // And if that first try failed, one more try is made before giving up.
  assert.equal(await browser(() => Promise.resolve(fromServer)).open({}, down()), fromServer);
});
test('it leaves saves, pictures and styles to the browser', async () => {
  const b = browser(down);
  assert.equal(await b.open({ method: 'POST' }), undefined);
  assert.equal(await b.open({ mode: 'no-cors' }), undefined);
  assert.equal(await b.open({ mode: 'cors' }), undefined);
});
