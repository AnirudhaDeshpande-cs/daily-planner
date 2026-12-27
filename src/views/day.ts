import { bigDate, dailyLine, smallDate, today } from '../dates';
import { bar, h, SPREAD } from '../dom';
import { formatTime, HOURS, QUARTERS, slot, type Day, type Task } from '../model';

export const PAGES = ['Plan', 'Schedule', 'Journal'];
let page = 0; // stays on the same page when the day changes

export interface DayView { el: HTMLElement; mounted(): void }

function autosize(fields: Iterable<HTMLTextAreaElement>) {
  // Read all, then write all, so the browser lays the page out only twice.
  const list = [...fields];
  for (const f of list) f.style.height = '0px';
  const heights = list.map(f => f.scrollHeight);
  list.forEach((f, i) => { f.style.height = `${heights[i]}px`; });
}

export function dayView(day: Day, signature: string | undefined, changed: () => void): DayView {
  /** One ruled line of writing. Wraps when long; Return moves to the next line. */
  const line = (value: string, set: (v: string) => void, label: string, group: string) => {
    const f = h('textarea', { cls: 'line', rows: 1, 'aria-label': label, 'data-group': group, enterkeyhint: 'next', autocomplete: 'off' });
    f.value = value;
    f.addEventListener('input', () => {
      if (f.value.includes('\n')) f.value = f.value.replace(/\s*\n\s*/g, ' ');
      autosize([f]);
      set(f.value);
      changed();
    });
    f.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const all = [...el.querySelectorAll<HTMLElement>(`[data-group="${group}"]`)];
      (all[all.indexOf(f) + 1] ?? f).focus();
      if (all.at(-1) === f) f.blur();
    });
    return f;
  };

  const header = (side: 'left' | 'right', sig = false) => h('header', { cls: `date-head ${side}` },
    h('h1', {}, bigDate(day.date)), h('span', { cls: 'small-date' }, smallDate(day.date)),
    sig && signature ? h('img', { cls: 'signature', src: signature, alt: 'My signature' }) : null);

  const taskRow = (t: Task, i: number, group: string, name: string) => {
    const pri = h('input', { cls: 'pri', maxlength: 3, 'aria-label': `${name} ${i + 1} priority`, autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' });
    pri.value = t.pri;
    pri.addEventListener('input', () => { t.pri = pri.value.toUpperCase(); changed(); });
    pri.addEventListener('blur', () => { pri.value = t.pri; });
    const time = (key: 'start' | 'end') => {
      const f = h('input', { cls: 'time', maxlength: 5, inputmode: 'numeric', placeholder: ':', 'aria-label': `${name} ${i + 1} ${key} time`, autocomplete: 'off' });
      f.value = t[key];
      f.addEventListener('input', () => { t[key] = f.value; changed(); });
      f.addEventListener('blur', () => {
        const v = formatTime(f.value);
        if (v !== t[key]) { t[key] = v; changed(); }
        f.value = v;
      });
      return f;
    };
    return h('div', { cls: 'task-row' }, pri,
      line(t.task, v => { t.task = v; }, `${name} ${i + 1} task`, group),
      h('div', { cls: 'times' }, time('start'), h('span', { cls: 'dash', 'aria-hidden': 'true' }, '–'), time('end')));
  };
  const taskList = (rows: Task[], title: string, group: string, name: string) => [
    bar(title),
    h('div', { cls: 'task-row columns', 'aria-hidden': 'true' }, h('span', {}, 'PRI'), h('span', {}, 'TASK'), h('span', {}, 'START – END')),
    ...rows.map((t, i) => taskRow(t, i, group, name)),
  ];
  const plain = (values: string[], group: string, name: string) =>
    values.map((v, i) => h('div', { cls: 'plain-row' }, line(v, x => { values[i] = x; }, `${name} ${i + 1}`, group)));

  const plan = h('section', { cls: 'sheet plan', 'aria-label': 'Plan' }, header('left', true),
    h('div', { cls: 'body' },
      ...taskList(day.business, 'BUSINESS / CAREER', 'business', 'Business'),
      h('div', { cls: 'gap' }),
      ...taskList(day.personal, 'PERSONAL', 'personal', 'Personal'),
      h('div', { cls: 'gap' }),
      bar('NIGHTLY REVIEW'),
      h('h3', { cls: 'sub' }, 'ACCOMPLISHED TODAY'),
      ...plain(day.review, 'review', 'Accomplished')));

  const hours = HOURS.map(hour => {
    const n = hour > 12 ? hour - 12 : hour, ap = hour < 12 ? 'AM' : 'PM';
    return h('div', { cls: 'hour', 'data-hour': hour }, ...QUARTERS.map(q => {
      const key = slot(hour, q);
      return h('div', { cls: `slot q${q}` },
        h('span', { cls: 'when', 'aria-hidden': 'true' }, q ? String(q) : h('b', {}, String(n), h('i', {}, ap))),
        line(day.schedule[key] ?? '', v => { if (v) day.schedule[key] = v; else delete day.schedule[key]; },
          `${n}:${String(q).padStart(2, '0')} ${ap}`, 'schedule'));
    }));
  });
  const schedule = h('section', { cls: 'sheet schedule', 'aria-label': 'Schedule' }, header('left'),
    h('div', { cls: 'body' }, bar('SCHEDULE  ·  6 AM – 12 AM'), h('div', { cls: 'hours' }, ...hours), h('div', { cls: 'midnight' }, '12 AM')));

  const quote = dailyLine(day.date);
  const notes = h('textarea', { cls: 'notes', 'aria-label': 'Notes, journal, ideas', autocomplete: 'off' });
  notes.value = day.notes;
  notes.addEventListener('input', () => { autosize([notes]); day.notes = notes.value; changed(); });
  const journal = h('section', { cls: 'sheet journal', 'aria-label': 'Journal' }, header('right'),
    h('div', { cls: 'body' },
      h('blockquote', {}, h('p', {}, quote.text), quote.author ? h('footer', {}, `— ${quote.author}`) : null),
      bar('NOTES  ·  JOURNAL  ·  IDEAS'), notes,
      h('div', { cls: 'gap' }), bar('WAITING ON / DELEGATED'), ...plain(day.waiting, 'waiting', 'Waiting on')));

  const pager = h('div', { cls: 'pager' }, plan, schedule, journal);
  const tabs = PAGES.map((name, i) => h('button', { role: 'tab', onclick: () => go(i, true) }, name));
  const el = h('div', { cls: 'day' }, h('div', { cls: 'tabs', role: 'tablist', 'aria-label': 'Pages' }, ...tabs), pager);

  const mark = () => tabs.forEach((t, i) => t.setAttribute('aria-selected', String(i === page)));
  const go = (i: number, smooth = false) => {
    page = i; mark();
    pager.scrollTo({ left: i * pager.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  };
  let width = 0;
  pager.addEventListener('scroll', () => {
    if (SPREAD.matches || pager.clientWidth !== width) return; // ignore the jump while the phone is rotating
    const i = Math.min(2, Math.max(0, Math.round(pager.scrollLeft / width)));
    if (i !== page) { page = i; mark(); }
  });
  mark();

  return {
    el,
    mounted() {
      new ResizeObserver(() => {
        if (!pager.isConnected || pager.clientWidth === width) return;
        const first = !width;
        width = pager.clientWidth;
        autosize(el.querySelectorAll('textarea'));
        if (SPREAD.matches) return;
        go(page);
        if (first && day.date === today()) {
          // On today's schedule, start at the current hour.
          const now = schedule.querySelector<HTMLElement>(`[data-hour="${new Date().getHours()}"]`);
          if (now) schedule.scrollTop = now.offsetTop - 8;
        }
      }).observe(pager);
    },
  };
}
