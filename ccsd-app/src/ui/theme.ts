import { emit } from '../core/store';
import { setHostDark } from '../core/platform';
export type Theme = 'auto' | 'light' | 'dark';
const mq = matchMedia('(prefers-color-scheme: dark)');
export const getTheme = () => (localStorage.getItem('ccsd_theme') || 'auto') as Theme;
export const isDark = () => document.documentElement.dataset.theme === 'dark';
export function applyTheme() {
  const t = getTheme(), dark = t === 'dark' || (t === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? '#111214' : '#f6f5f4';
  setHostDark(dark);
}
export function setTheme(t: Theme) { localStorage.setItem('ccsd_theme', t); applyTheme(); emit(); }
mq.addEventListener?.('change', () => { applyTheme(); emit(); });
