// Tells the server when one of the portal's scripts breaks in someone's browser, and shows the code to pass on.
// Only the place is sent: which file and line, and on which page. Never what the page shows or what was typed.
// It is loaded before the other scripts and needs none of them, so it also works when they cannot even start.
(() => {
  const told = new Set();
  const show = (ref) => {
    if (!ref || document.querySelector('[data-broken]')) return;
    const line = document.createElement('p');
    line.className = 'error no-print';
    line.dataset.broken = '';
    line.setAttribute('role', 'alert');
    const help = Object.assign(document.createElement('a'), { href: `/help?code=${ref}`, textContent: 'Help' });
    line.append(`Something on this page did not work. Load the page again. If it happens again, pass on the code ${ref}. `, help);
    document.querySelector('main')?.prepend(line);
  };
  const tell = (error, where) => {
    // The portal's own files only. Browsers and their extensions put scripts of their own into a page, and those break too.
    const at = /\/static\/([\w-]+\.js)[^\s:)]*:(\d+):(\d+)/.exec(where || (error && error.stack) || '');
    if (!at || told.size > 4 || told.has(at[0])) return;
    told.add(at[0]);
    fetch('/help/problem', { method: 'POST', keepalive: true, body: new URLSearchParams({ kind: (error && error.name) || 'Error', file: at[1], line: at[2], column: at[3], page: location.pathname }) })
      .then((res) => res.json()).then(({ ref }) => show(ref)).catch(() => {}); // without internet there is nobody to tell
  };
  addEventListener('error', (e) => tell(e.error, e.filename && `${e.filename}:${e.lineno}:${e.colno}`));
  addEventListener('unhandledrejection', (e) => tell(e.reason));
})();
