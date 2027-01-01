/* Each report is a list of plain tables; Excel, PDF and CSV are three renderings of the same tables. */
import { activeProducts, calcDay, calcG5, calcSku, dayHas, isTrip } from './calc';
import { analyse } from './analytics';
import { S, edit, flush, log, toast, undo } from './store';
import { L, rtl } from './i18n';
import { addDays, blank, fmtq, longDate, monthName, parseImported, pct, sgn, today } from './util';
import { printPdf, saveFile } from './platform';
import { SIGNERS, logo, pngSize, preparer } from './letterhead';
import type { Change, Num } from './types';

type Cell = string | number | null | undefined;
export interface Col { h: string; w?: number; t?: 'num' | 'pct' | 'var' | 'text' }
export interface Table { name: string; title: string; sub?: string; cols: Col[]; rows: Cell[][]; total?: Cell[]; /** formats of single rows that differ from their column */ types?: (Col['t'][] | undefined)[] }
const c = (h: string, t: Col['t'] = 'num', w = t === 'text' ? 22 : 12): Col => ({ h, t, w });

const repL = () => ({ healthy: L('سليم', 'Healthy'), reorder: L('إعادة طلب', 'Reorder'), critical: L('حرج', 'Critical'), stockout: L('نفاد', 'Stockout') });

export function dayReport(date: string): Table[] {
  const { rows, t } = calcDay(S.days.get(date)), R = repL(), sub = longDate(date);
  const g = c(L('المجموعة', 'Group'), 'text', 20), sku = c(L('الصنف', 'SKU'), 'text', 24);
  return [
    { name: L('الأرصدة', 'Stock'), title: L('حركة المخزون اليومية', 'Daily stock movement'), sub,
      cols: [g, sku, c(L('دفتري افتتاحي', 'Book opening')), c(L('فعلي افتتاحي', 'Physical opening')), c(L('فرق الجرد', 'Count var'), 'var'), c(L('موجة الغد', 'Next-day wave')), c(L('صرف اليوم', 'Intra-day GI')), c(L('استلام GRN', 'GRN')), c(L('مرتجع', 'Return')), c(L('صرف الأقسام', 'Dept issue')), c(L('ختامي دفتري', 'Closing book')), c(L('ختامي فعلي', 'Closing physical')), c(L('الحالة', 'Status'), 'text', 13)],
      rows: rows.map(({ p, r, c: k }) => [p.cat, p.name, r.bo as Num, r.po as Num, k.counted ? k.H : null, k.D, k.E, k.M, k.J, k.N, k.O, k.P, R[k.rep]]),
      total: [L('الإجمالي', 'Total'), '', t.F, t.G, t.H, t.D, t.E, t.M, t.J, t.N, t.O, t.P, ''] },
    { name: L('القنوات', 'Channels'), title: L('الصرف والتحميل حسب القناة', 'Issue and load by channel'), sub,
      cols: [sku, c('Wave Horeca'), c('Wave Safia'), c('Wave CSD'), c('GI Horeca'), c('GI Safia'), c('GI CSD'), c('LKD'), c('KD'), c('DEPOT'), c('LoadOut'), c(L('إجمالي التحميل', 'Total load')), c(L('نسبة المبيعات', 'Sales %'), 'pct')],
      rows: rows.map(({ p, c: k }) => [p.name, k.ndH, k.ndS, k.ndC, k.iH, k.iS, k.iC, k.lkdT, k.kdT, k.dpT, k.ilo, k.I, k.I ? k.L : null]),
      total: [L('الإجمالي', 'Total'), t.ndH, t.ndS, t.ndC, t.iH, t.iS, t.iC, t.lkdT, t.kdT, t.dpT, t.ilo, t.I, t.I ? t.L : null] },
    ...returnsReport(date),
    { name: L('مطابقة الغد', 'Next-day check'), title: L('مطابقة افتتاح اليوم التالي', 'Next-day opening reconciliation'), sub,
      cols: [sku, c(L('ختامي دفتري', 'Closing book')), c(L('افتتاح دفتري للغد', 'Next book')), c(L('الفرق', 'Var'), 'var'), c(L('ختامي فعلي', 'Closing physical')), c(L('افتتاح فعلي للغد', 'Next physical')), c(L('الفرق', 'Var'), 'var')],
      rows: rows.map(({ p, r, c: k }) => [p.name, k.O, r.nb as Num, k.bookVar, k.P, r.np as Num, k.physVar]) },
  ];
}
export function returnsReport(date: string): Table[] {
  const day = S.days.get(date), { t } = calcDay(day), z = calcG5(day), sub = `${L('تاريخ المرتجع', 'Return date')}: ${longDate(date)} · ${L('تاريخ التقرير', 'Report date')}: ${longDate(addDays(date, 1))}`;
  const g5 = (name: string, rows: typeof z.full): Table => ({ name, title: name, sub, cols: [c('', 'text', 20), c(L('فعلي', 'Physical')), c(L('إيصال / GatePass', 'Receipt / GatePass'), 'num', 18), c('SAP ERP'), c(L('الفرق', 'Var'), 'var')], rows: rows.map(x => [x.l, x.p, x.gp, x.s, x.v]) });
  return [
    { name: L('المرتجعات', 'Returns'), title: L('تقرير فروقات المرتجع', 'Return variance report'), sub,
      cols: [c(L('الصنف', 'SKU'), 'text', 24), c(L('جيد', 'Good')), c(L('تالف', 'Damage')), c('GatePass'), c(L('فعلي', 'Physical')), c(L('فرق الفعلي', 'Phys var'), 'var'), c('FS'), c(L('فرق FS', 'FS var'), 'var'), c(L('صباحي', 'Morning')), c(L('ص − GP', 'M − GP'), 'var'), c(L('ليلي', 'Night')), c(L('ل − GP', 'N − GP'), 'var'), c(L('ص − ل', 'M − N'), 'var')],
      rows: t.returns.map(({ p, r, c: k }) => [p.name, r.rg as Num, r.rd as Num, k.J, r.rp as Num, k.vPhys, r.rf as Num, k.vFs, r.rm as Num, k.vMorn, r.rn as Num, k.vNight, k.vMN]),
      total: [L('الإجمالي', 'Total'), t.rg, t.rd, t.J, t.rp, t.vPhys, t.rf, t.vFs, t.rm, t.vMorn, t.rn, t.vNight, t.vMN] },
    ...(z.has || z.full.some(x => x.v != null) ? [g5(L('5 جالون ممتلئ', '5 Gallon full'), z.full), g5(L('5 جالون فارغ', '5 Gallon empty'), z.empty)] : []),
  ];
}
export function monthReport(m: string): Table[] {
  const s = S.months.get(m); if (!s) return [];
  const sub = `${monthName(m)} · ${s.days} ${L('يوم', 'days')}`;
  return [
    { name: L('يومي', 'Daily'), title: L('الملخص الشهري', 'Monthly summary'), sub,
      cols: [c(L('التاريخ', 'Date'), 'text', 14), c(L('إجمالي الصرف', 'Total GI')), c(L('موجة الغد', 'Wave')), c(L('التحميل', 'Load')), c(L('المرتجع', 'Return')), c(L('التالف', 'Damage')), c('GRN'), c(L('صرف الأقسام', 'Dept issue')), c(L('ختامي فعلي', 'Closing physical')), c(L('ختامي دفتري', 'Closing book')), c(L('أصناف سالبة', 'Negative SKUs'))],
      rows: Object.keys(s.daily).sort().map(d => { const x = s.daily[d]; return [d, x.gi, x.wave, x.load, x.ret, x.dmg, x.grn, x.dep, x.P, x.O, x.neg]; }),
      total: [L('الإجمالي', 'Total'), s.gi, s.wave, s.load, s.ret, s.dmg, s.grn, s.dep, s.closePhys, s.closeBook, null] },
    { name: L('حسب الصنف', 'By SKU'), title: L('حركة الشهر حسب الصنف', 'Month by SKU'), sub,
      cols: [c(L('الكود', 'Code'), 'text', 10), c(L('الصنف', 'SKU'), 'text', 24), c(L('إجمالي الصرف', 'Total GI')), c(L('المرتجع', 'Return')), c(L('التالف', 'Damage')), c('GRN'), c(L('آخر رصيد فعلي', 'Last physical'))],
      rows: activeProducts().map(p => { const a = s.perSku[p.code]; return [p.code, p.name, a?.gi ?? 0, a?.ret ?? 0, a?.dmg ?? 0, a?.grn ?? 0, a?.P ?? 0]; }) },
  ];
}
export function yearReport(): Table[] {
  return [{ name: L('شهري', 'Monthly'), title: L('ملخص الأشهر', 'Summary by month'), sub: longDate(today()),
    cols: [c(L('الشهر', 'Month'), 'text', 12), c(L('الأيام', 'Days')), c(L('إجمالي الصرف', 'Total GI')), c(L('موجة الغد', 'Wave')), c(L('التحميل', 'Load')), c(L('المرتجع', 'Return')), c(L('التالف', 'Damage')), c('GRN'), c(L('صرف الأقسام', 'Dept issue')), c(L('آخر فعلي', 'Last physical')), c(L('آخر دفتري', 'Last book'))],
    rows: [...S.months.values()].sort((a, b) => (a.month < b.month ? -1 : 1)).map(s => [s.month, s.days, s.gi, s.wave, s.load, s.ret, s.dmg, s.grn, s.dep, s.closePhys, s.closeBook]) }];
}
export function orderReport(date: string): Table[] {
  const a = analyse(date, 30);
  return [{ name: L('الطلب المقترح', 'Suggested order'), title: L('خطة إعادة التعبئة', 'Replenishment plan'),
    sub: `${longDate(date)} · ${L('مدة التوريد', 'Lead time')} ${S.cfg.lead} ${L('يوم', 'd')} · ${L('أيام الأمان', 'Safety')} ${S.cfg.safety} ${L('يوم', 'd')}`,
    cols: [c(L('الصنف', 'SKU'), 'text', 24), c('ABC', 'text', 8), c(L('الرصيد الفعلي', 'Physical stock')), c(L('السحب اليومي المتوقع', 'Expected daily draw'), 'num', 18), c(L('أيام التغطية', 'Days of cover')), c(L('تاريخ النفاد المتوقع', 'Expected stockout'), 'text', 16), c(L('الطلب المقترح', 'Suggested order'))],
    rows: a.stats.filter(s => s.fc.perDay > 0).sort((x, y) => (x.cover ?? 999) - (y.cover ?? 999)).map(s => [s.p.name, s.abc + s.xyz, s.stock, Math.round(s.fc.perDay), s.cover == null ? null : Math.round(s.cover * 10) / 10, s.outDate ?? '', s.order]) }];
}

export type Kind = 'returns' | 'month' | 'year' | 'order';
export type Format = 'xlsx' | 'pdf' | 'csv';
const build = (k: Kind, arg: string) => ({ returns: returnsReport, month: monthReport, year: yearReport, order: orderReport })[k](arg);
const FILE = { returns: 'Returns', month: 'Month', year: 'Year', order: 'Order' };

/* ---------- renderers ---------- */
export function toCsv(ts: Table[]) {
  const q = (v: Cell) => { const s = v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : v; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + ts.map(t => [[t.title, t.sub], t.cols.map(x => x.h), ...t.rows, ...(t.total ? [t.total] : [])].map(r => r.map(q).join(',')).join('\r\n')).join('\r\n\r\n')
    + '\r\n\r\n' + [[L('إعداد', 'Prepared by'), preparer(), issued()], [L('الصفة', 'Role'), L('الاسم', 'Name'), L('التوقيع', 'Signature'), L('التاريخ', 'Date')], ...SIGNERS().map(x => [x.role, x.name, '', ''])].map(r => r.map(q).join(',')).join('\r\n');
}
/** ExcelJS is large and rarely needed, so it ships as its own script and loads on first use. */
let excel: Promise<any> | undefined;
const loadExcel = () => excel ??= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = './exceljs.min.js';
  s.onload = () => res((window as any).ExcelJS); s.onerror = () => { excel = undefined; rej(new Error('exceljs')); };
  document.head.append(s);
});
const RED = 'FFC8102E', line = { style: 'thin', color: { argb: 'FFE4E4E7' } };
export async function toXlsx(ts: Table[], lib?: any): Promise<Uint8Array> {
  const X = lib ?? await loadExcel(), wb = new X.Workbook(); wb.creator = 'CocaCola SD'; wb.created = new Date();
  const used = new Set<string>(), pic = logo(), size = pngSize(pic), img = wb.addImage({ base64: pic, extension: 'png' }), side = rtl() ? 'right' : 'left', box = { style: 'thin', color: { argb: 'FFA1A1AA' } };
  for (const t of ts) {
    let nm = t.name.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31); for (let i = 2; used.has(nm.toLowerCase()); i++) nm = `${nm.slice(0, 27)} ${i}`; used.add(nm.toLowerCase());
    const ws = wb.addWorksheet(nm, { views: [{ state: 'frozen', xSplit: t.cols[1]?.t === 'text' ? 2 : 1, ySplit: 4, rightToLeft: rtl(), showGridLines: false }], pageSetup: { orientation: t.cols.length > 7 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    const n = t.cols.length, fill = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
    ws.columns = t.cols.map(x => ({ width: x.w }));
    ws.mergeCells(1, 2, 1, Math.max(n, 2)); ws.mergeCells(2, 1, 2, n); ws.mergeCells(3, 1, 3, n);
    const k = Math.min(46 / size.h, 128 / size.w, ((t.cols[0].w ?? 12) * 7 - 4) / size.w); ws.getRow(1).height = 42; ws.addImage(img, { tl: { col: .05, row: .06 }, ext: { width: Math.round(size.w * k), height: Math.round(size.h * k) }, editAs: 'absolute' });
    const who = ws.getCell(1, 2); who.value = `${L('إعداد', 'Prepared by')}: ${preparer()}\n${L('تاريخ الإصدار', 'Issued')}: ${issued()}`; who.font = { bold: true, color: { argb: 'FF27272A' } }; who.alignment = { wrapText: true, vertical: 'middle', horizontal: side, indent: 1 };
    const a = ws.getCell(2, 1); a.value = `CocaCola SD — ${t.title}`; a.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }; a.fill = fill(RED); a.alignment = { vertical: 'middle', horizontal: rtl() ? 'right' : 'left', indent: 1 }; ws.getRow(2).height = 30;
    const b = ws.getCell(3, 1); b.value = t.sub ?? ''; b.font = { color: { argb: 'FF52525B' } }; b.alignment = { horizontal: rtl() ? 'right' : 'left', indent: 1 };
    const h = ws.getRow(4); h.height = 32;
    t.cols.forEach((x, i) => { const k = h.getCell(i + 1); k.value = x.h; k.font = { bold: true, color: { argb: 'FFFFFFFF' } }; k.fill = fill('FF27272A'); k.alignment = { wrapText: true, vertical: 'middle', horizontal: x.t === 'text' ? (rtl() ? 'right' : 'left') : 'center' }; });
    const put = (r: Cell[], y: number, total = false) => r.forEach((v, i) => {
      const k = ws.getRow(y).getCell(i + 1), ty = (!total && t.types?.[y - 5]?.[i]) || t.cols[i].t; k.value = v === '' ? null : v ?? null; k.border = { bottom: line };
      if (ty !== 'text') { k.numFmt = ty === 'pct' ? '0.0%' : ty === 'var' ? '+#,##0.##;[Red]-#,##0.##;0' : '#,##0.##;[Red]-#,##0.##;0'; if (Number.isInteger(v)) k.numFmt = k.numFmt.replace(/\.##/g, ''); k.alignment = { horizontal: 'center', vertical: 'top' }; }
      else k.alignment = { wrapText: true, vertical: 'top', horizontal: rtl() ? 'right' : 'left' };
      if (total) { k.font = { bold: true }; k.fill = fill('FFF4F4F5'); }
      else if (ty === 'var' && typeof v === 'number') k.fill = fill(v === 0 ? 'FFE7F6EE' : v < 0 ? 'FFFDE8EA' : 'FFFFF3DC');
    });
    t.rows.forEach((r, i) => put(r, 5 + i)); if (t.total) put(t.total, 5 + t.rows.length, true);
    // three signature boxes, each about a third of the table's width
    const cols = Math.max(n, 3), width = Array.from({ length: cols }, (_, i) => t.cols[i]?.w ?? 16), all = width.reduce((x, y) => x + y, 0), y0 = 6 + t.rows.length + (t.total ? 1 : 0); let at = 1, sum = 0; if (n < 3) ws.getColumn(3).width = 16;
    SIGNERS().forEach((g, i) => {
      const from = at; do sum += width[at++ - 1]; while (at <= cols - 2 + i && (i === 2 || sum + width[at - 1] / 2 < all * (i + 1) / 3));
      [g.role, `${L('الاسم', 'Name')}: ${g.name}`, `${L('التوقيع', 'Signature')}:`, `${L('التاريخ', 'Date')}:`].forEach((v, j) => {
        if (at - 1 > from) ws.mergeCells(y0 + j, from, y0 + j, at - 1); const q = ws.getCell(y0 + j, from); q.value = v; q.font = { bold: !j, color: { argb: 'FF27272A' } }; if (!j) q.fill = fill('FFF4F4F5'); q.alignment = { wrapText: true, vertical: j === 2 ? 'top' : 'middle', horizontal: j ? side : 'center' };
        for (let x = from; x < at; x++) ws.getCell(y0 + j, x).border = { ...(x === from ? { left: box } : {}), ...(x === at - 1 ? { right: box } : {}), ...(j === 0 ? { top: box } : {}), ...(j === 0 || j === 3 ? { bottom: box } : {}) }; ws.getRow(y0 + j).height = j === 2 ? 44 : 20;
      });
    });
    if (t.rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + t.rows.length, column: n } };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
const issued = () => new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]!);
const show = (v: Cell, t: Col['t']) => v == null || v === '' ? '—' : typeof v === 'string' ? esc(v) : t === 'pct' ? pct(v) : t === 'var' ? (v === 0 ? '✓' : sgn(v)) : fmtq(v);
export function toPrintHtml(ts: Table[], title = ts[0]?.title ?? '') {
  const head = `<div class="lh"><img src="${esc(logo())}" alt=""><div><b>CocaCola SD</b><h2>${esc(title)}</h2></div><dl><dt>${esc(L('إعداد', 'Prepared by'))}</dt><dd>${esc(preparer())}</dd><dt>${esc(L('تاريخ الإصدار', 'Issued'))}</dt><dd><bdi>${esc(issued())}</bdi></dd></dl></div>`;
  const sign = `<div class="sign">${SIGNERS().map(g => `<div><b>${esc(g.role)}</b><p>${esc(L('الاسم', 'Name'))}: <span>${esc(g.name)}</span></p><p class="sg">${esc(L('التوقيع', 'Signature'))}:</p><p>${esc(L('التاريخ', 'Date'))}:</p></div>`).join('')}</div>`;
  const row = (t: Table, r: Cell[], tag = '', n = -1) => `<tr class="${tag}">${r.map((v, i) => { const ty = t.types?.[n]?.[i] || t.cols[i].t; return `<td class="${ty === 'text' ? 'tx' : 'nu'} ${ty === 'var' && typeof v === 'number' && v ? (v < 0 ? 'neg' : 'pos') : typeof v === 'number' && v < 0 ? 'neg' : typeof v === 'string' && /^\d{4}-\d\d(-\d\d)?$/.test(v) ? 'dt' : ''}"><bdi>${v === '' ? '' : show(v, ty)}</bdi></td>`; }).join('')}</tr>`;
  return head + ts.map(t => `<section class="${t.rows.length <= 14 ? 'short' : ''}${t.cols.length > 18 ? ' dense' : ''}"><header><h1>${esc(t.title)}</h1><p>${esc(t.sub)}</p></header>
    <table><thead><tr>${t.cols.map(x => `<th class="${x.t === 'text' ? 'tx' : 'nu'}">${esc(x.h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r, n) => row(t, r, '', n)).join('')}${t.total ? row(t, t.total, 'tot') : ''}</tbody></table></section>`).join('') + sign;
}

export async function runExport(kind: Kind, arg: string, format: Format) {
  await flush(); await exportTables(`CCSD_${FILE[kind]}_${kind === 'year' ? today() : arg}`, build(kind, arg), format);
}
export async function exportTables(base: string, tables: Table[], format: Format, title?: string) {
  if (!tables.some(t => t.rows.length)) return toast(L('لا توجد بيانات لهذا التقرير', 'No data for this report'));
  try {
    if (format === 'pdf') {
      let el = document.getElementById('print'); if (!el) { el = document.createElement('div'); el.id = 'print'; document.body.append(el); }
      el.innerHTML = toPrintHtml(tables, title); await document.fonts?.ready; await el.querySelector('img')?.decode().catch(() => {});
      const open = await printPdf(base + '.pdf', true);
      if (open === null) return; if (open) toast(L('حُفظ التقرير', 'Report saved'), [[L('عرض الملف', 'Show file'), open]]);
    } else {
      const r = format === 'csv' ? await saveFile(base + '.csv', toCsv(tables), 'text/csv') : await saveFile(base + '.xlsx', await toXlsx(tables), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      savedToast(r);
    }
    void log(L('تصدير تقرير', 'Exported report'), base);
  } catch (e) { toast(L('تعذر إنشاء الملف', 'Could not create the file') + `: ${(e as Error).message}`, undefined, 'err'); }
}
export function savedToast(r: Awaited<ReturnType<typeof saveFile>>) {
  if (!r) return;
  const acts: [string, () => void][] = []; if (r.share) acts.push([L('مشاركة', 'Share'), r.share]); if (r.open) acts.push([L('عرض الملف', 'Show file'), r.open]);
  toast(r.share ? L(`حُفظ في التنزيلات: ${r.where}`, `Saved to Downloads: ${r.where}`) : L(`حُفظ ${r.where}`, `Saved ${r.where}`), acts.length ? acts : undefined);
}

/** Short text for WhatsApp. */
export function dayText(date: string) {
  const { t } = calcDay(S.days.get(date)), f = fmtq;
  const low = t.rep.critical + t.rep.stockout;
  return [
    `*CocaCola SD — ${longDate(date)}*`,
    `${L('الرصيد الفعلي الختامي', 'Closing physical')}: ${f(t.P)}`, `${L('الرصيد الدفتري', 'Closing book')}: ${f(t.O)} (${L('الفرق', 'gap')} ${sgn(t.P - t.O)})`,
    `${L('موجة الغد', 'Next-day wave')}: ${f(t.D)}`, `${L('الصرف خلال اليوم', 'Intra-day GI')}: ${f(t.E)}`, `${L('الاستلام GRN', 'GRN')}: ${f(t.M)}`,
    `${L('المرتجع', 'Returns')}: ${f(t.J)} (${L('تالف', 'damage')} ${f(t.K)})`, ...(t.I ? [`${L('نسبة المبيعات', 'Sales %')}: ${pct(t.L)}`] : []), ...(t.ira != null ? [`${L('دقة الجرد', 'Count accuracy')}: ${pct(t.ira)}`] : []),
    ...(low ? [`${L('أصناف حرجة أو نافدة', 'Critical or out of stock')}: ${low}`] : []), ...(t.neg.length ? [`${L('أرصدة سالبة', 'Negative')}: ${t.neg.map(x => x.p.name).join(L('، ', ', '))}`] : []), `${L('إعداد', 'Prepared by')}: ${preparer()}`,
  ].join('\n');
}

/* ---------- Excel entry template ---------- */
export const ENTRY_FIELDS = (): [string, string][] => [
  ['bo', L('دفتري افتتاحي SAP ERP', 'Book opening (SAP ERP)')], ['po', L('فعلي افتتاحي', 'Physical opening')], ['ndH', 'Wave Horeca'], ['ndS', 'Wave Safia'], ['ndC', 'Wave CSD'], ['iH', 'GI Horeca'], ['iS', 'GI Safia'], ['iC', 'GI CSD'],
  ...(['lkd', 'kd', 'dpt'] as const).flatMap(u => Array.from({ length: 10 }, (_, i) => [`${u}.${i}`, `${{ lkd: 'LKD', kd: 'KD', dpt: 'DEPOT' }[u]} ${i + 1}`] as [string, string])),
  ['ilo', 'LoadOut'], ['grn', 'GRN'], ['dep', L('صرف الأقسام', 'Dept issue')], ['rg', L('مرتجع جيد', 'Return good')], ['rd', L('مرتجع تالف', 'Return damage')], ['rp', L('مرتجع فعلي', 'Return physical')], ['rf', 'FS'], ['rm', L('صباحي', 'Morning')], ['rn', L('ليلي', 'Night')], ['nb', L('دفتري الغد', 'Next book')], ['np', L('فعلي الغد', 'Next physical')]];
const MARK = '#ccsd-entry';
export async function templateBytes(date: string, lib?: any) {
  const X = lib ?? await loadExcel(), wb = new X.Workbook(), ws = wb.addWorksheet('Entry', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3, rightToLeft: rtl() }] }), F = ENTRY_FIELDS(), day = S.days.get(date);
  ws.addRow([MARK, date, ...F.map(f => f[0])]).hidden = true;
  ws.addRow([`CocaCola SD — ${date}`]).font = { bold: true, size: 14, color: { argb: RED } };
  const h = ws.addRow([L('الكود', 'Code'), L('الصنف', 'SKU'), ...F.map(f => f[1])]); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.eachCell((k: any) => { k.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF27272A' } }; k.alignment = { horizontal: 'center', wrapText: true }; });
  for (const p of activeProducts()) { const r = day?.data[p.code] ?? {}; ws.addRow([p.code, p.name, ...F.map(([f]) => { const [a, i] = f.split('.'); const v = r[a]; return (i != null ? (Array.isArray(v) ? v[+i] : null) : v) ?? null; })]); }
  ws.columns.forEach((k: any, i: number) => { k.width = i === 1 ? 24 : 11; });
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
/** Reads a filled template; empty cells leave the current values alone. */
export async function readTemplate(buf: ArrayBuffer, lib?: any): Promise<{ date: string; changes: Change[]; skipped: number }> {
  const X = lib ?? await loadExcel(), wb = new X.Workbook(); await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w: any) => w.getCell(1, 1).value === MARK);
  if (!ws) throw new Error(L('استخدم قالب الإدخال الذي يُنزّل من التطبيق', 'Use the entry template downloaded from the app'));
  const date = String(ws.getCell(1, 2).value), known = new Set(ENTRY_FIELDS().map(f => f[0])), ids: string[] = []; ws.getRow(1).eachCell((k: any, i: number) => { if (i > 2) ids[i] = String(k.value); });
  const cur = S.days.get(date)?.data ?? {}, changes: Change[] = []; let skipped = 0;
  ws.eachRow((r: any, y: number) => {
    if (y < 4) return; const code = String(r.getCell(1).value ?? '');
    if (!activeProducts().some(p => p.code === code)) { if (code) skipped++; return; }
    ids.forEach((id, i) => {
      if (!known.has(id)) return; let v = r.getCell(i).value; if (v && typeof v === 'object' && 'result' in v) v = v.result; if (blank(v)) return;
      const n = typeof v === 'number' ? v : parseImported(String(v)); if (n == null) { skipped++; return; }
      const [f, k] = id.split('.'), o = cur[code]?.[f]; const old = (isTrip(f) ? (Array.isArray(o) ? o[+k] : null) : o) as Num ?? null;
      if (old !== n) changes.push({ date, code, f, i: k == null ? null : +k, old, val: n });
    });
  });
  return { date, changes, skipped };
}
export async function importTemplate(file: File) {
  const { date, changes, skipped } = await readTemplate(await file.arrayBuffer());
  if (date > today() || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error(L('تاريخ القالب غير صالح', 'The template date is not valid'));
  const n = edit(changes); S.date = date;
  toast(n ? L(`استُوردت ${n} قيمة ليوم ${date}`, `Imported ${n} values for ${date}`) + (skipped ? L(` وتُجوهلت ${skipped}`, `, skipped ${skipped}`) : '') : L('لا توجد قيم جديدة في الملف', 'No new values in the file'), n ? [[L('تراجع', 'Undo'), undo]] : undefined);
}
export const hasDay = (d: string) => dayHas(S.days.get(d));
