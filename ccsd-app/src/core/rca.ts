/* Root-cause analysis of stock errors. Each possible cause is a hypothesis that is tested against the figures:
   "if two digits were swapped here, would the difference disappear exactly?" Only what passes the test is called
   proven; the rest stays a suggestion. Nothing is changed here: a proven cause carries the correction to apply. */
import { calcDay, calcSku, dayHas, sumArr, TRIP_F } from './calc';
import { L } from './i18n';
import { N, addDays, blank, fmtq } from './util';
/** Keeps the minus sign on the right side inside Arabic text. */
const q = (n: Parameters<typeof fmtq>[0]) => `\u2066${fmtq(n)}\u2069`;
import type { Change, Day, Num, Product, Row } from './types';

export type Bone = 'people' | 'method' | 'system' | 'material' | 'measure' | 'env';
export type Kind = 'count' | 'neg' | 'ret' | 'book' | 'flow';
/** known: taken from the figures. Otherwise it is the usual reason behind this pattern, to be confirmed by a person. */
export interface Why { q: string; a: string; known: boolean }
export interface Cause { id: string; bone: Bone; title: string; p: number; proven: boolean; /** a second, independent figure says the same */ sure?: boolean; whys: Why[]; fix?: Change[]; fixText?: string; act: string; prevent: string }
export interface Problem { id: string; kind: Kind; p: Product; date: string; size: number; title: string; causes: Cause[]; rpn: { s: number; o: number; d: number; v: number }; repeats: number }

export const BONES = (): Record<Bone, string> => ({ people: L('الأفراد', 'People'), method: L('طريقة العمل', 'Method'), system: L('النظام', 'System'), material: L('البضاعة', 'Material'), measure: L('القياس والعد', 'Measurement'), env: L('بيئة العمل', 'Environment') });
export const FIELD = (f: string): string => ({
  bo: L('دفتري SAP للافتتاح', 'SAP opening book'), po: L('الجرد الفعلي للافتتاح', 'opening count'), ndH: L('موجة الغد Horeca', 'wave Horeca'), ndS: L('موجة الغد Safia', 'wave Safia'), ndC: L('موجة الغد CSD', 'wave CSD'),
  iH: L('صرف Horeca', 'issue Horeca'), iS: L('صرف Safia', 'issue Safia'), iC: L('صرف CSD', 'issue CSD'), lkd: L('رحلات LKD', 'LKD trips'), kd: L('رحلات KD', 'KD trips'), dpt: L('رحلات DEPOT', 'DEPOT trips'), ilo: L('التحميل', 'load-out'),
  rg: L('المرتجع الجيد', 'good returns'), rd: L('التالف', 'damage'), rp: L('المرتجع الفعلي', 'physical returns'), rf: L('مرتجع FS', 'FS returns'), rm: L('العد الصباحي', 'morning count'), rn: L('العد الليلي', 'night count'),
  grn: L('الاستلام GRN', 'GRN receipt'), dep: L('صرف الأقسام', 'department issue'), nb: L('دفتري الغد', 'next-day book'), np: L('فعلي الغد', 'next-day count'),
} as Record<string, string>)[f] ?? f;

/* ---------- typing slips ---------- */
export interface Slip { to: number; what: string; weight: number }
/** Every value that one ordinary typing slip could have turned into v. */
export function slips(v: number): Slip[] {
  if (!Number.isInteger(v) || Math.abs(v) < 10) return [];
  const s = String(Math.abs(v)), g = Math.sign(v), out = new Map<number, Slip>(), add = (x: string | number, what: string, weight: number) => { const n = g * Number(x); if (isFinite(n) && n !== v && !out.has(n)) out.set(n, { to: n, what, weight }); };
  for (let i = 0; i < s.length - 1; i++) if (s[i] !== s[i + 1]) { const a = [...s]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; if (a[0] !== '0') add(a.join(''), L('تبديل رقمين متجاورين', 'two neighbouring digits swapped'), .9); }
  if (/0$/.test(s)) add(s.slice(0, -1), L('صفر زائد', 'an extra zero'), .85);
  add(s + '0', L('صفر ناقص', 'a missing zero'), .8);
  for (let i = 1; i < s.length; i++) if (s[i] === s[i - 1]) add(s.slice(0, i) + s.slice(i + 1), L('رقم كُتب مرتين', 'a digit typed twice'), .8);
  if (s.length >= 6) for (let i = 2; i < s.length - 1; i++) { add(s.slice(0, i), L('رقمان كُتبا في خانة واحدة', 'two numbers typed into one cell'), .75); if (s[i] !== '0') add(s.slice(i), L('رقمان كُتبا في خانة واحدة', 'two numbers typed into one cell'), .75); }
  return [...out.values()];
}

/** How often people kept this kind of correction (Beta prior worth four kept corrections). */
let learn: Record<string, { ok: number; no: number }> = {};
export const setLearning = (l: typeof learn) => { learn = l; };
export const trust = (k: string) => { const l = learn[k]; return l ? (l.ok + 4) / (l.ok + l.no + 4) : 1; };
const get = (r: Row | undefined, f: string) => (Array.isArray(r?.[f]) ? sumArr(r![f]) : N(r?.[f]));
type Ctx = { days: Map<string, Day>; date: string; products: Product[] };

/** The chain from the symptom to the root, as in a 5-Whys sheet. */
const chain = (...a: [string, string, boolean?][]): Why[] => a.map(([q, x, known]) => ({ q, a: x, known: !!known }));
const W = { why: () => L('لماذا؟', 'Why?') };

/**
 * Tries each typing slip on each field that feeds the difference.
 * left(row) is the difference after the change; zero means the slip explains all of it.
 */
function typing(c: Ctx, code: string, row: Row, fields: string[], left: (r: Row) => number | null, symptom: string): Cause[] {
  const out: Cause[] = [];
  const test = (f: string, i: number | null, old: number) => {
    for (const s of slips(old)) {
      const r: Row = { ...row, [f]: i == null ? s.to : (row[f] as Num[]).map((x, j) => (j === i ? s.to : x)) }, l = left(r);
      if (l == null || Math.abs(l) > 1e-6) continue;
      const where = FIELD(f) + (i == null ? '' : L(` رقم ${i + 1}`, ` ${i + 1}`));
      out.push({
        id: `slip:${f}${i ?? ''}:${s.to}`, bone: 'people', proven: true, p: s.weight, title: L(`خطأ كتابة في ${where}: ${s.what}`, `Typing slip in ${where}: ${s.what}`),
        whys: chain([L('ما المشكلة؟', 'What is wrong?'), symptom, true], [W.why(), L(`${where} مسجل ${q(old)}، ولو كان ${q(s.to)} لاختفى الفرق تماماً`, `${where} is recorded as ${q(old)}; with ${q(s.to)} the difference disappears exactly`), true], [W.why(), L(`${s.what} عند الإدخال`, `${s.what} while typing`), true],
          [W.why(), L('أُدخل الرقم يدوياً ولم يُقارن بالورقة بعد الكتابة', 'The figure was typed by hand and not compared with the paper afterwards')], [W.why(), L('لا توجد خطوة تحقق قبل إقفال اليوم', 'There is no check step before the day is closed')]),
        fix: [{ date: c.date, code, f, i, old, val: s.to }], fixText: `${where}: ${q(old)} ← ${q(s.to)}`,
        act: L('قارن بالورقة الأصلية ثم طبّق التصحيح', 'Compare with the original paper, then apply the correction'), prevent: L('أدخل الأرقام بالصوت أو بالكاميرا أو بالنسخ من Excel، وراجع هذه الشاشة قبل إقفال اليوم', 'Enter figures by voice, camera or paste, and look at this screen before closing the day'),
      });
    }
  };
  for (const f of fields) { const v = row[f]; if (Array.isArray(v)) v.forEach((x, i) => { if (!blank(x)) test(f, i, N(x)); }); else if (!blank(v)) test(f, null, N(v)); }
  return out;
}
/** Two trips with the same quantity, and the difference is exactly one of them. */
function doubled(c: Ctx, code: string, row: Row, left: (r: Row) => number | null, symptom: string): Cause[] {
  const out: Cause[] = [];
  for (const f of TRIP_F) {
    const a = (Array.isArray(row[f]) ? row[f] : []) as Num[];
    a.forEach((v, i) => {
      const j = a.findIndex(x => !blank(x) && x === v); if (blank(v) || !v || j === i) return;
      if (left({ ...row, [f]: a.map((x, k) => (k === i ? null : x)) }) !== 0) return;
      out.push({ id: `dup:${f}${i}`, bone: 'method', proven: true, sure: Math.abs(N(v)) >= 20, p: .88, title: L(`رحلة مسجلة مرتين في ${FIELD(f)}`, `A trip recorded twice in ${FIELD(f)}`),
        whys: chain([L('ما المشكلة؟', 'What is wrong?'), symptom, true], [W.why(), L(`الرحلتان ${j + 1} و${i + 1} بالكمية نفسها ${q(v)}، والفرق يساوي إحداهما`, `Trips ${j + 1} and ${i + 1} both have ${q(v)}, and the difference equals one of them`), true], [W.why(), L('سُجل سند التحميل نفسه مرتين', 'The same loading slip was entered twice')], [W.why(), L('لا يُعلَّم السند بعد إدخاله', 'Slips are not marked once entered')], [W.why(), L('لا يوجد رقم سند مرتبط بكل رحلة', 'No slip number is tied to each trip')]),
        fix: [{ date: c.date, code, f, i, old: v, val: null }], fixText: L(`حذف الرحلة ${i + 1} من ${FIELD(f)} (${q(v)})`, `Remove trip ${i + 1} of ${FIELD(f)} (${q(v)})`), act: L('تأكد من سندات التحميل ثم احذف المكرر', 'Check the loading slips, then remove the duplicate'), prevent: L('ختم كل سند عند إدخاله', 'Stamp every slip when it is entered') });
    });
  }
  return out;
}
/** Another SKU has the opposite difference: the quantity was put on the wrong line. */
function misplaced(c: Ctx, me: Product, v: number, f: string, other: (p: Product) => number | null, symptom: string, movable: boolean): Cause[] {
  if (Math.abs(v) < 2) return [];
  const o = c.products.filter(p => p.code !== me.code && other(p) === -v); if (!o.length) return [];
  const oth = o.find(p => p.cat === me.cat) ?? o[0], d = c.days.get(c.date)!, a = d.data[me.code], b = d.data[oth.code];
  return [{ id: `line:${oth.code}`, bone: 'method', proven: true, p: Math.max(.45, .9 - (o.length - 1) * .2 - (oth.cat === me.cat ? 0 : .2)), title: L(`كمية سُجلت على صنف آخر: ${oth.name}`, `Quantity recorded on another SKU: ${oth.name}`),
    whys: chain([L('ما المشكلة؟', 'What is wrong?'), symptom, true], [W.why(), L(`${oth.name} عليه الفرق نفسه بالعكس (${q(-v)})`, `${oth.name} has the same difference the other way (${q(-v)})`), true], [W.why(), L('عُدّت الكمية أو كُتبت في سطر الصنف المجاور أو المشابه', 'The quantity was counted or written on a neighbouring or similar SKU')], [W.why(), L('الصنفان متشابهان في الشكل أو متجاوران في التخزين', 'The two SKUs look alike or are stored side by side')], [W.why(), L('لا توجد لوحات أو باركود يميز مواقع الأصناف', 'Locations are not labelled or scanned')]),
    ...(movable ? { fix: [{ date: c.date, code: me.code, f, old: (a[f] ?? null) as Num, val: N(a[f]) - v }, { date: c.date, code: oth.code, f, old: (b[f] ?? null) as Num, val: N(b[f]) + v }], fixText: L(`نقل ${q(Math.abs(v))} بين ${me.name} و${oth.name} في ${FIELD(f)}`, `Move ${q(Math.abs(v))} between ${me.name} and ${oth.name} in ${FIELD(f)}`) } : {}),
    act: L('أعد عدّ الصنفين معاً ثم طبّق النقل', 'Count both SKUs again together, then apply the move'), prevent: L('سجّل باركود الأصناف واستخدم المسح عند الجرد', 'Record SKU barcodes and scan while counting') }];
}

/** Which of yesterday's movements would explain why the SAP balance does not follow on. */
function unposted(y: Row, v: number, symptom: string): Cause[] {
  const sign: Record<string, 1 | -1> = { ndH: -1, ndS: -1, ndC: -1, iH: -1, iS: -1, iC: -1, lkd: -1, kd: -1, dpt: -1, grn: 1, rg: 1, rd: 1, dep: -1 };
  const e = Object.entries(sign).map(([f, s]) => ({ f: [f], v: s * get(y, f) })).filter(x => x.v), all = [...e];
  for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) all.push({ f: [...e[i].f, ...e[j].f], v: e[i].v + e[j].v });
  // v = SAP today − expected. A missing movement leaves SAP off by minus that movement.
  return all.filter(x => x.v === -v).sort((a, b) => a.f.length - b.f.length).slice(0, 2).map((x, n) => {
    const names = x.f.map(FIELD).join(' + ');
    return { id: `post:${x.f.join('+')}`, bone: 'system' as const, proven: true, p: (x.f.length === 1 ? .9 : .6) - n * .15, title: L(`حركة الأمس لم تُرحّل في SAP: ${names}`, `Yesterday's movement not posted in SAP: ${names}`),
      whys: chain([L('ما المشكلة؟', 'What is wrong?'), symptom, true], [W.why(), L(`الفرق يساوي ${names} ليوم أمس بالضبط (${q(Math.abs(v))})`, `The gap equals yesterday's ${names} exactly (${q(Math.abs(v))})`), true], [W.why(), L('لم يُرحّل المستند في SAP قبل سحب الرصيد', 'The document was not posted in SAP before the balance was taken')], [W.why(), L('سُحب تقرير SAP قبل اكتمال الترحيل', 'The SAP report was taken before posting finished')], [W.why(), L('لا يوجد وقت قطع متفق عليه بين المستودع وفريق SAP', 'The warehouse and the SAP team have no agreed cut-off time')]),
      act: L('رحّل المستند في SAP ثم أدخل الرصيد الجديد', 'Post the document in SAP, then enter the new balance'), prevent: L('اتفقوا على وقت قطع، واسحبوا الرصيد بعده فقط', 'Agree a cut-off time and take the balance only after it') };
  });
}

const maybe = (id: string, bone: Bone, p: number, title: string, act: string, prevent: string, symptom: string, why: string): Cause => ({ id, bone, proven: false, p, title, act, prevent, whys: chain([L('ما المشكلة؟', 'What is wrong?'), symptom, true], [W.why(), title], [W.why(), why], [W.why(), L('لا توجد خطوة في الإجراء تكشف ذلك في وقته', 'No step in the procedure catches it in time')], [W.why(), L('لا يوجد مسؤول محدد عن هذه الخطوة', 'Nobody is named as responsible for that step')]) });
const usual = (kind: Kind, v: number, sym: string): Cause[] => kind === 'ret' ? [
  maybe('r-mix', 'material', .2, L('خلط بين الجيد والتالف عند الفرز', 'Good and damaged mixed while sorting'), L('أعد فرز مرتجع هذا الصنف', 'Sort this SKU’s returns again'), L('منطقة منفصلة للتالف', 'A separate area for damage'), sym, L('لا يوجد مكان منفصل للفرز', 'There is no separate sorting area')),
  maybe('r-late', 'env', .15, L('مرتجع وصل بعد العد', 'Returns arrived after the count'), L('راجع وقت وصول آخر سيارة', 'Check when the last truck arrived'), L('أوقف الاستلام أثناء العد', 'Stop receiving while counting'), sym, L('العد والاستلام في الوقت نفسه', 'Counting and receiving overlap'))]
  : v < 0 ? [
    maybe('loss', 'material', .2, L('تالف أو فاقد لم يُسجل', 'Damage or loss not recorded'), L('افحص منطقة التالف وسجّل الكمية', 'Check the damage area and record it'), L('سجّل التالف لحظة حدوثه', 'Record damage when it happens'), sym, L('يُسجل التالف في نهاية اليوم من الذاكرة', 'Damage is recorded from memory at the end of the day')),
    maybe('issue', 'method', .2, L('صرف خرج بدون سند', 'Goods left without a slip'), L('راجع سندات الخروج مع البوابة', 'Compare exit slips with the gate'), L('لا خروج بدون GatePass', 'Nothing leaves without a GatePass'), sym, L('يُسمح بالتحميل قبل طباعة السند', 'Loading is allowed before the slip is printed')),
    maybe('count', 'measure', .15, L('كميات لم تُعد في موقع آخر', 'Stock in another place was not counted'), L('أعد العد في كل المواقع', 'Count again in every location'), L('قائمة مواقع ثابتة لكل صنف', 'A fixed list of locations per SKU'), sym, L('لا توجد قائمة بمواقع التخزين', 'There is no list of storage places'))] : [
    maybe('grn', 'method', .2, L('استلام لم يُسجل', 'A receipt was not recorded'), L('راجع سندات الاستلام', 'Check the receiving slips'), L('سجّل GRN قبل إنزال البضاعة', 'Record the GRN before unloading'), sym, L('يُسجل الاستلام بعد انتهاء الوردية', 'Receipts are entered after the shift')),
    maybe('ret', 'system', .15, L('مرتجع أو إلغاء لم يُرحّل', 'A return or cancellation was not posted'), L('راجع المستندات الملغاة في SAP', 'Check cancelled documents in SAP'), L('مراجعة يومية للمستندات المفتوحة', 'Review open documents every day'), sym, L('لا يتابع أحد المستندات المفتوحة', 'Nobody follows up open documents')),
    maybe('twice', 'measure', .15, L('كمية عُدّت مرتين', 'Stock was counted twice'), L('أعد العد بشخصين', 'Count again with two people'), L('علّم الطبليات المعدودة', 'Mark counted pallets'), sym, L('لا تُعلَّم الطبليات بعد العد', 'Pallets are not marked after counting'))];

/** Same side of zero again and again is not chance: the process leaks or the standard is wrong. */
export function streak(c: Ctx, code: string, days = 21) {
  const h: number[] = [];
  for (let i = 1; i <= days; i++) { const r = c.days.get(addDays(c.date, -i))?.data[code]; if (r && !blank(r.po) && !blank(r.bo)) h.push(calcSku(r).H); }
  return h;
}

export function problemsOf(c: Ctx): Problem[] {
  const day = c.days.get(c.date); if (!dayHas(day)) return [];
  const prevDay = c.days.get(addDays(c.date, -1)), { rows } = calcDay(day), out: Problem[] = [];
  const H = (p: Product) => { const r = day!.data[p.code]; return r && !blank(r.po) && !blank(r.bo) ? calcSku(r).H : null; };
  const push = (kind: Kind, p: Product, size: number, title: string, causes: Cause[], o: number, detect: number) => {
    for (const x of causes) if (x.proven) x.p = Math.min(.99, x.p * trust(x.id.split(':')[0]));
    const seen = new Set<string>(), list = causes.filter(x => !seen.has(x.id) && seen.add(x.id)).sort((a, b) => b.p - a.p);
    // several exact explanations at once cannot all be right: each becomes less certain
    const top = list[0]?.p ?? 0, n = list.filter(x => x.proven && x.p > top * .6).length; if (n > 1) for (const x of list) if (x.proven) x.p = x.p / (1 + (n - 1) * .35);
    const base = Math.max(1, Math.abs(N(day!.data[p.code]?.bo)) || Math.abs(size)), rel = Math.abs(size) / base, s = Math.max(Math.abs(size) >= 1000 ? 9 : Math.abs(size) >= 100 ? 7 : Math.abs(size) >= 20 ? 4 : 2, rel > .2 ? 6 : 0, kind === 'neg' ? 8 : 0);
    const oc = Math.min(10, 1 + o * 2), v = s * oc * detect; out.push({ id: `${kind}:${p.code}`, kind, p, date: c.date, size, title, causes: list, rpn: { s, o: oc, d: detect, v }, repeats: o });
  };
  for (const { p, r, c: k } of rows) {
    const y = prevDay?.data[p.code], yk = y && calcSku(y);
    /** A shortage of this size could be real even if it looks like a typing slip, so it is never corrected without asking. */
    const real = () => { let n = 0, s = 0; for (let i = 1; i <= 21; i++) { const k = c.days.get(addDays(c.date, -i))?.data[p.code]; if (k && !blank(k.po) && !blank(k.bo) && N(k.po) !== N(k.bo)) { n++; s += Math.abs(N(k.po) - N(k.bo)); } } return Math.max(100, Math.abs(N(y?.bo)) * .08, n ? s / n * 4 : 0); };
    // 1. counted stock does not match the SAP book
    const h = H(p);
    if (h) {
      const sym = L(`الجرد الفعلي ${h > 0 ? 'يزيد' : 'ينقص'} عن SAP بمقدار ${q(Math.abs(h))}`, `The count is ${q(Math.abs(h))} ${h > 0 ? 'above' : 'below'} SAP`), hist = streak(c, p.code), same = hist.filter(x => x && Math.sign(x) === Math.sign(h)).length, causes: Cause[] = [];
      const left = (x: Row) => N(x.po) - N(x.bo);
      causes.push(...typing(c, p.code, r, ['po', 'bo'], left, sym).map(x => {                      // a slip must also agree with yesterday's closing when that is known
        const f = x.fix![0], ref = f.f === 'po' ? yk?.P : yk?.O; return ref == null || !yk || !dayHas(prevDay) || blank(y?.[f.f]) ? x : { ...x, sure: N(f.val) === ref && Math.abs(N(f.old) - ref) > real(), p: N(f.val) === ref ? Math.min(.98, x.p + .08) : N(f.old) === ref ? x.p * .3 : x.p };
      }));
      causes.push(...misplaced(c, p, h, 'po', H, sym, true));
      if (y && yk && !blank(r.bo) && N(r.bo) !== yk.O && N(r.po) === yk.P) causes.push(...unposted(y, N(r.bo) - yk.O, sym));
      if (hist.length >= 4 && same >= Math.max(3, hist.length * .6)) {
        const avg = hist.reduce((a, b) => a + b, 0) / hist.length;
        causes.push({ id: 'chronic', bone: 'method', proven: true, p: .7, title: L(`خلل متكرر في العملية: الاتجاه نفسه في ${same} من آخر ${hist.length} جرد`, `A repeating process fault: same direction in ${same} of the last ${hist.length} counts`),
          whys: chain([L('ما المشكلة؟', 'What is wrong?'), sym, true], [W.why(), L(`الفرق يتكرر بالاتجاه نفسه، ومتوسطه ${q(Math.round(avg))} كل جرد`, `The difference keeps the same direction, ${q(Math.round(avg))} on average`), true], [W.why(), h < 0 ? L('كمية تخرج أو تتلف باستمرار دون تسجيل', 'Stock keeps leaving or spoiling without a record') : L('كمية تدخل باستمرار دون تسجيل، أو معامل وحدة خاطئ', 'Stock keeps arriving without a record, or a unit factor is wrong')], [W.why(), L('تصحيح الرقم كل مرة يخفي السبب ولا يزيله', 'Correcting the figure each time hides the cause')], [W.why(), L('لا يوجد مسؤول محدد يتابع السبب حتى إغلاقه', 'Nobody owns the cause until it is closed')]),
          act: L('راقب حركة هذا الصنف وردية كاملة، من الاستلام حتى الخروج', 'Follow this SKU for a whole shift, from receipt to exit'), prevent: L('جرد يومي لهذا الصنف حتى يبقى الفرق صفراً أسبوعاً', 'Count this SKU daily until the difference stays zero for a week') });
      }
      push('count', p, h, L(`فرق جرد ${q(h)}`, `Count variance ${q(h)}`), [...causes, ...usual('count', h, sym)], same, 4);
    }
    // 2. more went out than was there
    if (k.P < 0 && !(h && Math.abs(h) >= Math.abs(k.P))) {
      const sym = L(`الرصيد الفعلي الختامي ${q(k.P)} تحت الصفر`, `Closing physical stock is ${q(k.P)}, below zero`), causes: Cause[] = [];
      if (blank(r.po) && yk && dayHas(prevDay) && !blank(y!.po)) {
        const val = blank(y!.np) ? yk.P : N(y!.np); if (val + k.P >= 0) causes.push({ id: 'open', bone: 'method', proven: true, sure: !blank(r.bo) && N(r.bo) === yk.O, p: .95, title: L('لم يُسجل جرد الافتتاح', 'The opening count is missing'),
          whys: chain([L('ما المشكلة؟', 'What is wrong?'), sym, true], [W.why(), L('خانة الجرد الفعلي فارغة، فحُسب الافتتاح صفراً', 'The opening count is empty, so it was taken as zero'), true], [W.why(), L(`إقفال الأمس كان ${q(val)} ولم يُرحّل لليوم`, `Yesterday closed at ${q(val)} and was not carried over`), true], [W.why(), L('بدأ إدخال الصرف قبل الافتتاح', 'Issues were entered before the opening')], [W.why(), L('لا يوجد ترتيب ثابت لخطوات اليوم', 'The day has no fixed order of steps')]),
          fix: [{ date: c.date, code: p.code, f: 'po', old: null, val }], fixText: L(`ترحيل إقفال الأمس ${q(val)} كافتتاح`, `Carry yesterday's closing ${q(val)} into opening`), act: L('رحّل الإقفال ثم جرد الصنف للتأكد', 'Carry it over, then count to confirm'), prevent: L('ابدأ كل يوم بترحيل إقفال الأمس', "Start each day by carrying yesterday's closing") });
      }
      for (const x of typing(c, p.code, r, ['po', 'grn', 'ndH', 'ndS', 'ndC', 'iH', 'iS', 'iC', 'lkd', 'kd', 'dpt', 'dep'], z => { const e = calcSku(z).P; return e >= 0 && e <= Math.max(50, Math.abs(k.P) * .5) ? 0 : 1; }, sym)) if (/صفر|zero/.test(x.title)) causes.push({ ...x, p: .5, proven: false, fix: undefined, fixText: undefined, whys: x.whys.map(w => ({ ...w, known: false })), act: L(`راجع: ${x.fixText}`, `Check: ${x.fixText}`) });
      causes.push(maybe('nogrn', 'method', .45, L('استلام لم يُسجل', 'A receipt was not recorded'), L(`ابحث عن سند استلام بكمية ${q(-k.P)} أو أكثر`, `Look for a receiving slip of ${q(-k.P)} or more`), L('سجّل GRN قبل الصرف منه', 'Record the GRN before issuing from it'), sym, L('صُرفت البضاعة مباشرة بعد إنزالها', 'The goods were issued straight after unloading')));
      push('neg', p, k.P, L(`رصيد سالب ${q(k.P)}`, `Negative stock ${q(k.P)}`), causes, 0, 3);
    }
    // 3. the return papers disagree with each other
    const rv = ([['rp', k.vPhys], ['rm', k.vMorn], ['rn', k.vNight], ['rf', k.vFs == null ? null : -k.vFs]] as [string, number | null][]).filter(x => x[1]);
    if (rv.length) {
      const [f, v] = [...rv].sort((a, b) => Math.abs(b[1]!) - Math.abs(a[1]!))[0], sym = L(`${FIELD(f)} يختلف عن GatePass بمقدار ${q(v)}`, `${FIELD(f)} differs from the GatePass by ${q(v)}`);
      const gap = (z: Row) => { const e = calcSku(z); return [e.vPhys, e.vMorn, e.vNight, e.vFs].reduce((a: number, x) => a + Math.abs(N(x)), 0); }, causes: Cause[] = typing(c, p.code, r, ['rg', 'rd', 'rp', 'rm', 'rn', 'rf'], gap, sym);
      if (N(r.rd) && N(r.rg) && f !== 'rp' && v === N(r.rd)) causes.push({ id: 'dmg', bone: 'measure', proven: true, p: .85, title: L('العد شمل التالف مع الجيد', 'The count included damaged goods'), whys: chain([L('ما المشكلة؟', 'What is wrong?'), sym, true], [W.why(), L(`الفرق يساوي التالف بالضبط (${q(r.rd)})`, `The difference equals the damage exactly (${q(r.rd)})`), true], [W.why(), L('عُدّ المرتجع قبل فصل التالف', 'Returns were counted before the damage was separated')], [W.why(), L('لا يوجد مكان منفصل للتالف', 'There is no separate place for damage')]), fix: [{ date: c.date, code: p.code, f, old: (r[f] ?? null) as Num, val: N(r[f]) - v! }], fixText: L(`${FIELD(f)} بدون التالف: ${q(N(r[f]) - v!)}`, `${FIELD(f)} without damage: ${q(N(r[f]) - v!)}`), act: L('افصل التالف ثم أعد العد', 'Separate the damage, then count again'), prevent: L('افصل التالف عند باب الاستلام', 'Separate damage at the receiving door') });
      if (N(r.rd) && f === 'rp' && v === -N(r.rd)) causes.push({ id: 'dmg2', bone: 'measure', proven: true, p: .85, title: L('العد لم يشمل التالف', 'The count left out the damage'), whys: chain([L('ما المشكلة؟', 'What is wrong?'), sym, true], [W.why(), L(`النقص يساوي التالف بالضبط (${q(r.rd)})`, `The shortage equals the damage exactly (${q(r.rd)})`), true], [W.why(), L('عُدّ الجيد فقط', 'Only good returns were counted')], [W.why(), L('تعريف «الفعلي» غير واضح للعاد', 'The counter was not told that “physical” includes damage')]), fix: [{ date: c.date, code: p.code, f: 'rp', old: r.rp as Num, val: N(r.rp) + N(r.rd) }], fixText: L(`إضافة التالف إلى الفعلي: ${q(N(r.rp) + N(r.rd))}`, `Add the damage to physical: ${q(N(r.rp) + N(r.rd))}`), act: L('تأكد أن التالف موجود فعلاً', 'Confirm the damaged goods are there'), prevent: L('اكتب «الفعلي = جيد + تالف» على نموذج العد', 'Print “physical = good + damage” on the count form') });
      if (rv.length > 1 && rv.every(x => x[1] === v)) causes.push({ id: 'gp', bone: 'people', proven: true, sure: rv.length > 2, p: rv.length > 2 ? .92 : .8, title: L('GatePass هو الخاطئ: كل العدّات متفقة', 'The GatePass is wrong: all counts agree'), whys: chain([L('ما المشكلة؟', 'What is wrong?'), sym, true], [W.why(), L(`${rv.length} مصادر متفقة وتختلف كلها عن GatePass بالرقم نفسه`, `${rv.length} sources agree and all differ from the GatePass by the same amount`), true], [W.why(), L('كُتب GatePass من تقدير السائق لا من عدّ', 'The GatePass was written from the driver’s estimate, not a count')], [W.why(), L('لا يُعد المرتجع عند البوابة', 'Returns are not counted at the gate')]), fix: [{ date: c.date, code: p.code, f: 'rg', old: (r.rg ?? null) as Num, val: N(r.rg) + v! }], fixText: L(`GatePass الجيد: ${q(r.rg)} ← ${q(N(r.rg) + v!)}`, `GatePass good: ${q(r.rg)} → ${q(N(r.rg) + v!)}`), act: L('صحّح السند مع البوابة', 'Correct the slip with the gate'), prevent: L('عدّ مشترك عند البوابة وتوقيع السائق', 'Count together at the gate and have the driver sign') });
      push('ret', p, v!, L(`فرق مرتجع ${q(v)}`, `Return variance ${q(v)}`), [...causes, ...usual('ret', v!, sym)], 0, 5);
    }
    // 4. today's opening does not continue from yesterday's closing
    if (yk && dayHas(prevDay) && !blank(y!.bo) && !blank(r.bo) && N(r.bo) !== yk.O && !h) {
      const v = N(r.bo) - yk.O, sym = L(`افتتاح SAP ${q(r.bo)} لا يكمل إقفال الأمس ${q(yk.O)}`, `SAP opens at ${q(r.bo)} but yesterday closed at ${q(yk.O)}`);
      const causes = [...typing(c, p.code, r, ['bo'], z => N(z.bo) - yk.O, sym), ...unposted(y!, v, sym)];
      causes.push(maybe('late', 'system', .25, L('حركة على SAP لا توجد هنا', 'A movement in SAP that is missing here'), L('قارن حركات الصنف في SAP (MB51) مع إدخال الأمس', 'Compare the SKU’s SAP movements (MB51) with yesterday’s entry'), L('اسحب حركة SAP مع الرصيد كل يوم', 'Take the SAP movements with the balance every day'), sym, L('رُحّلت الحركة بعد إقفال اليوم', 'It was posted after the day was closed')));
      push('flow', p, v, L(`انقطاع بين يومين ${q(v)}`, `Break between two days ${q(v)}`), causes, 0, 7);
    }
    // 5. the next-day book entered here does not match the computed closing
    if (k.bookVar) {
      const v = k.bookVar, sym = L(`دفتري الغد يختلف عن الإقفال المحسوب بمقدار ${q(v)}`, `The next-day book differs from the computed closing by ${q(v)}`), left = (z: Row) => calcSku(z).bookVar;
      const causes = [...typing(c, p.code, r, ['nb', 'grn', 'ndH', 'ndS', 'ndC', 'iH', 'iS', 'iC', 'lkd', 'kd', 'dpt', 'dep'], left, sym), ...doubled(c, p.code, r, left, sym), ...unposted(r, v, sym).map(x => ({ ...x, title: x.title.replace('حركة الأمس', 'حركة اليوم').replace("Yesterday's", "Today's"), whys: x.whys.map(w => ({ ...w, a: w.a.replace('ليوم أمس', 'لهذا اليوم').replace("yesterday's", "today's") })) }))];
      causes.push(maybe('open-doc', 'system', .25, L('مستند مفتوح في SAP', 'An open document in SAP'), L('راجع المستندات المفتوحة لهذا الصنف', 'Check this SKU’s open documents'), L('أغلق المستندات قبل سحب الرصيد', 'Close documents before taking the balance'), sym, L('سُحب الرصيد قبل اكتمال الترحيل', 'The balance was taken before posting finished')));
      push('book', p, v, L(`فرق دفتري الغد ${q(v)}`, `Next-day book variance ${q(v)}`), causes, 0, 5);
    }
  }
  return out.sort((a, b) => b.rpn.v - a.rpn.v || Math.abs(b.size) - Math.abs(a.size));
}

/** Causes that explain most of the lost quantity first (Pareto), over the last days. */
export function pareto(days: Map<string, Day>, products: Product[], to: string, n = 30) {
  const by = new Map<string, { title: string; size: number; times: number; bone: Bone }>(), sku = new Map<string, number>(); let total = 0, count = 0;
  for (let i = 0; i < n; i++) for (const x of problemsOf({ days, products, date: addDays(to, -i) })) {
    const c = x.causes[0], k = c?.proven ? c.id.split(':')[0] : 'open', t = TYPES()[k] ?? TYPES().open, e = by.get(k) ?? { title: t, size: 0, times: 0, bone: c?.bone ?? 'method' };
    e.size += Math.abs(x.size); e.times++; by.set(k, e); total += Math.abs(x.size); count++; sku.set(x.p.name, (sku.get(x.p.name) ?? 0) + Math.abs(x.size));
  }
  let run = 0; const causes = [...by].map(([k, e]) => ({ k, ...e })).sort((a, b) => b.size - a.size).map(e => ({ ...e, cum: total ? (run += e.size) / total : 0 }));
  return { causes, total, count, skus: [...sku].sort((a, b) => b[1] - a[1]).slice(0, 8) };
}
export const TYPES = (): Record<string, string> => ({ slip: L('أخطاء كتابة', 'Typing slips'), dup: L('تسجيل مكرر', 'Recorded twice'), line: L('كمية على صنف آخر', 'Wrong SKU'), post: L('حركات لم تُرحّل في SAP', 'Not posted in SAP'), chronic: L('خلل متكرر في العملية', 'Repeating process fault'), open: L('سبب لم يُثبت بعد', 'Cause not proven yet'), dmg: L('التالف في العد', 'Damage in the count'), dmg2: L('التالف في العد', 'Damage in the count'), gp: L('GatePass خاطئ', 'Wrong GatePass') });
/** Several explanations fit the figures equally well, so only the paper can decide between them. */
export const rivals = (x: Problem) => x.causes.filter(c => c.proven && c.p > x.causes[0].p * .6).length > 1;
/** Sure enough to correct without asking: explains all of it, a second independent figure agrees, and nothing else comes close. */
export const certain = (x: Problem) => { const [a, b] = x.causes; return !!a?.fix && a.proven && !!a.sure && a.p >= .85 && (!b?.proven || b.p < a.p * .6); };
/** What was tried on the figures and did not fit. */
export function tested(x: Problem): { bone: Bone; title: string }[] {
  const has = (k: string) => x.causes.some(c => c.id.split(':')[0] === k), t: [string, Bone, string][] = [['slip', 'people', L('خطأ كتابة', 'Typing slip')]];
  if (x.kind === 'count') t.push(['line', 'method', L('كمية على صنف آخر', 'Quantity on another SKU')], ['chronic', 'method', L('نمط متكرر', 'Repeating pattern')], ['post', 'system', L('حركة غير مرحّلة', 'Unposted movement')]);
  if (x.kind === 'book') t.push(['dup', 'method', L('رحلة مكررة', 'Trip recorded twice')], ['post', 'system', L('حركة غير مرحّلة', 'Unposted movement')]);
  if (x.kind === 'flow') t.push(['post', 'system', L('حركة غير مرحّلة', 'Unposted movement')]);
  if (x.kind === 'neg') t.push(['open', 'method', L('افتتاح ناقص', 'Missing opening')]);
  if (x.kind === 'ret') t.push(['gp', 'people', L('خطأ في GatePass', 'Wrong GatePass')], ['dmg', 'measure', L('التالف ضمن العد', 'Damage in the count')]);
  return t.filter(([k]) => !has(k) && !(k === 'dmg' && has('dmg2'))).map(([, bone, title]) => ({ bone, title }));
}
