import { useState } from 'react';
import { Copy, FileSpreadsheet, FileText, Share2, Table } from 'lucide-react';
import { S, flush, toast } from '../core/store';
import { L } from '../core/i18n';
import { longDate, monthName } from '../core/util';
import { Btn, ModalHead, Seg, closeModal, cx } from '../ui/kit';
import { PARTS, PART_FILE, partName, type Part } from '../core/daily';
import { report } from '../core/period';
import type { Span } from '../core/sections';
import { dayText, exportTables, runExport, type Format, type Kind } from '../core/reports';
import { canShareText, copyText, shareText } from '../core/platform';

export function ExportDialog() {
  const [k, setK] = useState<Kind | Part | 'all'>(S.view === 'returns' ? 'returns' : S.view === 'analytics' ? 'order' : 'sum'), [busy, setBusy] = useState(false), [span, setSpan] = useState<Span>(S.view === 'archive' ? 'month' : 'day'), arg = S.date.slice(0, { day: 10, month: 7, year: 4 }[span]), when = span === 'day' ? longDate(arg) : span === 'month' ? monthName(arg) : arg;
  const kinds: [Kind | Part | 'all', string, string][] = [['sum', L('المجاميع', 'Totals'), when], ['full', L('التفصيلي', 'Details'), when], ['perf', L('الأداء', 'Performance'), when], ['err', L('الأخطاء وحلولها والوقاية', 'Errors, solutions, prevention'), when], ['all', L('التقارير الأربعة معاً', 'All four together'), when], ['returns', L('فروقات المرتجع و5 جالون', 'Return variance and 5 Gallon'), longDate(S.date)], ['order', L('خطة إعادة التعبئة', 'Replenishment plan'), longDate(S.date)]];
  const go = async (f: Format) => { setBusy(true); closeModal(); if (k === 'all' || PARTS.includes(k as Part)) { const p = k as Part | 'all'; await flush(); await exportTables(`CCSD_${{ day: 'Daily', month: 'Monthly', year: 'Yearly' }[span]}_${PART_FILE[p]}_${arg}`, report('company', { span, arg }, p), f, `${{ day: L('التقرير اليومي', 'Daily report'), month: L('التقرير الشهري', 'Monthly report'), year: L('التقرير السنوي', 'Yearly report') }[span]} · ${L('أداء الشركة ككل', 'Whole company')} · ${partName(p)} · ${when}`); } else await runExport(k as Kind, S.date, f); };
  return <><ModalHead title={L('تصدير ومشاركة', 'Export & share')} />
    <div className="row mid"><Seg label={L('الفترة', 'Period')} value={span} onChange={setSpan} options={[['day', L('يومي', 'Daily')], ['month', L('شهري', 'Monthly')], ['year', L('سنوي', 'Yearly')]]} /></div>
    <div className="pick" role="radiogroup">{kinds.map(([id, l, s]) => <button key={id} role="radio" aria-checked={k === id} className={cx(k === id && 'on')} onClick={() => setK(id)}><b>{l}</b><small>{s}</small></button>)}</div>
    <div className="three"><Btn kind="pri" disabled={busy} icon={FileSpreadsheet} onClick={() => void go('xlsx')}>Excel</Btn><Btn disabled={busy} icon={FileText} onClick={() => void go('pdf')}>PDF</Btn><Btn disabled={busy} icon={Table} onClick={() => void go('csv')}>CSV</Btn></div>
    <Btn kind="ghost" icon={canShareText() ? Share2 : Copy} onClick={async () => { closeModal(); const t = dayText(S.date); if (canShareText()) shareText(t); else toast(await copyText(t) ? L('نُسخ الملخص', 'Summary copied') : L('تعذر النسخ', 'Could not copy')); }}>{canShareText() ? L('مشاركة ملخص اليوم نصاً', 'Share day summary as text') : L('نسخ ملخص اليوم لواتساب', 'Copy day summary for WhatsApp')}</Btn></>;
}
