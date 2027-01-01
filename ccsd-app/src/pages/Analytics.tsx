import { useMemo, useState } from 'react';
import { BarChart3, PencilLine } from 'lucide-react';
import { S, go, useApp } from '../core/store';
import { analyse, forecast, outflow, type Forecast, type SkuStat } from '../core/analytics';
import { activeProducts } from '../core/calc';
import { L } from '../core/i18n';
import { fmt, pct, sgn, shortDate } from '../core/util';
import { Bars, Btn, Card, Empty, Seg, Tag, catColor, cx } from '../ui/kit';
import { ForecastChart } from '../ui/Chart';
import { openSku } from './Home';
import { runExport } from '../core/reports';

export const fcNote = (f: Forecast) => ({
  none: '', mean: L('متوسط بسيط. تتحسن الدقة بعد 5 أيام من البيانات', 'Simple average. Improves after 5 days of data'),
  ses: L('تنعيم أسي', 'Exponential smoothing'), 'ses-week': L('تنعيم أسي مع نمط أيام الأسبوع', 'Exponential smoothing with a weekday pattern'),
}[f.method] + (f.wape != null ? L(`. متوسط الخطأ على ${f.tested} يوماً سابقاً: ${pct(f.wape, 0)}`, `. Average error on ${f.tested} past days: ${pct(f.wape, 0)}`) : ''));
export const fcNames = (): [string, string, string] => [L('السحب الفعلي', 'Actual draw'), L('التوقع', 'Forecast'), L('النطاق المتوقع', 'Likely range')];

export function Analytics() {
  useApp();
  const [win, setWin] = useState<'14' | '30' | '90'>('30'), [pick, setPick] = useState(''), [all, setAll] = useState(false);
  const a = useMemo(() => analyse(S.date, +win), [S.dataV, S.date, win, document.documentElement.lang]);
  const fc = useMemo(() => {
    const s = pick ? a.stats.find(x => x.p.code === pick)?.series ?? [] : a.all.map(d => ({ date: d.date, v: activeProducts().reduce((t, p) => t + outflow(d, p.code), 0) }));
    return { s, f: forecast(s, 14, S.date) };
  }, [a, pick]);
  if (!a.days.length) return <Empty icon={BarChart3} title={L('لا توجد بيانات كافية للتحليل', 'Not enough data to analyse')}><p>{L('تُحسب التوقعات وأيام التغطية من الأيام التي تُدخلها.', 'Forecasts and days of cover are calculated from the days you enter.')}</p><Btn kind="pri" icon={PencilLine} onClick={() => go('entry')}>{L('إدخال البيانات', 'Enter data')}</Btn></Empty>;
  const plan = a.stats.filter(s => s.fc.perDay > 0).sort((x, y) => (x.cover ?? 1e9) - (y.cover ?? 1e9)), ret = a.stats.filter(s => s.retRate != null && s.retRate > 0).sort((x, y) => y.retRate! - x.retRate!).slice(0, 10), shr = a.stats.filter(s => s.shrink).sort((x, y) => x.shrink - y.shrink).slice(0, 10);
  const box = (A: string, X: string) => a.stats.filter(s => s.abc === A && s.xyz === X), tone = (s: SkuStat) => (s.cover == null ? 'mut' : s.cover < S.cfg.lead ? 'bad' : s.cover < S.cfg.lead + S.cfg.safety ? 'warn' : 'ok') as 'ok';
  return <div className="grid">
    <div className="c12 row"><Seg label={L('المدة', 'Window')} value={win} onChange={setWin} options={[['14', L('14 يوماً', '14 days')], ['30', L('30 يوماً', '30 days')], ['90', L('90 يوماً', '90 days')]]} /><span className="mut">{L(`مبني على ${a.days.length} يوماً مسجلاً، ويُحسب على جهازك دون إنترنت`, `Based on ${a.days.length} recorded days, calculated on this device`)}</span></div>
    <Card className="c12" title={L('توقع السحب لأسبوعين', 'Two-week demand forecast')} aside={<select aria-label={L('الصنف', 'SKU')} value={pick} onChange={e => setPick(e.target.value)}><option value="">{L('كل الأصناف', 'All SKUs')}</option>{activeProducts().map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</select>}>
      {fc.s.length ? <><ForecastChart label={L('توقع السحب', 'Demand forecast')} hist={fc.s} next={fc.f.next} sigma={fc.f.sigma} names={fcNames()} /><p className="mut">{fcNote(fc.f)}</p></> : <p className="mut pad">{L('لا توجد حركة لهذا الصنف', 'No movement for this SKU')}</p>}</Card>
    <Card className="c8" title={L('خطة إعادة التعبئة', 'Replenishment plan')} aside={<Btn onClick={() => void runExport('order', S.date, 'xlsx')}>Excel</Btn>}>
      <p className="mut">{L(`توريد خلال ${S.cfg.lead} يوم مع ${S.cfg.safety} أيام أمان. يضبطها المدير من الإعدادات.`, `${S.cfg.lead}-day lead time plus ${S.cfg.safety} safety days. Set by the admin in Settings.`)}</p>
      <div className="scroll"><table className="tb stick"><thead><tr><th>{L('الصنف', 'SKU')}</th><th>ABC</th><th>{L('الرصيد', 'Stock')}</th><th>{L('السحب/يوم', 'Draw/day')}</th><th>{L('التغطية', 'Cover')}</th><th>{L('النفاد المتوقع', 'Runs out')}</th><th>{L('الطلب المقترح', 'Order')}</th></tr></thead>
        <tbody>{plan.slice(0, all ? 999 : 10).map(s => <tr key={s.p.code} className="link" onClick={() => openSku(s.p.code)}><th scope="row"><i className="dot" style={{ background: catColor(s.p.cat) }} /><bdi>{s.p.name}</bdi></th><td>{s.abc}{s.xyz}</td><td className={cx('num', s.stock < 0 && 't-bad')}>{fmt(s.stock)}</td><td className="num">{fmt(s.fc.perDay)}</td><td><Tag tone={tone(s)}><b className="num">{s.cover! > 99 ? '99+' : s.cover!.toFixed(1)}</b> {L('يوم', 'd')}</Tag></td><td className="num">{s.outDate ? shortDate(s.outDate) : '—'}</td><td className="num"><b>{s.order ? fmt(s.order) : '—'}</b></td></tr>)}</tbody></table></div>
      {plan.length > 10 && <Btn kind="ghost" onClick={() => setAll(!all)}>{all ? L('عرض أقل', 'Show fewer') : L(`عرض الكل (${plan.length})`, `Show all (${plan.length})`)}</Btn>}</Card>
    <Card className="c4" title={L('تصنيف ABC / XYZ', 'ABC / XYZ classes')}><div className="matrix"><span /><b>{L('X ثابت', 'X steady')}</b><b>{L('Y متغير', 'Y variable')}</b><b>{L('Z متقلب', 'Z erratic')}</b>
      {(['A', 'B', 'C'] as const).flatMap(A => [<b key={A}>{A}</b>, ...(['X', 'Y', 'Z'] as const).map(X => { const b = box(A, X); return <div key={A + X} className={'m' + A} title={b.map(s => s.p.name).join('\n')}><strong className="num">{b.length}</strong><small><bdi>{b.slice(0, 2).map(s => s.p.name).join(L('، ', ', '))}</bdi></small></div>; })])}</div>
      <p className="mut">{L('A: أول 80% من حجم الصرف. X: طلب منتظم يسهل توقعه. ابدأ الجرد الدوري بخانة AZ.', 'A: top 80% of issued volume. X: steady, easy to predict. Start cycle counts with AZ.')}</p></Card>
    <Card className="c4" title={L('نسبة المرتجع من التحميل', 'Return rate of load')}><Bars empty={L('لا توجد مرتجعات في المدة', 'No returns in this window')} fmt={v => pct(v)} items={ret.map(s => ({ k: s.p.code, label: s.p.name, v: s.retRate!, color: 'var(--s3)', onClick: () => openSku(s.p.code) }))} /></Card>
    <Card className="c4" title={L('صافي فروقات الجرد', 'Net count variance')}><Bars empty={L('لا توجد فروقات في المدة', 'No variances in this window')} fmt={sgn} items={shr.map(s => ({ k: s.p.code, label: s.p.name, v: s.shrink, color: s.shrink < 0 ? 'var(--s1)' : 'var(--s2)', onClick: () => openSku(s.p.code) }))} /></Card>
    <Card className="c4" title={L('قيم غير معتادة', 'Unusual values')}>{a.anomalies.length ? <ul className="rows">{a.anomalies.slice(0, 8).map((x, i) => <li key={i}><button onClick={() => openSku(x.p.code)}><span><bdi>{x.p.name}</bdi><small>{x.metric}، {L('المعتاد', 'usual')} <bdi className="num">{fmt(x.usual)}</bdi></small></span><b className="num">{fmt(x.v)}</b><Tag tone="warn">{x.dir > 0 ? L('أعلى', 'High') : L('أدنى', 'Low')}</Tag></button></li>)}</ul> : <p className="mut pad">{a.all.length < 8 ? L('يبدأ الكشف بعد 8 أيام من البيانات', 'Detection starts after 8 days of data') : L('قيم آخر يوم ضمن المعتاد', "The latest day's values look normal")}</p>}</Card>
  </div>;
}
