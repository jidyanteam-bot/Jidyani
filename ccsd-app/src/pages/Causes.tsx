import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, CircleCheck, CircleHelp, Microscope, RefreshCw, ShieldCheck, TriangleAlert, Wand2, Wrench } from 'lucide-react';
import { S, edit, go, isAdmin, log, noteFix, teach, toast, undo, useApp } from '../core/store';
import { activeProducts, dayHas } from '../core/calc';
import { BONES, certain, pareto, problemsOf, rivals, tested, type Bone, type Cause, type Problem } from '../core/rca';
import { H, autoOn, healthNames, inspect, setAuto } from '../core/health';
import { L } from '../core/i18n';
import { fmt, pct, tstr } from '../core/util';
import { Bars, Btn, Card, Empty, Seg, Tag, cx } from '../ui/kit';

const apply = (x: Problem, c: Cause) => { if (!edit(c.fix!)) return; void noteFix(x, c, false); void log(L('تصحيح سبب جذري', 'Root cause corrected'), `${x.p.name}: ${c.fixText}`); const k = c.id.split(':')[0]; void teach(k, true); toast(L(`طُبّق: ${c.fixText}`, `Applied: ${c.fixText}`), [[L('تراجع', 'Undo'), () => void undo().then(() => teach(k, false))]]); };
const level = (x: Problem): ['bad' | 'warn' | 'mut', string] => (x.rpn.v >= 120 ? ['bad', L('أولوية عالية', 'High priority')] : x.rpn.v >= 50 ? ['warn', L('أولوية متوسطة', 'Medium')] : ['mut', L('أولوية منخفضة', 'Low')]);

/** Bones of the fish: what was proven, what is still possible, and what was tested and ruled out. */
function Fishbone({ x }: { x: Problem }) {
  const names = BONES(), out = tested(x), cell = (b: Bone) => {
    const c = x.causes.filter(k => k.bone === b), no = out.filter(t => t.bone === b);
    return <div key={b} className={cx('bone', c.some(k => k.proven) && 'hit')}><b>{names[b]}</b><ul>{c.map(k => <li key={k.id} className={k.proven ? 'yes' : ''}>{k.proven ? <CircleCheck /> : <CircleHelp />}{k.title}</li>)}{no.map(k => <li key={k.title} className="no">{k.title}</li>)}{!c.length && !no.length && <li className="no">{L('لا دليل', 'No evidence')}</li>}</ul></div>;
  };
  return <div className="scroll"><div className="fish"><div className="side3 up">{(['people', 'method', 'system'] as Bone[]).map(cell)}</div><div className="spine"><i /><strong>{x.title}</strong></div><div className="side3 down">{(['material', 'measure', 'env'] as Bone[]).map(cell)}</div></div>
    <p className="lg"><span className="t-ok"><CircleCheck />{L('يفسر الفرق بالأرقام', 'Fits the figures exactly')}</span><span><CircleHelp />{L('محتمل، يحتاج تأكيداً', 'Possible, to be confirmed')}</span><span><s>{L('فُحص ولم ينطبق', 'Tested and ruled out')}</s></span></p></div>;
}
function Whys({ c }: { c: Cause }) {
  return <ol className="whys">{c.whys.map((w, i) => <li key={i} className={cx(w.known && 'known', i === c.whys.length - 1 && 'root')}><small>{i ? `${L('لماذا', 'Why')} ${i}` : w.q}</small><b>{w.a}</b>{i === c.whys.length - 1 ? <Tag tone={w.known ? 'ok' : 'warn'}>{w.known ? L('السبب الجذري', 'Root cause') : L('السبب الجذري المرجح', 'Likely root cause')}</Tag> : !w.known && <Tag>{L('للتأكيد', 'To confirm')}</Tag>}</li>)}</ol>;
}
function Detail({ x }: { x: Problem }) {
  const [id, setId] = useState(''), [view, setView] = useState<'why' | 'fish'>('why'), c = x.causes.find(k => k.id === id) ?? x.causes[0], [tone, label] = level(x);
  return <Card title={<><bdi>{x.p.name}</bdi>: {x.title}</>} aside={<Tag tone={tone}>{label}</Tag>}>
    <div className="pick">{x.causes.map(k => <button key={k.id} className={cx(k === c && 'on')} aria-pressed={k === c} onClick={() => setId(k.id)}>{k.proven ? <CircleCheck className="ok" /> : <CircleHelp className="t-mut" />}<span className="grow"><b>{k.title}</b><br /><small>{k.proven ? rivals(x) ? L('يفسر الفرق كاملاً، ويوجد تفسير آخر مثله. الورقة تحسم', 'Explains the whole difference, but so does another. The paper decides') : L('مثبت: يفسر الفرق كاملاً', 'Proven: explains the whole difference') : L('محتمل، لا تكفي الأرقام لإثباته', 'Possible; the figures cannot prove it')}</small></span></button>)}</div>
    {c.fix && <div className="note ok fixbox"><span className="grow"><b>{L('التصحيح', 'Correction')}</b><br /><bdi>{c.fixText}</bdi></span><Btn kind="pri" icon={Wand2} onClick={() => apply(x, c)}>{L('تطبيق التصحيح', 'Apply')}</Btn></div>}
    <div className="row rcabar"><Seg label={L('طريقة التحليل', 'Method')} value={view} onChange={setView} options={[['why', L('لماذا × 5', '5 Whys')], ['fish', L('هيكل السمكة', 'Fishbone')]]} /></div>
    {view === 'why' ? <Whys c={c} /> : <Fishbone x={x} />}
    <dl className="acts"><dt>{L('افعل الآن', 'Do now')}</dt><dd>{c.act}</dd><dt>{L('لمنع التكرار', 'To stop it coming back')}</dt><dd>{c.prevent}</dd></dl>
    <div className="row"><Btn kind="ghost" onClick={() => go('product', { sku: x.p.code })}>{L('فتح صفحة الصنف', 'Open the SKU')}</Btn>{x.repeats > 0 && <span className="mut">{L(`تكرر بالاتجاه نفسه ${x.repeats} مرة خلال 21 يوماً`, `Same direction ${x.repeats} times in 21 days`)}</span>}</div></Card>;
}

export function Causes() {
  useApp(); const [sel, setSel] = useState(''), lang = document.documentElement.lang;
  const list = useMemo(() => problemsOf({ days: S.days, date: S.date, products: activeProducts() }), [S.dataV, S.date, lang]), x = list.find(p => p.id === sel) ?? list[0];
  const [par, setPar] = useState<ReturnType<typeof pareto>>(); useEffect(() => { const t = setTimeout(() => setPar(pareto(S.days, activeProducts(), S.date)), 60); return () => clearTimeout(t); }, [S.dataV, S.date, lang]);
  const sure = list.filter(certain);
  return <div className="grid">
    {!dayHas(S.days.get(S.date)) ? <div className="c12"><Empty icon={Microscope} title={L('لا توجد أرقام لهذا اليوم', 'No figures for this day')}><p>{L('يبدأ البحث عن الأسباب عند إدخال الأرصدة.', 'The search for causes starts when balances are entered.')}</p><Btn kind="pri" onClick={() => go('entry')}>{L('الإدخال اليومي', 'Daily entry')}</Btn></Empty></div>
      : !x ? <div className="c12"><Empty icon={CircleCheck} title={L('لا أخطاء في هذا اليوم', 'No errors on this day')}><p>{L('الجرد والمرتجعات والأرصدة متطابقة.', 'Counts, returns and balances agree.')}</p></Empty></div>
      : <><Card className="c5" title={L(`الأخطاء (${list.length})`, `Errors (${list.length})`)} aside={sure.length > 1 && <Btn icon={Wand2} onClick={() => sure.forEach(s => apply(s, s.causes[0]))}>{L(`تصحيح المؤكد (${sure.length})`, `Fix the certain ones (${sure.length})`)}</Btn>}>
          <div className="pick probs">{list.map(p => <button key={p.id} className={cx(p === x && 'on')} aria-pressed={p === x} onClick={() => { setSel(p.id); if (innerWidth < 1180) setTimeout(() => document.querySelector('.rcad')?.scrollIntoView({ behavior: 'smooth' }), 50); }}><TriangleAlert className={level(p)[0]} /><span className="grow"><b><bdi>{p.p.name}</bdi></b> {p.title}<br /><small>{p.causes[0]?.proven ? (rivals(p) ? L('تفسيران أو أكثر: ', 'More than one fit: ') : '') + p.causes[0].title : L('السبب غير مثبت بعد', 'Cause not proven yet')}</small></span>{p.causes[0]?.fix && <Wand2 className="ok" aria-label={L('له تصحيح جاهز', 'Has a correction')} />}</button>)}</div></Card>
          <div className="c7 rcad"><Detail key={x.id} x={x} /></div></>}
    <Card className="c6" title={L('الأسباب الأكثر تأثيراً، آخر 30 يوماً', 'Biggest causes, last 30 days')}>{par && par.count ? <><Bars fmt={fmt} items={par.causes.map(c => ({ k: c.k, label: c.title, v: c.size, color: 'var(--s1)', note: <small dir="auto"> {L('تراكمي', 'cum.')} <bdi>{pct(c.cum, 0)}</bdi></small> }))} /><p className="mut">{L(`الطول يمثل مجموع الفروقات بالوحدات، من ${par.count} خطأ. ابدأ بما يغطي 80%.`, `Length is the total difference in units, over ${par.count} errors. Start with what covers 80%.`)}</p></> : <p className="mut pad">{par ? L('لا أخطاء في هذه الفترة', 'No errors in this period') : '…'}</p>}</Card>
    <Card className="c6" title={L('الأصناف الأكثر فروقات', 'SKUs with the largest differences')}>{par && <Bars fmt={fmt} empty={L('لا أخطاء في هذه الفترة', 'No errors in this period')} items={par.skus.map(([k, v]) => ({ k, label: k, v, color: 'var(--s2)' }))} />}</Card>
    <Technical />
  </div>;
}

function Technical() {
  const names = healthNames(), bad = names.filter(n => n.ok === false).length, [auto, setA] = useState(autoOn());
  return <><Card className="c6" title={L('سلامة التطبيق', 'App health')} icon={ShieldCheck} aside={<Btn icon={RefreshCw} disabled={H.busy} onClick={() => void inspect().then(() => toast(names.length && !healthNames().some(n => n.ok === false) ? L('كل الفحوص سليمة', 'All checks passed') : L('بعض الفحوص تحتاج انتباهك', 'Some checks need attention')))}>{L('فحص الآن', 'Check now')}</Btn>}>
    <p className={cx('note', bad ? 'bad' : 'ok')}>{bad ? L(`${bad} مشكلة لم تُحل بعد`, `${bad} problems not solved yet`) : H.last ? L(`كل الفحوص سليمة، آخر فحص ${tstr(H.last)}`, `All checks passed, last at ${tstr(H.last)}`) : L('يبدأ الفحص الأول بعد ثوانٍ', 'The first check starts in seconds')}</p>
    <div className="tagrow checks">{names.map(n => <Tag key={n.id} tone={n.ok === false ? 'bad' : n.ok ? 'ok' : 'mut'}>{n.name}</Tag>)}</div>
    <p className="mut">{L('يفحص التطبيق نفسه كل 3 دقائق وبعد أي خطأ، ويصلح ما يجده ثم يعيد الفحص للتأكد.', 'The app checks itself every 3 minutes and after any error, repairs what it finds, then checks again.')}</p>
    {isAdmin() && <label className="chk"><input type="checkbox" checked={auto} onChange={e => { setAuto(e.target.checked); setA(e.target.checked); }} /><span>{L('تصحيح أرقام اليوم تلقائياً عندما يكون السبب مؤكداً', "Correct today's figures by itself when the cause is certain")}<br /><small>{L('يُصحح فقط ما يفسر الفرق كاملاً ويؤكده رقم مستقل ثانٍ ولا منافس له. كل تصحيح يُسجل، وإن تراجعت عنه يتعلم التطبيق ولا يكرره.', 'Only when the cause explains the whole difference, a second independent figure confirms it, and nothing else fits. Each correction is logged; if you undo one, the app learns and does not repeat it.')}</small></span></label>}</Card>
    <Card className="c6" title={L('ما أصلحه التطبيق', 'What the app repaired')} icon={Wrench}>{H.list.length ? <ul className="heal">{H.list.slice(0, 12).map(f => <li key={f.at + f.id}><details><summary>{f.ok ? <CircleCheck className="ok" /> : <TriangleAlert className="bad" />}<span className="grow"><b>{f.title}</b><small>{f.done}، {tstr(f.at)}{f.n > 1 ? L(`، تكرر ${f.n} مرات`, `, ${f.n} times`) : ''}</small></span><ArrowDown /></summary><ol className="whys">{f.why.map((w, i) => <li key={i} className={cx('known', i === f.why.length - 1 && 'root')}><small>{L('لماذا', 'Why')} {i + 1}</small><b>{w}</b></li>)}</ol></details></li>)}</ul> : <p className="mut pad">{L('لم تظهر أي مشكلة تقنية حتى الآن.', 'No technical problem so far.')}</p>}</Card></>;
}
