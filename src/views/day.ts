import { addDays, bigDate, dailyLine, MONTHS, parts, smallDate, today, weekOf, type ISODate } from '../dates';
import { bar, h, SPREAD } from '../dom';
import { placeTasks, resolveTimes, slotKey } from '../link';
import { HOURS, type Day, type Task } from '../model';
import { freeRow, openTaskSheet, toStored, type Group } from './sheet';

export const PAGES = ['Plan', 'Schedule', 'Journal'];
let page = 0; // stays on the same page when the day changes
const ROW = 21; // height of a quarter hour on the schedule

export interface DayView { el: HTMLElement; mounted(): void; add(): void }

function autosize(fields: Iterable<HTMLTextAreaElement>) {
  const list = [...fields];
  for (const f of list) f.style.height = '0px';
  const heights = list.map(f => f.scrollHeight);
  list.forEach((f, i) => { f.style.height = `${heights[i]}px`; });
}
const short = (m: number) => toStored(m).replace(/ [AP]M$/, '');

export function dayView(day: Day, signature: string | undefined, filled: Set<ISODate>, save: () => void, openDay: (d: ISODate) => void): DayView {
  const changed = () => { save(); draw(); };

  const line = (value: string, set: (v: string) => void, label: string, group: string) => {
    const f = h('textarea', { cls: 'line', rows: 1, 'aria-label': label, 'data-group': group, enterkeyhint: 'next', autocomplete: 'off' });
    f.value = value;
    f.addEventListener('input', () => {
      if (f.value.includes('\n')) f.value = f.value.replace(/\s*\n\s*/g, ' ');
      autosize([f]); set(f.value); save();
    });
    f.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const all = [...el.querySelectorAll<HTMLElement>(`[data-group="${group}"]`)], next = all[all.indexOf(f) + 1];
      if (next) next.focus(); else f.blur();
    });
    return f;
  };
  const plain = (values: string[], group: string, name: string) =>
    values.map((v, i) => h('div', { cls: 'plain-row' }, line(v, x => { values[i] = x; }, `${name} ${i + 1}`, group)));
  const edit = (group: Group, index?: number, start?: number, note?: () => void) => openTaskSheet({ day, group, index, start, note, changed });

  // ---- header: the date, the week, the three pages ----
  const week = h('div', { cls: 'week', role: 'group', 'aria-label': 'This week' }, ...weekOf(day.date).map((d, i) => {
    const { m, d: n } = parts(d);
    return h('button', {
      cls: `${i === 0 || i === 6 ? 'weekend' : ''}${d === today() ? ' today' : ''}`, 'data-date': d, onclick: () => openDay(d),
      'aria-current': d === day.date ? 'date' : undefined, 'aria-label': `${n} ${MONTHS[m - 1]}${filled.has(d) ? ', has entries' : ''}`,
    }, h('span', {}, 'SMTWTFS'[i]), h('b', {}, String(n)), filled.has(d) && h('i', {}));
  }));
  // Swiping the week strip moves by a week
  let swipeX = 0;
  week.addEventListener('touchstart', e => { swipeX = e.touches[0].clientX; }, { passive: true });
  week.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - swipeX; if (Math.abs(dx) > 60) { e.preventDefault(); openDay(addDays(day.date, dx < 0 ? 7 : -7)); } });
  const tabs = PAGES.map((name, i) => h('button', { role: 'tab', onclick: () => go(i, true) }, name));
  const head = h('header', { cls: 'day-head' },
    h('div', { cls: 'title' }, h('h1', {}, bigDate(day.date)), h('span', { cls: 'small-date' }, smallDate(day.date)),
      signature ? h('img', { cls: 'signature', src: signature, alt: 'My signature' }) : null),
    week, h('div', { cls: 'tabs', role: 'tablist', 'aria-label': 'Pages' }, ...tabs));

  // ---- plan ----
  const lists = { business: h('div', { cls: 'tasks' }), personal: h('div', { cls: 'tasks' }) };
  const rank = (t: Task) => t.pri.replace(/\d+/, n => n.padStart(3, '0')) || '~';
  const drawList = (g: Group) => {
    const rows = day[g].map((t, i) => ({ t, i })).filter(({ t }) => t.task.trim() || t.pri.trim() || t.start.trim());
    rows.sort((a, b) => (rank(a.t) < rank(b.t) ? -1 : rank(a.t) > rank(b.t) ? 1 : (resolveTimes(a.t).start ?? 9999) - (resolveTimes(b.t).start ?? 9999)));
    lists[g].replaceChildren(...rows.map(({ t, i }) => {
      const r = resolveTimes(t);
      return h('button', { cls: 'task', onclick: () => edit(g, i) }, h('b', { cls: 'pri' }, t.pri), h('span', {}, t.task || 'Untitled'),
        h('small', {}, r.start === null ? '' : h('span', {}, toStored(r.start)), r.end === null ? null : h('span', {}, toStored(r.end))));
    }), freeRow(day, g) < 0 ? '' : h('button', { cls: 'task add', 'aria-label': `Add a ${g} task`, onclick: () => edit(g) }, h('b', { cls: 'pri' }, '+'), h('span', {}, 'Add a task')));
  };
  const plan = h('section', { cls: 'sheet plan', 'aria-label': 'Plan' },
    bar('BUSINESS / CAREER'), lists.business, bar('PERSONAL', 'open'), lists.personal,
    bar('NIGHTLY REVIEW', 'quiet'), h('h3', { cls: 'sub' }, 'Accomplished today'), ...plain(day.review, 'review', 'Accomplished'));

  // ---- schedule ----
  const layer = h('div', { cls: 'layer' });
  const grid = h('div', { cls: 'grid-hours' }, ...HOURS.map(hour => h('div', { cls: 'hr', 'data-hour': hour },
    h('b', {}, String(hour > 12 ? hour - 12 : hour), h('i', {}, hour < 12 ? 'AM' : 'PM')), ...['15', '30', '45'].map(q => h('span', { cls: `q${q}` }, q)))), layer);
  grid.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('.block, .note')) return;
    const n = Math.min(71, Math.max(0, Math.floor((e.clientY - grid.getBoundingClientRect().top) / ROW)));
    edit('business', undefined, 360 + n * 15, () => writeNote(n));
  });
  const place = (el: HTMLElement, first: number, last: number) => Object.assign(el.style, { top: `${first * ROW + 1}px`, height: `${(last - first + 1) * ROW - 1}px` });
  function writeNote(n: number) {
    const key = slotKey(n);
    const f = h('textarea', { cls: 'note', rows: 1, 'aria-label': `Note at ${toStored(360 + n * 15)}`, enterkeyhint: 'done' });
    f.value = day.schedule[key] ?? '';
    place(f, n, n + 1);
    f.addEventListener('input', () => { const v = f.value.replace(/\s*\n\s*/g, ' '); if (v) day.schedule[key] = v; else delete day.schedule[key]; save(); });
    f.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); f.blur(); } });
    f.addEventListener('blur', () => draw());
    layer.querySelector(`[data-note="${key}"]`)?.remove();
    layer.append(f); f.focus();
  }
  const drawSchedule = () => {
    const placed = placeTasks(day);
    // Overlapping tasks share the width side by side
    const lanesNear = (a: number, b: number) => 1 + Math.max(...placed.filter(p => p.first <= b && p.last >= a).map(p => p.lane));
    const blocks = placed.map(p => {
      const lanes = lanesNear(p.first, p.last), rows = p.last - p.first + 1;
      const b = h('button', { cls: `block ${p.group}${rows < 3 ? ' slim' : ''}${lanes > 1 ? ' narrow' : ''}`, onclick: () => edit(p.group, p.index), 'aria-label': `${p.label}, ${p.time}` },
        h('span', {}, p.pri && h('b', {}, p.pri), p.pri && ' ', p.task), h('small', {}, (r => (r.end === null ? short(r.start!) : `${short(r.start!)} – ${short(r.end)}`))(resolveTimes(day[p.group][p.index]))));
      // A note inside the box needs its line: keep the title to one line, and drop the time if the note sits right under it
      const under = Object.entries(day.schedule).filter(([, v]) => v.trim()).map(([k]) => (Number(k.slice(0, 2)) - 6) * 4 + Number(k.slice(2)) / 15 - p.first).filter(n => n >= 0 && n < rows);
      if (under.length) b.classList.add('has-note');
      if (under.some(n => n < 2)) b.classList.add('note-high');
      place(b, p.first, p.last);
      b.style.left = `${p.lane / lanes * 100}%`; b.style.width = `calc(${100 / lanes}% - 3px)`;
      return b;
    });
    const notes = Object.entries(day.schedule).filter(([, v]) => v.trim()).map(([key, v]) => {
      const n = (Number(key.slice(0, 2)) - 6) * 4 + Number(key.slice(2)) / 15;
      const inTask = placed.find(p => p.first <= n && p.last >= n);
      const b = h('button', { cls: `note${inTask ? ` in ${inTask.group}` : ''}`, 'data-note': key, onclick: () => writeNote(n), 'aria-label': `Note: ${v}` }, v);
      place(b, n === inTask?.first ? n + 1 : n, n === inTask?.first ? n + 1 : n);
      return b;
    });
    layer.replaceChildren(...blocks, ...notes);
    if (day.date === today()) {
      const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
      if (m >= 360) { const l = h('i', { cls: 'now' }); l.style.top = `${(m - 360) / 15 * ROW}px`; layer.append(l); }
    }
  };
  const schedule = h('section', { cls: 'sheet schedule', 'aria-label': 'Schedule' }, grid, h('div', { cls: 'midnight' }, '12 AM'));

  // ---- journal ----
  const quote = dailyLine(day.date);
  const notes = h('textarea', { cls: 'notes', 'aria-label': 'Notes, journal, ideas', autocomplete: 'off' });
  notes.value = day.notes;
  notes.addEventListener('input', () => { autosize([notes]); day.notes = notes.value; save(); });
  const journal = h('section', { cls: 'sheet journal', 'aria-label': 'Journal' },
    h('blockquote', {}, h('p', {}, quote.text), quote.author ? h('footer', {}, `— ${quote.author}`) : null),
    bar('NOTES  ·  JOURNAL  ·  IDEAS'), notes, bar('WAITING ON / DELEGATED', 'quiet'), ...plain(day.waiting, 'waiting', 'Waiting on'));

  function draw() { drawList('business'); drawList('personal'); drawSchedule(); }
  draw();

  const pager = h('div', { cls: 'pager' }, plan, schedule, journal);
  const el = h('div', { cls: 'day' }, head, pager);
  let width = 0;
  const mark = () => tabs.forEach((t, i) => t.setAttribute('aria-selected', String(i === page)));
  const go = (i: number, smooth = false) => { page = i; mark(); pager.scrollTo({ left: i * pager.clientWidth, behavior: smooth ? 'smooth' : 'instant' }); };
  pager.addEventListener('scroll', () => {
    if (SPREAD.matches || pager.clientWidth !== width) return;
    const i = Math.min(2, Math.max(0, Math.round(pager.scrollLeft / width)));
    if (i !== page) { page = i; mark(); }
  });
  mark();

  return {
    el,
    add: () => edit('business'),
    mounted() {
      const fit = () => {
        if (!pager.isConnected || pager.clientWidth === width) return;
        const first = !width;
        width = pager.clientWidth;
        autosize(el.querySelectorAll<HTMLTextAreaElement>('.line, .notes'));
        if (!SPREAD.matches) go(page);
        if (first) {
          // Start at the first thing planned, or an hour before now
          const firstTask = placeTasks(day)[0]?.first, now = day.date === today() ? (new Date().getHours() - 7) * 4 : undefined;
          schedule.scrollTop = Math.max(0, Math.min(now ?? firstTask ?? 4, firstTask ?? 99) * ROW - 12);
        }
      };
      fit(); // at once, so a very early swipe isn't undone
      new ResizeObserver(fit).observe(pager);
    },
  };
}
