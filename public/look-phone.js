
const d = document.body.dataset;
const enter = () => (d.as ? fetch('/demo', { method: 'POST', body: new URLSearchParams({ as: d.as }) }) : Promise.resolve());
const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'display:flex;gap:12px;align-items:flex-start'; document.body.append(box);
const label = document.createElement('p'); label.textContent = 'phones follow'; label.style.cssText = 'position:fixed;right:0;bottom:0;margin:0;opacity:.01'; document.body.append(label);
const wait = (ms) => new Promise((k) => setTimeout(k, ms));
wait(2500).then(enter).then(async () => {
  let n = 0;
  for (const raw of d.u.split('|')) {
    const post = raw.startsWith('post:'); const u = post ? raw.slice(5) : raw;
    const f = document.createElement('iframe'); f.name = `f${n++}`;
    f.style.cssText = `flex:none;border:0;background:#fff;width:${d.w}px;height:700px`;
    const ready = new Promise((ok) => { f.onload = () => {
      const w = f.contentDocument; if (!w || w.URL === 'about:blank') return;
      w.documentElement.style.scrollbarWidth = 'none';
      for (const e of w.querySelectorAll('.scroll, .tabs')) e.style.scrollbarWidth = 'none';
      if (d.print) for (const sh of w.styleSheets) for (const r of sh.cssRules) if (r.media) { if (r.media.mediaText === 'print') r.media.mediaText = 'all'; else if (/screen/.test(r.media.mediaText)) r.media.mediaText = 'not all'; }
      if (d.old) for (const sh of w.styleSheets) for (const r of sh.cssRules) if (r.media) for (let i = r.cssRules.length - 1; i >= 0; i--) if (/^\.register/.test(r.cssRules[i].selectorText || '') && /max-width/.test(r.media.mediaText)) r.deleteRule(i);
      if (d.side) for (const e of w.querySelectorAll('.scroll')) e.scrollLeft = Number(d.side);
      for (const e of w.querySelectorAll('input[type=password]')) e.value = 'only sample text';
      if (d.click) for (const e of w.querySelectorAll(d.click)) e.click();
      f.style.height = '700px';
      setTimeout(() => { f.style.height = `${Math.max(500, w.documentElement.scrollHeight)}px`; ok(); }, 500);
    }; });
    if (!post) f.src = u;
    box.append(f);
    if (post) {
      const x = new URL(u, location.origin); const form = document.createElement('form');
      form.method = 'post'; form.action = x.pathname; form.target = f.name; form.hidden = true;
      for (const [k, v] of x.searchParams) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; form.append(i); }
      document.body.append(form); form.submit();
    }
    await Promise.race([ready, wait(6000)]);
  }
  document.title = 'SHOWN';
});
