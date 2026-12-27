import { bigDate, dailyLine, smallDate } from '../dates';
import { h, SPREAD } from '../dom';
import { periodOf, placeTasks, resolveTimes, slotKey, splitTime } from '../link';
import { HOURS, type Day, type Task } from '../model';

// A direct port of the drawing code behind the printed PDF. Units are points and y runs upwards,
// as in the original, so every number can be compared with it.
const CM = 72 / 2.54;
export const W = 15.5 * CM, H = 21.1 * CM;
const INK = '#2E2420', ACC = '#C4512B', TINT = '#FBEAE3', LINE = '#E6C1B3', FAINT = '#F2DED6';
const TOP = 22, BOT = 22, OUT = 22, INN = 42, LH = 14.2, NOTE_LH = 13.5;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

type Style = 'normal' | 'bold' | 'italic';
type Anchor = 'start' | 'middle' | 'end';
const ctx = document.createElement('canvas').getContext('2d')!;
export function textWidth(s: string, size: number, style: Style = 'normal') {
  ctx.font = `${style === 'normal' ? '' : style} 100px ${FONT}`;
  return ctx.measureText(s).width * size / 100;
}

/** Greedy word wrap that keeps the writer's own line breaks and splits words longer than a line. */
export function wrap(text: string, size: number, width: number, style: Style = 'normal'): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\t/g, '    ').split('\n')) {
    let line = '';
    for (const token of para.match(/\s+|\S+/g) ?? []) {
      if (textWidth(line + token.trimEnd(), size, style) <= width) { line += token; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (!token.trim()) continue;
      for (const ch of token) {
        if (line && textWidth(line + ch, size, style) > width) { out.push(line); line = ''; }
        line += ch;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

class Sheet {
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  constructor(label: string) {
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', label);
    this.rect(0, 0, W, H, '#FFFFFF');
  }
  private add(tag: string, attrs: Record<string, string | number>) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'xml:space') el.setAttributeNS('http://www.w3.org/XML/1998/namespace', k, String(v)); // keeps double spaces
      else el.setAttribute(k, String(v));
    }
    this.svg.append(el);
    return el;
  }
  rect(x: number, y: number, w: number, hh: number, fill: string) { this.add('rect', { x, y: H - y - hh, width: w, height: hh, fill }); }
  /** An outlined box, given its top edge. */
  box(x: number, top: number, w: number, hh: number) {
    this.add('rect', { x, y: H - top, width: w, height: hh, fill: TINT, stroke: ACC, 'stroke-width': 0.8 });
  }
  line(x0: number, y0: number, x1: number, y1: number, stroke: string, w: number, dash = '') {
    this.add('line', { x1: x0, y1: H - y0, x2: x1, y2: H - y1, stroke, 'stroke-width': w, ...(dash && { 'stroke-dasharray': dash }) });
  }
  text(s: string, x: number, y: number, size: number, fill = INK, style: Style = 'normal', anchor: Anchor = 'start') {
    if (!s) return;
    this.add('text', {
      x, y: H - y, 'font-size': size, fill, 'text-anchor': anchor, 'font-family': FONT, 'xml:space': 'preserve',
      ...(style === 'bold' && { 'font-weight': 'bold' }), ...(style === 'italic' && { 'font-style': 'italic' }),
    }).textContent = s;
  }
  image(href: string, x: number, y: number, w: number, hh: number) {
    this.add('image', { href, x, y: H - y - hh, width: w, height: hh, preserveAspectRatio: 'xMaxYMax meet' });
  }
  hline(x0: number, x1: number, y: number, col = LINE, w = 0.4) { this.line(x0, y, x1, y, col, w); }
  bar(x: number, y: number, w: number, text: string, hh = 13) {
    this.rect(x, y - hh, w, hh, TINT);
    this.rect(x, y - hh, 2.5, hh, ACC);
    this.text(text, x + 6, y - hh + 3.8, 7.2, INK, 'bold');
    return y - hh;
  }
  dateHeader(x0: number, x1: number, date: string, align: 'left' | 'right') {
    const y = H - TOP, big = bigDate(date), small = smallDate(date);
    const bw = textWidth(big, 17, 'bold'), sw = textWidth(small, 9.5);
    const x = align === 'left' ? x0 : x1 - (bw + 10 + sw);
    this.text(big, x, y - 15, 17, INK, 'bold');
    this.text(small, x + bw + 10, y - 15, 9.5, ACC);
    this.hline(x0, x1, y - 22, ACC, 0.8);
    return y - 30;
  }
  /** An entry on one printed line: shrinks when long, then (if allowed) uses two small lines, then ends in "…". */
  entry(s: string, x: number, base: number, w: number, max: number, min: number, two = false) {
    const text = s.trim();
    if (!text) return;
    const fit = Math.min(max, max * w / textWidth(text, max));
    if (fit >= min) { this.text(text, x, base, fit); return; }
    const cut = (t: string) => {
      const chars = [...t];
      while (chars.length && textWidth(chars.join('') + '…', min) > w) chars.pop();
      return chars.join('').trimEnd() + '…';
    };
    if (!two) { this.text(cut(text), x, base, min); return; }
    const size = [5.6, 5, 4.5].find(z => wrap(text, z, w).length <= 2) ?? min;
    const rows = wrap(text, size, w);
    this.text(rows[0], x, base + 3.9, size);
    this.text(rows.length > 2 ? cut(rows.slice(1).join(' ')) : rows[1] ?? '', x, base - 1.9, size);
  }
}

function lines(c: Sheet, x0: number, x1: number, yy: number, values: string[]) {
  for (const v of values) { yy -= LH; c.hline(x0, x1, yy); c.entry(v, x0 + 3, yy + 4, x1 - x0 - 6, 8.2, 6, true); }
  return yy;
}
function actions(c: Sheet, x0: number, x1: number, yy: number, title: string, rows: Task[]) {
  const priW = 17, timeW = 46, tc = x1 - timeW / 2;
  yy = c.bar(x0, yy, x1 - x0, title);
  c.text('PRI', x0 + priW / 2, yy - 6, 4.6, ACC, 'bold', 'middle');
  c.text('TASK', x0 + priW + 3, yy - 6, 4.6, ACC, 'bold');
  c.text('START – END', tc, yy - 6, 4.6, ACC, 'bold', 'middle');
  yy -= 7.5;
  for (const t of rows) {
    const yb = yy - LH;
    c.line(x0 + priW, yb + 2, x0 + priW, yb + LH - 2, FAINT, 0.4);
    c.line(x1 - timeW, yb + 2, x1 - timeW, yb + LH - 2, FAINT, 0.4);
    c.text(':', tc - 14.2, yb + 4, 6, t.start ? 'none' : LINE, 'normal', 'middle');
    c.text('–', tc, yb + 4, 6, t.start || t.end ? INK : LINE, 'normal', 'middle');
    c.text(':', tc + 15.9, yb + 4, 6, t.end ? 'none' : LINE, 'normal', 'middle');
    const at = resolveTimes(t);
    for (const [value, x, minutes] of [[t.start, tc - 12.3, at.start], [t.end, tc + 12.3, at.end]] as const) {
      c.text(splitTime(value).time, x, yb + (minutes === null ? 4 : 5.6), 6.5, INK, 'normal', 'middle');
      if (value && minutes !== null) c.text(periodOf(minutes), x, yb + 1.6, 3.4, ACC, 'bold', 'middle');
    }
    c.text(t.pri, x0 + priW / 2, yb + 4, Math.min(8, 8 * 15 / (textWidth(t.pri, 8, 'bold') || 1)), INK, 'bold', 'middle');
    c.entry(t.task, x0 + priW + 3, yb + 4, x1 - timeW - 3 - (x0 + priW + 3), 8.2, 6, true);
    c.hline(x0, x1, yb);
    yy = yb;
  }
  return yy;
}

export function planPage(day: Day, signature?: string): SVGSVGElement {
  const c = new Sheet(`Plan and schedule, ${smallDate(day.date)}`);
  const x0 = OUT, x1 = W - INN;
  const top = c.dateHeader(x0, x1, day.date, 'left');
  if (signature) c.image(signature, x1 - 78, H - TOP - 20, 78, 21);
  const bottom = BOT, schedW = 150, lx1 = x1 - schedW - 9, sx0 = x1 - schedW, sx1 = x1;
  let yy = actions(c, x0, lx1, top, 'BUSINESS / CAREER', day.business) - 8;
  yy = actions(c, x0, lx1, yy, 'PERSONAL', day.personal) - 8;
  yy = c.bar(x0, yy, lx1 - x0, 'NIGHTLY REVIEW', 15);
  c.text('ACCOMPLISHED TODAY', x0, yy - 9, 6.3, ACC, 'bold');
  lines(c, x0, lx1, yy - 11, day.review);

  yy = c.bar(sx0, top, schedW, 'SCHEDULE  ·  6 AM – 12 AM');
  const sh = (yy - bottom - 2) / (HOURS.length * 4), lab = 30;
  c.rect(sx0, bottom + 2, lab, yy - bottom - 2, TINT);
  const placed = placeTasks(day);
  let y = yy;
  for (const hour of HOURS) {
    const hh = String(hour <= 12 ? hour : hour - 12);
    c.text(hh, sx0 + 2.5, y - 7.2, 8.2, INK, 'bold');
    c.text(hour < 12 ? 'AM' : 'PM', sx0 + 2.5 + textWidth(hh, 8.2, 'bold') + 0.8, y - 7.2, 4.4, ACC, 'bold');
    for (const q of [1, 2, 3]) {
      const yb = y - q * sh;
      c.text(String(q * 15), sx0 + lab - 1.5, yb + 0.8, 4.3, ACC, 'normal', 'end');
      if (q === 2) c.line(sx0 + lab - 11, yb, sx1, yb, ACC, 0.75);
      else c.line(sx0 + lab, yb, sx1, yb, LINE, 0.3, '0.8 1.4');
    }
    y -= 4 * sh;
    c.hline(sx0, sx1, y, INK, 0.8);
  }
  // Tasks are boxed over the printed lines, from start to end; writing goes on top.
  const boxX = (lane: number) => sx0 + lab + 1.6 + lane * 3.4;
  for (const p of placed) c.box(boxX(p.lane), yy - p.first * sh - 0.8, sx1 - 0.6 - boxX(p.lane), (p.last - p.first + 1) * sh - 1.6);
  const taken = (n: number) => !!day.schedule[slotKey(n)]?.trim() || placed.some(p => p.first === n);
  for (let n = 0; n < HOURS.length * 4; n++) {
    const here = placed.filter(p => p.first <= n && p.last >= n), starting = here.filter(p => p.first === n);
    const x = here.length ? boxX(Math.max(...here.map(p => p.lane))) + 2.2 : sx0 + lab + 3, w = sx1 - 2 - x;
    const text = [...starting.map(p => p.label + p.exact), day.schedule[slotKey(n)]?.trim()].filter(Boolean).join('  ·  ');
    if (!text) continue;
    const base = (row: number) => yy - (row + 1) * sh + (starting.length ? 1.1 : 1.7);
    // A long task uses the free rows inside its box before it shrinks.
    let free = 1;
    while (starting.length && starting.every(p => p.last >= n + free) && !taken(n + free)) free++;
    const rows = wrap(text, 6.2, w);
    if (rows.length <= free) rows.forEach((t, i) => c.text(t, x, base(n + i), 6.2));
    else c.entry(text, x, base(n), w, 6.2, 4.2);
  }
  c.text('12 AM', sx0 + 2.5, bottom - 7, 6, INK, 'bold');
  c.hline(sx0, sx1, yy, INK, 0.8);
  c.line(sx0 + lab, yy, sx0 + lab, bottom + 2, ACC, 0.6);
  return c.svg;
}

/** The journal page. Notes longer than the printed page carry on over extra pages, so nothing is hidden. */
export function journalPages(day: Day): SVGSVGElement[] {
  const x0 = INN, x1 = W - OUT, size = 8.6;
  let rest = day.notes.trimEnd() ? wrap(day.notes.trimEnd(), size, x1 - x0 - 6) : [];
  const rule = (c: Sheet, yy: number, floor: number) => {
    const n = Math.floor((yy - floor) / NOTE_LH);
    for (let i = 0; i < n; i++) {
      yy -= NOTE_LH;
      c.hline(x0, x1, yy, LINE, 0.35);
      c.text(rest[i] ?? '', x0 + 3, yy + 3.6, size);
    }
    rest = rest.slice(n);
  };

  const c = new Sheet(`Journal, ${smallDate(day.date)}`);
  let top = c.dateHeader(x0, x1, day.date, 'right');
  const q = dailyLine(day.date), fs = 8.2;
  const text = wrap(q.text, fs, x1 - x0 - 16, 'italic');
  const band = 6 + text.length * 10.5 + (q.author ? 9 : 0) + 4, yq = top - 2;
  c.rect(x0, yq - band, 1.6, band, ACC);
  let ty = yq - 4 - fs;
  for (const l of text) { c.text(l, x0 + 9, ty, fs, INK, 'italic'); ty -= 10.5; }
  if (q.author) c.text('— ' + q.author, x1, ty + 1.5, 6.6, ACC, 'normal', 'end');
  top = yq - band - 6;
  const waitH = 13 + day.waiting.length * LH;
  rule(c, c.bar(x0, top, x1 - x0, 'NOTES  ·  JOURNAL  ·  IDEAS'), BOT + waitH + 6);
  lines(c, x0, x1, c.bar(x0, BOT + waitH, x1 - x0, 'WAITING ON / DELEGATED'), day.waiting);

  const pages = [c.svg];
  while (rest.length) {
    const more = new Sheet(`Journal continued, ${smallDate(day.date)}`);
    rule(more, more.bar(x0, more.dateHeader(x0, x1, day.date, 'right'), x1 - x0, 'NOTES  ·  JOURNAL  ·  IDEAS  (CONTINUED)'), BOT);
    pages.push(more.svg);
  }
  return pages;
}

const MAX_ZOOM = 6;
export function pageView(day: Day, signature?: string): HTMLElement {
  const paper = h('div', { cls: 'paper' }, planPage(day, signature), ...journalPages(day));
  const view = h('div', { cls: 'page-view', tabindex: 0, 'aria-label': 'Printed page. Pinch or double-tap to zoom.' }, paper);
  let zoom = 1;
  /** Zooms while keeping the paper under (cx, cy) in place. Resizing the SVG keeps text sharp. */
  const setZoom = (z: number, cx: number, cy: number) => {
    const before = paper.getBoundingClientRect();
    const fx = (cx - before.left) / before.width, fy = (cy - before.top) / before.height;
    zoom = Math.min(MAX_ZOOM, Math.max(1, z));
    paper.style.width = `${zoom * 100}%`;
    const after = paper.getBoundingClientRect();
    view.scrollLeft += after.left + fx * after.width - cx;
    view.scrollTop += after.top + fy * after.height - cy;
  };
  const spread = (t: TouchList) => ({
    d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY),
    x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2,
  });
  let last: { d: number; x: number; y: number } | null = null, moved = false, tapAt = 0, tapX = 0, tapY = 0;
  view.addEventListener('touchstart', e => {
    moved = e.touches.length > 1;
    last = e.touches.length === 2 ? spread(e.touches) : null;
    if (last) e.preventDefault();
  }, { passive: false });
  view.addEventListener('touchmove', e => {
    moved = true;
    if (e.touches.length !== 2 || !last) return;
    e.preventDefault();
    const now = spread(e.touches);
    view.scrollLeft -= now.x - last.x;
    view.scrollTop -= now.y - last.y;
    setZoom(zoom * now.d / last.d, now.x, now.y);
    last = now;
  }, { passive: false });
  view.addEventListener('touchend', e => {
    if (e.touches.length < 2) last = null;
    if (moved || e.touches.length) return;
    const t = e.changedTouches[0];
    if (e.timeStamp - tapAt < 320 && Math.hypot(t.clientX - tapX, t.clientY - tapY) < 30) {
      e.preventDefault();
      setZoom(zoom > 1.05 ? 1 : SPREAD.matches ? 2 : 2.5, t.clientX, t.clientY);
      tapAt = 0;
    } else { tapAt = e.timeStamp; tapX = t.clientX; tapY = t.clientY; }
  }, { passive: false });
  view.addEventListener('gesturestart', e => e.preventDefault()); // Safari's own page zoom
  view.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY / 200), e.clientX, e.clientY); } }, { passive: false });
  return view;
}
