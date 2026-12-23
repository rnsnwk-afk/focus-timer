// Общие мелочи интерфейса: поиск элементов, хранение, уведомления, файлы, значки.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
export const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  return `${n} ${a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many}`;
};
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

const PATHS = {
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.500 4.500L19 7.500', search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', download: 'M12 4v11M7 10.500l5 5 5-5M5 20h14', upload: 'M12 15.500V4.500M7 9l5-5 5 5M5 20h14', copy: 'M9 9h10v11H9zM5 15V4h10',
  play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', skip: 'M6 5l9 7-9 7zM18 5v14', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', unlock: 'M6 11h12v9H6zM8.500 11V7.500a3.500 3.500 0 0 1 6.800-1.200',
  shuffle: 'M4 7h3.500l8 10H20M4 17h3.500l2.500-3M13.500 9.500l2-2.500H20M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500', pin: 'M9 4h6l-1 6 3.500 3.500h-11L10 10zM12 13.500V20', more: 'M5 12h.01M12 12h.01M19 12h.01',
  left: 'M14.500 5l-7 7 7 7', right: 'M9.500 5l7 7-7 7', up: 'M5 14.500l7-7 7 7', down: 'M5 9.500l7 7 7-7', undo: 'M8.500 5L4 9.500 8.500 14M4.500 9.500H14a5.500 5.500 0 0 1 0 11h-4', edit: 'M5 19l1-4L16.500 4.500l3 3L9 18z',
  calendar: 'M4 6h16v14H4zM4 10.500h16M8 3.500V7M16 3.500V7', home: 'M4 11l8-7 8 7M6.500 9.500V20h11V9.500', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z', reset: 'M5 12a7 7 0 1 0 2.200-5M5 4v4.500h4.500', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15 9h.01', menu: 'M4 7h16M4 12h16M4 17h16',
};
export const icon = (name, size = 22) => `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
export const icons = (root = document) => $$('[data-icon]', root).forEach((el) => { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.removeAttribute('data-icon'); });

let timer;
export function toast(text, action) {
  let el = $('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  const host = $('dialog[open]') || document.body;
  if (el.parentNode !== host) host.append(el);
  el.replaceChildren(text);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.onclick = () => { el.classList.remove('on'); action.run(); };
    el.append(b);
  }
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('on'), action ? 7000 : 3200);
}

export async function give(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
export async function copy(text, done = 'Скопировано') {
  try { await navigator.clipboard.writeText(text); } catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.cssText = 'position:fixed;opacity:0';
    ($('dialog[open]') || document.body).append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    if (!ok) return toast('Браузер не дал скопировать');
  }
  toast(done);
}
export const pickFile = (accept, multiple = false) => new Promise((done) => {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = accept;
  i.multiple = multiple;
  i.onchange = () => done([...i.files]);
  i.click();
});
// закрытие окна по клику мимо него и по кнопкам с data-close
document.addEventListener('click', (e) => {
  if (e.target.matches?.('dialog[open]')) {
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
  }
  if (e.target.closest?.('[data-close]')) e.target.closest('dialog').close();
});
