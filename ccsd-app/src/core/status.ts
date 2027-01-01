/* What the phone's home-screen widget and daily reminder show. Written after each change, read while the app is closed. */
import { S } from './store';
import { activeProducts, calcDay } from './calc';
import { problemsOf } from './rca';
import { getLang, L } from './i18n';
import { fmt, shortDate, today } from './util';
import { phone } from './platform';

export function reportStatus() {
  const a = phone(); if (!a || S.phase !== 'app') return;
  const d = today(), day = S.days.get(d), { t, rows } = calcDay(day), left = t.active - t.filled, low = rows.filter(r => r.c.rep !== 'healthy').length, bad = t.filled ? problemsOf({ days: S.days, date: d, products: activeProducts() }).length : 0;
  const title = !t.filled ? L('لم يُسجل مخزون اليوم', "Today's stock is not entered") : left ? L(`بقي ${left} صنف دون إدخال`, `${left} SKUs still to enter`) : bad ? L(`${bad} خطأ في أرقام اليوم`, `${bad} errors in today's figures`) : '';
  a.status!(JSON.stringify({ date: d, lang: getLang(), big: t.filled ? fmt(t.P) : '—', sub: L('الرصيد الفعلي، ', 'Physical stock, ') + shortDate(d), left: left ? L(`بقي ${left} صنف`, `${left} to enter`) : L('اكتمل الإدخال', 'Entry complete'), low: t.filled ? (low ? L(`${low} صنف منخفض`, `${low} low`) : L('الأرصدة سليمة', 'Stock healthy')) : '',
    title, text: title && (bad && t.filled ? L(`وُجد ${bad} خطأ، والأسباب جاهزة في التطبيق.`, `${bad} errors found; the causes are ready in the app.`) : L('افتح التطبيق وأكمل أرصدة اليوم.', "Open the app and complete today's balances.")) }));
}
