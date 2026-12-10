export type ThemeMode = 'system' | 'light' | 'dark';

const KEY = 'tafel.theme';
const media = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();
let mode: ThemeMode = load();

function load(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* Standard */
  }
  return 'system';
}

function apply(): void {
  const dark = mode === 'dark' || (mode === 'system' && media.matches);
  const next = dark ? 'dark' : 'light';
  if (document.documentElement.dataset.theme === next) return;
  document.documentElement.dataset.theme = next;
  listeners.forEach(l => l());
}

export function themeMode(): ThemeMode {
  return mode;
}

export function setThemeMode(m: ThemeMode): void {
  mode = m;
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* egal */
  }
  apply();
  listeners.forEach(l => l());
}

/** Wird aufgerufen, wenn sich das angezeigte Design (hell/dunkel) oder die Einstellung ändert. */
export function onThemeChange(l: () => void): void {
  listeners.add(l);
}

export function initThemeMode(): void {
  apply();
  media.addEventListener('change', apply);
}
