export type Lang = 'ar' | 'en';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

let lang: Lang = read('ccsd_lang') === 'en' ? 'en' : 'ar';
export const getLang = () => lang;
export const L = <T,>(ar: T, en: T): T => (lang === 'en' ? en : ar);
export const rtl = () => lang !== 'en';
export function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl() ? 'rtl' : 'ltr';
}
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem('ccsd_lang', l); } catch { /* private mode */ }
  applyLang();
}
