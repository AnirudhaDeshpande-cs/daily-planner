import { isValidDate, type ISODate } from './dates';

export const TASK_ROWS = 13, REVIEW_ROWS = 5, WAITING_ROWS = 3;
export const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 AM … 11 PM, ending at 12 AM
export const QUARTERS = [0, 15, 30, 45];

export interface Task { pri: string; task: string; start: string; end: string }
export interface Day {
  date: ISODate;
  business: Task[];
  personal: Task[];
  review: string[];
  schedule: Record<string, string>; // '0615' -> text; only filled slots are stored
  notes: string;
  waiting: string[];
  updatedAt: number;
}
export const slot = (hour: number, q: number) => String(hour).padStart(2, '0') + String(q).padStart(2, '0');
const SLOTS = new Set(HOURS.flatMap(h => QUARTERS.map(q => slot(h, q))));

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : {});
const list = (v: unknown, n: number) => {
  const a = Array.isArray(v) ? v : [];
  return Array.from({ length: Math.max(n, a.length) }, (_, i) => a[i]);
};
const tasks = (v: unknown) => list(v, TASK_ROWS).map((r): Task => {
  const t = obj(r);
  return { pri: str(t.pri), task: str(t.task), start: str(t.start), end: str(t.end) };
});

/** Turns any stored or imported record, including older or partial ones, into a complete Day. */
export function normalizeDay(raw: unknown, date?: ISODate): Day {
  const r = obj(raw);
  const key = date ?? r.date;
  if (!isValidDate(key)) throw new Error('Record has no valid date');
  const schedule: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(r.schedule))) if (SLOTS.has(k) && str(v)) schedule[k] = str(v);
  return {
    date: key,
    business: tasks(r.business),
    personal: tasks(r.personal),
    review: list(r.review, REVIEW_ROWS).map(str),
    schedule,
    notes: str(r.notes),
    waiting: list(r.waiting, WAITING_ROWS).map(str),
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 0,
  };
}
export const emptyDay = (date: ISODate) => normalizeDay({}, date);

export function isEmptyDay(d: Day): boolean {
  const text = [d.notes, ...d.review, ...d.waiting, ...Object.values(d.schedule),
    ...[...d.business, ...d.personal].flatMap(t => [t.pri, t.task, t.start, t.end])];
  return text.every(t => !t.trim());
}

/** '930' -> '9:30', '14' -> '14:00'. Anything that isn't a clock time is left exactly as typed. */
export function formatTime(input: string): string {
  const s = input.trim();
  const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(s) ?? /^(\d{1,2})$/.exec(s);
  if (!m) return s;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h <= 24 && min <= 59 ? `${h}:${String(min).padStart(2, '0')}` : s;
}
