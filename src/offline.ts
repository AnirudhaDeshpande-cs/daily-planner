/** Installs the service worker and reports honestly whether the planner can start without a connection. */
export type OfflineState = { status: 'preparing' | 'ready' | 'failed'; reason?: string };
export let offline: OfflineState = { status: 'preparing' };

export const isHomeScreenApp = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const withTimeout = <T>(p: Promise<T>, ms: number, message: string) => Promise.race([
  p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);

function activeWorker(reg: ServiceWorkerRegistration): Promise<ServiceWorker> {
  if (reg.active) return Promise.resolve(reg.active);
  return new Promise((resolve, reject) => {
    const worker = reg.installing ?? reg.waiting;
    if (!worker) { reject(new Error('Setup did not start.')); return; }
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve(worker);
      else if (worker.state === 'redundant') reject(new Error('The download did not finish.'));
    });
  });
}
function check(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = e => (e.data.ready ? resolve() : reject(new Error(e.data.reason)));
    worker.postMessage('check-offline', [port2]);
  });
}

let running = false;
export async function prepareOffline(changed: () => void) {
  if (running) return;
  running = true;
  const set = (s: OfflineState) => { offline = s; changed(); };
  set({ status: 'preparing' });
  try {
    if (!('serviceWorker' in navigator)) throw new Error('This browser mode cannot store apps. Private Browsing and Lockdown Mode block it.');
    let reg = await navigator.serviceWorker.getRegistration('./');
    const update = navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    if (reg?.active) update.catch(() => {}); // already installed: looking for an update may fail offline
    else reg = await update;
    const worker = await withTimeout(activeWorker(reg), 60_000, 'The download took too long.');
    await withTimeout(check(worker), 60_000, 'The download took too long.');
    set({ status: 'ready' });
  } catch (err) {
    set({ status: 'failed', reason: (err as Error).message });
  } finally { running = false; }
}
