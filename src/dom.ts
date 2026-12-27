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
