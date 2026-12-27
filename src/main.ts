import { backupIsDue } from './backup';
import { addDays, addMonths, bigDate, daysInMonth, iso, MAX_YEAR, MIN_YEAR, parts, today, weekOf } from './dates';
import { h, icon } from './dom';
import { watchKeyboard } from './keyboard';
import { isHomeScreenApp, offline, prepareOffline } from './offline';
import { Store } from './store';
import { monthView, yearView } from './views/calendar';
import { dayView } from './views/day';
import { pageView } from './views/page';
import { settingsView, shareBackup } from './views/settings';

type View = 'day' | 'page' | 'month' | 'year' | 'settings';
const store = new Store();
const app = document.getElementById('app')!;
const stage = h('main', {});
const notice = h('div', { cls: 'notice', role: 'status', hidden: true });
const offlineNotice = h('div', { cls: 'notice offline', role: 'status', hidden: true });

let view: View = 'day', back: View = 'day';
let date = today(), cal = parts(date);
let lastToday = date;
let turn = 0;
let hasFirstEntry = false;

let addTask = () => {};
const tab = (name: Parameters<typeof icon>[0], label: string, onclick: () => void) => h('button', { onclick }, icon(name), h('span', {}, label));
const buttons: Record<string, HTMLButtonElement> = {
  today: tab('today', 'Today', () => { date = today(); show('day'); }),
  month: tab('month', 'Month', () => { if (view !== 'year') cal = parts(date); show('month'); }),
  year: tab('year', 'Year', () => { if (view !== 'month') cal = parts(date); show('year'); }),
  page: tab('page', 'Page', () => show(view === 'page' ? 'day' : 'page')),
  settings: tab('settings', 'Settings', () => { if (view !== 'settings') { back = view; show('settings'); } }),
};
const add = h('button', { cls: 'plus', 'aria-label': 'New task', onclick: async () => { if (view !== 'day') await show('day'); addTask(); } }, icon('plus'));
const prev = h('button', { onclick: () => step(-1) }, icon('back')), next = h('button', { onclick: () => step(1) }, icon('forward'));
const stepTitle = h('b', {});
app.append(offlineNotice, notice, h('div', { cls: 'steps' }, stepTitle, prev, next), stage,
  h('div', { cls: 'dock' }, h('nav', { 'aria-label': 'Planner' }, ...Object.values(buttons)), add));

function step(n: number) {
  if (view === 'month') cal = { ...cal, ...addMonths(cal.y, cal.m, n) };
  else if (view === 'year') cal = { ...cal, y: Math.min(MAX_YEAR, Math.max(MIN_YEAR, cal.y + n)) };
  else date = addDays(date, n);
  show(view);
}

async function show(to: View) {
  const mine = ++turn;
  (document.activeElement as HTMLElement | null)?.blur?.(); // lets a half-typed time tidy itself up and be saved
  view = to;
  let el: HTMLElement, mounted = () => {};
  try {
    if (view === 'day' || view === 'page') {
      const [day, signature] = await Promise.all([store.getDay(date), store.getSetting('signature')]);
      if (view === 'page') el = pageView(day, signature);
      else {
        const days = weekOf(date), filled = await store.datesWithEntries(days[0], days[6]);
        const v = dayView(day, signature, filled, () => {
          store.edit(day);
          if (!hasFirstEntry) {
            hasFirstEntry = true;
            void store.setSetting('firstEntryAt', Date.now()).catch(() => { hasFirstEntry = false; });
            void navigator.storage?.persist?.().catch(() => {});
          }
        }, d => { date = d; void show('day'); });
        el = v.el; mounted = v.mounted; addTask = v.add;
      }
    } else if (view === 'month') {
      const { y, m } = cal;
      const filled = await store.datesWithEntries(iso(y, m, 1), iso(y, m, daysInMonth(y, m)));
      el = monthView(y, m, filled, d => { date = d; show('day'); }, () => show('year'));
    } else if (view === 'year') {
      el = yearView(cal.y, m => { cal = { ...cal, m }; show('month'); });
    } else {
      el = await settingsView(store, () => show(back), () => { void show('settings'); void remind(); });
    }
  } catch (err) {
    if (mine === turn) stage.replaceChildren(h('div', { cls: 'settings' }, h('p', { role: 'alert' },
      `The planner could not open its storage. Your entries have not been deleted. Close the app fully and open it again. (${(err as Error).message})`)));
    return;
  }
  if (mine !== turn) return; // a newer tap has taken over
  stage.replaceChildren(el);
  mounted();
  for (const [k, b] of Object.entries(buttons)) b.toggleAttribute('aria-current', k === view || (k === 'today' && view === 'day' && date === today()));
  app.dataset.view = view;
  buttons.page.querySelector('span')!.textContent = view === 'page' ? 'Write' : 'Page';
  const unit = view === 'month' ? 'month' : view === 'year' ? 'year' : 'day';
  prev.setAttribute('aria-label', `Previous ${unit}`);
  next.setAttribute('aria-label', `Next ${unit}`);
  stepTitle.textContent = view === 'page' ? bigDate(date) : '';
}

let saveFailed = false;
store.onSaveState = err => {
  if (err) {
    saveFailed = true;
    notice.replaceChildren(h('p', {}, "Your last changes aren't saved yet. Keep the app open; it is trying again."));
    notice.hidden = false;
  } else if (saveFailed) { saveFailed = false; notice.hidden = true; void remind(); }
};
async function remind() {
  if (saveFailed) return;
  const due = await backupIsDue(store).catch(() => false);
  notice.hidden = !due;
  if (!due) return;
  notice.replaceChildren(h('p', {}, "You haven't backed up in the last 14 days."),
    h('button', { cls: 'btn', onclick: async () => { await store.setSetting('snoozeUntil', Date.now() + 3 * 86_400_000); notice.hidden = true; } }, 'Later'),
    h('button', { cls: 'btn primary', onclick: async () => {
      try { if (await shareBackup(store)) notice.hidden = true; } catch { back = view; void show('settings'); }
    } }, 'Back up'));
}

watchKeyboard(app);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { store.background(); return; }
  // Reopened on a new day: move from yesterday's "today" to the new one.
  const now = today();
  if (now !== lastToday) {
    const wasOnToday = date === lastToday;
    lastToday = now;
    if (wasOnToday && (view === 'day' || view === 'page')) { date = now; void show(view); }
  }
  void remind();
});
window.addEventListener('pagehide', () => store.background());

async function start() {
  await store.recover().catch(() => {});
  await show('day');
  hasFirstEntry = (await store.getSetting('firstEntryAt').catch(() => undefined)) !== undefined;
  if (hasFirstEntry) void navigator.storage?.persist?.().catch(() => {});
  await remind();
}
void start();

// Offline setup. Stays quiet when all is well; the first time, and on any problem, it says so.
if (import.meta.env.PROD) {
  const firstTime = !navigator.serviceWorker?.controller;
  let announced = !firstTime;
  const say = (text: string, label?: string, act?: () => void) => {
    offlineNotice.replaceChildren(h('p', {}, text), ...(label ? [h('button', { cls: 'btn', onclick: act }, label)] : []));
    offlineNotice.hidden = false;
  };
  const changed = () => {
    if (offline.status === 'failed') { announced = false; say(`Not ready for offline use yet. ${offline.reason}`, 'Try again', prepare); }
    else if (announced) offlineNotice.hidden = true;
    else if (offline.status === 'preparing') say('Saving the planner for offline use. Keep it open and stay online…');
    else {
      announced = true;
      say(isHomeScreenApp() ? 'Ready: the planner now works offline.'
        : 'Ready offline in this browser. The Home Screen app stores its own copy, so open it once while online too.', 'OK', () => { offlineNotice.hidden = true; });
    }
    if (view === 'settings') void show('settings');
  };
  const prepare = () => void prepareOffline(changed);
  prepare();
  const retry = () => { if (offline.status === 'failed') prepare(); };
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retry(); });
}
