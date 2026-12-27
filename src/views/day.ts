import { bigDate, dailyLine, smallDate, today } from '../dates';
import { bar, h, SPREAD } from '../dom';
import { periodOf, placeTasks, resolveTimes, slotKey, splitTime, type Period, type Placed } from '../link';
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

export function dayView(day: Day, signature: string | undefined, save: () => void): DayView {
  const changed = () => { save(); showTasks(); };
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
      const all = [...el.querySelectorAll<HTMLElement>(`[data-group="${group}"]`)].filter(x => x.offsetParent);
      (all[all.indexOf(f) + 1] ?? f).focus();
      if (all.at(-1) === f) f.blur();
    });
    return f;
  };

  const header = (side: 'left' | 'right', sig = false) => h('header', { cls: `date-head ${side}` },
    h('h1', {}, bigDate(day.date)), h('span', { cls: 'small-date' }, smallDate(day.date)),
    sig && signature ? h('img', { cls: 'signature', src: signature, alt: 'My signature' }) : null);

  // AM / PM buttons that sit above the number pad while a time is being typed
  let choose: (p: Period) => void = () => {}, current = () => '';
  const periods: (() => void)[] = [];
  const periodButtons = (['AM', 'PM'] as const).map(p => {
    const b = h('button', { cls: 'btn' }, p);
    // Both keep the time field focused, so the keyboard stays open. (Cancelling pointerdown would cancel the tap in WebKit.)
    b.addEventListener('touchend', e => { e.preventDefault(); choose(p); });
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => choose(p));
    return b;
  });
  const ampm = h('div', { cls: 'ampm', hidden: true, role: 'group', 'aria-label': 'Morning or afternoon' }, ...periodButtons);
  const markPeriod = () => periodButtons.forEach(b => {
    b.classList.toggle('primary', b.textContent === current());
    b.setAttribute('aria-pressed', String(b.textContent === current()));
  });

  const taskRow = (t: Task, i: number, group: string, name: string) => {
    const pri = h('input', { cls: 'pri', maxlength: 3, 'aria-label': `${name} ${i + 1} priority`, autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' });
    pri.value = t.pri;
    pri.addEventListener('input', () => { t.pri = pri.value.toUpperCase(); changed(); });
    pri.addEventListener('blur', () => { pri.value = t.pri; });
    const time = (key: 'start' | 'end') => {
      const f = h('input', { cls: 'time', maxlength: 8, inputmode: 'numeric', placeholder: ':', 'aria-label': `${name} ${i + 1} ${key} time`, autocomplete: 'off' });
      let { time: typed, period } = splitTime(t[key]);
      f.value = typed;
      const store = (v: string) => {
        const next = v && period ? `${v} ${period}` : v;
        if (next !== t[key]) { t[key] = next; changed(); }
      };
      f.addEventListener('input', () => { if (!f.value) period = ''; store(f.value); });
      f.addEventListener('blur', () => {
        const s = splitTime(f.value); // a real keyboard can type "7pm"
        if (s.period) period = s.period;
        f.value = formatTime(s.time);
        store(f.value);
        ampm.hidden = true;
      });
      f.addEventListener('focus', () => {
        choose = p => { period = p; store(f.value); markPeriod(); };
        current = () => period || label.textContent || '';
        markPeriod();
        ampm.hidden = false;
      });
      const label = h('span', { cls: 'period', 'aria-hidden': 'true' });
      return { field: h('span', { cls: 'time-cell' }, f, label), label };
    };
    const start = time('start'), end = time('end');
    periods.push(() => {
      const r = resolveTimes(t);
      start.label.textContent = r.start === null ? '' : periodOf(r.start);
      end.label.textContent = r.end === null ? '' : periodOf(r.end);
    });
    return h('div', { cls: 'task-row' }, pri,
      line(t.task, v => { t.task = v; }, `${name} ${i + 1} task`, group),
      h('div', { cls: 'times' }, start.field, h('span', { cls: 'dash', 'aria-hidden': 'true' }, '–'), end.field));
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
      return h('div', { cls: `slot q${q}`, 'data-slot': key },
        h('span', { cls: 'when', 'aria-hidden': 'true' }, q ? String(q) : h('b', {}, String(n), h('i', {}, ap))),
        h('div', { cls: 'entry' }, h('div', { cls: 'links' }), line(day.schedule[key] ?? '', v => { if (v) day.schedule[key] = v; else delete day.schedule[key]; },
          `${n}:${String(q).padStart(2, '0')} ${ap}`, 'schedule')));
    }));
  });
  const boxes = h('div', { cls: 'boxes', 'aria-hidden': 'true' });
  const hoursEl = h('div', { cls: 'hours' }, boxes, ...hours);
  const schedule = h('section', { cls: 'sheet schedule', 'aria-label': 'Schedule' }, header('left'),
    h('div', { cls: 'body' }, bar('SCHEDULE  ·  6 AM – 12 AM'), hoursEl, h('div', { cls: 'midnight' }, '12 AM')));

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
  const el = h('div', { cls: 'day' }, h('div', { cls: 'tabs', role: 'tablist', 'aria-label': 'Pages' }, ...tabs), pager, ampm);

  let width = 0;
  const mark = () => tabs.forEach((t, i) => t.setAttribute('aria-selected', String(i === page)));
  const go = (i: number, smooth = false) => {
    page = i; mark();
    pager.scrollTo({ left: i * pager.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  };
  pager.addEventListener('scroll', () => {
    if (SPREAD.matches || pager.clientWidth !== width) return; // ignore the jump while the phone is rotating
    const i = Math.min(2, Math.max(0, Math.round(pager.scrollLeft / width)));
    if (i !== page) { page = i; mark(); }
  });
  mark();

  /** Shows planned tasks on the schedule, each in a box from its start time to its end time. */
  let shown = '', placed: Placed[] = [];
  const LANE = 12; // a task that overlaps another sits in its own box, stepped in by this much
  function drawBoxes() {
    const rows = [...schedule.querySelectorAll<HTMLElement>('.slot')], top = hoursEl.getBoundingClientRect().top + hoursEl.clientTop;
    const spots = placed.map(p => {
      const link = schedule.querySelector(`[data-task="${p.group}${p.index}"]`)!.getBoundingClientRect();
      return { y: link.top - top, end: rows[p.last].getBoundingClientRect().bottom - top, x: rows[p.first].querySelector<HTMLElement>('.entry')!.offsetLeft + p.lane * LANE };
    });
    boxes.replaceChildren(...spots.map(s => {
      const b = h('div', { cls: 'box' });
      Object.assign(b.style, { top: `${s.y + 2}px`, height: `${s.end - s.y - 4}px`, left: `${s.x + 4}px` });
      return b;
    }));
  }
  function showTasks() {
    periods.forEach(f => f());
    if (!ampm.hidden) markPeriod();
    placed = placeTasks(day);
    const key = JSON.stringify(placed);
    if (key === shown) return;
    shown = key;
    schedule.querySelectorAll<HTMLElement>('.slot').forEach((row, n) => {
      const here = placed.filter(p => p.first <= n && p.last >= n), starting = here.filter(p => p.first === n);
      const entry = row.querySelector<HTMLElement>('.entry')!, own = row.querySelector('textarea')!;
      own.style.paddingLeft = here.length ? `${Math.max(...here.map(p => p.lane)) * LANE + 13}px` : '';
      entry.querySelector('.links')!.replaceChildren(...starting.map(p => h('button', {
        cls: 'link', 'data-task': p.group + p.index, 'aria-label': `${p.label}, ${p.time}, open in plan`, onclick: () => openTask(p.group, p.index),
      }, h('span', {}, p.pri && h('b', {}, p.pri), p.pri && p.task ? '  ' : null, p.task), h('small', {}, p.time))));
      entry.querySelectorAll<HTMLElement>('.link').forEach((b, i) => { b.style.paddingLeft = `${starting[i].lane * LANE + 13}px`; });
      // The task fills its line, as if written there. Anything already written on that line stays visible below it.
      const hide = starting.length > 0 && !day.schedule[slotKey(n)] && document.activeElement !== own;
      if (own.hidden !== hide) { own.hidden = hide; if (!hide && width) autosize([own]); }
    });
    if (width) drawBoxes();
  }
  function openTask(group: string, index: number) {
    if (!SPREAD.matches) go(0);
    const field = plan.querySelectorAll<HTMLElement>(`[data-group="${group}"]`)[index];
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  showTasks();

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
      new ResizeObserver(() => { if (hoursEl.isConnected) drawBoxes(); }).observe(hoursEl); // rows grow as notes wrap
    },
  };
}
