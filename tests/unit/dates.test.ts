import { describe, expect, it } from 'vitest';
import lines from '../../src/daily-lines.json';
import { addDays, addMonths, bigDate, dailyLine, dayOfYear, daysInMonth, isValidDate, monthWeeks, ordinal, smallDate, today } from '../../src/dates';

describe('daily line', () => {
  it('is the Muhammad Ali quote on Jan 1', () => {
    expect(dailyLine('2027-01-01')).toMatchObject({ text: "Don't count the days, make the days count.", author: 'Muhammad Ali' });
  });
  it('matches "day" to the day of the year', () => {
    for (let d = 1; d <= 365; d++) expect(dailyLine(addDays('2027-01-01', d - 1))).toEqual(lines.find(l => l.day === d));
  });
  it('uses day 1 on day 366', () => {
    expect(dayOfYear('2028-12-31')).toBe(366);
    expect(dailyLine('2028-12-31').day).toBe(1);
    expect(dailyLine('2028-12-30').day).toBe(365);
    expect(dailyLine('2027-12-31').day).toBe(365);
  });
});

describe('leap years', () => {
  it('knows February', () => {
    expect([2024, 2027, 2028, 1900, 2000, 2100].map(y => daysInMonth(y, 2))).toEqual([29, 28, 29, 28, 29, 28]);
  });
  it('steps over Feb 29', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect([dayOfYear('2028-03-01'), dayOfYear('2027-03-01')]).toEqual([61, 60]);
    expect([isValidDate('2028-02-29'), isValidDate('2027-02-29')]).toEqual([true, false]);
  });
});

describe('calendar', () => {
  it('starts weeks on Sunday', () => {
    expect(monthWeeks(2027, 2)[0]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(monthWeeks(2027, 1).at(-1)).toEqual([31, 0, 0, 0, 0, 0, 0]);
    expect(monthWeeks(2026, 2)).toHaveLength(4);
  });
  it('crosses years and handles far-off ones', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addMonths(2027, 1, -1)).toEqual({ y: 2026, m: 12 });
    expect(addMonths(2027, 12, 1)).toEqual({ y: 2028, m: 1 });
    expect(addDays('0099-12-31', 1)).toBe('0100-01-01');
    expect(addDays('9999-12-31', 1)).toBe('9999-12-31');
  });
  it('writes dates as printed', () => {
    expect([bigDate('2027-01-01'), smallDate('2027-01-02')]).toEqual(['Jan 1st', '02/01/2027']);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st']);
  });
  it('uses the local clock for today', () => {
    expect(today(new Date(2027, 0, 1, 23, 59))).toBe('2027-01-01');
    expect(today(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01');
  });
});
