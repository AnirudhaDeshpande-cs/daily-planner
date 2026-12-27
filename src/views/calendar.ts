import { iso, MONTHS, monthWeeks, today, type ISODate } from '../dates';
import { h } from '../dom';

const weekend = (i: number) => (i === 0 || i === 6 ? 'weekend' : '');

export function monthView(y: number, m: number, filled: Set<ISODate>, open: (d: ISODate) => void, openYear: () => void) {
  const weeks = monthWeeks(y, m);
  while (weeks.length < 6) weeks.push(Array(7).fill(0)); // always six rows, as printed
  return h('div', { cls: 'month' },
    h('header', { cls: 'cal-head' }, h('h1', {}, MONTHS[m - 1]),
      h('button', { cls: 'year-link', 'aria-label': `Open year ${y}`, onclick: openYear }, String(y))),
    h('div', { cls: 'weekdays', 'aria-hidden': 'true' }, ...['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d, i) => h('span', { cls: weekend(i) }, d))),
    h('div', { cls: 'grid' }, ...weeks.flatMap(w => w.map((d, i) => {
      if (!d) return h('span', { cls: 'cell' });
      const date = iso(y, m, d), has = filled.has(date);
      return h('button', {
        cls: `cell ${weekend(i)}`, 'data-date': date, onclick: () => open(date),
        'aria-label': `${d} ${MONTHS[m - 1]} ${y}${has ? ', has entries' : ''}`,
        'aria-current': date === today() ? 'date' : undefined,
      }, h('b', {}, String(d)), has && h('i', { cls: 'dot' }));
    }))));
}

export function yearView(y: number, open: (m: number) => void) {
  return h('div', { cls: 'year' },
    h('header', { cls: 'cal-head' }, h('h1', {}, String(y))),
    h('div', { cls: 'minis' }, ...MONTHS.map((name, k) => h('button', { cls: 'mini', 'aria-label': `${name} ${y}`, onclick: () => open(k + 1) },
      h('span', { cls: 'bar' }, name.toUpperCase()),
      h('span', { cls: 'mini-grid' },
        ...[...'SMTWTFS'].map(d => h('b', {}, d)),
        ...monthWeeks(y, k + 1).flatMap(w => w.map((d, i) => h('span', { cls: weekend(i) }, d ? String(d) : '')))))))); 
}
