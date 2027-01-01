// A report to read on a phone: what was tried, with the pictures taken on the way, and what the tests found.
// Playwright calls it at the end of a run. "node phone-report.js" writes the page again, with the newest numbers.
// It is a folder with one page and its pictures: report/phone/index.html
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const out = path.join(here, 'report/phone');
const ORDER = ['first-day', 'attendance', 'names', 'planning', 'camps', 'records', 'cadet', 'trouble', 'phone-app', 'pages'];
const SIZES = { phone: 'Phone', desktop: 'Computer', iphone: 'iPhone' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const read = (f) => { try { return fs.readFileSync(path.join(here, f), 'utf8'); } catch { return ''; } };
const json = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };

export default class {
  cases = new Map();
  onBegin() { this.at = new Date(); }
  onTestEnd(test, result) {
    const file = path.basename(test.location.file, '.spec.js');
    const size = test.parent.project().name;
    const c = this.cases.get(`${file}/${test.title}`) || { file, title: test.title, line: test.location.line, runs: {} };
    this.cases.set(`${file}/${test.title}`, c);
    const shots = result.attachments.filter((a) => a.contentType === 'image/jpeg' && a.path).map((a) => ({ caption: a.name, path: a.path }));
    c.runs[size] = { ok: result.status === test.expectedStatus, ms: result.duration, shots, error: result.error?.message?.replace(/\u001b\[\d+m/g, '').split('\n').slice(0, 4).join('\n') };
    const said = test.results.length && test.annotations.filter((a) => a.type !== 'breaks' && a.description && a.description !== 'nothing');
    if (said?.length) c.said = said.map(({ type, description }) => ({ type, description }));
  }
  onEnd() {
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
    let n = 0;
    for (const c of this.cases.values()) for (const run of Object.values(c.runs)) for (const s of run.shots) {
      const name = `shots/${String(++n).padStart(3, '0')}.jpg`;
      fs.copyFileSync(s.path, path.join(out, name));
      s.path = name;
    }
    fs.writeFileSync(path.join(here, 'report/results.json'), JSON.stringify({ at: this.at, cases: [...this.cases.values()] }));
    build();
  }
}

/** The first line of a file of tests says what it is about: "Taking attendance: the page that is used most". */
function about(file) {
  const line = read(`${file}.spec.js`).split('\n')[0].replace(/^\/\/ /, '');
  const [, head, rest] = line.match(/^(.+?)(?:: |\. |$)(.*)$/);
  return [head.replace(/\.$/, ''), rest && rest[0].toUpperCase() + rest.slice(1)];
}
/** The lists in docs/testing.md, so that they are written once. "- **Title.** Text. *Found by: kind*" */
function list(heading) {
  const part = read('../docs/testing.md').split(/^## /m).find((x) => x.startsWith(heading)) || '';
  return [...part.matchAll(/^- \*\*(.+?)\*\* (.+?)(?: \*(.+?)\*)?$/gm)].map(([, title, text, by]) => ({ title, text, by }));
}
const words = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

export function build() {
  const { at, cases } = json('report/results.json');
  const numbers = json('report/numbers.json');
  const sizes = Object.keys(SIZES).filter((s) => cases.some((c) => c.runs[s]));
  const runs = cases.flatMap((c) => Object.values(c.runs));
  const bad = cases.filter((c) => Object.values(c.runs).some((r) => !r.ok));
  const when = new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const time = (ms) => (ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);
  const shot = (s, size) => `<li><button type="button" data-big><img src="${s.path}" alt="${esc(s.caption)}" loading="lazy" decoding="async" width="${size === 'desktop' ? 1280 : 390}" height="${size === 'desktop' ? 800 : 780}"></button><span>${esc(s.caption)}</span></li>`;
  const one = (c) => `<li class="case${Object.values(c.runs).every((r) => r.ok) ? '' : ' bad'}"><h3>${esc(c.title[0].toUpperCase() + c.title.slice(1))}</h3>
    <p class="runs">${sizes.filter((s) => c.runs[s]).map((s) => `<span>${c.runs[s].ok ? 'Passed' : 'Failed'} on ${SIZES[s].toLowerCase()}, ${time(c.runs[s].ms)}</span>`).join('')}</p>
    ${(c.said || []).map((a) => `<p class="said"><b>${esc(a.type[0].toUpperCase() + a.type.slice(1))}:</b> ${esc(a.description)}</p>`).join('')}
    ${Object.values(c.runs).filter((r) => r.error).map((r) => `<pre>${esc(r.error)}</pre>`).join('')}
    ${sizes.filter((s) => c.runs[s]?.shots.length).map((s) => `<ul class="strip ${s}" data-size="${s}" tabindex="0" aria-label="Pictures, ${SIZES[s].toLowerCase()}">${c.runs[s].shots.map((x) => shot(x, s)).join('')}</ul>`).join('')}</li>`;
  const groups = ORDER.map((file) => ({ file, about: about(file), cases: cases.filter((c) => c.file === file).sort((a, b) => a.line - b.line) })).filter((g) => g.cases.length);
  const pick = (title) => cases.flatMap((c) => (c.runs.phone?.shots || [])).find((s) => s.caption.startsWith(title));
  const hero = ['One cadet absent', 'Home on a parade day', 'A cadet’s Home page'].map(pick).filter(Boolean);
  const found = list('What the tests found');
  const kinds = list('Which test catches what');
  const left = list('What is not tested');
  const sites = list('What free website testers say');
  const pictures = runs.reduce((t, r) => t + r.shots.length, 0);
  const bar = (label, before, after) => `<div class="cover"><dt>${label}</dt><dd><i style="width:${after}%"><b style="width:${(before / after) * 100}%"></b></i><span>${before} % before, <strong>${after} %</strong> now</span></dd></div>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NCC portal test report</title>
<meta name="claude:search" content="A test report for the NCC portal web app. It lists every use case that was tried in a real browser, with the screenshots taken on the way on a phone and on a computer, the faults that were found and fixed, and how much of the code is tested. White page with red, navy and sky blue fields. Also called a QA report or Playwright report.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@450;600;750&display=swap">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#0c1020);--ink:light-dark(#14161c,#eef0f6);--soft:light-dark(#575c69,#a7adbd);--line:light-dark(#e2e4ea,#283048);--red:#d0142c;--redink:light-dark(#b81026,#ff8492);--navy:#13235b;--sky:#69b7e8;--wash:light-dark(#eef6fc,#141b34)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--ink);font:450 16px/1.5 Archivo,system-ui,sans-serif;overflow-x:clip}
h1,h2,h3,p,dl,dd,ul,ol{margin:0;padding:0}ul,ol{list-style:none}
h1{font-size:clamp(34px,8vw,52px);line-height:1.05;font-weight:750;letter-spacing:-.025em}
h2{font-size:clamp(25px,5vw,34px);line-height:1.1;font-weight:750;letter-spacing:-.02em}
h3{font-size:17px;line-height:1.35;font-weight:600}
.in{width:min(1180px,100% - 40px);margin-inline:auto}
header .in{padding:36px 0 28px;display:grid;gap:12px}
header p{max-width:60ch;color:var(--soft)}
.flag{display:grid;grid-template-columns:repeat(3,1fr);overflow:hidden;height:clamp(300px,66vw,520px)}
.flag div{display:grid;justify-items:center;padding-top:clamp(18px,4vw,44px)}.flag div:nth-child(1){background:var(--red)}.flag div:nth-child(2){background:var(--navy);padding-top:clamp(40px,8vw,84px)}.flag div:nth-child(3){background:var(--sky)}
.flag img{width:min(88%,290px);height:auto;border-radius:clamp(12px,3vw,28px);border:clamp(3px,.7vw,7px) solid #0b0d14;background:#fff}
nav{position:sticky;top:0;z-index:3;background:var(--bg);border-bottom:1px solid var(--line)}
nav .in{display:flex;gap:16px;align-items:center;justify-content:space-between;padding:8px 0}
nav span{font-weight:600}
.pick{display:flex;border:1px solid var(--line);border-radius:99px;padding:3px}
.pick button{font:600 15px Archivo,system-ui,sans-serif;min-height:38px;padding:0 16px;border:0;border-radius:99px;background:none;color:var(--ink)}
.pick button[aria-pressed=true]{background:var(--navy);color:#fff}
main>section{padding:44px 0 8px}
.lead{color:var(--soft);max-width:62ch;margin-top:6px}
.found{display:grid;gap:0;margin-top:18px;border-top:2px solid var(--ink)}
.found li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 20px;padding:13px 0;border-bottom:1px solid var(--line)}
.found span{color:var(--soft);font-size:14px;text-align:right}.found p{grid-column:1/-1;color:var(--soft);max-width:72ch}
.kinds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:1px;margin-top:18px;background:var(--line);border-block:1px solid var(--line)}
.kinds li{background:var(--bg);padding:16px 18px 18px}.kinds p{color:var(--soft);margin-top:4px}
.cover{padding:12px 0;border-bottom:1px solid var(--line)}.cover dt{font-weight:600}.cover i{display:block;height:16px;background:var(--red);margin:6px 0 4px;border-radius:2px}.cover b{display:block;height:100%;background:var(--navy);border-radius:2px 0 0 2px}:root[data-theme=dark] .cover b{background:var(--sky)}.cover span{color:var(--soft);font-size:15px}.cover strong{color:var(--ink)}
.cases{margin-top:16px}
.case{padding:18px 0 20px;border-top:1px solid var(--line)}
.runs{display:flex;flex-wrap:wrap;gap:0 18px;color:var(--soft);font-size:14px;margin-top:2px}.bad .runs{color:var(--redink);font-weight:600}
.said{font-size:14px;color:var(--soft);margin-top:4px;overflow-wrap:anywhere}
.strip{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x proximity;padding:14px 20px 6px;margin-inline:-20px}
.strip li{flex:none;width:210px;scroll-snap-align:center}.strip.desktop li{width:min(460px,82vw)}
.strip button{display:block;width:100%;padding:0;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#fff;cursor:zoom-in}.strip img{display:block;width:100%;height:auto;aspect-ratio:390/780;object-fit:cover;object-position:top}.strip.desktop img{aspect-ratio:1280/800}
.strip span{display:block;font-size:14px;line-height:1.35;color:var(--soft);margin-top:8px}
body:not([data-size=phone]) [data-size=phone].strip,body:not([data-size=desktop]) [data-size=desktop].strip,body:not([data-size=iphone]) [data-size=iphone].strip{display:none}
pre,.scroll{overflow-x:auto}pre{font-size:13px;padding:10px;background:var(--wash)}code{font-size:.92em;overflow-wrap:anywhere}
.trouble{background:var(--wash);margin-top:44px;padding-bottom:36px!important}
:focus-visible{outline:3px solid var(--sky);outline-offset:2px}
dialog{border:0;padding:0;background:none;max-width:96vw;max-height:96vh}dialog::backdrop{background:rgb(5 8 18/.86)}
dialog img{display:block;max-width:96vw;max-height:84vh;border-radius:12px;background:#fff}dialog p{color:#fff;padding:10px 4px;max-width:70ch}dialog button{font:600 16px Archivo,system-ui,sans-serif;min-height:44px;padding:0 20px;border:0;border-radius:99px;background:#fff;color:#14161c}
footer{padding:36px 0 56px;color:var(--soft);font-size:15px}
</style></head><body data-size="${sizes[0]}">
<header><div class="in"><h1>${bad.length ? `${bad.length} of ${cases.length} use cases fail` : `All ${cases.length} use cases pass`}</h1>
<p>The NCC portal, used in a real browser as the ANO, a helper and a cadet, on ${sizes.map((s) => (s === 'iphone' ? 'an iPhone' : `a ${SIZES[s].toLowerCase()}`)).join(' and ')}. ${pictures} pictures were taken on the way. Every name in them is made up. ${esc(when)}.</p></div></header>
${hero.length === 3 ? `<div class="flag">${hero.map((s) => `<div><img src="${s.path}" alt="${esc(s.caption)}" width="390" height="780"></div>`).join('')}</div>` : ''}
<main>
${bad.length ? `<section class="in"><h2>What fails</h2><ul class="found">${bad.map((c) => `<li><h3>${esc(c.title)}</h3></li>`).join('')}</ul></section>` : ''}
${found.length ? `<section class="in"><h2>${found.length} faults were found, and all are fixed</h2><p class="lead">Nearly all have a test of their own now, so they cannot come back without a warning. The real portal gets these fixes with its next release.</p><ol class="found">${found.map((f) => `<li><h3>${words(f.title)}</h3><span>${esc(f.by || '')}</span><p>${words(f.text)}</p></li>`).join('')}</ol></section>` : ''}
${kinds.length ? `<section class="in"><h2>Which test catches what</h2><ul class="kinds">${kinds.map((k) => `<li><h3>${words(k.title)}</h3><p>${words(k.text[0].toUpperCase() + k.text.slice(1))}</p></li>`).join('')}</ul></section>` : ''}
${numbers ? `<section class="in"><h2>How much of the code the tests run</h2><p class="lead">${numbers.unit} unit tests and ${cases.length} use cases. There were 143 unit tests before, and none in a browser.</p><dl>${numbers.cover.map((x) => bar(...x)).join('')}</dl></section>` : ''}
${sites.length ? `<section class="in"><h2>What free website testers say</h2><ul class="found">${sites.map((k) => `<li><h3>${words(k.title)}</h3><p>${words(k.text)}</p></li>`).join('')}</ul></section>` : ''}
${left.length ? `<section class="trouble"><div class="in"><h2>What is not tested</h2><ul class="found">${left.map((k) => `<li><h3>${words(k.title)}</h3><p>${words(k.text)}</p></li>`).join('')}</ul></div></section>` : ''}
<nav aria-label="Size of the pictures"><div class="in"><span>Use cases</span><div class="pick">${sizes.map((s, i) => `<button type="button" id="size-${s}" data-show="${s}" aria-pressed="${!i}">${SIZES[s]}</button>`).join('')}</div></div></nav>
${groups.map((g) => `<section class="in" id="${g.file}"><h2>${esc(g.about[0])}</h2>${g.about[1] ? `<p class="lead">${esc(g.about[1])}</p>` : ''}<ul class="cases">${g.cases.map(one).join('')}</ul></section>`).join('\n')}
</main>
<footer class="in">Made by the tests themselves, in browser-tests/phone-report.js.</footer>
<dialog id="big"><img alt=""><p></p><button type="button">Close</button></dialog>
<script>{
const body = document.body, big = document.getElementById('big');
document.addEventListener('click', (e) => {
  const size = e.target.closest('[data-show]');
  if (size) { body.dataset.size = size.dataset.show; for (const b of document.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', b === size); }
  const open = e.target.closest('[data-big]');
  if (open) { const i = open.firstElementChild, j = big.querySelector('img'); j.src = i.src; j.alt = i.alt; big.querySelector('p').textContent = i.alt; big.showModal(); }
  if (e.target === big || e.target.closest('#big button')) big.close();
});
}</script></body></html>`;
  fs.writeFileSync(path.join(out, 'index.html'), html);
}
if (process.argv[1] === import.meta.filename) build();
