import { useState } from 'react';
import { Copy, FileSpreadsheet, FileText, Share2, Table } from 'lucide-react';
import { S, toast } from '../core/store';
import { L } from '../core/i18n';
import { longDate, monthName } from '../core/util';
import { Btn, ModalHead, closeModal, cx } from '../ui/kit';
import { dayText, runExport, type Format, type Kind } from '../core/reports';
import { canShareText, copyText, shareText } from '../core/platform';

export function ExportDialog() {
  const [k, setK] = useState<Kind>(S.view === 'returns' ? 'returns' : S.view === 'analytics' ? 'order' : S.view === 'archive' ? 'month' : 'day'), [busy, setBusy] = useState(false), mon = S.date.slice(0, 7);
  const kinds: [Kind, string, string][] = [['day', L('تقرير اليوم الكامل', 'Full day report'), longDate(S.date)], ['returns', L('فروقات المرتجع و5 جالون', 'Return variance and 5 Gallon'), longDate(S.date)], ['order', L('خطة إعادة التعبئة', 'Replenishment plan'), longDate(S.date)], ['month', L('ملخص الشهر', 'Month summary'), monthName(mon)], ['year', L('ملخص كل الأشهر', 'All months'), '']];
  const go = async (f: Format) => { setBusy(true); closeModal(); await runExport(k, k === 'month' ? mon : k === 'year' ? '' : S.date, f); };
  return <><ModalHead title={L('تصدير ومشاركة', 'Export & share')} />
    <div className="pick" role="radiogroup">{kinds.map(([id, l, s]) => <button key={id} role="radio" aria-checked={k === id} className={cx(k === id && 'on')} onClick={() => setK(id)}><b>{l}</b><small>{s}</small></button>)}</div>
    <div className="three"><Btn kind="pri" disabled={busy} icon={FileSpreadsheet} onClick={() => void go('xlsx')}>Excel</Btn><Btn disabled={busy} icon={FileText} onClick={() => void go('pdf')}>PDF</Btn><Btn disabled={busy} icon={Table} onClick={() => void go('csv')}>CSV</Btn></div>
    <Btn kind="ghost" icon={canShareText() ? Share2 : Copy} onClick={async () => { closeModal(); const t = dayText(S.date); if (canShareText()) shareText(t); else toast(await copyText(t) ? L('نُسخ الملخص', 'Summary copied') : L('تعذر النسخ', 'Could not copy')); }}>{canShareText() ? L('مشاركة ملخص اليوم نصاً', 'Share day summary as text') : L('نسخ ملخص اليوم لواتساب', 'Copy day summary for WhatsApp')}</Btn></>;
}
