import { PencilLine, Undo2 } from 'lucide-react';
import { S, go, useApp } from '../core/store';
import { calcDay, calcG5, type Calc, type G5Row } from '../core/calc';
import { L } from '../core/i18n';
import { fmt, fmtq, pct, sgn } from '../core/util';
import { Bars, Btn, Card, Empty, cx } from '../ui/kit';
import { openSku } from './Home';

export const Var = ({ v }: { v: number | null }) => <td className={cx('num var', v == null ? 't-mut' : v === 0 ? 't-ok' : v < 0 ? 't-bad' : 't-warn')}>{v == null ? '—' : v === 0 ? '✓' : sgn(v)}</td>;
export const G5Table = ({ rows }: { rows: G5Row[] }) => <div className="scroll"><table className="tb"><thead><tr><th /><th>{L('فعلي', 'Physical')}</th><th>{L('إيصال / GP', 'Receipt / GP')}</th><th>SAP ERP</th><th>{L('الفرق', 'Var')}</th></tr></thead><tbody>{rows.map(r => <tr key={r.l}><td>{r.l}</td><td className="num">{fmtq(r.p)}</td><td className="num">{fmtq(r.gp)}</td><td className="num">{fmtq(r.s)}</td><Var v={r.v} /></tr>)}</tbody></table></div>;

export function Returns() {
  useApp();
  const day = S.days.get(S.date), { t } = calcDay(day), z = calcG5(day), rows = t.returns, n = (v: unknown) => <td className="num">{fmtq(v)}</td>;
  const ranked = rows.filter(x => x.c.retAbs > 0).sort((a, b) => b.c.retAbs - a.c.retAbs).slice(0, 12), vars = (c: Pick<Calc, 'vPhys'>) => <Var v={c.vPhys} />;
  const edit = <Btn icon={PencilLine} onClick={() => go('entry', { sec: 'ret' })}>{L('تعديل', 'Edit')}</Btn>;
  return <div className="grid">
    {rows.length ? <>
      <div className="kpis c12 four"><div className="kpi"><span>GatePass</span><b className="num">{fmt(t.J)}</b><small>{L('جيد', 'good')} {fmt(t.rg)}، {L('تالف', 'damage')} {fmt(t.rd)}</small></div>
        <div className="kpi"><span>{L('أصناف مطابقة', 'SKUs matched')}</span><b className="num">{t.retM}<i>/{rows.length}</i></b><small>{pct(t.retM / rows.length, 0)}</small></div>
        <div className="kpi"><span>{L('أصناف بفروقات', 'SKUs with variance')}</span><b className={cx('num', t.retV > 0 && 't-bad')}>{t.retV}</b><small>{L('في أي من المقارنات الخمس', 'in any of the five checks')}</small></div>
        <div className="kpi"><span>{L('الفعلي مقابل GatePass', 'Physical vs GatePass')}</span><b className="num">{sgn(t.vPhys)}</b><small>{L('صافي الفرق', 'net variance')}</small></div></div>
      <Card className="c12" title={L('فروقات المرتجع حسب الصنف', 'Return variance by SKU')} aside={edit}><div className="scroll"><table className="tb stick">
        <thead><tr className="grp"><th /><th colSpan={3}>GatePass</th><th colSpan={2}>{L('العدّ الفعلي', 'Physical count')}</th><th colSpan={2}>FS</th><th colSpan={5}>{L('صباحي وليلي', 'Morning and night')}</th></tr>
          <tr><th>{L('الصنف', 'SKU')}</th><th>{L('جيد', 'Good')}</th><th>{L('تالف', 'Damage')}</th><th>{L('الإجمالي', 'Total')}</th><th>{L('العدد', 'Count')}</th><th>{L('الفرق', 'Var')}</th><th>{L('العدد', 'Count')}</th><th>{L('الفرق', 'Var')}</th><th>{L('صباحي', 'Morning')}</th><th>{L('فرق GP', 'vs GP')}</th><th>{L('ليلي', 'Night')}</th><th>{L('فرق GP', 'vs GP')}</th><th>{L('ص−ل', 'M−N')}</th></tr></thead>
        <tbody>{rows.map(({ p, r, c }) => <tr key={p.code} onClick={() => openSku(p.code)} className="link"><th scope="row"><bdi>{p.name}</bdi></th>{n(r.rg)}{n(r.rd)}{n(c.J)}{n(r.rp)}{vars(c)}{n(r.rf)}<Var v={c.vFs} />{n(r.rm)}<Var v={c.vMorn} />{n(r.rn)}<Var v={c.vNight} /><Var v={c.vMN} /></tr>)}</tbody>
        <tfoot><tr><th>{L('الإجمالي', 'Total')}</th>{n(t.rg)}{n(t.rd)}{n(t.J)}{n(t.rp)}<Var v={t.vPhys} />{n(t.rf)}<Var v={t.vFs} />{n(t.rm)}<Var v={t.vMorn} />{n(t.rn)}<Var v={t.vNight} /><Var v={t.vMN} /></tr></tfoot></table></div>
        <p className="mut">{L('سالب: نقص عن المرجع. موجب: زيادة. ✓ مطابق.', 'Negative: short of the reference. Positive: excess. ✓ matched.')}</p></Card>
      <Card className="c5" title={L('أكبر الفروقات', 'Largest variances')}><Bars empty={L('كل الأصناف مطابقة', 'All SKUs matched')} fmt={fmt} items={ranked.map(x => ({ k: x.p.code, label: x.p.name, v: x.c.retAbs, color: 'var(--s3)', onClick: () => openSku(x.p.code) }))} /></Card></>
      : <div className="c12"><Empty icon={Undo2} title={L('لا توجد مرتجعات مسجلة لهذا اليوم', 'No returns recorded for this day')}><Btn kind="pri" icon={PencilLine} onClick={() => go('entry', { sec: 'ret' })}>{L('إدخال المرتجعات', 'Enter returns')}</Btn></Empty></div>}
    <Card className={rows.length ? 'c7' : 'c12'} title={L('تقرير 5 جالون', '5 Gallon report')} aside={<Btn icon={PencilLine} onClick={() => go('entry', { sec: 'g5' })}>{L('تعديل', 'Edit')}</Btn>}><h4>{L('ممتلئ', 'Full')}</h4><G5Table rows={z.full} /><h4>{L('فارغ', 'Empty')}</h4><G5Table rows={z.empty} /></Card>
  </div>;
}
