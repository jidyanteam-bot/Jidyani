/* What the widget, the daily reminder and, on Windows, the taskbar show. Written after each change, read while the app is closed. */
import { S } from './store';
import { activeProducts, calcDay } from './calc';
import { problemsOf } from './rca';
import { getLang, L } from './i18n';
import { fmt, shortDate, today } from './util';
import { desktop, phone } from './platform';

/** The number of SKUs still to enter, on the taskbar icon. */
function badge(n: number) {
  if (!n) return null; const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!; g.fillStyle = '#1a1a1d'; g.beginPath(); g.arc(16, 16, 16, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = `700 ${n > 9 ? 19 : 23}px "Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n > 99 ? '99' : String(n), 16, 17); return c.toDataURL('image/png');
}

export function reportStatus() {
  const a = phone(), pc = desktop(); if (!(a || pc?.status) || S.phase !== 'app') return;
  const d = today(), day = S.days.get(d), { t, rows } = calcDay(day), left = t.active - t.filled, low = rows.filter(r => r.c.rep !== 'healthy').length, bad = t.filled ? problemsOf({ days: S.days, date: d, products: activeProducts() }).length : 0;
  const title = !t.filled ? L('لم يُسجل مخزون اليوم', "Today's stock is not entered") : left ? L(`بقي ${left} صنف دون إدخال`, `${left} SKUs still to enter`) : bad ? L(`${bad} خطأ في أرقام اليوم`, `${bad} errors in today's figures`) : '';
  const json = JSON.stringify({ date: d, n: left, badge: pc ? badge(left) : undefined, lang: getLang(), big: t.filled ? fmt(t.P) : '—', sub: L('الرصيد الفعلي، ', 'Physical stock, ') + shortDate(d), left: left ? L(`بقي ${left} صنف`, `${left} to enter`) : L('اكتمل الإدخال', 'Entry complete'), low: t.filled ? (low ? L(`${low} صنف منخفض`, `${low} low`) : L('الأرصدة سليمة', 'Stock healthy')) : '',
    title, text: title && (bad && t.filled ? L(`وُجد ${bad} خطأ، والأسباب جاهزة في التطبيق.`, `${bad} errors found; the causes are ready in the app.`) : L('افتح التطبيق وأكمل أرصدة اليوم.', "Open the app and complete today's balances.")) });
  if (pc) void pc.status(json); else a!.status!(json);
}
