import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Pencil, Plus, ScanBarcode, Search } from 'lucide-react';
import { S, dayOf, filledDays, go, goBack, isAdmin, saveProduct, useApp } from '../core/store';
import { activeProducts, calcDay, calcSku } from '../core/calc';
import { analyse } from '../core/analytics';
import { L } from '../core/i18n';
import { fmt, fmtq, pct, sgn, shortDate } from '../core/util';
import { Bars, Btn, Card, Empty, Field, ModalHead, Spark, Tag, catColor, catName, closeModal, cx, openModal } from '../ui/kit';
import { ForecastChart, Line, Waterfall } from '../ui/Chart';
import { REP, openSku } from './Home';
import { fcNames, fcNote } from './Analytics';
import { Var } from './Returns';
import { canRead } from '../core/platform';
import { ScanCode } from './Input';
import type { Product as P } from '../core/types';

export function Products() {
  useApp();
  const [q, setQ] = useState(''), [cat, setCat] = useState(''), [off, setOff] = useState(false), R = REP();
  const a = useMemo(() => analyse(S.date, 30), [S.dataV, S.date]), day = dayOf(), cats = [...new Set(S.products.map(p => p.cat))];
  const list = a.stats.filter(s => (!cat || s.p.cat === cat) && [s.p.name, s.p.code, s.p.barcode, s.p.sap].join(' ').toLowerCase().includes(q.toLowerCase())), idle = S.products.filter(p => !p.active);
  return <div className="stack">
    <div className="bar"><label className="search"><Search /><input value={q} onChange={e => setQ(e.target.value)} placeholder={L('اسم الصنف أو الكود', 'SKU name or code')} /></label>
      <select aria-label={L('المجموعة', 'Group')} value={cat} onChange={e => setCat(e.target.value)}><option value="">{L('كل المجموعات', 'All groups')}</option>{cats.map(c => <option key={c} value={c}>{catName(c)}</option>)}</select><div className="grow" />
      {isAdmin() && <Btn kind="pri" icon={Plus} onClick={() => openModal(<EditProduct />)}>{L('صنف جديد', 'New SKU')}</Btn>}</div>
    {list.length ? <Card><div className="scroll"><table className="tb stick"><thead><tr><th>{L('الصنف', 'SKU')}</th><th>{L('الرصيد الفعلي', 'Physical')}</th><th>{L('الحالة', 'Status')}</th><th>{L('صرف اليوم', 'Issued today')}</th><th>{L('التغطية', 'Cover')}</th><th>ABC</th><th>{L('السحب، آخر 30', 'Draw, last 30')}</th>{isAdmin() && <th />}</tr></thead>
      <tbody>{list.map(s => { const c = calcSku(day.data[s.p.code]), has = !!day.data[s.p.code], r = R[c.rep]; return <tr key={s.p.code} className="link" onClick={() => openSku(s.p.code)}><th scope="row"><i className="dot" style={{ background: catColor(s.p.cat) }} /><span><bdi>{s.p.name}</bdi><small>{s.p.code}{s.p.note ? ' · ' + s.p.note : ''}</small></span></th><td className={cx('num', c.P < 0 && 't-bad')}>{has ? fmt(c.P) : '—'}</td><td>{has && <Tag tone={r[1]}>{r[0]}</Tag>}</td><td className="num">{has ? fmt(c.gi) : '—'}</td><td className="num">{s.cover == null ? '—' : s.cover > 99 ? '99+' : s.cover.toFixed(1)}</td><td>{s.total ? s.abc : '—'}</td><td className="sp"><Spark vals={s.series.slice(-30).map(x => x.v)} color="var(--s2)" h={26} /></td>
        {isAdmin() && <td><Btn kind="ghost" icon={Pencil} aria-label={L('تعديل الصنف', 'Edit SKU')} onClick={e => { e.stopPropagation(); openModal(<EditProduct p={s.p} />); }} /></td>}</tr>; })}</tbody></table></div></Card> : <Empty icon={Search} title={L('لا توجد نتائج', 'No results')} />}
    {idle.length > 0 && isAdmin() && <Card title={L(`أصناف متوقفة (${idle.length})`, `Inactive SKUs (${idle.length})`)} aside={<Btn onClick={() => setOff(!off)}>{off ? L('إخفاء', 'Hide') : L('عرض', 'Show')}</Btn>}>{off && <ul className="rows">{idle.map(p => <li key={p.code}><button onClick={() => openModal(<EditProduct p={p} />)}><bdi>{p.name}</bdi><small>{p.code}</small></button></li>)}</ul>}</Card>}
  </div>;
}

export function EditProduct({ p }: { p?: P }) {
  const nextCode = () => { let n = S.products.length + 1; while (S.products.some(x => x.code === 'CC' + String(n).padStart(2, '0'))) n++; return 'CC' + String(n).padStart(2, '0'); };
  const bar = useRef<HTMLInputElement>(null), [err, setErr] = useState(''), d = p ?? { code: nextCode(), name: '', cat: 'CSD', unit: 'CASE', active: true, order: Math.max(0, ...S.products.map(x => x.order)) + 1 };
  return <form onSubmit={async e => { e.preventDefault(); const f = new FormData(e.currentTarget), g = (k: string) => String(f.get(k) ?? '').trim(); try { await saveProduct({ ...d, code: p?.code ?? g('code'), name: g('name'), cat: g('cat') || 'Other', unit: g('unit'), note: g('note') || undefined, barcode: g('barcode') || undefined, sap: g('sap') || undefined, order: Number(g('order')) || 0, active: !!f.get('active') }, !p); closeModal(); } catch (x) { setErr((x as Error).message); } }}>
    <ModalHead title={p ? L('تعديل الصنف', 'Edit SKU') : L('صنف جديد', 'New SKU')} />
    <div className="two"><Field label={L('الكود', 'Code')}><input name="code" defaultValue={d.code} disabled={!!p} dir="ltr" required /></Field><Field label={L('الترتيب', 'Order')}><input name="order" type="number" defaultValue={d.order} dir="ltr" /></Field></div>
    <Field label={L('الوصف', 'Description')}><input name="name" defaultValue={d.name} dir="ltr" required autoFocus /></Field>
    <div className="two"><Field label={L('المجموعة', 'Group')}><input name="cat" list="cats" defaultValue={d.cat} dir="ltr" /></Field><datalist id="cats">{[...new Set(S.products.map(x => x.cat))].map(c => <option key={c} value={c} />)}</datalist><Field label={L('الوحدة', 'Unit')}><select name="unit" defaultValue={d.unit}><option>CASE</option><option>PIECE</option></select></Field></div>
    <div className="two"><Field label={L('باركود الكرتون (اختياري)', 'Carton barcode (optional)')}><span className="withbtn"><input name="barcode" ref={bar} defaultValue={p?.barcode} dir="ltr" inputMode="numeric" />{canRead() && <Btn icon={ScanBarcode} aria-label={L('مسح', 'Scan')} onClick={() => openModal(<ScanCode onCode={c => { closeModal(); if (bar.current) bar.current.value = c[0]; }} />)} />}</span></Field><Field label={L('رقم المادة في SAP (اختياري)', 'SAP material number (optional)')}><input name="sap" defaultValue={p?.sap} dir="ltr" /></Field></div>
    <Field label={L('ملاحظة (اختياري)', 'Note (optional)')}><input name="note" defaultValue={p?.note} /></Field>
    <label className="chk"><input type="checkbox" name="active" defaultChecked={d.active} />{L('صنف نشط يظهر في الإدخال', 'Active, shown in entry')}</label>
    {err && <p className="note bad" role="alert">{err}</p>}<div className="row end"><Btn onClick={closeModal}>{L('إلغاء', 'Cancel')}</Btn><Btn kind="pri" type="submit">{L('حفظ', 'Save')}</Btn></div></form>;
}

export function Product() {
  useApp();
  const ps = activeProducts(), p = ps.find(x => x.code === S.sku) ?? ps[0];
  const a = useMemo(() => analyse(S.date, 30), [S.dataV, S.date]), hist = useMemo(() => filledDays(S.date).filter(d => d.data[p?.code]).slice(-60), [S.dataV, S.date, p?.code]);
  if (!p) return <Empty icon={Search} title={L('لا توجد أصناف نشطة', 'No active SKUs')} />;
  const { rows } = calcDay(S.days.get(S.date)), x = rows.find(r => r.p.code === p.code)!, c = x.c, r = x.r, s = a.stats.find(z => z.p.code === p.code)!, has = !!S.days.get(S.date)?.data[p.code], R = REP()[c.rep];
  const k = (l: string, v: string, sub?: string, bad?: boolean) => <div className="kpi"><span>{l}</span><b className={cx('num', bad && 't-bad')}>{v}</b><small>{sub}</small></div>;
  const chk: [string, number | null][] = [[L('فعلي مقابل GatePass', 'Physical vs GatePass'), c.vPhys], [L('GatePass مقابل FS', 'GatePass vs FS'), c.vFs], [L('صباحي مقابل GatePass', 'Morning vs GatePass'), c.vMorn], [L('ليلي مقابل GatePass', 'Night vs GatePass'), c.vNight], [L('صباحي مقابل ليلي', 'Morning vs night'), c.vMN], [L('دفتري الغد مقابل الإقفال', 'Next book vs closing'), c.bookVar], [L('فعلي الغد مقابل الإقفال', 'Next physical vs closing'), c.physVar]];
  return <div className="grid">
    <div className="c12 row skuhead"><Btn icon={ArrowRight} className="flipbtn" aria-label={L('رجوع', 'Back')} onClick={goBack} /><select aria-label={L('الصنف', 'SKU')} value={p.code} onChange={e => go('product', { sku: e.target.value })}>{ps.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}</select><Tag><i className="dot" style={{ background: catColor(p.cat) }} />{catName(p.cat)}</Tag>{has && <Tag tone={R[1]}>{R[0]}</Tag>}{s.total > 0 && <Tag>{s.abc}{s.xyz}</Tag>}{p.note && <Tag tone="info">{p.note}</Tag>}</div>
    {c.P < 0 && <p className="note bad c12">{L('الرصيد الفعلي الختامي أقل من صفر. غالباً هناك استلام أو جرد لم يُسجل.', 'Closing physical is below zero. A receipt or count is probably missing.')}</p>}
    <div className="kpis c12">{k(L('ختامي فعلي', 'Closing physical'), fmt(c.P), L(`دفتري ${fmt(c.O)}`, `book ${fmt(c.O)}`), c.P < 0)}{k(L('فرق الجرد', 'Count variance'), c.counted ? sgn(c.H) : '—', c.counted ? '' : L('لم يُجرد', 'not counted'))}{k(L('إجمالي الصرف', 'Total issue'), fmt(c.gi))}{k(L('نسبة المبيعات', 'Sales %'), c.I ? pct(c.L) : '—', c.I ? L(`تحميل ${fmt(c.I)}`, `load ${fmt(c.I)}`) : '')}{k(L('أيام التغطية', 'Days of cover'), s.cover == null ? '—' : s.cover > 99 ? '99+' : s.cover.toFixed(1), s.outDate ? L(`ينفد نحو ${shortDate(s.outDate)}`, `runs out about ${shortDate(s.outDate)}`) : '')}{k(L('الطلب المقترح', 'Suggested order'), s.order ? fmt(s.order) : '—')}</div>
    <Card className="c7" title={L('مسار الصنف اليوم', "Today's flow")}><Waterfall label={p.name} steps={[{ l: L('الافتتاح', 'Opening'), v: c.G, total: true }, { l: 'GRN', v: c.M }, { l: L('مرتجع', 'Returns'), v: c.J }, { l: L('موجة الغد', 'Wave'), v: -c.D }, { l: L('صرف اليوم', 'Intra-day'), v: -c.E }, { l: L('الأقسام', 'Depts'), v: -c.N }, { l: L('الإقفال', 'Closing'), v: c.P, total: true }]} /></Card>
    <Card className="c5" title={L('المطابقة', 'Reconciliation')}><table className="tb"><tbody>{chk.map(([l, v]) => <tr key={l}><td>{l}</td><Var v={v} /></tr>)}</tbody></table><p className="mut">{L(`جيد ${fmtq(r.rg)}، تالف ${fmtq(r.rd)}، فعلي ${fmtq(r.rp)}`, `Good ${fmtq(r.rg)}, damage ${fmtq(r.rd)}, physical ${fmtq(r.rp)}`)}</p></Card>
    <Card className="c7" title={L('توقع السحب', 'Demand forecast')}>{s.series.length ? <><ForecastChart label={L('توقع السحب', 'Demand forecast')} hist={s.series} next={s.fc.next} sigma={s.fc.sigma} names={fcNames()} height={250} /><p className="mut">{fcNote(s.fc)}</p></> : <p className="mut pad">{L('لا توجد حركة بعد', 'No movement yet')}</p>}</Card>
    <Card className="c5" title={L('الصرف حسب القناة', 'Issue by channel')}><Bars fmt={fmt} items={([['Horeca ' + L('موجة', 'wave'), c.ndH], ['Safia ' + L('موجة', 'wave'), c.ndS], ['CSD ' + L('موجة', 'wave'), c.ndC], ['Horeca', c.iH], ['Safia', c.iS], ['CSD', c.iC], ['LKD', c.lkdT], ['KD', c.kdT], ['DEPOT', c.dpT]] as [string, number][]).map(([l, v], i) => ({ k: l, label: l, v, color: i < 3 ? 'var(--s1)' : 'var(--s2)' }))} /></Card>
    <Card className="c12" title={L('الرصيد الفعلي عبر الأيام', 'Physical stock over time')}>{hist.length > 1 ? <Line name={L('الرصيد الفعلي', 'Physical stock')} label={L('الرصيد الفعلي', 'Physical stock')} cats={hist.map(d => shortDate(d.date))} vals={hist.map(d => calcSku(d.data[p.code]).P)} /> : <p className="mut pad">{L('يظهر الرسم بعد يومين من البيانات', 'The chart appears after two days of data')}</p>}</Card>
  </div>;
}
