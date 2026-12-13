export type Theme = 'light' | 'dark';
const KEY = 'searchcase:theme';

/** Stored choice, else the OS setting. */
export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* storage blocked */
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(t: Theme, persist = false) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0b1020' : '#ffffff');
  if (persist) {
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* storage blocked */
    }
  }
}
