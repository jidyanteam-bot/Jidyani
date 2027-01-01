/* Spoken Arabic numbers to figures. Deliberately strict: anything that is not clearly one number is refused,
   because asking again costs a second and a wrong stock figure costs a recount. */
import { latinDigits } from './util';

const clean = (s: string) => latinDigits(s).replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ئ/g, 'ي').replace(/(\d)[,٬](?=\d{3})/g, '$1').replace(/[.؟?!،,:؛](?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
const table = (o: Record<number, string>) => new Map(Object.entries(o).flatMap(([n, w]) => w.split(' ').map(x => [x, +n] as const)));
const ONE = table({ 0: 'صفر الصفر زيرو', 1: 'واحد واحده', 2: 'اثنان اثنين اتنين تنين اثنتان اثنتين', 3: 'ثلاثه ثلاث تلاته تلات ثلاثا', 4: 'اربعه اربع', 5: 'خمسه خمس', 6: 'سته ست', 7: 'سبعه سبع', 8: 'ثمانيه ثماني ثمان تمانيه تماني تمنيه تمان', 9: 'تسعه تسع', 10: 'عشره عشر' });
const TEEN = table({ 11: 'احدعشر احداعشر احدعش حداشر', 12: 'اثناعشر اثنيعشر اثنعشر اثنعش اتناشر', 13: 'ثلاثهعشر ثلاثعشر ثلطعش تلتاشر', 14: 'اربعهعشر اربععشر اربعطعش اربعتاشر', 15: 'خمسهعشر خمسعشر خمسطعش خمستاشر', 16: 'ستهعشر ستعشر سطعش ستاشر', 17: 'سبعهعشر سبععشر سبعطعش سبعتاشر', 18: 'ثمانيهعشر ثمانيعشر ثمانعشر ثمنطعش تمنتاشر', 19: 'تسعهعشر تسععشر تسعطعش تسعتاشر' });
const TEN = table({ 20: 'عشرون عشرين', 30: 'ثلاثون ثلاثين تلاتين', 40: 'اربعون اربعين', 50: 'خمسون خمسين', 60: 'ستون ستين', 70: 'سبعون سبعين', 80: 'ثمانون ثمانين تمانين', 90: 'تسعون تسعين' });
const HUND = 'ميه|مايه|مءه|مييه|ميات|مييات', hundred = new RegExp(`^(${HUND})$`), joined = new RegExp(`^(.+?)(${HUND})$`);
const TWOH = /^(ميتان|ميتين|مايتان|مايتين|مءتان|مءتين)$/, THOU = /^(الف|الفا|الاف|الالف)$/, TWOT = /^(الفان|الفين)$/;
const FILL = /^(كرتون|كرتونه|كراتين|كرتونا|صندوق|صناديق|حبه|حبات|قطعه|قطع|كيس|اكياس|طبليه|العدد|عدد|الكميه)$/;

/** One reading to a number; null when it is not clearly a number. */
export function spokenNumber(text: string): number | null {
  const s = clean(text); if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return +s;
  let neg = false, w = s.split(' ').filter(x => !FILL.test(x));
  if (/^(سالب|ناقص)$/.test(w[0] ?? '')) { neg = true; w = w.slice(1); }
  if (!w.length) return null;
  // "و" is written alone or glued to the next word; a word is only cut when what remains is a number word
  const known = (x: string) => /^\d+$/.test(x) || ONE.has(x) || TEEN.has(x) || TEN.has(x) || hundred.test(x) || TWOH.test(x) || THOU.test(x) || TWOT.test(x) || (joined.test(x) && ONE.has(joined.exec(x)![1]));
  const t: { w: string; and: boolean }[] = []; let and = false;
  for (const x of w) { if (x === 'و') { and = true; continue; } const cut = !known(x) && x[0] === 'و'; t.push({ w: cut ? x.slice(1) : x, and: and || cut }); and = false; }
  if (and) return null;
  let total = 0, part = 0, last = Infinity, i = 0, any = false;                // "last": each piece must be smaller than the one before
  const add = (n: number, size: number, needAnd = true) => { if (size >= last || (any && needAnd && !t[i].and)) return false; part += n; last = size; any = true; return true; };
  for (; i < t.length; i++) {
    const x = t[i].w, next = t[i + 1];
    if (THOU.test(x)) {                                                          // "خمسة آلاف", "ألف"
      if (total) return null; if (any && t[i].and) return null;
      total = (any ? part : 1) * 1000; part = 0; last = 1000; any = true; continue;
    }
    if (TWOT.test(x)) { if (any) return null; total = 2000; last = 1000; any = true; continue; }
    if (/^\d+$/.test(x)) { const n = +x; if (!add(n, n >= 1000 ? 1e6 : n >= 100 ? 1000 : n >= 10 ? 100 : 10)) return null; if (n >= 100) last = 100; continue; }
    if (TWOH.test(x)) { if (!add(200, 101)) return null; last = 100; continue; }
    if (hundred.test(x)) { if (!add(100, 101)) return null; last = 100; continue; }
    const j = joined.exec(x);
    if (j && !ONE.has(x)) { const n = ONE.get(j[1]); if (n == null || n < 3 || n > 9 || !add(n * 100, 101)) return null; last = 100; continue; }
    if (TEEN.has(x)) { if (!add(TEEN.get(x)!, 99)) return null; last = 1; continue; }
    if (TEN.has(x)) { if (!add(TEN.get(x)!, 50)) return null; last = 1; continue; }
    const teenTwo = /^(احد|احدي|اثنا|اثني|اثنان|اثنين|اتنا)$/.test(x) || (ONE.has(x) && ONE.get(x)! >= 3 && ONE.get(x)! <= 9);
    if (teenTwo && next && !next.and && /^(عشر|عشره)$/.test(next.w)) { const n = x.startsWith('احد') ? 1 : ONE.get(x) ?? 2; if (!add(10 + n, 99)) return null; last = 1; i++; continue; }
    const n = ONE.get(x); if (n == null) return null;
    if (next && !next.and && hundred.test(next.w) && n >= 3 && n <= 9) { if (!add(n * 100, 101)) return null; last = 100; i++; continue; }
    // units come before tens in Arabic: "خمسة وعشرون"
    if (n > 0 && n < 10 && next?.and && TEN.has(next.w)) { if (!add(n + TEN.get(next.w)!, 99)) return null; last = 1; i++; continue; }
    if (n === 0 && t.length > 1) return null;
    if (!add(n, 9.5)) return null; last = 1;
  }
  return any ? (neg ? -1 : 1) * (total + part) : null;
}

export type Heard = { n: number; sure: boolean } | { cmd: 'next' | 'back' | 'clear' | 'undo' | 'stop' } | null;
const CMD: [RegExp, 'next' | 'back' | 'clear' | 'undo' | 'stop'][] = [[/^(التالي|تالي|بعده|اللي بعده|تخطي|تجاوز|تخط)$/, 'next'], [/^(السابق|رجوع|ارجع|قبله|اللي قبله)$/, 'back'], [/^(امسح|مسح|احذف|حذف)$/, 'clear'], [/^(تراجع|غلط|خطا)$/, 'undo'], [/^(توقف|ايقاف|انهاء|خلاص|انتهيت)$/, 'stop']];
/** Several readings of one utterance: the number most of them agree on. Two that disagree equally are refused. */
export function understand(readings: string[]): Heard {
  const votes = new Map<number, number>();
  for (const r of readings) { const c = CMD.find(([re]) => re.test(clean(r))); if (c) return { cmd: c[1] }; const n = spokenNumber(r); if (n != null) votes.set(n, (votes.get(n) ?? 0) + 1); }
  const v = [...votes].sort((a, b) => b[1] - a[1]);
  if (!v.length || (v[1] && v[1][1] === v[0][1])) return null;
  return { n: v[0][0], sure: v.length === 1 };
}
