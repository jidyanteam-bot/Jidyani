import { useMemo, useState } from 'react';
import { BadgeCheck, CalendarDays, Check, CircleCheck, CircleHelp, ClipboardCheck, ExternalLink, FileDown, Pencil, Plus, ShieldAlert, Trash2, TriangleAlert, X } from 'lucide-react';
import { S, go, isAdmin, listQ, log, saveQ, toast, useApp } from '../core/store';
import { L } from '../core/i18n';
import { addDays, diffDays, fmt, fmtq, longDate, pct, shortDate, today, tstr } from '../core/util';
import { analyseProcesses, capaOf, capaState, fmea, gates, kindName, proposals, ruleName, skuSignals, stratify, type CapaState } from '../core/process';
import { daysIn, type Sec } from '../core/sections';
import { SECTIONS } from '../core/sections';
import { EDITIONS, check, checkCert, type Std } from '../core/iso';
import { answerName, stateName, stdList } from '../core/dept';
import { netOn } from '../core/cloud';
import { openUrl } from '../core/platform';
import type { Capa, Cert, Close, IsoAnswer } from '../core/types';
import { Btn, Card, DateBar, Empty, Field, ModalHead, Seg, Tag, closeModal, confirm, cx, openModal, type Tone } from '../ui/kit';
import { Chart, axes } from '../ui/Chart';
import { R } from './Reports';

type Tab = 'gate' | 'proc' | 'act' | 'iso';
const Q = { tab: 'gate' as Tab, std: '9001' as Std };
export const openQuality = (t: Tab) => { Q.tab = t; go('quality'); };
const last = (n: number) => { const t = S.date, out = []; for (let i = n - 1; i >= 0; i--) out.push(...daysIn({ span: 'day', arg: addDays(t, -i) })); return out; };

export function Quality() {
  useApp(); const [tab, setT] = useState(Q.tab);
  return <div className="stack"><div className="row"><Seg label={L('القسم', 'Section')} value={tab} onChange={t => setT(Q.tab = t)} options={[['gate', L('إقفال اليوم', 'Close the day')], ['proc', L('العمليات', 'Processes')], ['act', L('الإجراءات', 'Actions')], ['iso', 'ISO']]} /><div className="grow" />
    {tab !== 'gate' && tab !== 'act' && <Btn icon={FileDown} onClick={() => { R.who = tab === 'iso' ? 'iso' : 'process'; R.span = 'month'; go('reports'); }}>{L('تقرير منفصل', 'Separate report')}</Btn>}</div>
    {tab === 'gate' ? <Gate /> : tab === 'proc' ? <Processes /> : tab === 'act' ? <Actions /> : <Iso />}</div>;
}

/* ---------- day gate ---------- */
function Gate() {
  const list = useMemo(() => gates(S.date), [S.dataV, S.date, document.documentElement.lang]), bad = list.filter(g => !g.ok), day = S.days.get(S.date), c = S.quality.get('close-' + S.date) as Close | undefined, done = c && !c.deleted, changed = done && (day?.updatedAt ?? 0) > c.at;
  const sign = () => { const f = () => { void saveQ<Close>({ id: 'close-' + S.date, kind: 'close', date: S.date, at: Date.now(), by: S.user?.name ?? '', gates: list.map(g => g.id), failed: bad.map(g => g.id) }); void log(L('إقفال يوم', 'Day closed'), S.date + (bad.length ? ` (${bad.map(g => g.name).join(L('، ', ', '))})` : '')); toast(L('أُقفل اليوم', 'Day closed')); }; if (bad.length) confirm(L('إقفال مع ملاحظات؟', 'Close with open points?'), bad.map(g => `${g.name}: ${g.info}`).join('\n'), L('إقفال على أي حال', 'Close anyway'), f); else f(); };
  return <div className="grid"><Card className="c7" icon={ClipboardCheck} title={L('بوابة الجودة قبل الإقفال', 'Quality gate before closing')} aside={<DateBar />}>
    <ul className="gates">{list.map(g => <li key={g.id} className={g.ok ? 'ok' : 'bad'}>{g.ok ? <CircleCheck /> : <TriangleAlert />}<span className="grow"><b>{g.name}</b><small className="num">{g.info}</small></span>{!g.ok && g.to && <Btn kind="ghost" onClick={() => go(g.to!.view, g.to!.sec ? { sec: g.to!.sec } : {})}>{g.to.view === 'causes' ? L('عرض الأسباب', 'See causes') : L('إكمال', 'Complete')}</Btn>}</li>)}</ul></Card>
    <Card className="c5" title={longDate(S.date)}><div className="gatebig"><b className={cx('num', bad.length ? 't-warn' : 't-ok')}>{list.length - bad.length}<i>/{list.length}</i></b><p>{bad.length ? L(`${bad.length} شرط لم يتحقق بعد`, `${bad.length} conditions are not met yet`) : L('كل الشروط متحققة', 'Every condition is met')}</p></div>
      {done && <p className={cx('note', changed || c.failed.length ? 'warn' : 'ok')}>{changed ? L('عُدّلت الأرقام بعد الإقفال. راجعها ثم أقفل اليوم من جديد', 'Figures changed after closing. Review them and close the day again') : L(`أقفله ${c.by}، ${tstr(c.at)}`, `Closed by ${c.by}, ${tstr(c.at)}`) + (c.failed.length ? L(`، مع ${c.failed.length} ملاحظة`, `, with ${c.failed.length} open points`) : '')}</p>}
      {(!done || changed) && <div className="row mt"><Btn kind="pri" icon={Check} disabled={!list.some(g => g.ok)} onClick={sign}>{L('إقفال اليوم', 'Close the day')}</Btn></div>}
      <p className="mut mt">{L('لا يُصحح التطبيق أرقام يوم مقفل من نفسه.', 'The app does not correct a closed day by itself.')}</p></Card></div>;
}

/* ---------- processes ---------- */
function PChart({ x }: { x: ReturnType<typeof analyseProcesses>['list'][0] }) {
  const { v, lim, p } = x.chart, out = new Set(x.chart.signals.filter(s => s.up).map(s => s.i)), r = (n: number | null) => (n == null ? null : Math.round(n * 1000) / 10);
  const nm = [L('نسبة الخطأ %', 'Error rate %'), L('المتوسط', 'Average'), L('حد الضبط', 'Control limit')];
  return <Chart k={[v, lim, p, x.p.name]} height={250} label={`${x.p.name}: ${nm[0]}`} option={c => ({ ...axes(c, x.dates.map(shortDate), { zero: true }), grid: { left: 8, right: 12, top: 36, bottom: 4, containLabel: true }, legend: { top: 0, icon: 'roundRect', itemWidth: 14, itemHeight: 4, textStyle: { color: c.ink2, fontFamily: 'IBM Plex Sans Arabic' } },
    series: [{ name: nm[0], type: 'line', color: c.s2, lineStyle: { width: 2 }, symbol: 'circle', data: v.map((y, i) => ({ value: r(y), symbolSize: out.has(i) ? 11 : 6, itemStyle: { color: out.has(i) ? c.bad : c.s2, borderColor: c.card, borderWidth: 1.5 } })) }, { name: nm[1], type: 'line', color: c.ink3, lineStyle: { width: 1.5 }, showSymbol: false, data: v.map(() => r(p)) }, { name: nm[2], type: 'line', step: 'middle', color: c.bad, lineStyle: { width: 1.5, type: [5, 4] }, showSymbol: false, data: lim.map(r) }] })} />;
}
function Processes() {
  const [n, setN] = useState<'30' | '90'>('30'), [id, setId] = useState('count'), lang = document.documentElement.lang, key = [S.dataV, S.date, n, lang];
  const { A, st, sig, fm } = useMemo(() => { const ds = last(+n); return { A: analyseProcesses(ds), st: stratify(ds), sig: skuSignals(S.date), fm: fmea(ds) }; }, key), list = A.list.filter(x => x.q.checks), x = list.find(y => y.p.id === id) ?? list[0];
  if (!x) return <Empty icon={CalendarDays} title={L('لا توجد بيانات كافية', 'Not enough data')} />;
  const real = st.rows.filter(r => r.real).slice(0, 8);
  return <div className="grid">
    <Card className="c12" title={L('أداء العمليات', 'Process performance')} aside={<Seg label={L('الفترة', 'Period')} value={n} onChange={setN} options={[['30', L('30 يوماً', '30 days')], ['90', L('90 يوماً', '90 days')]]} />}>
      {A.rty != null && <p className="mut">{L('العمل الصحيح من أول مرة عبر كل العمليات: ', 'Work right the first time through every process: ')}<b className="num">{pct(A.rty)}</b></p>}
      <div className="scroll"><table className="tb stick"><thead><tr><th>{L('العملية', 'Process')}</th><th>{L('فحوص', 'Checks')}</th><th>{L('نسبة الخطأ', 'Error rate')}</th><th>DPMO</th><th>{L('سيجما', 'Sigma')}</th><th className="txt">{L('الضبط', 'Control')}</th><th className="txt">{L('الاتجاه', 'Trend')}</th></tr></thead><tbody>{list.map(y => <tr key={y.p.id} className={cx('link', y === x && 'on')} onClick={() => setId(y.p.id)}><th scope="row"><button aria-pressed={y === x}>{y.p.name}</button><small>{y.p.what}</small></th><td className="num">{fmt(y.q.checks)}</td><td className="num">{pct(y.q.rate)}</td><td className="num">{fmt(y.q.dpmo)}</td><td className="num">{y.q.sigma!.toFixed(1)}</td><td className="txt"><Tag tone={y.stable ? 'ok' : 'bad'}>{y.stable ? L('مستقرة', 'Stable') : L('خارج الضبط', 'Out of control')}</Tag></td><td className="txt"><Tag tone={y.trend > 0 ? 'bad' : y.trend < 0 ? 'ok' : 'mut'}>{y.trend > 0 ? L('يسوء', 'Worse') : y.trend < 0 ? L('يتحسن', 'Better') : L('لا تغير مؤكد', 'No certain change')}</Tag></td></tr>)}</tbody></table></div></Card>
    <Card className="c7" title={L(`مخطط الضبط: ${x.p.name}`, `Control chart: ${x.p.name}`)}><PChart x={x} />{x.chart.signals.length ? <ul className="plain">{x.chart.signals.slice(-5).map((s, i) => <li key={i}><Tag tone={s.up ? 'bad' : 'ok'}>{shortDate(x.dates[s.i])}</Tag> {ruleName(s)}</li>)}</ul> : <p className="mut">{L('كل الأيام ضمن التغير الطبيعي. لا تلاحق الفروق اليومية الصغيرة، بل حسّن الطريقة نفسها.', 'Every day is within ordinary variation. Do not chase small daily changes; improve the method itself.')}</p>}</Card>
    <Card className="c5" title={L('أين تتركز فروقات الجرد', 'Where count variances gather')}>{real.length ? <ul className="plain">{real.map(r => <li key={r.type + r.k}><Tag tone="bad"><span className="num">{pct(r.rate, 0)}</span></Tag> <b><bdi>{r.k}</bdi></b> <small>{r.type}، {L(`${r.b} من ${r.c}`, `${r.b} of ${r.c}`)}</small></li>)}</ul> : <p className="mut">{L('لا يوجد يوم أو مجموعة أو صنف أسوأ من البقية بفارق أكبر من الصدفة.', 'No weekday, group or SKU is worse than the rest beyond chance.')}</p>}<p className="mut">{L('المعدل العام', 'Overall rate')} <b className="num">{pct(st.all.c ? st.all.b / st.all.c : null)}</b></p></Card>
    <Card className="c5" title={L('أصناف تنحرف عن نطاقها', 'SKUs leaving their range')}>{sig.length ? <ul className="plain">{sig.slice(0, 8).map(s => <li key={s.code}><button className="lnk" onClick={() => go('product', { sku: s.code })}><bdi>{s.name}</bdi></button> <small>{s.text}</small></li>)}</ul> : <p className="mut">{L('لا يوجد انحراف خلال 60 يوماً.', 'No drift in 60 days.')}</p>}</Card>
    <Card className="c7" title={L('أنماط الفشل وأولويتها (FMEA)', 'Failure modes by priority (FMEA)')}>{fm.length ? <div className="scroll"><table className="tb stick"><thead><tr><th>{L('الفشل وسببه', 'Failure and cause')}</th><th>{L('المرات', 'Times')}</th><th>{L('الشدة', 'Sev.')}</th><th>{L('التكرار', 'Occ.')}</th><th>{L('الاكتشاف', 'Det.')}</th><th>RPN</th></tr></thead><tbody>{fm.slice(0, 8).map((e, i) => <tr key={i}><th scope="row">{kindName(e.kind)}<small>{e.cause}</small></th><td className="num">{fmt(e.n)}</td><td className="num">{e.s}</td><td className="num">{e.o}</td><td className="num">{e.d}</td><td className="num"><b>{e.rpn}</b></td></tr>)}</tbody></table></div> : <p className="mut">{L('لا أخطاء في هذه الفترة', 'No errors in this period')}</p>}</Card>
  </div>;
}

/* ---------- corrective and preventive actions ---------- */
const stTone: Record<CapaState, Tone> = { open: 'info', late: 'bad', check: 'warn', good: 'ok', back: 'bad' };
function CapaForm({ c, fresh }: { c: Capa; fresh?: boolean }) {
  const [x, setX] = useState(c), set = (k: keyof Capa) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value });
  return <><ModalHead title={fresh ? L('إجراء جديد', 'New action') : L('تعديل الإجراء', 'Edit action')} /><form onSubmit={e => { e.preventDefault(); void saveQ(x); closeModal(); toast(L('حُفظ الإجراء', 'Action saved')); }}>
    <Field label={L('الموضوع', 'Subject')}><input required value={x.title} onChange={set('title')} /></Field><Field label={L('السبب الجذري', 'Root cause')}><textarea rows={2} value={x.why} onChange={set('why')} /></Field><Field label={L('الإجراء التصحيحي', 'Corrective action')}><textarea rows={2} required value={x.act} onChange={set('act')} /></Field><Field label={L('الإجراء الوقائي', 'Preventive action')}><textarea rows={2} value={x.prevent} onChange={set('prevent')} /></Field>
    <div className="two"><Field label={L('المسؤول', 'Owner')}><input value={x.owner ?? ''} onChange={set('owner')} /></Field><Field label={L('الموعد', 'Due')}><input type="date" required value={x.due} onChange={set('due')} /></Field></div>
    <Field label={L('القسم', 'Department')}><select value={x.sec} onChange={set('sec')}>{SECTIONS().map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
    <div className="row mt"><Btn kind="pri" type="submit">{L('حفظ', 'Save')}</Btn></div></form></>;
}
function Actions() {
  const pro = useMemo(() => proposals(S.date), [S.dataV, S.qV, S.date, document.documentElement.lang]), list = listQ<Capa>('capa').map(c => ({ c, ...capaState(c) })).sort((a, b) => 'back late open check good'.split(' ').indexOf(a.s) - 'back late open check good'.split(' ').indexOf(b.s) || (a.c.due < b.c.due ? -1 : 1));
  const name = (id: string) => SECTIONS().find(s => s.id === (id as Sec))?.name;
  return <div className="grid"><Card className="c6" title={L('إجراءات مقترحة', 'Proposed actions')} aside={<Btn icon={Plus} onClick={() => openModal(<CapaForm fresh c={{ id: 'capa-' + Date.now().toString(36), kind: 'capa', title: '', why: '', act: '', prevent: '', sec: 'stock', opened: today(), due: addDays(today(), 7) }} />)}>{L('إضافة', 'Add')}</Btn>}>
    {pro.length ? <ul className="capa">{pro.map(p => <li key={p.id}><b>{p.title}</b><small>{name(p.sec)}</small><p>{p.why}</p><dl className="acts"><dt>{L('افعل الآن', 'Do now')}</dt><dd>{p.act}</dd><dt>{L('لمنع التكرار', 'To prevent it')}</dt><dd>{p.prevent}</dd></dl><Btn icon={Check} onClick={() => openModal(<CapaForm fresh c={capaOf(p)} />)}>{L('اعتماد', 'Adopt')}</Btn></li>)}</ul> : <p className="mut pad">{L('لا يوجد نمط متكرر يستحق إجراء. تظهر المقترحات عندما تتكرر مشكلة أو تسوء عملية فعلاً.', 'No repeating pattern needs an action. Proposals appear when a problem repeats or a process really gets worse.')}</p>}</Card>
    <Card className="c6" title={L('سجل الإجراءات', 'Action register')}>{list.length ? <ul className="capa">{list.map(({ c, s, clean }) => <li key={c.id}><div className="row"><b className="grow">{c.title}</b><Tag tone={stTone[s]}>{stateName(s)}</Tag></div><small>{[name(c.sec), c.owner, L(`الموعد ${shortDate(c.due)}`, `due ${shortDate(c.due)}`)].filter(Boolean).join(L('، ', ', '))}</small><p>{c.act}</p>
      {s === 'check' && <p className="mut">{L(`مرّ ${clean} من 5 أيام دون عودة المشكلة`, `${clean} of 5 days without the problem`)}</p>}{s === 'back' && <p className="t-bad">{L('عادت المشكلة بعد التنفيذ. السبب الجذري لم يُعالج، فابحث أعمق.', 'The problem returned after the action. The root cause was not removed; look deeper.')}</p>}
      <div className="row">{c.done ? <Btn kind="ghost" onClick={() => void saveQ({ ...c, done: undefined })}>{L('إعادة فتح', 'Reopen')}</Btn> : <Btn icon={Check} onClick={() => void saveQ({ ...c, done: today() })}>{L('نُفذ', 'Done')}</Btn>}<Btn kind="ghost" icon={Pencil} aria-label={L('تعديل', 'Edit')} onClick={() => openModal(<CapaForm c={c} />)} /><Btn kind="ghost" icon={Trash2} aria-label={L('حذف', 'Delete')} onClick={() => confirm(L('حذف الإجراء؟', 'Delete the action?'), c.title, L('حذف', 'Delete'), () => void saveQ({ ...c, deleted: true }))} /></div></li>)}</ul> : <p className="mut pad">{L('اعتمد مقترحاً أو أضف إجراءً. يتحقق التطبيق من فعاليته: خمسة أيام دون عودة المشكلة.', 'Adopt a proposal or add an action. The app verifies that it worked: five days without the problem.')}</p>}</Card></div>;
}

/* ---------- ISO ---------- */
function CertForm({ c }: { c: Cert }) {
  const [x, setX] = useState(c), set = (k: keyof Cert) => (e: { target: { value: string } }) => setX({ ...x, [k]: e.target.value }), E = EDITIONS[x.std as Std], eds = [E.now, ...(E.old ? [E.old.ed] : [])];
  return <><ModalHead title={L('شهادة ISO', 'ISO certificate')} /><form onSubmit={e => { e.preventDefault(); void saveQ(x); closeModal(); toast(L('حُفظت الشهادة', 'Certificate saved')); }}>
    <div className="two"><Field label={L('المعيار', 'Standard')}><select value={x.std} onChange={e => setX({ ...x, std: e.target.value, edition: EDITIONS[e.target.value as Std].now })}>{stdList.map(s => <option key={s} value={s}>{EDITIONS[s].name()}</option>)}</select></Field><Field label={L('الإصدار المكتوب عليها', 'Edition on it')}><select value={x.edition} onChange={set('edition')}>{eds.map(s => <option key={s}>{s}</option>)}</select></Field></div>
    <div className="two"><Field label={L('رقم الشهادة', 'Certificate number')}><input dir="ltr" value={x.no} onChange={set('no')} /></Field><Field label={L('الجهة المانحة', 'Certification body')}><input value={x.body} onChange={set('body')} /></Field></div>
    <Field label={L('جهة الاعتماد', 'Accreditation body')} hint={L('شعار الاعتماد المطبوع على الشهادة، مثل GAC أو UKAS أو SAAC', 'The accreditation mark printed on it, such as GAC, UKAS or SAAC')}><input value={x.accreditor ?? ''} onChange={set('accreditor')} /></Field><Field label={L('النطاق', 'Scope')}><input value={x.scope ?? ''} onChange={set('scope')} /></Field>
    <div className="three"><Field label={L('تاريخ الإصدار', 'Issued')}><input type="date" required value={x.issued} onChange={set('issued')} /></Field><Field label={L('تاريخ الانتهاء', 'Expires')}><input type="date" required value={x.expires} onChange={set('expires')} /></Field><Field label={L('آخر تدقيق', 'Last audit')}><input type="date" value={x.lastAudit ?? ''} onChange={set('lastAudit')} /></Field></div>
    <div className="row mt"><Btn kind="pri" type="submit">{L('حفظ', 'Save')}</Btn></div></form></>;
}
const ansTone: Record<string, Tone> = { yes: 'ok', part: 'warn', no: 'bad', na: 'mut' };
function Iso() {
  const [std, setS] = useState(Q.std), adm = isAdmin(), r = useMemo(() => check(std), [S.dataV, S.qV, std, document.documentElement.lang]), certs = listQ<Cert>('cert'), E = EDITIONS[std];
  const set = (id: string, a: IsoAnswer['a'] | null) => void saveQ<IsoAnswer>({ id, kind: 'iso', a: a ?? 'no', deleted: !a }), now = today();
  return <div className="grid">
    <Card className="c12" icon={BadgeCheck} title={L('شهادات الشركة', 'Company certificates')} aside={adm && <Btn icon={Plus} onClick={() => openModal(<CertForm c={{ id: 'cert-' + Date.now().toString(36), kind: 'cert', std: '9001', edition: EDITIONS['9001'].now, no: '', body: '', issued: now, expires: addDays(now, 1095) }} />)}>{L('إضافة شهادة', 'Add certificate')}</Btn>}>
      {certs.length ? <ul className="certs">{certs.map(c => { const f = checkCert(c), bad = f.some(x => x.tone === 'bad'), warn = f.some(x => x.tone === 'warn'); return <li key={c.id}><div className="row"><b className="grow"><bdi dir="ltr">{`ISO ${c.std}:${c.edition}`}</bdi></b><Tag tone={bad ? 'bad' : warn ? 'warn' : 'ok'}>{bad ? L('غير سليمة', 'Problem') : warn ? L('تحتاج انتباهاً', 'Needs attention') : L('سارية', 'Valid')}</Tag></div><small><bdi>{[c.no, c.body, c.accreditor].filter(Boolean).join(' · ')}</bdi><br />{L('حتى', 'Until')} {longDate(c.expires)} ({fmtq(diffDays(now, c.expires))} {L('يوم', 'days')})</small>
        <ul className="plain">{f.map(x => <li key={x.text} className={'t-' + x.tone}>{x.tone === 'ok' ? <CircleCheck /> : x.tone === 'bad' ? <X /> : <TriangleAlert />}{x.text}</li>)}</ul>
        <div className="row">{netOn() && <Btn kind="ghost" icon={ExternalLink} onClick={() => openUrl('https://www.iafcertsearch.org')}>{L('تحقق في سجل IAF', 'Verify in the IAF register')}</Btn>}{adm && <><Btn kind="ghost" icon={Pencil} aria-label={L('تعديل', 'Edit')} onClick={() => openModal(<CertForm c={c} />)} /><Btn kind="ghost" icon={Trash2} aria-label={L('حذف', 'Delete')} onClick={() => confirm(L('حذف الشهادة؟', 'Delete the certificate?'), c.no || c.std, L('حذف', 'Delete'), () => void saveQ({ ...c, deleted: true }))} /></>}</div></li>; })}</ul>
        : <p className="mut">{L('سجّل شهادات الشركة أو الموردين. يفحص التطبيق صلاحيتها وإصدار المعيار ومواعيد التدقيق، وينبهك قبل انتهائها.', 'Record the certificates of the company or its suppliers. The app checks validity, the edition and audit dates, and warns before they expire.')}</p>}
      <p className="mut">{L('يفحص التطبيق التواريخ والإصدار فقط. أصالة الشهادة تؤكدها الجهة المانحة أو سجل IAF CertSearch.', 'The app checks dates and edition only. Whether a certificate is genuine is confirmed by its issuer or IAF CertSearch.')}</p></Card>
    <Card className="c12" icon={ShieldAlert} title={L('الجاهزية للتدقيق', 'Audit readiness')} aside={<select aria-label={L('المعيار', 'Standard')} value={std} onChange={e => setS(Q.std = e.target.value as Std)}>{stdList.map(s => <option key={s} value={s}>{EDITIONS[s].name()}</option>)}</select>}>
      <div className="ready"><b className="num">{pct(r.score, 0)}</b><div className="grow"><div className="meter"><i style={{ width: pct(r.score ?? 0) }} /></div><small>{L(`أُجيب ${r.answered} من ${r.of}، والفجوات ${r.gaps.length}. الإصدار الحالي ${E.now}`, `${r.answered} of ${r.of} answered, ${r.gaps.length} gaps. Current edition ${E.now}`)}{E.old ? L(`، وينتهي العمل بإصدار ${E.old.ed} ${E.old.firm ? longDate(E.old.ends) : 'نحو أبريل 2029'}`, `; edition ${E.old.ed} ends ${E.old.firm ? longDate(E.old.ends) : 'about April 2029'}`) : ''}{E.note ? `، ${E.note()}` : ''}</small></div></div>
      <ul className="iso">{r.list.map(x => <li key={x.id}><i className="num">{x.n}</i><div className="grow"><b>{x.q}</b>{x.e && <small>{x.by === 'app' ? L('من بيانات التطبيق: ', 'From app data: ') : ''}{x.e}</small>}</div>
        {adm ? <select aria-label={`${x.n} ${L('الإجابة', 'answer')}`} className={x.a ? 't-' + ansTone[x.a] : ''} value={x.by === 'person' ? x.a! : ''} onChange={e => set(x.id, (e.target.value || null) as IsoAnswer['a'] | null)}><option value="">{x.by === 'app' ? `${answerName(x.a)} (${L('آلي', 'auto')})` : L('لم يُجب', 'Not answered')}</option>{(['yes', 'part', 'no', 'na'] as const).map(a => <option key={a} value={a}>{answerName(a)}</option>)}</select> : <Tag tone={x.a ? ansTone[x.a] : 'mut'}>{x.a ? answerName(x.a) : <CircleHelp />}</Tag>}</li>)}</ul>
      <p className="mut">{L('فحص ذاتي يساعدك على الاستعداد، وليس شهادة ولا بديلاً عن نص المعيار أو المدقق. الإجابة لا تتجاوز ما تثبته بيانات التطبيق.', 'A self-check to help you prepare; not a certificate, and no substitute for the standard or an auditor. An answer cannot be better than what the app data shows.')}</p></Card></div>;
}
