const KEY = 'tripsplit-theme';
const media = window.matchMedia('(prefers-color-scheme: light)');

export const getThemePref = () => localStorage.getItem(KEY) || 'system';

export function applyTheme(pref = getThemePref()) {
  const mode = pref === 'system' ? (media.matches ? 'light' : 'dark') : pref;
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'light' ? '#f6f4ff' : '#0b0820');
  return mode;
}

export function setThemePref(pref) {
  localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

media.addEventListener?.('change', () => getThemePref() === 'system' && applyTheme());
