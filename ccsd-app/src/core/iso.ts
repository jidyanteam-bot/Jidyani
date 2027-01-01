/* ISO readiness. Questions are written in our own words from the structure of each standard; they do not replace the standard.
   Where the app holds the evidence it answers from the data. Dates of editions were checked on 2027-01-01. */
import { L } from './i18n';
import { S, filledDays, listQ } from './store';
import { analyseProcesses, capaState } from './process';
import { daysIn, total } from './sections';
import type { Insight } from './analytics';
import { addDays, diffDays, fmtq, isDate, longDate, pct, today } from './util';
import { hasAutoBackup } from './platform';
import type { Capa, Cert, Close, IsoAnswer } from './types';

export type Std = '9001' | '22000' | '14001' | '45001';
/** ends: after this day a certificate to the old edition is no longer valid. last: no new certificates to the old edition after it. */
export const EDITIONS: Record<Std, { name: () => string; now: string; old?: { ed: string; last?: string; ends: string; firm: boolean }; note?: () => string }> = {
  '9001': { name: () => L('ISO 9001 الجودة', 'ISO 9001 Quality'), now: '2026', old: { ed: '2015', last: '2028-03-31', ends: '2029-09-30', firm: true } },
  '22000': { name: () => L('ISO 22000 سلامة الغذاء', 'ISO 22000 Food safety'), now: '2018', note: () => L('إصدار جديد قيد الإعداد', 'A new edition is being prepared') },
  '14001': { name: () => L('ISO 14001 البيئة', 'ISO 14001 Environment'), now: '2026', old: { ed: '2015', ends: '2029-04-30', firm: false } },
  '45001': { name: () => L('ISO 45001 السلامة المهنية', 'ISO 45001 Safety at work'), now: '2018', note: () => L('إصدار جديد قيد الإعداد', 'A new edition is being prepared') },
};
type A = IsoAnswer['a'];
export interface Clause { id: string; n: string; q: string; auto?: () => { a: A; e: string } | null }
const last30 = () => { const t = today(), ms = [t.slice(0, 7), addDays(t.slice(0, 7) + '-01', -1).slice(0, 7)]; return ms.flatMap(arg => daysIn({ span: 'month', arg })).filter(d => diffDays(d.date, t) < 30).sort((a, b) => (a.date < b.date ? -1 : 1)); };
export function evidence() {
  const ds = last30(), P = analyseProcesses(ds), capa = listQ<Capa>('capa'), st = capa.map(c => capaState(c).s), closes = listQ<Close>('close').filter(c => diffDays(c.date, today()) < 30), few = ds.length < 5;
  const acc = total(ds, { k: 'mat', den: 'cnt', l: '', agg: 'ratio' }), full = total(ds, { k: 'fil', den: 'act', l: '', agg: 'ratio' }), dmg = total(ds, { k: 'rd', l: '', agg: 'sum' }), J = total(ds, { k: 'J', l: '', agg: 'sum' });
  const grade = (v: number, good: number, mid: number): A => (v >= good ? 'yes' : v >= mid ? 'part' : 'no');
  return {
    records: () => (few ? null : { a: full! >= .95 && !hasAutoBackup() ? 'part' as A : grade(full ?? 0, .95, .8), e: L(`اكتمال الإدخال ${pct(full)} في ${ds.length} يوماً، والنسخ اليومي ${hasAutoBackup() ? 'يعمل' : 'غير متاح على هذا الجهاز'}`, `Entry ${pct(full)} complete over ${ds.length} days; daily backup ${hasAutoBackup() ? 'on' : 'not available on this device'}`) }),
    measure: () => (acc == null || few ? null : { a: grade(acc, .97, .9), e: L(`دقة الجرد ${pct(acc)} خلال 30 يوماً`, `Count accuracy ${pct(acc)} over 30 days`) }),
    release: () => (few ? null : { a: grade(closes.length / ds.length, .9, .5), e: L(`اعتُمد ${closes.length} من ${ds.length} يوماً عبر بوابة الجودة`, `${closes.length} of ${ds.length} days signed off at the quality gate`) }),
    noncon: () => (J ? { a: 'yes' as A, e: L(`التالف مفصول ومسجل: ${fmtq(dmg)} من مرتجع ${fmtq(J)}`, `Damage is separated and recorded: ${fmtq(dmg)} of ${fmtq(J)} returned`) } : null),
    monitor: () => { if (few) return null; const bad = P.list.filter(x => !x.stable); return { a: (bad.length ? 'part' : 'yes') as A, e: bad.length ? L(`عمليات خارج الضبط: ${bad.map(x => x.p.name).join('، ')}`, `Out of control: ${bad.map(x => x.p.name).join(', ')}`) : L('كل العمليات داخل حدود الضبط', 'All processes are within their control limits') }; },
    capa: () => { if (!capa.length) return { a: 'no' as A, e: L('لا توجد إجراءات تصحيحية مسجلة', 'No corrective actions recorded') }; const late = st.filter(s => s === 'late' || s === 'back').length; return { a: (late ? 'part' : 'yes') as A, e: L(`${capa.length} إجراء، منها ${late} متأخر أو تكررت مشكلته`, `${capa.length} actions, ${late} late or with the problem back`) }; },
    roles: () => ({ a: (S.users.filter(u => !u.disabled).length > 1 ? 'yes' : 'part') as A, e: L(`${S.users.filter(u => !u.disabled).length} مستخدم بصلاحيات محددة، وكل تعديل مسجل باسم صاحبه`, `${S.users.filter(u => !u.disabled).length} users with set roles; every edit carries a name`) }),
  };
}
export function clauses(std: Std): Clause[] {
  const e = evidence(), c = (n: string, ar: string, en: string, auto?: Clause['auto']): Clause => ({ id: `iso-${std}-${n.replace(/[^0-9a-z]/gi, '_')}`, n: n.replace(/[a-z]+$/, ''), q: L(ar, en), auto });
  const common = [
    c('4.1', 'هل حُددت العوامل الداخلية والخارجية المؤثرة، ومنها تغير المناخ، وتُراجع دورياً؟', 'Are internal and external issues, including climate change, identified and reviewed?'),
    c('4.2', 'هل متطلبات العملاء والجهات الرسمية والأطراف المهمة معروفة ومكتوبة؟', 'Are the needs of customers, authorities and other parties known and written down?'),
    c('5.1', 'هل تشارك الإدارة العليا فعلياً وتوفر الموارد؟', 'Does top management take part and provide resources?'), c('5.3', 'هل لكل عملية مسؤول محدد وصلاحيات واضحة؟', 'Does every process have a named owner with clear authority?', e.roles),
    c('6.1', 'هل المخاطر والفرص محددة ولها إجراءات؟', 'Are risks and opportunities identified with actions?'), c('6.2', 'هل توجد أهداف قابلة للقياس ولها خطة ومتابعة؟', 'Are there measurable objectives with a plan and follow-up?'),
    c('7.2', 'هل كفاءة العاملين مثبتة بسجلات تدريب؟', 'Is staff competence shown by training records?'), c('7.5', 'هل السجلات مكتملة ومحمية ومحفوظة بنسخ احتياطية؟', 'Are records complete, protected and backed up?', e.records),
    c('9.2', 'هل نُفذ تدقيق داخلي خلال 12 شهراً؟', 'Was an internal audit done in the last 12 months?'), c('9.3', 'هل راجعت الإدارة النظام خلال 12 شهراً ووثقت القرارات؟', 'Did management review the system in the last 12 months, with recorded decisions?'),
    c('10.2', 'هل لكل عدم مطابقة سبب جذري وإجراء تصحيحي وتحقق من فعاليته؟', 'Does every nonconformity have a root cause, an action and a check that it worked?', e.capa)];
  const own: Record<Std, Clause[]> = {
    '9001': [c('7.1.5', 'هل أدوات القياس والعد والموازين معايرة وموثوقة؟', 'Are counting and weighing methods reliable and calibrated?', e.measure), c('8.2', 'هل تُراجع طلبات العملاء قبل الالتزام بها؟', 'Are customer orders reviewed before they are accepted?'), c('8.4', 'هل يُقيَّم الموردون وتُفحص البضاعة عند الاستلام؟', 'Are suppliers evaluated and goods checked on receipt?'), c('8.5.2', 'هل يمكن تتبع الدفعة من الاستلام حتى العميل؟', 'Can a batch be traced from receipt to the customer?'), c('8.6', 'هل يوجد فحص واعتماد قبل إقفال العمل؟', 'Is there a check and a sign-off before work is released?', e.release), c('8.7', 'هل البضاعة غير المطابقة مفصولة ومسجلة؟', 'Are nonconforming goods separated and recorded?', e.noncon), c('9.1', 'هل تُقاس العمليات وتُحلل نتائجها؟', 'Are processes measured and the results analysed?', e.monitor), c('9.1.2', 'هل يُقاس رضا العملاء؟', 'Is customer satisfaction measured?')],
    '22000': [c('8.2', 'هل برامج المتطلبات الأولية مطبقة: النظافة ومكافحة الآفات والصيانة؟', 'Are prerequisite programmes in place: hygiene, pest control, maintenance?'), c('8.3', 'هل التتبع مجرَّب خلال 12 شهراً؟', 'Was traceability tested in the last 12 months?'), c('8.4', 'هل توجد خطة طوارئ مجربة؟', 'Is there a tested emergency plan?'), c('8.5', 'هل تحليل المخاطر وخطة HACCP محدثان؟', 'Are the hazard analysis and HACCP plan up to date?'), c('8.7', 'هل أجهزة قياس الحرارة معايرة؟', 'Are temperature devices calibrated?'), c('8.9', 'هل المنتج غير الآمن يُعزل، وهل جُرّب الاستدعاء؟', 'Is unsafe product isolated, and was a recall tested?', e.noncon), c('8.5.1f', 'هل يُصرف الأقرب انتهاءً أولاً (FEFO)؟', 'Is the nearest expiry issued first (FEFO)?')],
    '14001': [c('6.1.2', 'هل الجوانب البيئية المهمة محددة: الماء والطاقة والنفايات والبلاستيك؟', 'Are significant aspects identified: water, energy, waste, plastic?'), c('6.1.3', 'هل الالتزامات النظامية البيئية محددة ومتابعة؟', 'Are environmental legal duties identified and followed?'), c('8.1', 'هل التالف والنفايات تُدار وتُسجل؟', 'Are damage and waste managed and recorded?', e.noncon), c('8.2', 'هل توجد استجابة لانسكاب أو حريق؟', 'Is there a response to spills or fire?'), c('9.1.2', 'هل يُقيَّم الالتزام النظامي دورياً؟', 'Is legal compliance evaluated regularly?')],
    '45001': [c('5.4', 'هل يشارك العاملون في قرارات السلامة؟', 'Do workers take part in safety decisions?'), c('6.1.2', 'هل مخاطر الرافعات والتحميل والتخزين مقيّمة؟', 'Are forklift, loading and storage hazards assessed?'), c('8.1.2', 'هل تُطبق ضوابط السلامة بالترتيب الصحيح قبل معدات الوقاية؟', 'Are controls applied in the right order before protective equipment?'), c('8.2', 'هل نُفذت تجربة إخلاء خلال 12 شهراً؟', 'Was an evacuation drill done in the last 12 months?'), c('10.2s', 'هل تُحقق الحوادث وما كاد أن يقع؟', 'Are incidents and near misses investigated?')],
  };
  const key = (x: Clause) => x.n.split('.').map(v => v.padStart(3, '0')).join('.'); return [...common, ...own[std]].sort((a, b) => (key(a) < key(b) ? -1 : 1));
}
export interface Answered extends Clause { a: A | null; e: string; by: 'app' | 'person' | null }
/** A person's answer wins, except that it cannot be better than what the data shows. */
export function check(std: Std) {
  const rank = { no: 0, part: 1, yes: 2, na: 3 }, list: Answered[] = clauses(std).map(c => { const p = S.quality.get(c.id) as IsoAnswer | undefined, d = c.auto?.() ?? null; if (p && !p.deleted && (!d || p.a === 'na' || rank[p.a] <= rank[d.a])) return { ...c, a: p.a, e: [p.note, d?.e].filter(Boolean).join('، '), by: 'person' }; return d ? { ...c, a: d.a, e: d.e, by: 'app' } : { ...c, a: null, e: '', by: null }; });
  const use = list.filter(x => x.a !== 'na'), pts = use.reduce((t, x) => t + (x.a === 'yes' ? 1 : x.a === 'part' ? .5 : 0), 0);
  return { list, score: use.length ? pts / use.length : null, answered: use.filter(x => x.a).length, of: use.length, gaps: use.filter(x => x.a === 'no' || x.a === 'part') };
}
export interface CertFinding { tone: 'bad' | 'warn' | 'ok'; text: string }
export function checkCert(c: Cert, now = today()): CertFinding[] {
  const out: CertFinding[] = [], bad = (t: string) => out.push({ tone: 'bad', text: t }), warn = (t: string) => out.push({ tone: 'warn', text: t }), ed = EDITIONS[c.std as Std], left = diffDays(now, c.expires);
  if (!isDate(c.issued) || !isDate(c.expires) || c.issued >= c.expires) { bad(L('تاريخا الإصدار والانتهاء غير صحيحين', 'The issue and expiry dates are not valid')); return out; }
  if (c.issued > now) bad(L('تاريخ الإصدار في المستقبل', 'The issue date is in the future'));
  if (left < 0) bad(L(`انتهت قبل ${-left} يوماً`, `Expired ${-left} days ago`)); else if (left <= 90) warn(L(`تنتهي بعد ${left} يوماً. رتّب تدقيق التجديد الآن`, `Expires in ${left} days. Arrange the renewal audit now`));
  if (diffDays(c.issued, c.expires) > 1100) warn(L('المدة أطول من 3 سنوات، وهي الدورة المعتادة للشهادات المعتمدة', 'Longer than three years, the usual cycle of accredited certificates'));
  const a = c.lastAudit && isDate(c.lastAudit) ? c.lastAudit : c.issued, since = diffDays(a, now); if (left >= 0 && since > 365) bad(L(`مضى ${since} يوماً على آخر تدقيق، والمراقبة سنوية`, `${since} days since the last audit; surveillance is yearly`)); else if (left >= 0 && since > 300) warn(L('تدقيق المراقبة السنوي يقترب', 'The yearly surveillance audit is near'));
  if (!c.accreditor) warn(L('جهة الاعتماد غير مسجلة. الشهادة بلا اعتماد من عضو IAF قد لا تُقبل', 'No accreditation body recorded. A certificate without accreditation by an IAF member may not be accepted'));
  if (!c.no || !c.body) warn(L('رقم الشهادة أو الجهة المانحة ناقص', 'The certificate number or the certification body is missing'));
  if (ed?.old && c.edition === ed.old.ed) { const o = ed.old, d = o.firm ? longDate(o.ends) : L('أبريل 2029 تقريباً، أكّده مع الجهة المانحة', 'about April 2029; confirm with your certification body'); (now > o.ends ? bad : warn)(L(`إصدار ${o.ed} قديم. صدر ${ed.now}، وآخر موعد للانتقال: ${d}`, `Edition ${o.ed} is old. ${ed.now} is out; transition ends: ${d}`)); if (o.last && c.issued > o.last) bad(L('صدرت على الإصدار القديم بعد منع إصدار شهادات جديدة عليه', 'Issued to the old edition after new certificates to it were stopped')); if (o.firm && c.expires > o.ends) warn(L('تاريخ الانتهاء بعد نهاية صلاحية الإصدار القديم', 'The expiry date is after the old edition stops being valid')); }
  else if (ed && c.edition !== ed.now) bad(L(`إصدار ${c.edition} غير ساري لهذا المعيار`, `Edition ${c.edition} is not current for this standard`));
  return out.length ? out : [{ tone: 'ok', text: L(`سارية، ويتبقى ${left} يوماً`, `Valid, ${left} days left`) }];
}
/** For the dashboard: certificates near their end, and actions that are late or did not work. */
export function alerts(): Insight[] {
  const out: Insight[] = []; for (const c of listQ<Cert>('cert')) { const f = checkCert(c).find(x => x.tone === 'bad') ?? checkCert(c).find(x => x.tone === 'warn'); if (f) out.push({ tone: f.tone, text: L(`شهادة ${EDITIONS[c.std as Std]?.name() ?? c.std}`, `${EDITIONS[c.std as Std]?.name() ?? c.std} certificate`), sub: f.text, to: 'quality' }); }
  for (const c of listQ<Capa>('capa')) { const s = capaState(c).s; if (s === 'late' || s === 'back') out.push({ tone: 'warn', text: s === 'late' ? L('إجراء متأخر', 'Late action') : L('عادت مشكلة بعد إجراء', 'A problem came back after an action'), sub: c.title, to: 'quality' }); }
  return out.slice(0, 4);
}
