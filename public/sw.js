// A service worker: a small script that the browser keeps and runs beside the pages, also in the installed app.
// This one does a single thing. When a page cannot be opened, it says so plainly in place of a blank screen.
// It keeps nothing on the phone, no page and no record, because phones are shared and the records are private.
// So every page comes fresh from the server, and a new version of the portal reaches every phone with the next tap.
const page = (nonce) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>No connection | NCC Portal</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-content: center; padding: 1.5rem; box-sizing: border-box; font: 17px/1.5 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: #1d1d1f; background: #f5f5f7; }
main { max-width: 24rem; } h1 { margin: 0 0 .5rem; font-size: 1.7rem; line-height: 1.2; letter-spacing: -.02em; } p { margin: .6rem 0; }
a { display: inline-block; margin-top: .8rem; padding: .7rem 1.4rem; border-radius: 999px; background: #1d1d1f; color: #fff; font-weight: 600; text-decoration: none; }
</style></head><body><main><h1>The portal cannot be reached</h1>
<p>This phone has no internet just now, or the portal is not answering.</p>
<p>If you had just pressed Save, open that page again later and check that it was saved.</p>
<a href="">Try again</a></main>
<script nonce="${nonce}">
const look = () => fetch('/health', { cache: 'no-store' }).then((r) => { if (r.ok) location.reload(); }, () => {});
addEventListener('online', look);
setInterval(() => { if (!document.hidden) look(); }, 5000); // a phone does not always say when it is back, and never that the portal is
</script></body></html>`;

function noConnection() {
  const nonce = crypto.randomUUID();
  return new Response(page(nonce), {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}

// A new copy of this file takes over at once. That is safe, because no page depends on anything kept here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([self.clients.claim(), self.registration.navigationPreload?.enable()])));
self.addEventListener('fetch', (e) => {
  // Saves are left to the browser: it can send the same form once more by itself, and this file never sees what was typed.
  if (e.request.mode !== 'navigate' || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const early = await Promise.resolve(e.preloadResponse).catch(() => null); // asked for while this file was starting
      return early || await fetch(e.request);
    } catch { return noConnection(); }
  })());
});
