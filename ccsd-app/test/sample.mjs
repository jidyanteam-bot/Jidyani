// Deterministic sample data for end-to-end tests and screenshots (not shipped in the app).
import fs from 'node:fs';
const seed = JSON.parse(fs.readFileSync(new URL('../src/core/seed.json', import.meta.url)));
export function sample(end, n = 75) {
  let s = 42; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, R = Math.round, P = seed.products, stock = {}, days = [];
  const base = Object.fromEntries(P.map((p, i) => [p.code, [900, 1900, 1500, 420, 60, 1100, 80, 110, 2600, 900, 1250, 820, 480, 60, 130, 40, 25, 12, 360, 0, 0, 22, 90, 4, 3, 5, 0, 26, 44, 40, 9, 6, 5, 3, 8][i]]));
  for (const p of P) stock[p.code] = base[p.code] * 6;
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(end + 'T12:00'); d.setDate(d.getDate() - i); const date = d.toISOString().slice(0, 10), wd = d.getDay(), k = wd === 5 ? .35 : wd === 4 ? 1.3 : 1, data = {};
    for (const p of P) {
      const b = base[p.code], q = R(b * k * (.75 + r() * .5)), c = p.code, open = stock[c], miss = r() < .06 ? -R(r() * 30) : 0;
      const low = b && open < b * (c === 'CC13' || c === 'CC23' ? .2 : 3), grn = low ? R(b * 5) : 0, load = R(q * .9), rg = R(load * (.08 + r() * .1)), rd = r() < .2 ? R(r() * 8) : 0;
      const o = { bo: open, po: Math.max(0, open + miss), ndH: R(q * .3), ndS: R(q * .2), ndC: R(q * .25), iH: R(q * .05), iC: R(q * .05), lkd: [R(q * .08), R(q * .04), ...Array(8).fill(null)], ilo: load, grn: grn || null, rg, rd, rp: rg + rd - (r() < .1 ? 2 : 0), rf: rg, rm: rg - (r() < .08 ? 3 : 0), rn: rg };
      data[c] = o; stock[c] = o.po - o.ndH - o.ndS - o.ndC - o.iH - o.iC - o.lkd[0] - o.lkd[1] + grn + rg + rd;
      if (i > 0 || r() < .5) { o.np = stock[c]; o.nb = stock[c] - miss; }
    }
    data.__g5 = { fcp: 8244, fcs: 7801, ecp: 8184, ecs: 11987, erg: 1327, ers: 1327 };
    days.push({ date, data, ts: {}, updatedAt: d.getTime() - 864e5, updatedBy: 'samer' });
  }
  return { app: 'ccsd_stock', v: 2, products: P, days, months: [], users: [], trash: [] };
}
