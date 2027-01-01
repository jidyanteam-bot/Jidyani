import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, Copy, Eraser, FileDown, FileUp, LayoutGrid, Mic, MoreVertical, ScanBarcode, ScanText, Redo2, Search, Table2, Trash2, Undo2, X } from 'lucide-react';
import { S, carryForward, clearSku, commit, dayOf, deleteDay, edit, emit, filledDays, redo, toast, type as typeCell, undo, useApp } from '../core/store';
import { G5, activeProducts, calcDay, calcG5, calcSku, rowHas, type Calc } from '../core/calc';
import { L } from '../core/i18n';
import { slips } from '../core/rca';
import { N, addDays, blank, fmtq, latinDigits, longDate, parseImported, parseNum, pct, sgn, tstr } from '../core/util';
import type { Change, Num, Row } from '../core/types';
import { Btn, Card, Empty, ModalHead, Seg, Tag, catColor, catName, closeModal, confirm, cx, modalOpen, openModal, type Tone } from '../ui/kit';
import { importTemplate, savedToast, templateBytes } from '../core/reports';
import { canHear, canRead, haptic, saveFile } from '../core/platform';
import { NewCode, ScanCode, SheetReader, Voice } from './Input';
import { REP } from './Home';
import { G5Table } from './Returns';

interface Col { f: string; i?: number; l: string }
type Der = [label: string, get: (c: Calc) => number | null, kind?: 'var' | 'pct'];
interface Sec { id: string; t: string; cols: Col[]; der: Der[] }
const col = (f: string, l: string, i?: number): Col => ({ f, l, i });
const trips = (u: string) => Array.from({ length: 10 }, (_, i) => col(u, L(`رحلة ${i + 1}`, `Trip ${i + 1}`), i));
export const SECS = (): Sec[] => {
  const close: Der[] = [[L('ختامي دفتري', 'Closing book'), c => c.O], [L('ختامي فعلي', 'Closing phys'), c => c.P]];
  return [
    { id: 'open', t: L('الافتتاح', 'Opening'), cols: [col('bo', L('دفتري SAP ERP', 'Book (SAP ERP)')), col('po', L('جرد فعلي', 'Physical count'))], der: [[L('فرق الجرد', 'Count var'), c => (c.counted ? c.H : null), 'var'], ...close] },
    { id: 'wave', t: L('موجة الغد', 'Next-day wave'), cols: [col('ndH', 'Horeca'), col('ndS', 'Safia'), col('ndC', 'CSD')], der: [[L('إجمالي الموجة', 'Wave total'), c => c.D], close[1]] },
    { id: 'gi', t: L('صرف القنوات', 'Channel issue'), cols: [col('iH', 'Horeca'), col('iS', 'Safia'), col('iC', 'CSD')], der: [[L('القنوات', 'Channels'), c => c.R2], [L('إجمالي الصرف', 'Total issue'), c => c.E], close[1]] },
    { id: 'lkd', t: 'LKD', cols: trips('lkd'), der: [['LKD', c => c.lkdT], close[1]] }, { id: 'kd', t: 'KD', cols: trips('kd'), der: [['KD', c => c.kdT], close[1]] }, { id: 'dpt', t: 'DEPOT', cols: trips('dpt'), der: [['DEPOT', c => c.dpT], close[1]] },
    { id: 'load', t: L('التحميل', 'Load'), cols: [col('ilo', 'LoadOut')], der: [[L('تحميل ثانٍ', '2nd load'), c => c.R2], [L('إجمالي التحميل', 'Total load'), c => c.I], [L('نسبة المبيعات', 'Sales %'), c => (c.I ? c.L : null), 'pct']] },
    { id: 'ret', t: L('المرتجعات', 'Returns'), cols: [col('rg', L('جيد GatePass', 'Good (GP)')), col('rd', L('تالف GatePass', 'Damage (GP)')), col('rp', L('فعلي', 'Physical')), col('rf', 'FS'), col('rm', L('صباحي', 'Morning')), col('rn', L('ليلي', 'Night'))], der: [['GatePass', c => c.J], [L('فرق الفعلي', 'Phys var'), c => c.vPhys, 'var'], [L('فرق FS', 'FS var'), c => c.vFs, 'var'], [L('ص−ل', 'M−N'), c => c.vMN, 'var']] },
    { id: 'mov', t: L('الاستلام والأقسام', 'Receipts & depts'), cols: [col('grn', L('استلام GRN', 'GRN')), col('dep', L('صرف الأقسام', 'Dept issue'))], der: close },
    { id: 'rec', t: L('مطابقة الغد', 'Next-day check'), cols: [col('nb', L('افتتاح دفتري', 'Next book')), col('np', L('افتتاح فعلي', 'Next physical'))], der: [close[0], [L('فرق الدفتري', 'Book var'), c => c.bookVar, 'var'], close[1], [L('فرق الفعلي', 'Phys var'), c => c.physVar, 'var']] },
    { id: 'g5', t: L('5 جالون', '5 Gallon'), cols: [], der: [] },
  ];
};
const get = (r: Row | undefined, c: Col): Num => { const v = r?.[c.f]; return ((c.i != null ? (Array.isArray(v) ? v[c.i] : null) : Array.isArray(v) ? null : v) ?? null) as Num; };
const focusCell = (r: number, k: number) => { const el = document.querySelector<HTMLInputElement>(`[data-cell="${r}:${k}"]`); el?.focus(); el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return !!el; };

/** Mistake-proofing: if the figure misses the one it should equal by exactly one typing slip, ask at once. */
function ask(date: string, code: string, f: string, n: Num) {
  if (n == null || (f !== 'po' && f !== 'bo')) return; const r = S.days.get(date)?.data[code], y = S.days.get(addDays(date, -1))?.data[code];
  const want = f === 'po' ? (blank(r?.bo) ? null : N(r!.bo)) : rowHas(y) ? calcSku(y).O : null, s = want && want !== n ? slips(n).find(x => x.to === want) : null; if (!s) return;
  const p = S.products.find(x => x.code === code); toast(L(`${p?.name}: كتبت ${fmtq(n)}. هل تقصد ${fmtq(want)}؟ (${s.what})`, `${p?.name}: you typed ${fmtq(n)}. Did you mean ${fmtq(want)}? (${s.what})`), [[L('نعم، صحّح', 'Yes, fix it'), () => void edit([{ date, code, f, i: null, old: n, val: want }])]]);
}
interface CellP { date: string; code: string; col: Col; value: Num; r: number; k: number; usual?: number; cards?: boolean; onPaste?: (r: number, k: number, text: string) => void; label: string }
const Cell = memo(function Cell({ date, code, col: c, value, r, k, usual, cards, onPaste, label }: CellP) {
  const [txt, setTxt] = useState<string | null>(null), start = useRef<Num>(null), touched = useRef(false), fresh = useRef(false);
  const finish = () => {
    if (touched.current) {
      const n = parseNum(txt ?? '');
      if (n === undefined) { typeCell(date, code, c.f, c.i, start.current); toast(L(`«${txt}» ليس رقماً، أُعيدت القيمة السابقة`, `“${txt}” is not a number; the previous value was kept`), undefined, 'err'); }
      else { if (n !== value) typeCell(date, code, c.f, c.i, n); if (n !== start.current) commit([{ date, code, f: c.f, i: c.i, old: start.current, val: n }]); if (n !== start.current) ask(date, code, c.f, n); start.current = n; }
    }
    touched.current = false;
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const el = e.currentTarget, rtl = document.documentElement.dir === 'rtl', all = el.selectionStart === 0 && el.selectionEnd === el.value.length;
    const move = (dr: number, dk: number) => { e.preventDefault(); focusCell(r + dr, k + dk); };
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      e.preventDefault(); const back = e.code === 'KeyZ' && !e.shiftKey;
      finish(); el.blur(); void (back ? undo() : redo()); return;
    }
    if (e.key === 'Escape' && touched.current) { e.stopPropagation(); typeCell(date, code, c.f, c.i, start.current); touched.current = false; setTxt(null); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (cards) { if (!focusCell(r, k + 1)) if (!focusCell(r + 1, 0)) el.blur(); } else if (!focusCell(r + (e.shiftKey ? -1 : 1), k)) focusCell(0, k + 1) || el.blur(); return; }
    if (cards) return;
    if (e.key === 'ArrowDown') move(1, 0); else if (e.key === 'ArrowUp') move(-1, 0);
    else if (e.key === 'ArrowLeft' && (all || el.selectionStart === 0)) move(0, rtl ? 1 : -1); else if (e.key === 'ArrowRight' && (all || el.selectionEnd === el.value.length)) move(0, rtl ? -1 : 1);
  };
  const odd = usual != null && value != null && value > usual * 4 && value - usual > 50, neg = value != null && value < 0;
  return <input data-cell={`${r}:${k}`} className={cx('cell', (odd || neg) && 'odd')} inputMode="decimal" autoComplete="off" enterKeyHint="next" aria-label={label} title={neg ? L('قيمة سالبة', 'Negative value') : odd ? L(`أعلى بكثير من المعتاد (${fmtq(usual)})`, `Far above usual (${fmtq(usual)})`) : undefined}
    value={txt ?? (value == null ? '' : String(value))} placeholder="·"
    onFocus={e => { start.current = value; touched.current = false; setTxt(null); e.currentTarget.select(); fresh.current = true; }}
    onMouseUp={e => { if (fresh.current) e.preventDefault(); fresh.current = false; }}
    onChange={e => { const s = e.target.value; if (!touched.current) start.current = value; /* another device may have changed it since the focus */ touched.current = true; setTxt(s); if (/^-?[\d.,]*$/.test(latinDigits(s).trim())) { const n = parseNum(s); if (n !== undefined) typeCell(date, code, c.f, c.i, n); } }}
    onBlur={() => { finish(); setTxt(null); }} onKeyDown={key}
    onPaste={e => { const s = e.clipboardData.getData('text'); if (onPaste && /[\t\n]/.test(s.trim())) { e.preventDefault(); touched.current = false; onPaste(r, k, s); e.currentTarget.blur(); } }} />;
});
const derTxt = (v: number | null, k?: 'var' | 'pct') => (k === 'pct' ? pct(v) : k === 'var' ? (v === 0 ? '✓' : sgn(v)) : fmtq(v));
const derTone = (v: number | null, k?: 'var' | 'pct'): Tone => (v == null || k !== 'var' ? 'mut' : v === 0 ? 'ok' : v < 0 ? 'bad' : 'warn');

type RowP = { p: { code: string; name: string; unit: string; note?: string }; row: Row | undefined; r: number; sec: Sec; date: string; usual: Map<string, number>; cfg: number; onPaste: CellP['onPaste'] };
const GridRow = memo(function GridRow({ p, row, r, sec, date, usual, onPaste }: RowP) {
  const c = calcSku(row);
  return <tr><th scope="row"><bdi>{p.name}</bdi></th>{sec.cols.map((x, k) => <td key={k} className="in"><Cell date={date} code={p.code} col={x} value={get(row, x)} r={r} k={k} usual={usual.get(p.code + x.f)} onPaste={onPaste} label={`${p.name} ${x.l}`} /></td>)}
    {sec.der.map(([l, f, kind]) => { const v = f(c); return <td key={l} className={cx('num der', kind === 'var' && v != null && 't-' + derTone(v, kind), !kind && v != null && v < 0 && 't-bad')}>{derTxt(v, kind)}</td>; })}</tr>;
});
const SkuCard = memo(function SkuCard({ p, row, r, sec, date, usual, onPaste }: RowP) {
  const c = calcSku(row), R = REP()[c.rep];
  return <article className="sku"><header><b><bdi>{p.name}</bdi></b>{sec.id === 'open' && c.counted && <Tag tone={R[1]}>{R[0]}</Tag>}{rowHas(row) && <button aria-label={L('مسح بيانات الصنف لهذا اليوم', 'Clear this SKU for the day')} onClick={() => clearSku(p.code, date)}><Eraser /></button>}</header>
    <div className={cx('cells', sec.cols.length > 6 ? 'n5' : 'n' + Math.min(3, sec.cols.length))}>{sec.cols.map((x, k) => <label key={k}><span>{x.l}</span><Cell cards date={date} code={p.code} col={x} value={get(row, x)} r={r} k={k} usual={usual.get(p.code + x.f)} onPaste={onPaste} label={`${p.name} ${x.l}`} /></label>)}</div>
    <div className="tagrow">{sec.der.map(([l, f, kind]) => { const v = f(c); return v == null ? null : <Tag key={l} tone={kind === 'var' ? derTone(v, kind) : v < 0 ? 'bad' : 'mut'}>{l} <b className="num">{derTxt(v, kind)}</b></Tag>; })}</div></article>;
});

export function Entry() {
  useApp();
  const secs = SECS(), sec = secs.find(s => s.id === S.sec) ?? secs[0], day = dayOf(), [q, setQ] = useState('');
  const [wide, setWide] = useState(innerWidth >= 860), [pref, setPref] = useState(localStorage.getItem('ccsd_entry'));
  useEffect(() => { const f = () => setWide(innerWidth >= 860); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const grid = pref ? pref === 'grid' : wide, setMode = (m: string) => { localStorage.setItem('ccsd_entry', m); setPref(m); };
  const prods = activeProducts().filter(p => !q || [p.name, p.cat, p.code, p.barcode, p.sap].join(' ').toLowerCase().includes(q.toLowerCase()));
  // usual value per field (median of up to 14 earlier days) — flags slips such as an extra zero
  const usual = useMemo(() => {
    const h = filledDays().filter(d => d.date < S.date).slice(-14), m = new Map<string, number>();
    if (sec.cols.length && sec.cols[0].i == null) for (const p of activeProducts()) for (const c of sec.cols) { const v = h.map(d => N(d.data[p.code]?.[c.f])).filter(x => x > 0).sort((a, b) => a - b); if (v.length >= 5) m.set(p.code + c.f, v[v.length >> 1]); }
    return m;
  }, [S.date, sec.id]);
  const ctx = useRef({ prods, sec }); ctx.current = { prods, sec };
  const paste = useRef((r: number, k: number, text: string) => {
    const { prods, sec } = ctx.current, cur = dayOf(), ch: Change[] = []; let bad = 0;
    text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((ln, dr) => ln.split('\t').forEach((s, dk) => {
      const p = prods[r + dr], c = sec.cols[k + dk]; if (!p || !c) { if (s.trim()) bad++; return; }
      const n = parseImported(s.trim() === '-' ? '0' : s); if (n === undefined) { bad++; return; }
      ch.push({ date: S.date, code: p.code, f: c.f, i: c.i, old: get(cur.data[p.code], c), val: n });
    }));
    const n = edit(ch); toast(L(`لُصقت ${n} قيمة`, `Pasted ${n} values`) + (bad ? L(`، وتُجوهلت ${bad}`, `, skipped ${bad}`) : ''), n ? [[L('تراجع', 'Undo'), undo]] : undefined);
  });
  const open = (p: { code: string; name: string }) => { setQ(p.name); setTimeout(() => focusCell(0, 0), 60); };
  const scan = () => openModal(<ScanCode onCode={cs => found(cs)} />);
  const found = (cs: string[]) => { closeModal(); const p = activeProducts().find(x => x.barcode && cs.includes(x.barcode)); if (p) open(p); else openModal(<NewCode code={cs[0]} onPick={open} />); }, onCode = useRef(found); onCode.current = found;
  // A USB or Bluetooth scanner types its code like a very fast keyboard, wherever the cursor is. The cell gets its figure back.
  useEffect(() => {
    let buf = '', last = 0, at: EventTarget | null = null;
    const key = (e: KeyboardEvent) => {
      if (modalOpen() || e.ctrlKey || e.altKey || e.metaKey) { buf = ''; return; }
      const gap = e.timeStamp - last; last = e.timeStamp; if (gap > 35 || e.target !== at) buf = ''; at = e.target;   // one scan never spans two cells
      if (e.key.length === 1) { buf += e.key; return; }
      if (e.key === 'Enter' && buf.length >= 8 && /^[\w-]+$/.test(buf)) { const code = buf, el = document.activeElement as HTMLElement | null; buf = ''; e.preventDefault(); e.stopPropagation(); if (el?.dataset.cell) { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); el.blur(); } haptic(); onCode.current([code]); }
      else if (e.key !== 'Shift') buf = '';
    };
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true);
  }, []);
  const done = (s: Sec) => s.id === 'g5' ? (calcG5(day).has ? 1 : 0) : prods.filter(p => s.cols.some(c => !blank(get(day.data[p.code], c)))).length;
  const { t, rows } = calcDay(day), tot = (c: Col) => prods.reduce((a, p) => a + N(get(day.data[p.code], c)), 0), vis = rows.filter(x => prods.includes(x.p));
  const Item = grid ? GridRow : SkuCard, item = (p: (typeof prods)[0], r: number) => <Item key={p.code} p={p} row={day.data[p.code]} r={r} sec={sec} date={S.date} usual={usual} cfg={S.cfg.updatedAt ?? 0} onPaste={paste.current} />;
  const heads = new Map<string, number>(); prods.forEach((p, i) => { if (!heads.has(p.cat)) heads.set(p.cat, i); });
  return <div className="entry">
    <div className="chips" role="tablist">{secs.map(s => { const n = done(s); return <button key={s.id} role="tab" aria-selected={s.id === sec.id} onClick={() => { S.sec = s.id; emit(); }}>{s.t}{n > 0 && <i className="num">{s.id === 'g5' ? '✓' : n}</i>}</button>; })}</div>
    <div className="bar">
      {sec.id !== 'g5' && <label className="search"><Search /><input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && prods.length) { e.preventDefault(); focusCell(0, 0); } }} /* a USB barcode scanner types the code and Enter */ placeholder={L('بحث باسم أو باركود', 'Search name or barcode')} />{q && <button aria-label={L('مسح البحث', 'Clear search')} onClick={() => setQ('')}><X /></button>}</label>}
      <div className="grow" />
      {sec.id !== 'g5' && canHear() && <Btn icon={Mic} kind="pri" onClick={() => openModal(<Voice title={sec.t} cols={sec.cols} />)}>{L('بالصوت', 'Voice')}</Btn>}
      {sec.id !== 'g5' && canRead() && <><Btn icon={ScanBarcode} aria-label={L('مسح باركود', 'Scan a barcode')} onClick={scan} /><Btn icon={ScanText} aria-label={L('قراءة تقرير مطبوع', 'Read a printed report')} onClick={() => openModal(<SheetReader field={sec.cols[0].f} />, true)} /></>}
      <Btn icon={Undo2} aria-label={L('تراجع', 'Undo')} title={L('تراجع (Ctrl+Z)', 'Undo (Ctrl+Z)')} disabled={!S.hist.length} onClick={() => void undo()} /><Btn icon={Redo2} aria-label={L('إعادة', 'Redo')} title={L('إعادة (Ctrl+Y)', 'Redo (Ctrl+Y)')} disabled={!S.redo.length} onClick={() => void redo()} />
      {sec.id !== 'g5' && <Seg label={L('طريقة العرض', 'View')} value={grid ? 'grid' : 'cards'} onChange={setMode} options={[['grid', <Table2 key="g" aria-label={L('جدول', 'Grid')} />], ['cards', <LayoutGrid key="c" aria-label={L('بطاقات', 'Cards')} />]]} />}
      <Btn icon={MoreVertical} aria-label={L('خيارات اليوم', 'Day options')} onClick={() => openModal(<DayMenu />)} />
    </div>
    {sec.id === 'g5' ? <G5Form /> : !prods.length ? <Empty icon={Search} title={L('لا توجد نتائج', 'No results')} /> : grid ?
      <div className="gridwrap"><table className={cx('sheet', sec.cols.length > 6 && 'dense')}><thead><tr><th>{L('الصنف', 'SKU')}</th>{sec.cols.map((c, i) => <th key={i}>{c.l}</th>)}{sec.der.map(d => <th key={d[0]} className="der">{d[0]}</th>)}</tr></thead>
        <tbody>{prods.flatMap((p, i) => [...(heads.get(p.cat) === i ? [<tr key={'h' + p.cat} className="cat"><th colSpan={1}><i className="dot" style={{ background: catColor(p.cat) }} /><bdi>{catName(p.cat)}</bdi></th><td colSpan={sec.cols.length + sec.der.length} /></tr>] : []), item(p, i)])}</tbody>
        <tfoot><tr><th>{L('الإجمالي', 'Total')}</th>{sec.cols.map((c, i) => <td key={i} className="num">{fmtq(tot(c))}</td>)}{sec.der.map(([l, f, k]) => <td key={l} className="num der">{k === 'pct' ? pct(t.L) : derTxt(vis.reduce((a, x) => a + N(f(x.c)), 0), k)}</td>)}</tr></tfoot></table></div>
      : <div className="cards">{prods.flatMap((p, i) => [...(heads.get(p.cat) === i ? [<h4 key={'h' + p.cat} className="cat"><i className="dot" style={{ background: catColor(p.cat) }} /><bdi>{catName(p.cat)}</bdi></h4>] : []), item(p, i)])}</div>}
    <p className="foot">{grid && sec.id !== 'g5' && <><ClipboardPaste />{L('انسخ أعمدة من Excel والصقها في أي خلية. تقبل الخلية عمليات مثل 120+35', 'Copy columns from Excel and paste into any cell. Cells accept sums such as 120+35')}<br /></>}{day.updatedBy && day.updatedAt! > 1 ? <>{L('آخر تعديل:', 'Last edit:')} <bdi>{day.updatedBy}</bdi>{L('، ', ', ')}<bdi>{tstr(day.updatedAt!)}</bdi></> : ''}</p>
  </div>;
}

function DayMenu() {
  const file = useRef<HTMLInputElement>(null), run = (f: () => unknown) => () => { closeModal(); void f(); };
  return <><ModalHead title={longDate(S.date)} /><div className="menu">
    <button onClick={run(carryForward)}><Copy />{L('ترحيل إقفال الأمس كافتتاح', "Carry yesterday's closing into opening")}</button>
    <button onClick={run(async () => savedToast(await saveFile(`CCSD_Entry_${S.date}.xlsx`, await templateBytes(S.date), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')))}><FileDown />{L('تنزيل قالب Excel لهذا اليوم', 'Download the Excel template for this day')}</button>
    <button onClick={() => file.current!.click()}><FileUp />{L('استيراد قالب Excel معبأ', 'Import a filled Excel template')}</button>
    <button className="bad" onClick={run(() => confirm(L('حذف بيانات اليوم؟', "Delete this day's data?"), L(`ستنتقل بيانات ${longDate(S.date)} إلى سلة المحذوفات، ويمكن استعادتها خلال 30 يوماً.`, `Data for ${longDate(S.date)} moves to the recycle bin and can be restored for 30 days.`), L('حذف اليوم', 'Delete day'), () => void deleteDay(S.date)))}><Trash2 />{L('حذف كل بيانات هذا اليوم', 'Delete all data for this day')}</button>
    <input type="file" hidden ref={file} onChange={async e => { const f = e.target.files?.[0]; closeModal(); if (f) try { await importTemplate(f); } catch (x) { toast((x as Error).message, undefined, 'err'); } }} /></div></>;
}

function G5Form() {
  const row = dayOf().data[G5], z = calcG5(dayOf()); let r = 0;
  const line = (l: string, k: string) => { const y = r++; return <div className="g5" key={k}><b>{l}</b><div className="cells n3">{[['p', L('فعلي', 'Physical')], ['g', L('إيصال / GP', 'Receipt / GP')], ['s', 'SAP ERP']].map(([s, t], i) => <label key={s}><span>{t}</span><Cell cards date={S.date} code={G5} col={col(k + s, t)} value={get(row, col(k + s, t))} r={y} k={i} label={`${l} ${t}`} /></label>)}</div></div>; };
  const st = L('جرد المخزون', 'Stock count'), pr = L('الإنتاج', 'Production');
  return <div className="grid"><Card className="c6" title={L('5 جالون ممتلئ', '5 Gallon, full')}>{line(st, 'fc')}{line(pr, 'fp')}<p className="mut">{L('يُؤخذ صف المرتجع تلقائياً من صنف 5 Gallon في قسم المرتجعات', 'The return row comes from the 5 Gallon SKU in Returns')}</p><G5Table rows={z.full} /></Card>
    <Card className="c6" title={L('5 جالون فارغ', '5 Gallon, empty')}>{line(st, 'ec')}{line(L('المرتجع', 'Return'), 'er')}{line(pr, 'ep')}<G5Table rows={z.empty} /></Card></div>;
}
