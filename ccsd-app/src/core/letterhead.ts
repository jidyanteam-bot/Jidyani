/* What every report carries besides its tables: company logo, who prepared it, and boxes for the three signatures. */
// the company logo in black without a background, for paper
import builtIn from '../logo-report.png?inline';
import { S } from './store';
import { L } from './i18n';

const PNG = 'data:image/png;base64,', key = () => 'ccsd_prep_' + (S.user?.username ?? '');
/** The name on reports: the signed-in person, unless they wrote another one on this device. */
export const preparer = () => localStorage.getItem(key()) || S.user?.name || '';
export const setPreparer = (v: string) => { const t = v.trim(); if (t && t !== S.user?.name) localStorage.setItem(key(), t); else localStorage.removeItem(key()); };
/** Settings also arrive from other devices and backups, so anything but a PNG is ignored. */
export const logo = () => (S.cfg.logo && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(S.cfg.logo) ? S.cfg.logo : builtIn);
export const SIGNERS = () => [[L('محلل البيانات', 'Data analyst'), S.cfg.analyst], [L('المشرف', 'Supervisor'), S.cfg.supervisor], [L('مدير المخازن', 'Warehouse manager'), S.cfg.manager]].map(([role, name]) => ({ role: role!, name: name ?? '' }));
/** Width and height from the PNG header. */
export function pngSize(url: string) { const b = atob(url.slice(PNG.length, PNG.length + 44)), n = (i: number) => ((b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3)) >>> 0; return { w: n(16) || 1, h: n(20) || 1 }; }
/** Any picture becomes a PNG small enough to travel with the settings to every device. */
export async function readLogo(file: Blob) {
  const src = URL.createObjectURL(file), img = new Image(); img.src = src;
  try { await img.decode(); } catch { throw new Error(L('تعذرت قراءة الصورة. استخدم PNG أو JPG', 'Could not read the picture. Use PNG or JPG')); } finally { URL.revokeObjectURL(src); }
  for (let max = 640; ; max = Math.round(max * .7)) {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)) || 1, c = document.createElement('canvas'); c.width = Math.max(1, Math.round((img.naturalWidth || 400) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 400) * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); const url = c.toDataURL('image/png'); if (url.length < 300_000 || max < 120) return url;
  }
}
