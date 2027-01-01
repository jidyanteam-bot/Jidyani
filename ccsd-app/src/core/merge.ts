/* Field-level merge: every value carries its own edit time and the newest wins. Trips (LKD/KD/DEPOT)
   are merged trip by trip, so two people filling different trips of one SKU never overwrite each other. */
import type { Day, Num, Row } from './types';

/** Writes one value into an immutable day and returns the new day. */
export function setCell(day: Day, code: string, f: string, i: number | null | undefined, v: Num | Num[], ts = Date.now()): Day {
  const row: Row = { ...day.data[code] }, t = { ...day.ts?.[code] };
  if (i != null) {
    const cur = row[f], a: Num[] = Array.isArray(cur) ? cur.slice() : Array(10).fill(null);
    const base = t[f] ?? 0;
    const ages = a.map((_, j) => slotTs(t, f, j, base));                            // freeze the age of the other trips
    ages.forEach((x, j) => { t[`${f}.${j}`] = x; });
    a[i] = v as Num; row[f] = a; t[`${f}.${i}`] = ts;
  } else {
    row[f] = v;
    for (const k of Object.keys(t)) if (k.startsWith(f + '.')) delete t[k];
  }
  t[f] = ts;
  return { ...day, data: { ...day.data, [code]: row }, ts: { ...day.ts, [code]: t } };
}
/** Edit time of one trip. When the whole field is newer than every trip, v1 wrote it as a block. */
function slotTs(t: Record<string, number>, f: string, j: number, fallback: number) {
  const whole = t[f] ?? fallback;
  let max = -1;
  for (const k in t) if (k.startsWith(f + '.')) max = Math.max(max, t[k]);
  return max >= 0 && whole <= max ? t[`${f}.${j}`] ?? 0 : whole;
}

export function mergeDay(a: Day | null | undefined, b: Day | null | undefined): Day {
  if (!a) return b!;
  if (!b) return a;
  const au = a.updatedAt || 0, bu = b.updatedAt || 0;
  const out: Day = { date: a.date, data: {}, ts: {}, updatedAt: Math.max(au, bu), updatedBy: au >= bu ? a.updatedBy : b.updatedBy };
  for (const c of new Set([...Object.keys(a.data || {}), ...Object.keys(b.data || {})])) {
    const ra = a.data?.[c] ?? {}, rb = b.data?.[c] ?? {}, ta = a.ts?.[c] ?? {}, tb = b.ts?.[c] ?? {};
    const r: Row = {}, t: Record<string, number> = {};
    for (const f of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
      const inA = f in ra, inB = f in rb, x = inA ? ta[f] ?? au : -1, y = inB ? tb[f] ?? bu : -1;
      const va = ra[f], vb = rb[f];
      if (inA && inB && (Array.isArray(va) || Array.isArray(vb))) {
        const A = Array.isArray(va) ? va : [], B = Array.isArray(vb) ? vb : [], n = Math.max(A.length, B.length, 10);
        const m: Num[] = [];
        for (let j = 0; j < n; j++) {
          const p = slotTs(ta, f, j, au), q = slotTs(tb, f, j, bu);
          m.push((q > p ? B[j] : A[j]) ?? null); t[`${f}.${j}`] = Math.max(p, q);
        }
        r[f] = m; t[f] = Math.max(x, y);
      } else {
        const src = y > x ? tb : ta;
        r[f] = y > x ? vb : va; t[f] = Math.max(x, y);
        for (const k in src) if (k.startsWith(f + '.')) t[k] = src[k];
      }
    }
    out.data[c] = r; out.ts[c] = t;
  }
  return out;
}
