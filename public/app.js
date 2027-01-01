// Small conveniences. Only the semester planner needs this file; every other form works without it.
document.documentElement.classList.add('has-js');
// Fetched with the same version as this file. Without it a browser could pair this file with an older copy it had kept, and then nothing here would run.
const version = new URL(import.meta.url).search;
/** One more script. On a weak network it may not arrive, and then the page does without it: a menu that opens matters more than a date that is understood. */
const more = (name) => import(`./${name}${version}`).catch((e) => { if (/imported module|module script/.test(e.message)) return {}; throw e; });
const { readDate, readParades, readCampDay, readCampDays, pretty } = await more('typed-dates.js');
// Shows a plain page when the portal cannot be reached, and lets phones install the portal. Everything else works without it.
navigator.serviceWorker?.register('/sw.js').catch(() => {});
// Chrome on Android can install it with one press. It says so with an event, and then the page with the steps shows its button.
const offer = document.querySelector('[data-install]');
if (offer) {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer.hidden = false; offer.firstElementChild.onclick = () => { offer.hidden = true; e.prompt(); }; });
  addEventListener('appinstalled', () => { offer.hidden = false; offer.textContent = 'Installed. From now on, open the portal from its icon.'; });
}
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const on = (s, ev, fn) => $$(s).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));

on('.menu-btn', 'click', (b) => {
  const open = b.getAttribute('aria-expanded') !== 'true';
  b.setAttribute('aria-expanded', open);
  document.getElementById('nav').classList.toggle('open', open);
});
on('[data-back]', 'click', (_a, e) => { if (history.length > 1) { e.preventDefault(); history.back(); } });
on('[data-print]', 'click', () => window.print());
$$('form[data-confirm] [name=ask]').forEach((i) => i.remove()); // it is asked here, so the portal need not ask again
on('form[data-confirm]', 'submit', (f, e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); });
on('form[data-autosubmit] select', 'change', (s) => s.form.requestSubmit());

// A Show button in every password box, so a slip while typing can be seen.
$$('input[type=password]').forEach((box) => {
  const wrap = Object.assign(document.createElement('span'), { className: 'passbox' });
  const button = Object.assign(document.createElement('button'), { type: 'button' });
  const label = box.closest('label')?.querySelector('span')?.textContent;
  if (label) box.setAttribute('aria-label', label); // so the button's word is not read as part of the name of the box
  Object.assign(box, { autocapitalize: 'none', spellcheck: false });
  box.setAttribute('autocorrect', 'off');
  box.replaceWith(wrap);
  wrap.append(box, button);
  const show = (yes) => {
    box.type = yes ? 'text' : 'password';
    button.textContent = yes ? 'Hide' : 'Show';
    button.setAttribute('aria-label', `${yes ? 'Hide' : 'Show'} ${(label || 'password').toLowerCase()}`);
  };
  show(false);
  button.addEventListener('click', () => { show(box.type === 'password'); box.focus(); });
  // Hidden again before it is sent, so the browser treats it as a password and does not remember it as ordinary text.
  box.form.addEventListener('submit', () => show(false));
});

// Tick many rows, then fill the same choice into all of them.
$$('[data-quick]').forEach((bar) => {
  const form = bar.closest('form');
  const boxes = $$('[data-row]', form);
  const count = () => {
    const n = boxes.filter((b) => b.checked).length;
    bar.querySelector('[data-ticked]').textContent = `${n} of ${boxes.length} ticked`;
    $$('[data-set]', bar).forEach((b) => { b.disabled = !n; });
  };
  $$('[data-tick]', bar).forEach((b) => b.addEventListener('click', () => { boxes.forEach((x) => { x.checked = Boolean(b.dataset.tick); }); count(); }));
  boxes.forEach((b) => b.addEventListener('change', count));
  $$('[data-set]', bar).forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.set;
    const { value } = bar.querySelector(`[data-value="${key}"]`);
    const rows = boxes.filter((x) => x.checked);
    rows.forEach((x) => { x.closest('tr').querySelector(`select[name^="${key}"]`).value = value; });
    bar.querySelector('[data-ticked]').textContent = `Set for ${rows.length}. Now press the black button below to save.`;
  }));
  count();
});

on('[data-rename]', 'click', (b) => {
  const box = b.closest('td').querySelector('input');
  b.closest('[data-named]').remove();
  box.classList.remove('nojs');
  box.focus();
  box.select();
});
on('[data-addrow]', 'click', (b) => {
  const blank = b.closest('fieldset').querySelector('[data-blank]');
  const row = blank.cloneNode(true);
  row.classList.remove('nojs');
  blank.parentElement.append(row);
  row.querySelector('input').focus();
});

// Warn before leaving a page with unsaved marks, names or dates.
let dirty = false;
// On a slow network a button is easily pressed twice. The second press within a few seconds is ignored.
const sentAt = new WeakMap();
document.addEventListener('submit', (e) => {
  if (e.defaultPrevented) return;
  if (e.target.method === 'post' && Date.now() - (sentAt.get(e.target) || 0) < 8000) { e.preventDefault(); return; }
  sentAt.set(e.target, Date.now());
  dirty = false;
});
addEventListener('pageshow', () => $$('form').forEach((f) => sentAt.delete(f))); // came back to correct something
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

const has = (el, q) => (el.dataset.name || el.textContent).toLowerCase().includes(q);
const filter = (box, items) => box.addEventListener('input', () => {
  const q = box.value.trim().toLowerCase();
  items().forEach((el) => { el.hidden = Boolean(q) && !has(el, q); });
});
on('[data-filter],[data-tablefilter],[data-rollfilter]', 'keydown', (_b, e) => { if (e.key === 'Enter') e.preventDefault(); });
$$('[data-filter]').forEach((b) => filter(b, () => $$('label', document.querySelector(b.dataset.filter))));
$$('[data-tablefilter]').forEach((b) => { if (document.querySelector(b.dataset.tablefilter)) filter(b, () => $$('tbody tr', document.querySelector(b.dataset.tablefilter))); });
$$('[data-rollfilter]').forEach((b) => filter(b, () => $$('.roll li')));

$$('[data-audience]').forEach((box) => {
  const sync = () => {
    const v = box.querySelector('[name=selected_only]:checked').value;
    $$('[data-when]', box).forEach((d) => { d.hidden = d.dataset.when !== v; });
  };
  box.addEventListener('change', sync);
  sync();
});
on('[data-times]', 'click', (b) => {
  const [s, e] = b.dataset.times.split(',');
  const [a, z] = $$('input[type=time]', b.closest('tr'));
  a.value = s; z.value = e;
  b.closest('tr').querySelector('[name=days]').checked = true;
});

const count = () => {
  let present = 0; let total = 0;
  $$('[data-roll]').forEach((s) => {
    const n = $$('input[value=P]:checked, input[value=OD]:checked', s).length; const all = $$('li', s).length;
    s.querySelector('[data-count]').textContent = `${n} of ${all} present`;
    present += n; total += all;
  });
  const out = document.querySelector('[data-total]');
  if (out) out.textContent = `${present} of ${total} present`;
};
if (document.querySelector('[data-roll]')) {
  document.addEventListener('change', (e) => { if (e.target.closest('[data-roll]')) { dirty = true; count(); } });
  on('[data-all]', 'click', (b) => { $$(`input[value=${b.dataset.all}]`, b.closest('[data-roll]')).forEach((i) => { i.checked = true; }); dirty = true; count(); });
  count();
}

// Register: tap a mark to change it, then save only what changed
const marks = document.querySelector('[data-marks]');
if (marks) {
  const NAMES = { P: 'present', A: 'absent', OD: 'on duty' };
  const open = document.querySelector('[data-editmarks]');
  const bar = marks.querySelector('[data-markbar]');
  const cells = $$('[data-mark]', marks);
  const paint = (td, v) => {
    td.className = `k${v}${v === td.dataset.was ? '' : ' changed'}`;
    const b = td.firstElementChild;
    if (!b) { td.textContent = v; return; }
    b.textContent = v;
    b.setAttribute('aria-label', `${td.dataset.who}: ${NAMES[v]}`);
  };
  const tally = () => {
    const n = $$('.changed', marks).length;
    bar.querySelector('[data-markcount]').textContent = n ? `${n} ${n === 1 ? 'mark' : 'marks'} changed` : 'Tap a mark to change it: P, A, then OD';
    bar.querySelector('[data-savemarks]').disabled = !n;
    dirty = n > 0;
  };
  const edit = (on) => {
    marks.classList.toggle('editing', on); bar.hidden = !on; open.hidden = on;
    cells.forEach((td) => {
      td.replaceChildren();
      if (on) { const b = document.createElement('button'); b.type = 'button'; td.append(b); }
      paint(td, td.dataset.was);
    });
    tally();
  };
  open.addEventListener('click', () => { edit(true); cells[0]?.firstElementChild.focus({ preventScroll: true }); });
  bar.querySelector('[data-cancelmarks]').addEventListener('click', () => { edit(false); open.focus(); });
  marks.addEventListener('click', (e) => {
    const td = e.target.closest('td[data-mark]');
    if (!td || !td.firstElementChild) return;
    const order = ['P', 'A', 'OD'];
    paint(td, order[(order.indexOf(td.textContent) + 1) % 3]);
    tally();
  });
  marks.addEventListener('submit', () => { $$('[data-sent]', marks).forEach((i) => i.remove()); }); // from an earlier press
  marks.addEventListener('submit', () => $$('.changed', marks).forEach((td) => {
    const i = document.createElement('input'); i.type = 'hidden'; i.dataset.sent = ''; i.name = td.dataset.mark; i.value = td.textContent; marks.append(i);
  }));
}

const picks = () => $$('#eligible input[name=cadets]');
const showPicked = () => {
  const el = document.querySelector('[data-picked]');
  const n = picks().filter((i) => i.checked).length;
  if (el) el.textContent = n ? `${n} ticked` : 'Tick cadets, then choose';
};
on('#eligible', 'change', showPicked);
on('[data-pick]', 'click', (b) => {
  const k = b.dataset.pick;
  picks().forEach((i) => { const d = i.closest('tr').dataset; i.checked = k === 'need' ? d.need === '1' : k === 'yes' ? d.answer === 'yes' : false; });
  showPicked();
});

// Date boxes: type "8 aug" or "8/8" and it is understood. The calendar stays available as a button.
const localToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const campDates = {}; // the three dates of the camp form know about each other: start, end and reply
if (readDate) $$('input[type=date]').forEach((box) => {
  const wrap = document.createElement('span');
  wrap.className = 'datebox';
  const text = document.createElement('input');
  const { camp } = box.dataset;
  Object.assign(text, { type: 'text', autocomplete: 'off', placeholder: box.name === 'dob' ? '5 aug 2006' : '8 aug', required: box.required, defaultValue: box.value ? pretty(box.value) : '' });
  const pick = document.createElement('button');
  Object.assign(pick, { type: 'button', className: 'btn', textContent: 'Calendar' });
  const label = box.closest('label')?.querySelector('span')?.textContent || box.getAttribute('aria-label');
  const hint = box.closest('label')?.querySelector('small')?.textContent;
  if (hint) text.setAttribute('aria-description', hint);
  if (label) { text.setAttribute('aria-label', label); pick.setAttribute('aria-label', `Calendar for ${label.toLowerCase()}`); } // or the button's word would be read as part of it
  box.required = false; box.tabIndex = -1; box.setAttribute('aria-hidden', 'true');
  box.replaceWith(wrap);
  wrap.append(text, box, pick);
  const read = (v) => {
    if (!camp) return readDate(v, localToday, box.name === 'dob');
    const day = readCampDay(camp, v, localToday, campDates.start.box.value);
    const both = day === null && camp !== 'reply' && readCampDays(v, localToday);
    if (!both) return day;
    campDates[camp === 'start' ? 'end' : 'start'].set(both[camp === 'start' ? 1 : 0]);
    return both[camp === 'start' ? 0 : 1];
  };
  const check = () => {
    const v = text.value.trim();
    const iso = !v ? '' : box.value && v === pretty(box.value) ? box.value : read(v);
    let msg = '';
    if (iso === null) msg = box.name === 'dob' ? 'Type the full date, like 5 aug 2006.' : 'Type a date like 8 aug or 8/8.';
    else if (iso && box.max && iso > box.max) msg = `Choose ${pretty(box.max)} or earlier.`;
    else if (iso && box.min && iso < box.min) msg = `Choose ${pretty(box.min)} or later.`;
    const begins = camp && iso && campDates.start.box.value;
    if (begins && camp === 'end' && iso < begins) msg = 'The last day is before the first day.';
    if (begins && camp === 'reply' && iso > begins) msg = 'This is after the camp begins.';
    text.setCustomValidity(msg);
    if (iso !== null) box.value = iso;
    return iso;
  };
  text.addEventListener('input', check);
  text.addEventListener('focus', () => text.select());
  text.addEventListener('blur', () => { const iso = check(); if (iso) text.value = pretty(iso); });
  box.addEventListener('change', () => { text.value = box.value ? pretty(box.value) : ''; check(); });
  pick.addEventListener('click', () => box.showPicker());
  if (!camp) return;

  // Camp form: Enter adds the date and goes to the next box, as Enter does when planning parades.
  let typed = ''; // what was typed without a year, read again when the first day changes
  const help = Object.assign(document.createElement('small'), { className: 'problem' });
  help.setAttribute('role', 'status');
  wrap.after(help);
  text.enterKeyHint = 'next';
  const say = () => { help.textContent = text.value.trim() ? text.validationMessage : ''; };
  const others = () => { if (camp === 'start') for (const k of ['end', 'reply']) campDates[k].again(); };
  campDates[camp] = {
    box,
    set: (iso) => { typed = ''; box.value = iso; text.value = pretty(iso); check(); say(); },
    again: () => { if (!typed) return; text.value = typed; const iso = check(); if (iso) text.value = pretty(iso); say(); },
  };
  text.addEventListener('input', () => { typed = /\d{4}/.test(text.value) ? '' : text.value; if (help.textContent) say(); });
  text.addEventListener('blur', () => { say(); others(); });
  box.addEventListener('change', () => { typed = ''; say(); others(); });
  text.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    check(); say();
    if (help.textContent) return;
    const boxes = $$('input, select, textarea', box.form).filter((x) => x.tabIndex >= 0 && x.offsetParent && x.type !== 'hidden');
    boxes[boxes.indexOf(text) + 1]?.focus();
  });
});

// Camp form: "Type a new name" opens the two boxes for it right there.
$$('[data-newtype]').forEach((extra) => {
  const list = extra.closest('form').querySelector('[name=type_id]');
  const sync = () => {
    const yes = list.value === 'new';
    extra.hidden = !yes;
    $$('input', extra).forEach((x) => { x.required = yes; });
    return yes;
  };
  list.addEventListener('change', () => { if (sync()) extra.querySelector('input').focus(); });
  sync();
});

// Semester planner
const plan = document.querySelector('[data-plan]');
if (plan && !readParades) plan.querySelector('[data-typedhelp]').textContent = 'This page did not arrive completely. Open it again to plan parades.';
else if (plan) {
  const sem = { year: +plan.dataset.year, from: +plan.dataset.from, to: +plan.dataset.to };
  const typed = document.getElementById('typed');
  const help = plan.querySelector('[data-typedhelp]');
  const day = (iso) => plan.querySelector(`[data-day="${iso}"]`);
  const chosen = new Map();
  let month = null;
  const usual = () => plan.querySelector('[name=mode]:checked').value;
  const show = (iso) => {
    const b = day(iso); const s = chosen.get(iso);
    b.classList.toggle('on', Boolean(s)); b.classList.toggle('long', s === '14:00');
    b.querySelector('i').textContent = s ? (s === '14:00' ? '2-6' : '4-6') : '';
    b.setAttribute('aria-label', `${pretty(iso)}, ${s ? `parade ${s === '14:00' ? '2 to 6' : '4 to 6'}` : 'no parade'}`);
  };
  const total = () => {
    const classes = [...chosen.values()].reduce((n, s) => n + (s === '14:00' ? 2 : 1), 0);
    const { already, target } = plan.dataset;
    plan.querySelector('[data-plancount]').textContent = chosen.size
      ? `${chosen.size} new ${chosen.size === 1 ? 'day adds' : 'days add'} ${classes} ${classes === 1 ? 'parade' : 'parades'}. Semester total: ${classes + +already}. Target: ${target}`
      : `${already} ${already === '1' ? 'parade' : 'parades'} on the schedule. Target: ${target}`;
    plan.querySelectorAll('.mini').forEach((m) => {
      const at = m.querySelector('[data-had]');
      const n = +at.dataset.had + m.querySelectorAll('.on').length + m.querySelectorAll('.on.long').length;
      at.textContent = n ? `${n} ${n === 1 ? 'parade' : 'parades'}` : '';
    });
    plan.querySelector('[data-plansave]').disabled = !chosen.size;
    dirty = chosen.size > 0;
  };
  plan.addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    const iso = b.dataset.day; const now = chosen.get(iso); const first = b.dataset.first;
    if (!now) { b.dataset.first = usual(); chosen.set(iso, usual()); }
    else if (now === first) chosen.set(iso, now === '14:00' ? '16:00' : '14:00');
    else chosen.delete(iso);
    show(iso); total();
  });
  const addTyped = () => {
    if (!typed.value.trim()) return;
    const got = readParades(typed.value, sem, month);
    month = got.month;
    const taken = got.days.filter((d) => !day(d.date));
    const fresh = got.days.filter((d) => day(d.date));
    fresh.forEach((d) => { const s = d.start || usual(); day(d.date).dataset.first = s; chosen.set(d.date, s); show(d.date); });
    total();
    help.textContent = [fresh.length && `Added ${fresh.slice(0, 6).map((d) => `${pretty(d.date).replace(/,? \d{4}$/, '')}`).join('; ')}${fresh.length > 6 ? ` and ${fresh.length - 6} more` : ''}.`,
      taken.length && `${taken.length} already on the schedule.`, ...got.problems].filter(Boolean).join(' ');
    help.classList.toggle('problem', got.problems.length > 0);
    typed.value = got.bad.join(', ');
  };
  typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });
  on('[data-addtyped]', 'click', () => { addTyped(); typed.focus(); });
  plan.addEventListener('submit', (e) => {
    if (typed.value.trim()) {
      addTyped();
      if (typed.value.trim()) { e.preventDefault(); e.stopPropagation(); typed.focus(); return; }
    }
    plan.querySelector('[data-chosen]').replaceChildren(...[...chosen].map(([d, s]) => Object.assign(document.createElement('input'), { type: 'hidden', name: 'p', value: `${d}|${s}` })));
  });
}

// Old batches: optional and extra columns appear when they are wanted.
$$('[data-old]').forEach((form) => {
  const show = (key, yes) => $$(`[data-c="${key}"]`, form).forEach((x) => { x.hidden = !yes; });
  $$('[name=cols]', form).forEach((b) => {
    show(b.value, b.checked);
    b.addEventListener('change', () => show(b.value, b.checked));
  });
  const boxes = $$('[data-extra]', form);
  boxes.forEach((box) => {
    const label = box.querySelector('input');
    const key = box.dataset.extra;
    const open = (yes) => { box.hidden = !yes; show(key, yes); };
    box.open = open;
    open(Boolean(label.value));
    label.addEventListener('input', () => $$(`th[data-c="${key}"]`, form).forEach((h) => { h.textContent = label.value || 'Extra'; }));
  });
  const add = form.querySelector('[data-addextra]');
  add.addEventListener('click', () => {
    const next = boxes.find((b) => b.hidden);
    next.open(true);
    next.querySelector('input').focus();
    add.disabled = !boxes.some((b) => b.hidden);
  });
});

// Names sheet: Enter and arrows move, paste fills cells, new rows appear as needed.
$$('table.grid').forEach((table) => {
  const body = table.tBodies[0];
  const cells = (row) => $$('td:not(.drop) input', row).filter((x) => !x.closest('td').hidden);
  const addRow = () => {
    const row = body.rows[body.rows.length - 1].cloneNode(true);
    const i = body.rows.length;
    row.className = '';
    $$('input', row).forEach((x) => { x.name = x.name.replace(/\d+$/, i); x.value = ''; });
    row.querySelector('.drop')?.replaceChildren();
    row.querySelector('[data-sno]').textContent = i + 1;
    body.append(row);
    return row;
  };
  const rowAt = (i) => { while (i >= body.rows.length) addRow(); return body.rows[i]; };
  const place = (el) => { const tr = el.closest('tr'); return [tr.sectionRowIndex, cells(tr).indexOf(el)]; };
  const changed = () => {
    dirty = true;
    const n = [...body.rows].filter((r) => cells(r)[0].value.trim()).length;
    table.closest('section').querySelector('[data-rows]').textContent = n;
    document.querySelector('[data-sheetstate]').textContent = 'Not saved yet';
    if (cells(body.rows[body.rows.length - 1]).some((c) => c.value)) addRow();
  };
  body.addEventListener('input', changed);
  body.addEventListener('keydown', (e) => {
    if (!e.target.matches('td:not(.drop) input') || e.isComposing) return;
    const [r, c] = place(e.target);
    const to = e.key === 'Enter' || e.key === 'ArrowDown' ? r + 1 : e.key === 'ArrowUp' ? r - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to >= 0) { const next = cells(rowAt(to))[c]; next.focus(); next.select(); }
  });
  body.addEventListener('paste', (e) => {
    const text = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '');
    if (!e.target.matches('td:not(.drop) input') || !/[\t\n]/.test(text)) return;
    e.preventDefault();
    const [r, c] = place(e.target);
    let rows = text.split('\n').map((l) => l.split('\t').map((x) => x.trim()));
    if (c === 0) {
      if (/^(s\.?\s*no\.?|sl\.?\s*no\.?|name|cadet name)$/i.test(rows[0][0])) rows = rows.slice(1);
      if (rows.length && rows.every((x) => x.length > 1 && /^\d*\.?$/.test(x[0]))) rows = rows.map((x) => x.slice(1)); // a serial number column
    }
    rows.forEach((vals, i) => { const cs = cells(rowAt(r + i)); vals.forEach((v, j) => { if (cs[c + j]) cs[c + j].value = v.slice(0, cs[c + j].maxLength); }); });
    changed();
  });
});

// Opened from its icon, as an app: the phone's own buttons are missing there, so a few things are done for it.
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) (await more('phone-app.js')).comeBack?.(() => dirty);
