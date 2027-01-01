import { L, getLang } from './i18n';

export const N = (v: unknown): number => (v == null || v === '' || isNaN(v as number) ? 0 : Number(v));
export const blank = (v: unknown) => v == null || v === '';
export const fmt = (n: unknown, d = 0) =>
  n == null || n === '' || isNaN(n as number) ? '—'
    : (Number(n) + 0).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
/** Keeps decimals a user actually typed (12.5) without padding whole numbers. */
export const fmtq = (n: unknown) =>
  n == null || n === '' || isNaN(n as number) ? '—' : (Number(n) + 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const sgn = (n: number | null | undefined) => (n == null ? '—' : n > 0 ? '+' + fmtq(n) : fmtq(n));
export const pct = (n: number | null | undefined, d = 1) => (n == null || isNaN(n) ? '—' : (n * 100).toFixed(d) + '%');
export const compact = (n: number) =>
  Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + 'K' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : fmtq(n);
export const pad = (n: number) => String(n).padStart(2, '0');
export const dstr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pdate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = pdate(s); d.setDate(d.getDate() + n); return dstr(d); };
export const diffDays = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8))) / 864e5);
export const today = () => dstr(new Date());
export const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dstr(pdate(s)) === s;
export const addMonths = (m: string, n: number) => { const [y, mm] = m.split('-').map(Number); return dstr(new Date(y, mm - 1 + n, 1)).slice(0, 7); };

export const MONTHS = () => L(
  ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
export const DAYS = () => L(
  ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
export const DAYS_S = () => L(['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
export const longDate = (s: string) => { const d = pdate(s); return `${DAYS()[d.getDay()]}${L('، ', ', ')}${d.getDate()} ${MONTHS()[d.getMonth()]} ${d.getFullYear()}`; };
export const shortDate = (s: string) => `${+s.slice(8)}/${+s.slice(5, 7)}`;
export const monthName = (m: string) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS()[mm - 1]} ${y}`; };
export const tstr = (ts: number) => new Date(ts).toLocaleString(getLang() === 'en' ? 'en-GB' : 'ar-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });

/** Arabic-Indic digits and separators typed on an Arabic keyboard become plain numbers. */
export const latinDigits = (s: string) => s
  .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0))
  .replace(/٫/g, '.').replace(/[٬،]/g, ',').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/');

/**
 * Turns what was typed in a cell into a number. Accepts "1,250", "٣٠" and sums such as
 * "120+35*2" or "=(40+8)*12". undefined = not a number (yet).
 */
export function parseNum(raw: string): number | null | undefined {
  let s = latinDigits(raw).trim().replace(/^=/, '').replace(/\s+/g, '');
  if (!s) return null;
  s = s.replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^[\d.+\-*/()]+$/.test(s)) return undefined;
  let i = 0;
  const expr = (): number => { let v = term(); while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + term() : v - term(); return v; };
  const term = (): number => { let v = unary(); while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * unary() : v / unary(); return v; };
  const unary = (): number => { if (s[i] === '-') { i++; return -unary(); } if (s[i] === '+') { i++; return unary(); } return atom(); };
  const atom = (): number => {
    if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') return NaN; return v; }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!m) return NaN; i += m[0].length; return Number(m[0]);
  };
  const v = expr();
  return i === s.length && isFinite(v) ? Math.round(v * 1e6) / 1e6 : undefined;
}

/** For pasted and imported values: SAP writes the minus sign last (1,234.000-). A typed "5-" stays an unfinished sum. */
export const parseImported = (raw: string) => parseNum(raw.replace(/^\s*([\d.,٠-٩٫٬]+)-\s*$/, '-$1'));

export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const b64utf8 = (s: string) => bytesToB64(new TextEncoder().encode(s));
export function bytesToB64(b: Uint8Array) {
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export const unb64utf8 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
export const safeId = (s: string) => String(s).replace(/[^A-Za-z0-9_-]/g, c => '~' + c.charCodeAt(0).toString(16));
