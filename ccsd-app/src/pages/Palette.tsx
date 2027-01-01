import { useState } from 'react';
import { Boxes, CalendarDays, Copy, Download, Languages, Moon, PencilLine, RefreshCw, Search, type LucideIcon } from 'lucide-react';
import { S, carryForward, cloud, go, setDate, sync, useApp } from '../core/store';
import { L } from '../core/i18n';
import { addDays, isDate, latinDigits, longDate, today } from '../core/util';
import { NAV, openExport, toggleLang } from '../App';
import { catName, closeModal, cx } from '../ui/kit';
import { isDark, setTheme } from '../ui/theme';
import { SECS } from './Entry';

interface Cmd { k: string; t: string; s?: string; I: LucideIcon; run: () => void }
/** "12/5", "5-12-2026", "2026-12-05", "أمس" → a date */
function asDate(q: string) {
  const s = latinDigits(q).trim(); if (/^(امس|أمس|yesterday)$/i.test(s)) return addDays(today(), -1); if (/^(اليوم|today)$/i.test(s)) return today();
  if (isDate(s)) return s;
  const m = /^(\d{1,2})[/\-. ](\d{1,2})(?:[/\-. ](\d{4}))?$/.exec(s); if (!m) return null;
  const mk = (y: string) => `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; let d = mk(m[3] ?? today().slice(0, 4)); if (!m[3] && d > today()) d = mk(String(+today().slice(0, 4) - 1));
  return isDate(d) ? d : null;
}
export function Palette() {
  useApp(); const [q, setQ] = useState(''), [i, setI] = useState(0), d = asDate(q), n = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const cmds: Cmd[] = [
    ...NAV().map(([v, l, I]) => ({ k: v, t: l, s: L('صفحة', 'Page'), I, run: () => go(v) })),
    ...SECS().map(s => ({ k: 's' + s.id, t: L('إدخال: ', 'Enter: ') + s.t, s: L('قسم', 'Section'), I: PencilLine, run: () => go('entry', { sec: s.id }) })),
    { k: 'carry', t: L('ترحيل إقفال الأمس كافتتاح', "Carry yesterday's closing into opening"), I: Copy, run: () => { go('entry', { sec: 'open' }); carryForward(); } },
    { k: 'exp', t: L('تصدير ومشاركة', 'Export & share'), I: Download, run: openExport }, { k: 'th', t: L('تبديل المظهر', 'Switch theme'), I: Moon, run: () => setTheme(isDark() ? 'light' : 'dark') }, { k: 'lg', t: L('English', 'العربية'), I: Languages, run: toggleLang },
    ...(cloud.active() ? [{ k: 'sy', t: L('مزامنة الآن', 'Sync now'), I: RefreshCw, run: () => void sync() }] : []),
    ...S.products.filter(p => p.active).map(p => ({ k: p.code, t: p.name, s: catName(p.cat), I: Boxes, run: () => go('product', { sku: p.code }) })),
  ];
  const hits: Cmd[] = [...(d ? [{ k: 'd', t: longDate(d), s: L('انتقال إلى التاريخ', 'Go to date'), I: CalendarDays, run: () => { setDate(d); if (['archive', 'settings'].includes(S.view)) go('home'); } }] : []), ...cmds.filter(c => n(q).split(' ').every(w => n(c.t + ' ' + (c.s ?? '') + ' ' + c.k).includes(w)))].slice(0, 9);
  const at = Math.min(i, hits.length - 1), run = (c?: Cmd) => { if (c) { closeModal(); c.run(); } };
  return <div className="palette"><label className="search"><Search /><input autoFocus value={q} placeholder={L('صفحة، صنف، تاريخ مثل 5/12، أو أمر', 'Page, SKU, date such as 5/12, or command')} onChange={e => { setQ(e.target.value); setI(0); }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((at + 1) % hits.length); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((at - 1 + hits.length) % hits.length); } else if (e.key === 'Enter') { e.preventDefault(); run(hits[at]); } }} /></label>
    <ul>{hits.map((c, x) => <li key={c.k}><button className={cx(x === at && 'on')} onMouseMove={() => setI(x)} onClick={() => run(c)}><c.I /><bdi>{c.t}</bdi><small>{c.s}</small></button></li>)}{!hits.length && <li className="mut pad">{L('لا توجد نتائج', 'No results')}</li>}</ul></div>;
}
