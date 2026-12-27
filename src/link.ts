import { formatTime, slot, TASK_ROWS, type Day, type Task } from './model';

/** Places tasks that have a start time on the schedule. Nothing is copied: the plan stays the only source. */
export type Period = 'AM' | 'PM';
const FIRST = 6 * 60, LAST = 24 * 60;

/** Splits '7:00 PM' into the typed time and the chosen half of the day, if any. */
export function splitTime(s: string): { time: string; period: Period | '' } {
  const m = /^(.*?)\s*([ap])\.?(?:m\.?)?$/i.exec(s.trim());
  return m ? { time: m[1], period: m[2].toLowerCase() === 'p' ? 'PM' : 'AM' } : { time: s.trim(), period: '' };
}
/** The minutes after midnight that a written time could mean: one if it is certain, otherwise two. */
function meanings(s: string): number[] {
  const { time, period } = splitTime(s);
  const m = /^(\d{1,2}):(\d{2})$/.exec(formatTime(time));
  if (!m) return [];
  const h = Number(m[1]), min = Number(m[2]);
  if (h === 24) return min ? [] : [LAST];
  if (h > 12 || h === 0) return [h * 60 + min];
  const am = (h % 12) * 60 + min, pm = am + 720;
  return period === 'AM' ? [am] : period === 'PM' ? [pm] : [am, pm];
}
/**
 * Works out AM or PM when it wasn't chosen. The planner's day starts at 6 AM, so 6 to 11 is morning
 * and 12 to 5 is afternoon, unless the end time says otherwise. The end is the next such time after the start.
 */
export function resolveTimes(t: Pick<Task, 'start' | 'end'>): { start: number | null; end: number | null } {
  const starts = meanings(t.start), ends = meanings(t.end);
  if (!starts.length) return { start: null, end: null };
  let start = starts.find(x => x >= FIRST) ?? starts[0];
  if (starts.length > 1 && ends.length === 1) {
    const end = ends[0] === 0 ? LAST : ends[0];
    start = starts.filter(x => x >= FIRST && x < end).at(-1) ?? start; // the closest start before a certain end
  }
  const later = [...ends, ...ends.filter(x => x < FIRST).map(x => x + LAST)].filter(x => x > start).sort((a, b) => a - b);
  return { start, end: later[0] ?? null };
}
export const periodOf = (minutes: number): Period => (minutes % LAST < 720 ? 'AM' : 'PM');

export interface Placed { group: 'business' | 'personal'; index: number; pri: string; task: string; label: string; time: string; exact: string; first: number; last: number; lane: number }
export const slotKey = (n: number) => slot(6 + Math.floor(n / 4), (n % 4) * 15);

/** Tasks on the schedule. first and last are quarter-hour rows counted from 6 AM; lane keeps overlaps apart. */
export function placeTasks(day: Day): Placed[] {
  const out: Placed[] = [];
  for (const group of ['business', 'personal'] as const) day[group].forEach((t, index) => {
    const pri = t.pri.trim(), task = t.task.trim(), label = [pri, task].filter(Boolean).join('  ');
    const { start, end } = resolveTimes(t);
    if (!label || start === null || start < FIRST || start >= LAST) return;
    const first = Math.floor((start - FIRST) / 15);
    const last = end === null ? first : Math.max(first, Math.ceil((Math.min(end, LAST) - FIRST) / 15) - 1);
    const from = formatTime(splitTime(t.start).time), to = end === null ? '' : formatTime(splitTime(t.end).time);
    out.push({
      group, index, pri, task, label, first, last, lane: 0,
      time: to ? `${from} – ${to}` : from,
      exact: start % 15 ? ` (${from})` : '', // the row alone can't show 9:10
    });
  });
  out.sort((a, b) => a.first - b.first);
  const busyUntil: number[] = [];
  for (const p of out) {
    let lane = busyUntil.findIndex(end => end < p.first);
    if (lane < 0) lane = busyUntil.length;
    busyUntil[lane] = p.last;
    p.lane = lane;
  }
  return out;
}

/** The number after the highest one used with this letter in a list, so A is followed by A2 once A1 is there. */
export function nextNumber(tasks: Task[], letter: string): number {
  const used = tasks.map(t => /^([A-Z])(\d+)$/.exec(t.pri.trim().toUpperCase())).filter(m => m?.[1] === letter).map(m => Number(m![2]));
  const next = Math.max(0, ...used) + 1;
  if (next <= TASK_ROWS) return next;
  for (let n = 1; n < TASK_ROWS; n++) if (!used.includes(n)) return n;
  return TASK_ROWS;
}
