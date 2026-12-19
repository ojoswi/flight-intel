/** One shared, accessible tooltip for charts and info icons. */
let el: HTMLDivElement | null = null;

function ensure(): HTMLDivElement {
  if (!el) {
    el = document.createElement('div');
    el.className = 'fi-tooltip';
    el.setAttribute('role', 'tooltip');
    el.id = 'fi-tooltip';
    document.body.appendChild(el);
  }
  return el;
}

export function showTip(html: string, x: number, y: number) {
  const t = ensure();
  t.innerHTML = html;
  t.classList.add('show');
  const pad = 14;
  const r = t.getBoundingClientRect();
  let left = x + pad;
  let top = y + pad;
  if (left + r.width > window.innerWidth - 6) left = x - r.width - pad;
  if (top + r.height > window.innerHeight - 6) top = y - r.height - pad;
  t.style.left = Math.max(6, left) + 'px';
  t.style.top = Math.max(6, top) + 'px';
}

export function showTipFor(target: Element, html: string) {
  const r = target.getBoundingClientRect();
  showTip(html, r.left + r.width / 2, r.bottom);
}

export function hideTip() {
  el?.classList.remove('show');
}

/** Wire every [data-info] element (the ⓘ icons) for hover and keyboard focus. */
export function wireInfoIcons(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[data-info]').forEach((n) => {
    if (n.dataset.wired) return;
    n.dataset.wired = '1';
    n.setAttribute('tabindex', '0');
    n.setAttribute('role', 'button');
    n.setAttribute('aria-label', 'More information: ' + (n.dataset.info ?? ''));
    const html = () => `<div class="tip-info">${n.dataset.info}</div>`;
    n.addEventListener('mouseenter', (e) => showTip(html(), e.clientX, e.clientY));
    n.addEventListener('mousemove', (e) => showTip(html(), e.clientX, e.clientY));
    n.addEventListener('mouseleave', hideTip);
    n.addEventListener('focus', () => showTipFor(n, html()));
    n.addEventListener('blur', hideTip);
  });
}

export const infoIcon = (text: string) =>
  `<span class="info" data-info="${text.replace(/"/g, '&quot;')}" aria-hidden="false">i</span>`;
