
const d = document.body.dataset;
const enter = () => (d.as ? fetch('/demo', { method: 'POST', body: new URLSearchParams({ as: d.as }) }) : Promise.resolve());
enter().then(() => {
  for (const u of d.u.split('|')) {
    const f = document.createElement('iframe');
    f.style.cssText = `flex:none;border:0;background:#fff;width:${d.w}px;height:700px`;
    f.onload = () => {
      const w = f.contentDocument;
      w.documentElement.style.scrollbarWidth = 'none';
      f.style.height = '700px';
      setTimeout(() => { f.style.height = `${Math.max(600, w.documentElement.scrollHeight)}px`; }, 150);
    };
    f.src = u;
    document.body.append(f);
  }
});
