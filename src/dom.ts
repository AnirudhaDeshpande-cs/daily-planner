type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Tiny element builder. Text always goes in as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : String(v));
  }
  for (const c of children) if (c || c === '') el.append(c as Node | string);
  return el;
}
/** Line icons for the tab bar and buttons, drawn on a 24-point grid. */
const ICONS = {
  today: 'M5 5.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2ZM8 3.5v4M16 3.5v4M7.5 12h9M7.5 16h5',
  month: 'M5 5.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2ZM8 3.5v4M16 3.5v4M3 10.5h18M9 10.5V20M15 10.5V20M3 15.2h18',
  year: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  page: 'M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h5M8.5 13h7M8.5 17h7',
  settings: 'M3 7h10M19 7h2M3 17h2M11 17h10M16 4.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5M8 14.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5',
  plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7',
};
export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
export const bar = (title: string, cls = '') => h('h2', { cls: `bar ${cls}` }, title);

export const SPREAD = matchMedia('(min-width: 700px)');

/** Paper-style question. Resolves true only if the person taps the action. */
export function ask(message: string, action: string, cancel: string | null = 'Cancel'): Promise<boolean> {
  return new Promise(resolve => {
    const dlg = h('dialog', { cls: 'ask' },
      h('p', {}, message),
      h('div', { cls: 'ask-buttons' },
        cancel && h('button', { cls: 'btn', onclick: () => dlg.close('no') }, cancel),
        h('button', { cls: 'btn primary', onclick: () => dlg.close('yes') }, action)));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'yes'); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}
