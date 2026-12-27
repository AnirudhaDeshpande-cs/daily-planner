/** Keeps the line being typed above the on-screen keyboard. */
const MARGIN = 28;
let mirror: HTMLDivElement | null = null;

/** Where the caret is, in viewport coordinates. */
function caretBox(el: HTMLElement): { top: number; bottom: number } {
  const r = el.getBoundingClientRect();
  if (!(el instanceof HTMLTextAreaElement) || r.height <= 60) return r;
  const cs = getComputedStyle(el);
  mirror ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'mirror' }));
  mirror.style.font = cs.font;
  mirror.style.lineHeight = cs.lineHeight;
  mirror.style.padding = cs.padding;
  mirror.style.width = `${el.clientWidth}px`;
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  mirror.replaceChildren(el.value.slice(0, el.selectionEnd), mark);
  const line = parseFloat(cs.lineHeight) || 22;
  const y = r.top + mark.offsetTop;
  return { top: y, bottom: y + line };
}
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement)
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  return null;
}
export function keepCaretVisible() {
  const el = document.activeElement as HTMLElement | null;
  if (!el?.matches('input, textarea')) return;
  const scroller = scrollerOf(el);
  if (!scroller) return;
  const view = scroller.getBoundingClientRect(), caret = caretBox(el);
  if (caret.bottom > view.bottom - MARGIN) scroller.scrollTop += caret.bottom - (view.bottom - MARGIN);
  else if (caret.top < view.top + 8) scroller.scrollTop -= view.top + 8 - caret.top;
}

export function watchKeyboard(app: HTMLElement) {
  const vv = window.visualViewport;
  const update = () => {
    // iOS lays the keyboard over the page without resizing it, so shrink the app to the part still visible.
    const typing = !!document.activeElement?.matches('input:not([type=file]), textarea');
    const open = !!vv && Math.abs(vv.scale - 1) < 0.05 && typing && document.documentElement.clientHeight - vv.height > 120;
    app.classList.toggle('keyboard', open);
    app.style.height = open ? `${vv!.height}px` : '';
    app.style.top = open ? `${vv!.offsetTop}px` : '';
    if (open) keepCaretVisible();
    else if (window.scrollY && !typing) window.scrollTo(0, 0);
  };
  vv?.addEventListener('resize', update);
  vv?.addEventListener('scroll', update);
  document.addEventListener('focusin', () => { update(); setTimeout(update, 350); });
  document.addEventListener('focusout', () => setTimeout(update, 100));
  document.addEventListener('input', keepCaretVisible);
  document.addEventListener('selectionchange', () => { if (app.classList.contains('keyboard')) keepCaretVisible(); });
}
