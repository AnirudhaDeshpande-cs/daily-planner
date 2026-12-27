import { ask, h } from '../dom';
import { nextNumber, periodOf, resolveTimes, type Placed } from '../link';
import { TASK_ROWS, type Day, type Task } from '../model';

export type Group = Placed['group'];
export const GROUP_NAMES: Record<Group, string> = { business: 'Business', personal: 'Personal' };
const blank = (t: Task) => ![t.pri, t.task, t.start, t.end].some(v => v.trim());
export const freeRow = (day: Day, g: Group) => day[g].findIndex(blank);

const two = (n: number) => String(n).padStart(2, '0');
/** Minutes to the value of a time field ('19:00'), and to what the planner stores ('7:00 PM'). */
const toField = (m: number | null) => (m === null ? '' : `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`);
export const toStored = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${two(m % 60)} ${periodOf(m)}`;
const fromField = (v: string) => { const [a, b] = v.split(':').map(Number); return v ? a * 60 + b : null; };
export const LENGTHS: [string, number][] = [['15 min', 15], ['30 min', 30], ['45 min', 45], ['1 hr', 60], ['1½ hr', 90], ['2 hr', 120]];

interface Options {
  day: Day; group: Group; index?: number; start?: number;
  changed: () => void;
  /** Offered when the sheet was opened from an empty line of the schedule. */
  note?: () => void;
}

/** The one place to write or change a task. Every change is saved as it is made. */
export function openTaskSheet({ day, group, index, start, changed, note }: Options) {
  const isNew = index === undefined;
  let row = index ?? freeRow(day, group);
  if (row < 0) {
    const other: Group = group === 'business' ? 'personal' : 'business';
    if (freeRow(day, other) < 0) { void ask('Both lists are full: 13 business and 13 personal tasks.', 'OK', null); return; }
    group = other; row = freeRow(day, other);
  }
  // A new task joins the list once it has some words or a priority; until then only this copy exists.
  let t: Task = isNew ? { pri: '', task: '', start: '', end: '' } : day[group][row];
  if (start !== undefined) { t.start = toStored(start); t.end = toStored(Math.min(start + 60, 24 * 60)); }
  const update = () => {
    if (t.task.trim() || t.pri || !isNew) day[group][row] = t;
    else day[group][row] = { pri: '', task: '', start: '', end: '' };
    changed(); draw();
  };

  const name = h('textarea', { cls: 'sheet-task', rows: 1, placeholder: 'What needs doing?', 'aria-label': 'Task', enterkeyhint: 'done' });
  name.value = t.task;
  const grow = () => { name.style.height = '0'; name.style.height = `${name.scrollHeight}px`; };
  name.addEventListener('input', () => { t.task = name.value.replace(/\s*\n\s*/g, ' '); grow(); update(); });
  name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); } });

  const lists = (['business', 'personal'] as Group[]).map(g => h('button', { cls: 'choice', 'data-v': g, onclick: () => {
    if (g === group) return;
    const to = freeRow(day, g);
    if (to < 0) { void ask(`${GROUP_NAMES[g]} is full: it holds 13 tasks, as on paper.`, 'OK', null); return; }
    day[group][row] = { pri: '', task: '', start: '', end: '' };
    group = g; row = to;
    if (digit() && (auto || day[g].some(o => o.pri.trim().toUpperCase() === t.pri))) number(letter());
    update();
  } }, GROUP_NAMES[g]));

  const letter = () => /^[A-Z]/.exec(t.pri)?.[0] ?? '', digit = () => /\d+$/.exec(t.pri)?.[0] ?? '';
  // Choosing a letter fills in the next free number for this list; a number tapped by hand is left alone.
  const original = { pri: t.pri, group };
  let auto = false;
  const number = (l: string) => {
    auto = true;
    t.pri = group === original.group && original.pri.startsWith(l) ? original.pri : l + nextNumber(day[group].filter((_, i) => i !== row), l);
  };
  const letters = ['A', 'B', 'C'].map(v => h('button', { cls: 'choice', 'data-v': v, 'aria-label': `Priority ${v}`, onclick: () => { if (letter() === v) t.pri = ''; else number(v); update(); } }, v));
  const digits = Array.from({ length: TASK_ROWS }, (_, i) => String(i + 1)).map(v => h('button', { cls: 'choice', 'data-v': v, 'aria-label': `Number ${v}`, onclick: () => { t.pri = (letter() || 'A') + (digit() === v && !auto ? '' : v); auto = false; update(); } }, v));

  const from = h('input', { type: 'time', 'aria-label': 'Start' }), to = h('input', { type: 'time', 'aria-label': 'End' });
  from.addEventListener('input', () => {
    const before = resolveTimes(t), s = fromField(from.value);
    const length = before.start !== null && before.end !== null ? before.end - before.start : 60;
    t.start = s === null ? '' : toStored(s);
    t.end = s === null ? '' : toStored(Math.min(s + length, 24 * 60)); // moving the start keeps the length
    update();
  });
  to.addEventListener('input', () => { const e = fromField(to.value); t.end = e === null ? '' : toStored(e); update(); });
  const lengths = LENGTHS.map(([label, m]) => h('button', { cls: 'choice', 'data-v': m, onclick: () => {
    const s = resolveTimes(t).start;
    if (s !== null) { t.end = toStored(Math.min(s + m, 24 * 60)); update(); }
  } }, label));
  const lengthRow = h('div', { cls: 'choices lengths' }, ...lengths);

  const mark = (list: HTMLElement[], v: string) => list.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  function draw() {
    const r = resolveTimes(t);
    mark(lists, group); mark(letters, letter()); mark(digits, digit());
    if (document.activeElement !== from) from.value = toField(r.start);
    if (document.activeElement !== to) to.value = toField(r.end);
    mark(lengths, r.start !== null && r.end !== null ? String(r.end - r.start) : '');
    lengthRow.hidden = r.start === null;
    dlg.dataset.group = group;
  }

  let after: (() => void) | undefined;
  const close = () => dlg.close();
  const grip = h('div', { cls: 'sheet-head' }, h('b', {}, isNew ? 'New task' : 'Edit task'), h('button', { cls: 'btn primary', onclick: close }, 'Done'));
  const dlg = h('dialog', { cls: 'task-sheet', 'aria-label': isNew ? 'New task' : 'Task' },
    grip, name, h('div', { cls: 'choices segmented', role: 'group', 'aria-label': 'List' }, ...lists),
    h('div', { cls: 'field' }, h('span', {}, 'Priority'), h('div', { cls: 'choices segmented' }, ...letters)),
    h('div', { cls: 'numbers' }, ...digits),
    h('div', { cls: 'field' }, h('span', {}, 'Time'), h('div', { cls: 'choices times-row' }, from, h('span', {}, 'to'), to)),
    lengthRow,
    h('div', { cls: 'sheet-foot' },
      isNew ? (note ? h('button', { cls: 'text-btn', onclick: () => { t.task = t.pri = ''; update(); after = note; close(); } }, 'Write a note here instead') : null)
        : h('button', { cls: 'text-btn', onclick: async () => {
          if (!await ask('Delete this task?', 'Delete')) return;
          t = { pri: '', task: '', start: '', end: '' }; update(); close();
        } }, 'Delete task')));
  // Sit on top of the keyboard rather than under it.
  const vv = window.visualViewport;
  const place = () => { if (vv) { dlg.style.bottom = `${Math.max(0, document.documentElement.clientHeight - vv.height - vv.offsetTop)}px`; dlg.style.maxHeight = `${vv.height - 12}px`; } };
  vv?.addEventListener('resize', place); vv?.addEventListener('scroll', place);
  // Pull the top of the sheet down to put it away. Everything is already saved.
  let from0 = 0, pulled = 0;
  grip.addEventListener('touchstart', e => { from0 = e.touches[0].clientY; pulled = 0; }, { passive: true });
  grip.addEventListener('touchmove', e => { e.preventDefault(); pulled = Math.max(0, e.touches[0].clientY - from0); dlg.style.transform = `translateY(${pulled}px)`; }, { passive: false });
  grip.addEventListener('touchend', () => { if (pulled > 90) close(); else dlg.style.transform = ''; });
  grip.addEventListener('touchcancel', () => { dlg.style.transform = ''; });
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', () => { vv?.removeEventListener('resize', place); vv?.removeEventListener('scroll', place); dlg.remove(); changed(); after?.(); });
  document.body.append(dlg);
  dlg.showModal();
  draw(); place(); grow();
  if (isNew) name.focus(); else (document.activeElement as HTMLElement)?.blur();
}
