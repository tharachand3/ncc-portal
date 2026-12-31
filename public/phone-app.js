// Only for the portal opened from its icon on a phone. There is no address bar, no loading line, no Reload, and on an iPhone
// no way back from a file, so the app does these things itself. A browser does not load this file.
const wait = (yes) => document.documentElement.classList.toggle('going', yes);
const line = Object.assign(document.createElement('p'), { className: 'error offline no-print', hidden: true });
line.setAttribute('role', 'alert');
document.querySelector('.side').append(line);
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
