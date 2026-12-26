
const W = Number(document.body.dataset.w); const as = document.body.dataset.as; const out = document.getElementById('out');
const lines = []; const seen = new Map(); const queue = as === 'cadet' ? ['/me'] : ['/ano'];
const shape = (u) => { const x = new URL(u, location.origin); return x.pathname.replace(/\d+/g, 'N') + [...x.searchParams].map(([k, v]) => `&${k}${/^\d|-/.test(v) ? '' : `=${v}`}`).sort().join(''); };
const skip = /\.(xlsx|zip|pdf|jpg|png)|\/download|\/documents\/|\/photos\/|logout/;
const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().replace(/\s+/g, '.')}` : ''}"${(e.textContent || e.value || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
const add = (u) => { const s = shape(u); const n = seen.get(s) || 0; if (n < 1 && !skip.test(u)) { seen.set(s, n + 1); queue.push(u); } };
queue.forEach((u) => seen.set(shape(u), 1));
const show = (u) => new Promise((done) => {
  const f = document.createElement('iframe'); f.style.cssText = `border:0;width:${W}px;height:800px;position:absolute;left:-2000px;top:0`;
  const t = setTimeout(() => done(f), 9000); f.onload = () => { clearTimeout(t); setTimeout(() => done(f), 60); }; f.src = u; document.body.append(f);
});
const check = async (u) => {
  const f = await show(u); const doc = f.contentDocument; const win = f.contentWindow; const found = [];
  if (!doc || !doc.body || !doc.body.children.length) { lines.push(`${u}  NOT A PAGE (a download)`); f.remove(); return; }
  doc.documentElement.style.scrollbarWidth = 'none';
  const root = doc.documentElement; const over = root.scrollWidth - root.clientWidth;
  const inScroller = (e) => { for (let p = e.parentElement; p && p !== doc.body; p = p.parentElement) { const o = win.getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  const wide = []; const small = []; const cut = []; const tiny = [];
  for (const e of doc.body.querySelectorAll('*')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; const cs = win.getComputedStyle(e);
    if (cs.visibility === 'hidden' || (r.width <= 1 && r.height <= 1)) continue;
    const srOnly = e.closest('.sr, .skip');
    if (srOnly) continue;
    if (r.right > W + 1 && !inScroller(e) && cs.position !== 'fixed') wide.push(`${name(e)}+${Math.round(r.right - W)}`);
    if (e.matches('button, .btn, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), summary, nav a, .tabs a') && r.height < 40 && !e.closest('.sheet, .register')) small.push(`${name(e)}h${Math.round(r.height)}`);
    if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 2) cut.push(name(e));
    if (e.matches('button, .btn, th, td, .tag, h1, h2, h3, label') && e.scrollWidth > e.clientWidth + 2 && cs.overflowX === 'visible') cut.push(name(e));
    if (!e.children.length && e.textContent.trim() && parseFloat(cs.fontSize) < 12.5) tiny.push(`${name(e)}${cs.fontSize}`);
  }
  const uniq = (a) => [...new Set(a)].slice(0, 5).join(' ; ');
  if (over > 0) found.push(`SIDEWAYS ${over}px`); if (wide.length) found.push(`WIDE ${uniq(wide)}`); if (small.length) found.push(`SMALL(${small.length}) ${uniq(small)}`);
  if (cut.length) found.push(`CUT(${cut.length}) ${uniq(cut)}`); if (tiny.length) found.push(`TINY(${tiny.length}) ${uniq(tiny)}`);
  const h1 = doc.querySelector('h1');
  if (doc.querySelectorAll('h1').length !== 1) found.push(`H1x${doc.querySelectorAll('h1').length}`);
  for (const i of doc.querySelectorAll('input:not([type=hidden]), select, textarea')) if (!i.labels?.length && !i.getAttribute('aria-label') && !i.getAttribute('aria-labelledby')) { found.push(`NOLABEL ${i.name}`); break; }
  lines.push(`${u} [${h1 ? h1.textContent.trim().slice(0, 40) : doc.title}] ${root.scrollHeight}px  ${found.join(' | ') || 'ok'}`);
  for (const a of doc.querySelectorAll('a[href]')) { const x = new URL(a.href); if (x.origin === location.origin && /^\/(ano|me|password)/.test(x.pathname)) add(x.pathname + x.search); }
  f.remove();
};
(async () => {
  await fetch('/demo', { method: 'POST', body: new URLSearchParams({ as }) });
  const work = async () => { for (let idle = 0; idle < 20;) { const u = queue.shift(); if (!u) { idle++; await new Promise((k) => setTimeout(k, 150)); continue; } idle = 0; try { await check(u); } catch (e) { lines.push(`${u} FAILED ${e.message}`); } out.textContent = `working ${lines.length}`; if (lines.length > 220) return; } };
  await Promise.all([work(), work(), work(), work()]);
  out.textContent = `DONE ${lines.length} pages at ${W}px as ${as}\n${lines.sort().join('\n')}`;
})();
