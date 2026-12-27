import { describe, expect, it } from 'vitest';
import { nextNumber, placeTasks, resolveTimes, slotKey, splitTime } from '../../src/link';
import { emptyDay } from '../../src/model';

const at = (start: string, end = '') => {
  const r = resolveTimes({ start, end });
  const f = (m: number | null) => (m === null ? null : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);
  return [f(r.start), f(r.end)];
};
describe('AM or PM', () => {
  it.each([
    ['9:00', '10:30', '9:00', '10:30'], ['11:00', '1:00', '11:00', '13:00'], ['2:00', '3:15', '14:00', '15:15'],
    ['12:00', '12:45', '12:00', '12:45'], ['7:00 PM', '8:00', '19:00', '20:00'], ['7:00', '9:00 PM', '19:00', '21:00'],
    ['9:00', '1:00 PM', '9:00', '13:00'], ['19:30', '20:00', '19:30', '20:00'], ['10:00 PM', '12:00', '22:00', '24:00'],
    ['10:00 PM', '12:00 AM', '22:00', '24:00'], ['930', '1015', '9:30', '10:15'], ['11:00 PM', '1:00 AM', '23:00', '25:00'],
  ])('%s to %s', (s, e, start, end) => { expect(at(s, e)).toEqual([start, end]); });
  it('ignores what is not a time', () => {
    expect([at('noonish'), at('', '9:00'), at('9:00', 'late')]).toEqual([[null, null], [null, null], ['9:00', null]]);
    expect(splitTime('7:00 PM')).toEqual({ time: '7:00', period: 'PM' });
  });
});
describe('tasks on the schedule', () => {
  const day = (...t: [string, string, string, string][]) => {
    const d = emptyDay('2027-01-01');
    t.forEach(([pri, task, start, end], i) => { d.business[i] = { pri, task, start, end }; });
    return placeTasks(d).map(p => [p.label + p.exact, slotKey(p.first), slotKey(p.last), p.lane]);
  };
  it('fills from start to end', () => {
    expect(day(['A1', 'Call with Adam', '9:00', '10:30'])).toEqual([['A1  Call with Adam', '0900', '1015', 0]]);
    expect(day(['', 'Quick', '2:15', ''])).toEqual([['Quick', '1415', '1415', 0]]);
    expect(day(['B1', 'Late', '11:00 PM', '1:00 AM'])).toEqual([['B1  Late', '2300', '2345', 0]]);
  });
  it('rounds odd minutes out and shows the exact time', () => {
    expect(day(['', 'Train', '9:10', '9:20'])).toEqual([['Train (9:10)', '0900', '0915', 0]]);
  });
  it('keeps overlapping tasks apart', () => {
    expect(day(['A1', 'x', '9:00', '10:00'], ['A2', 'y', '9:30', '10:30'], ['A3', 'z', '10:00', '11:00']).map(r => r[3])).toEqual([0, 1, 0]);
  });
  it('leaves out tasks with no time, no text, or before 6 AM', () => {
    expect(day(['A1', 'x', '', ''], ['', '', '9:00', '10:00'], ['', 'early', '5:00 AM', ''])).toEqual([]);
  });
});

describe('nextNumber', () => {
  const list = (...pris: string[]) => pris.map(pri => ({ pri, task: 'x', start: '', end: '' }));
  it('follows the highest number of the same letter', () => {
    expect(nextNumber([], 'A')).toBe(1);
    expect(nextNumber(list('A1', 'B4', 'A2'), 'A')).toBe(3);
    expect(nextNumber(list('a1', 'A', ''), 'A')).toBe(2);
    expect(nextNumber(list('A9'), 'A')).toBe(10);
  });
  it('fills a gap once 13 is used', () => {
    expect(nextNumber(list('A1', 'A2', 'A13'), 'A')).toBe(3);
  });
});
