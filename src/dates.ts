import lines from './daily-lines.json';

/** Calendar dates are plain 'YYYY-MM-DD' strings; all maths is done in UTC so time zones and DST can't shift a day. */
export type ISODate = string;
export interface DailyLine { day: number; text: string; author: string | null }

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const MIN_YEAR = 1, MAX_YEAR = 9999;
const DAY_MS = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export const iso = (y: number, m: number, d: number): ISODate => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export function parts(date: ISODate) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}
function utc(y: number, m: number, d: number): Date {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d); // unlike Date.UTC, correct for years below 100
  return t;
}
const fromUtc = (t: Date): ISODate => iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());

export function isValidDate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const { y, m, d } = parts(s);
  return y >= MIN_YEAR && fromUtc(utc(y, m, d)) === s;
}
/** Today on this device's own clock. */
export function today(now = new Date()): ISODate {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
export function addDays(date: ISODate, n: number): ISODate {
  const { y, m, d } = parts(date);
  const t = utc(y, m, d + n);
  const year = t.getUTCFullYear();
  return year < MIN_YEAR || year > MAX_YEAR ? date : fromUtc(t);
}
export function addMonths(y: number, m: number, n: number) {
  const i = y * 12 + (m - 1) + n;
  const year = Math.floor(i / 12);
  return year < MIN_YEAR || year > MAX_YEAR ? { y, m } : { y: year, m: i - year * 12 + 1 };
}
/** The seven days, Sunday first, of the week that holds this date. */
export function weekOf(date: ISODate): ISODate[] {
  const { y, m, d } = parts(date), back = utc(y, m, d).getUTCDay();
  return Array.from({ length: 7 }, (_, i) => addDays(date, i - back));
}
export const daysInMonth = (y: number, m: number) => utc(y, m + 1, 0).getUTCDate();

export function dayOfYear(date: ISODate): number {
  const { y, m, d } = parts(date);
  return Math.round((utc(y, m, d).getTime() - utc(y, 1, 1).getTime()) / DAY_MS) + 1;
}
/** Weeks of a month, Sunday first; 0 marks an empty cell. */
export function monthWeeks(y: number, m: number): number[][] {
  const first = utc(y, m, 1).getUTCDay(), n = daysInMonth(y, m);
  const cells = [...Array(first).fill(0), ...Array.from({ length: n }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(0);
  return Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
}
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
}
export function bigDate(date: ISODate) { const { m, d } = parts(date); return `${MONTHS[m - 1].slice(0, 3)} ${ordinal(d)}`; }
export function smallDate(date: ISODate) { const { y, m, d } = parts(date); return `${pad(d)}/${pad(m)}/${pad(y, 4)}`; }

const byDay = new Map((lines as DailyLine[]).map(l => [l.day, l]));
/** The line whose "day" is the day of the year; day 366 uses day 1. */
export function dailyLine(date: ISODate): DailyLine {
  const n = dayOfYear(date);
  return byDay.get(n === 366 ? 1 : n)!;
}
