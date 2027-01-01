// Only for the portal opened from its icon on a phone. There is no address bar, no loading line, no Reload, and on an iPhone
// no way back from a file, so the app does these things itself. A browser does not load this file.
const wait = (yes) => document.documentElement.classList.toggle('going', yes);
const line = Object.assign(document.createElement('p'), { className: 'error offline no-print', hidden: true });
line.setAttribute('role', 'alert');
const menu = document.getElementById('nav'); // not on the login page
if (menu) menu.before(line); else document.querySelector('.side').append(line); // above the menu, as an open one fills a phone
const tell = (text) => { line.textContent = text; line.hidden = !text; };
const look = () => tell(navigator.onLine ? '' : 'No internet. You can read this page, but nothing can be opened or saved until it is back.');
addEventListener('online', look);
addEventListener('offline', look);
look();

/** Does the portal answer? Any answer will do. A server that was asleep gets time to wake up. */
const answers = () => Promise.race([
  fetch('/health', { cache: 'no-store' }).then(() => true, () => false),
  new Promise((ok) => { setTimeout(ok, 20000, false); }),
]);

// Before a form is sent, the portal is asked whether it is there. If not, the page stays with everything typed on it.
// Without this the form would be replaced by an error page, on a parade ground where the network comes and goes.
let asking = false;
let sure = null;
addEventListener('submit', async (e) => {
  const { target: form, submitter } = e;
  if (form.method !== 'post' && !navigator.onLine) { e.preventDefault(); e.stopImmediatePropagation(); return look(); } // a filter, which works like a link
  if (form === sure || form.method !== 'post' || !form.requestSubmit) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (asking) return;
  asking = true;
  wait(true);
  const there = await answers();
  asking = false;
  wait(false);
  if (!there) return tell('Not saved. The portal cannot be reached. Keep this page open, and press the same button when the internet is back.');
  look();
  sure = form;
  form.requestSubmit(submitter); // now as if it was pressed in a browser, with its question and its checks
  sure = null;
}, true);

// Without internet a link would only take away the page that can still be read.
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || navigator.onLine || a.getAttribute('href').startsWith('#')) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  look();
}, true);

// A thin line at the top while the next page is on its way.
addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (a && !e.defaultPrevented && !a.target && !('file' in a.dataset) && !a.getAttribute('href').startsWith('#')) wait(true); });
addEventListener('submit', (e) => { if (!e.defaultPrevented) wait(true); });
addEventListener('pageshow', () => wait(false));

// An iPhone opens a file inside the app with no button to come back. So a file goes to the share sheet, where it can be saved or sent.
if (navigator.standalone) {
  const ready = new WeakMap();
  const give = async (a, file) => {
    tell('');
    if (!navigator.canShare?.({ files: [file] })) return tell('This iPhone cannot take the file from the app. Open the portal in Safari to download it.');
    try { await navigator.share({ files: [file] }); ready.delete(a); } catch (e) {
      if (e.name === 'AbortError') return; // the sheet was closed
      ready.set(a, file); // the sheet opens only shortly after a tap, and this file took longer
      tell('The file is ready. Tap the same button once more.');
    }
  };
  addEventListener('click', async (e) => {
    const a = e.target.closest?.('a[data-file]');
    if (!a || e.defaultPrevented) return;
    e.preventDefault();
    if (ready.has(a)) return give(a, ready.get(a));
    wait(true);
    try {
      const res = await fetch(a.href);
      const type = res.headers.get('content-type') || '';
      if (!res.ok || type.startsWith('text/html')) return location.assign(a.href); // the login ended, or the page has something to say
      const said = res.headers.get('content-disposition') || '';
      const name = said.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || said.match(/filename="?([^";]+)/i)?.[1] || `photo.${type.split('/')[1]}`;
      await give(a, new File([await res.blob()], decodeURIComponent(name), { type }));
    } catch { tell('The file could not be fetched. Try again when the internet is back.'); } finally { wait(false); }
  });
}

// A phone keeps an app open for days. Coming back to it must not show yesterday's page as today's, so after ten minutes away the
// page is loaded again. That also brings in a new version of the portal. What someone has begun to type is never taken away.
const changed = (x) => {
  if (x.type === 'checkbox' || x.type === 'radio') return x.checked !== x.defaultChecked;
  if (x.type === 'file') return x.files.length > 0;
  if (x.options) return x.selectedIndex !== Math.max(0, [...x.options].findIndex((o) => o.defaultSelected));
  return x.value !== x.defaultValue;
};
const AWAY = 10 * 60 * 1000;
/** `unsaved` tells whether the page itself knows of something not saved yet, such as days tapped in the planner. */
export function comeBack(unsaved) {
  const busy = () => document.hidden || unsaved() || [...document.querySelectorAll('input, select, textarea')].some(changed);
  let left = Date.now();
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { left = Date.now(); return; }
    if (Date.now() - left < AWAY || !('again' in document.body.dataset) || busy()) return;
    if (await answers() && !busy()) location.reload();
  });
}
