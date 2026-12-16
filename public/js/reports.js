'use strict';
/* ================= Reports engine ================= */
const REPORT_TYPES = {
  admin: ['summary', 'marketers', 'coupons', 'sales', 'campaigns', 'platforms', 'payouts', 'customers'],
  marketer: ['summary', 'coupons', 'sales', 'payouts']
};
const RICON = { summary: 'chart', marketers: 'users', coupons: 'ticket', sales: 'calendar', campaigns: 'megaphone', platforms: 'globe', payouts: 'wallet', customers: 'user' };
const FMT = { money: v => fmtMoney(v), num: v => fmtNum(v), pct: v => fmtPct(v), text: v => esc(v ?? '—'), date: v => fmtDate(v), x: v => (+v || 0).toFixed(2) + 'x' };
const col = (l, f = 'text') => ({ l, f });

function reportFilter() {
  const mid = isAdmin() ? (S.ui.rMarketer || '') : S.user.id;
  return mid ? { marketerId: mid } : {};
}

function buildReport(type, range) {
  const filter = reportFilter();
  const orders = ordersOf({ ...filter, range });
  const R = { kpis: [], tables: [], chart: null };
  const pr = range.key === 'all' ? null : prevRange(range);
  const scopeMs = filter.marketerId ? [byId('users', filter.marketerId)].filter(Boolean) : marketers();

  if (type === 'summary') {
    const s = stats(orders), p = pr ? stats(ordersOf({ ...filter, range: pr })) : null;
    const nc = S.data.customers.filter(c => inRange(c.createdAt, range) && (!filter.marketerId || c.marketerId === filter.marketerId)).length;
    const ncp = pr ? S.data.customers.filter(c => inRange(c.createdAt, pr) && (!filter.marketerId || c.marketerId === filter.marketerId)).length : 0;
    const rows = [
      ['grossSales', s.gross, p?.gross, 'money'], ['discounts', s.discount, p?.discount, 'money'], ['netSales', s.net, p?.net, 'money'],
      ['commissions', s.commission, p?.commission, 'money'], ['netProfit', s.profit, p?.profit, 'money'], ['orders', s.count, p?.count, 'num'],
      ['aov', s.aov, p?.aov, 'money'], ['uniqueCustomers', s.customers, p?.customers, 'num'], ['newCustomers', nc, pr ? ncp : null, 'num'],
      ['refundRate', s.refundRate, p?.refundRate, 'pct'], ['pendingAmount', s.pendingAmount, p?.pendingAmount, 'money']
    ];
    if (!filter.marketerId) rows.push(['couponShare', s.couponShare, p?.couponShare, 'pct']);
    const isM = !isAdmin();
    const pick = isM ? ['netSales', 'commissions', 'orders', 'uniqueCustomers', 'aov', 'discounts', 'newCustomers', 'refundRate'] : ['netSales', 'netProfit', 'commissions', 'discounts', 'orders', 'aov', 'newCustomers', isM ? 'refundRate' : (filter.marketerId ? 'refundRate' : 'couponShare')];
    R.kpis = pick.map(k => { const r = rows.find(x => x[0] === k); return { l: t(isM && k === 'commissions' ? 'myCommission' : k), v: FMT[r[3]](r[1]), d: p && r[2] != null ? delta(r[1], r[2]) : null }; });
    R.tables.push({ title: t('overview'), cols: [col(t('metric')), col(t('current'), 'raw'), col(t('previous'), 'raw'), col(t('change'), 'pct')],
      rows: rows.map(r => [t(r[0]), { d: FMT[r[3]](r[1]), v: round2(r[1]) }, { d: r[2] == null ? '—' : FMT[r[3]](r[2]), v: r[2] == null ? '' : round2(r[2]) }, r[2] == null ? null : round2(delta(r[1], r[2]))]) });
    const st = ['completed', 'pending', 'refunded'].map(k => { const os = orders.filter(o => o.status === k); return [t('st_' + k), os.length, round2(sum(os, 'total'))]; });
    R.tables.push({ title: t('byStatus'), cols: [col(t('status')), col(t('orders'), 'num'), col(t('amount'), 'money')], rows: st });
    const ch = {}; orders.filter(o => o.status === 'completed').forEach(o => { const k = o.channel || 'online'; ch[k] = ch[k] || [0, 0]; ch[k][0]++; ch[k][1] += o.total; });
    R.tables.push({ title: t('byChannel'), cols: [col(t('channel')), col(t('orders'), 'num'), col(t('netSales'), 'money'), col(t('shareCol'), 'pct')],
      rows: Object.entries(ch).sort((a, b) => b[1][1] - a[1][1]).map(([k, v]) => [t('ch_' + k), v[0], round2(v[1]), s.net ? round2(v[1] / s.net * 100) : 0]) });
    const td = trendData(range, filter);
    R.chart = c => mkChart(c, 'line', { labels: td.labels, datasets: [lineDS(t('netSales'), td.net, cssVar('--primary-text'), c), lineDS(t('commissions'), td.comm, cssVar('--accent'), c, false)] }, { legend: true });
  }

  else if (type === 'marketers') {
    const tot = stats(orders);
    const rows = marketers().map(m => { const s = stats(orders.filter(o => o.marketerId === m.id)); return { m, s, nc: S.data.customers.filter(c => c.marketerId === m.id && inRange(c.createdAt, range)).length }; })
      .sort((a, b) => b.s.net - a.s.net);
    const active = rows.filter(r => r.s.count > 0);
    R.kpis = [
      { l: t('activeMarketers'), v: fmtNum(active.length) + ' / ' + fmtNum(rows.length) },
      { l: t('marketerSales'), v: fmtMoney(sum(rows, r => r.s.net), true) },
      { l: t('commissions'), v: fmtMoney(sum(rows, r => r.s.commission), true) },
      { l: t('avgPerMarketer'), v: fmtMoney(active.length ? sum(active, r => r.s.net) / active.length : 0, true) }
    ];
    R.tables.push({
      title: t('marketerPerformance'),
      cols: [col('#', 'num'), col(t('marketer')), col(t('username')), col(t('platform')), col(t('orders'), 'num'), col(t('grossSales'), 'money'), col(t('discounts'), 'money'), col(t('netSales'), 'money'), col(t('commission'), 'money'), col(t('aov'), 'money'), col(t('newCustomers'), 'num'), col(t('shareCol'), 'pct'), col(t('status'))],
      rows: rows.map((r, i) => [i + 1, r.m.name, '@' + r.m.username, t('pf_' + r.m.platform), r.s.count, round2(r.s.gross), round2(r.s.discount), round2(r.s.net), round2(r.s.commission), round2(r.s.aov), r.nc, tot.net ? round2(r.s.net / tot.net * 100) : 0, t('st_' + r.m.status)]),
      foot: ['', t('total'), '', '', sum(rows, r => r.s.count), round2(sum(rows, r => r.s.gross)), round2(sum(rows, r => r.s.discount)), round2(sum(rows, r => r.s.net)), round2(sum(rows, r => r.s.commission)), '', sum(rows, r => r.nc), '', '']
    });
    const top = active.slice(0, 10);
    R.chart = c => mkChart(c, 'bar', { labels: top.map(r => r.m.name), datasets: [{ label: t('netSales'), data: top.map(r => round2(r.s.net)), backgroundColor: cssVar('--primary-text'), borderRadius: 8, maxBarThickness: 26 }, { label: t('commission'), data: top.map(r => round2(r.s.commission)), backgroundColor: cssVar('--accent'), borderRadius: 8, maxBarThickness: 26 }] }, { indexAxis: 'y', legend: true });
  }

  else if (type === 'coupons') {
    const codes = S.data.coupons.filter(c => !filter.marketerId || c.marketerId === filter.marketerId);
    const rows = codes.map(c => { const os = orders.filter(o => o.couponId === c.id); return { c, s: stats(os), uses: os.filter(o => o.status !== 'refunded').length }; }).sort((a, b) => b.s.net - a.s.net);
    const used = rows.filter(r => r.uses > 0);
    R.kpis = [
      { l: t('codesUsed'), v: fmtNum(used.length) + ' / ' + fmtNum(rows.length) },
      { l: t('redemptions'), v: fmtNum(sum(rows, 'uses')) },
      { l: t('discountsGiven'), v: fmtMoney(sum(rows, r => r.s.discount), true) },
      { l: t('salesViaCodes'), v: fmtMoney(sum(rows, r => r.s.net), true) }
    ];
    R.tables.push({
      title: t('codePerformance'),
      cols: [col(t('code')), col(t('marketer')), col(t('discount')), col(t('uses'), 'num'), col(t('netSales'), 'money'), col(t('discountsGiven'), 'money'), col(t('commission'), 'money'), col(t('aov'), 'money'), col(t('status'))],
      rows: rows.map(r => [r.c.code, userName(r.c.marketerId), r.c.discountType === 'percent' ? r.c.discountValue + '%' : fmtMoney(r.c.discountValue), r.uses, round2(r.s.net), round2(r.s.discount), round2(r.s.commission), round2(r.s.aov), t('st_' + couponStatus(r.c).k)]),
      foot: [t('total'), '', '', sum(rows, 'uses'), round2(sum(rows, r => r.s.net)), round2(sum(rows, r => r.s.discount)), round2(sum(rows, r => r.s.commission)), '', '']
    });
    const top = used.slice(0, 10);
    R.chart = c => mkChart(c, 'bar', { labels: top.map(r => r.c.code), datasets: [{ label: t('uses'), data: top.map(r => r.uses), backgroundColor: top.map((_, i) => PALETTE[i % PALETTE.length]), borderRadius: 8, maxBarThickness: 34 }] }, { fmt: fmtNum });
  }

  else if (type === 'sales') {
    const bs = buckets(range);
    const rows = bs.map(b => { const s = stats(orders.filter(o => { const x = +new Date(o.createdAt); return x >= b.from && x <= b.to; })); return [b.label, s.count, round2(s.gross), round2(s.discount), round2(s.net), round2(s.commission), round2(s.profit), s.refunded]; });
    const s = stats(orders);
    const best = rows.reduce((m, r) => r[4] > (m?.[4] ?? -1) ? r : m, null);
    const days = Math.max(1, Math.ceil((range.to - range.from) / 864e5));
    R.kpis = [
      { l: t('netSales'), v: fmtMoney(s.net, true) }, { l: t('dailyAvg'), v: fmtMoney(s.net / days, true) },
      { l: t('bestPeriod'), v: best && best[4] ? best[0] : '—' }, { l: t('orders'), v: fmtNum(s.count) }
    ];
    R.tables.push({
      title: t('salesBreakdown'),
      cols: [col(t('period')), col(t('orders'), 'num'), col(t('grossSales'), 'money'), col(t('discounts'), 'money'), col(t('netSales'), 'money'), col(t('commission'), 'money'), col(t('netProfit'), 'money'), col(t('st_refunded'), 'num')],
      rows: [...rows].reverse(),
      foot: [t('total'), s.count, round2(s.gross), round2(s.discount), round2(s.net), round2(s.commission), round2(s.profit), s.refunded]
    });
    R.chart = c => mkChart(c, 'bar', { labels: rows.map(r => r[0]), datasets: [{ type: 'line', label: t('commission'), data: rows.map(r => r[5]), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), tension: .4, pointRadius: 0, borderWidth: 2.5 }, { label: t('netSales'), data: rows.map(r => r[4]), backgroundColor: cssVar('--primary-text'), borderRadius: 6, maxBarThickness: 22 }] }, { legend: true });
  }

  else if (type === 'campaigns') {
    const rows = S.data.campaigns.map(cp => {
      const codes = S.data.coupons.filter(c => c.campaignId === cp.id).map(c => c.id);
      const cr = { from: Math.max(range.from, +startOfDay(cp.startDate || 0)), to: Math.min(range.to, cp.endDate ? +endOfDay(cp.endDate) : range.to) };
      const s = stats(S.data.orders.filter(o => codes.includes(o.couponId) && inRange(o.createdAt, cr)));
      const cost = (+cp.budget || 0) + s.commission;
      return { cp, s, codes: codes.length, cost, roi: cost ? (s.net - cost) / cost * 100 : 0, roas: cost ? s.net / cost : 0 };
    }).sort((a, b) => b.s.net - a.s.net);
    const tb = sum(rows, r => +r.cp.budget || 0), tn = sum(rows, r => r.s.net), tc = sum(rows, 'cost');
    R.kpis = [
      { l: t('campaigns'), v: fmtNum(rows.length) }, { l: t('totalBudget'), v: fmtMoney(tb, true) },
      { l: t('netSales'), v: fmtMoney(tn, true) }, { l: t('overallRoi'), v: fmtPct(tc ? (tn - tc) / tc * 100 : 0, 0) }
    ];
    R.tables.push({
      title: t('campaignRoi'),
      cols: [col(t('campaign')), col(t('platform')), col(t('startDate'), 'date'), col(t('endDate'), 'date'), col(t('codes'), 'num'), col(t('orders'), 'num'), col(t('budget'), 'money'), col(t('commission'), 'money'), col(t('totalCost'), 'money'), col(t('netSales'), 'money'), col('ROAS', 'x'), col('ROI', 'pct')],
      rows: rows.map(r => [r.cp.name, t('pf_' + r.cp.platform), r.cp.startDate, r.cp.endDate, r.codes, r.s.count, +r.cp.budget || 0, round2(r.s.commission), round2(r.cost), round2(r.s.net), round2(r.roas), round2(r.roi)]),
      foot: [t('total'), '', '', '', '', sum(rows, r => r.s.count), round2(tb), round2(sum(rows, r => r.s.commission)), round2(tc), round2(tn), tc ? round2(tn / tc) : 0, tc ? round2((tn - tc) / tc * 100) : 0]
    });
    R.chart = c => mkChart(c, 'bar', { labels: rows.map(r => r.cp.name), datasets: [{ label: t('totalCost'), data: rows.map(r => round2(r.cost)), backgroundColor: cssVar('--warn'), borderRadius: 8, maxBarThickness: 26 }, { label: t('netSales'), data: rows.map(r => round2(r.s.net)), backgroundColor: cssVar('--primary-text'), borderRadius: 8, maxBarThickness: 26 }] }, { legend: true });
  }

  else if (type === 'platforms') {
    const tot = stats(orders);
    const rows = Object.keys(PLATFORMS).map(p => {
      const ms = marketers().filter(m => m.platform === p);
      const ids = ms.map(m => m.id);
      const s = stats(orders.filter(o => ids.includes(o.marketerId)));
      const fol = sum(ms, 'followers');
      return { p, n: ms.length, fol, s, per1k: fol ? s.net / fol * 1000 : 0 };
    }).filter(r => r.n).sort((a, b) => b.s.net - a.s.net);
    R.kpis = rows.slice(0, 4).map(r => ({ l: t('pf_' + r.p), v: fmtMoney(r.s.net, true) }));
    R.tables.push({
      title: t('platformAnalysis'),
      cols: [col(t('platform')), col(t('nav_marketers'), 'num'), col(t('followers'), 'num'), col(t('orders'), 'num'), col(t('netSales'), 'money'), col(t('commission'), 'money'), col(t('salesPer1k'), 'money'), col(t('shareCol'), 'pct')],
      rows: rows.map(r => [t('pf_' + r.p), r.n, r.fol, r.s.count, round2(r.s.net), round2(r.s.commission), round2(r.per1k), tot.net ? round2(r.s.net / tot.net * 100) : 0])
    });
    R.chart = c => mkChart(c, 'doughnut', { labels: rows.map(r => t('pf_' + r.p)), datasets: [{ data: rows.map(r => round2(r.s.net)), backgroundColor: rows.map(r => PLATFORMS[r.p]), borderWidth: 0, hoverOffset: 6 }] });
  }

  else if (type === 'payouts') {
    const pays = S.data.payouts.filter(p => inRange(p.createdAt, range) && (!filter.marketerId || p.marketerId === filter.marketerId));
    const rows = scopeMs.map(m => { const earned = sum(orders.filter(o => o.marketerId === m.id && o.status === 'completed'), 'commission'); const paid = sum(pays.filter(p => p.marketerId === m.id), 'amount'); return { m, earned, paid, b: marketerBalance(m.id) }; })
      .filter(r => r.earned || r.paid || r.b.balance).sort((a, b) => b.b.balance - a.b.balance);
    R.kpis = [
      { l: t('earnedInPeriod'), v: fmtMoney(sum(rows, 'earned'), true) }, { l: t('paidInPeriod'), v: fmtMoney(sum(pays, 'amount'), true) },
      { l: t('outstanding'), v: fmtMoney(sum(rows, r => Math.max(0, r.b.balance)), true) }, { l: t('payoutsCount'), v: fmtNum(pays.length) }
    ];
    R.tables.push({
      title: t('commissionStatement'),
      cols: [col(t('marketer')), col(t('earnedInPeriod'), 'money'), col(t('paidInPeriod'), 'money'), col(t('totalEarned'), 'money'), col(t('totalPaid'), 'money'), col(t('balanceDue'), 'money'), col(t('payoutInfo'))],
      rows: rows.map(r => [r.m.name, round2(r.earned), round2(r.paid), r.b.earned, r.b.paid, r.b.balance, r.m.payoutInfo || '']),
      foot: [t('total'), round2(sum(rows, 'earned')), round2(sum(rows, 'paid')), round2(sum(rows, r => r.b.earned)), round2(sum(rows, r => r.b.paid)), round2(sum(rows, r => r.b.balance)), '']
    });
    R.tables.push({
      title: t('payoutHistory'),
      cols: [col(t('date'), 'date'), col(t('marketer')), col(t('method')), col(t('reference')), col(t('amount'), 'money')],
      rows: pays.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(p => [p.createdAt, userName(p.marketerId), t('pm_' + p.method), p.reference || '', p.amount])
    });
    const top = rows.slice(0, 10);
    R.chart = c => mkChart(c, 'bar', { labels: top.map(r => r.m.name), datasets: [{ label: t('earnedInPeriod'), data: top.map(r => round2(r.earned)), backgroundColor: cssVar('--accent'), borderRadius: 8, maxBarThickness: 22 }, { label: t('paidInPeriod'), data: top.map(r => round2(r.paid)), backgroundColor: cssVar('--primary-text'), borderRadius: 8, maxBarThickness: 22 }] }, { legend: true });
  }

  else if (type === 'customers') {
    const done = orders.filter(o => o.status === 'completed' && o.customerId);
    const agg = {};
    done.forEach(o => { const a = agg[o.customerId] = agg[o.customerId] || { n: 0, spent: 0, saved: 0 }; a.n++; a.spent += o.total; a.saved += o.discount; });
    const top = Object.entries(agg).sort((a, b) => b[1].spent - a[1].spent).slice(0, 25);
    const newC = S.data.customers.filter(c => inRange(c.createdAt, range) && (!filter.marketerId || c.marketerId === filter.marketerId));
    const repeat = Object.values(agg).filter(a => a.n > 1).length;
    R.kpis = [
      { l: t('activeCustomers'), v: fmtNum(Object.keys(agg).length) }, { l: t('newCustomers'), v: fmtNum(newC.length) },
      { l: t('repeatRate'), v: fmtPct(Object.keys(agg).length ? repeat / Object.keys(agg).length * 100 : 0) },
      { l: t('avgSpend'), v: fmtMoney(Object.keys(agg).length ? sum(Object.values(agg), 'spent') / Object.keys(agg).length : 0, true) }
    ];
    R.tables.push({
      title: t('topCustomers'),
      cols: [col(t('customer')), col(t('phone')), col(t('acquiredBy')), col(t('orders'), 'num'), col(t('totalSpent'), 'money'), col(t('saved_'), 'money')],
      rows: top.map(([id, a]) => { const c = byId('customers', id); return [c?.name || '—', c?.phone || '', userName(c?.marketerId) === '—' ? t('organic') : userName(c?.marketerId), a.n, round2(a.spent), round2(a.saved)]; })
    });
    const acq = {}; newC.forEach(c => { const k = c.marketerId || ''; acq[k] = (acq[k] || 0) + 1; });
    R.tables.push({
      title: t('acquisition'),
      cols: [col(t('source')), col(t('newCustomers'), 'num'), col(t('shareCol'), 'pct')],
      rows: Object.entries(acq).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k ? userName(k) : t('organic'), n, newC.length ? round2(n / newC.length * 100) : 0])
    });
    const bs = buckets(range);
    R.chart = c => mkChart(c, 'bar', { labels: bs.map(b => b.label), datasets: [{ label: t('newCustomers'), data: bs.map(b => newC.filter(x => { const v = +new Date(x.createdAt); return v >= b.from && v <= b.to; }).length), backgroundColor: cssVar('--info'), borderRadius: 6, maxBarThickness: 22 }] }, { fmt: fmtNum });
  }
  return R;
}

function cellHTML(v, c) {
  if (v && typeof v === 'object') return v.d;
  if (c.f === 'raw') return esc(v);
  if (c.f === 'pct' && v != null) return `<span class="${v >= 0 ? 'up' : 'down'}">${fmtPct(v)}</span>`;
  if (v === '' || v == null) return '';
  return FMT[c.f] ? FMT[c.f](v) : esc(v);
}
const isNumCol = c => ['money', 'num', 'pct', 'x', 'raw'].includes(c.f);
function tableHTML(tb) {
  if (!tb.rows.length) return `<div class="card"><h3>${esc(tb.title)}</h3><div class="empty small">${t('noData')}</div></div>`;
  return `<div class="card"><h3>${esc(tb.title)}</h3><div class="table-wrap"><table class="tbl">
    <thead><tr>${tb.cols.map(c => `<th class="${isNumCol(c) ? 'r' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead>
    <tbody>${tb.rows.map(r => `<tr>${r.map((v, i) => `<td class="${isNumCol(tb.cols[i]) ? 'r num' : ''}">${cellHTML(v, tb.cols[i])}</td>`).join('')}</tr>`).join('')}</tbody>
    ${tb.foot ? `<tfoot><tr>${tb.foot.map((v, i) => `<td class="${isNumCol(tb.cols[i]) ? 'r num' : ''}">${v === '' ? '' : cellHTML(v, tb.cols[i])}</td>`).join('')}</tr></tfoot>` : ''}
  </table></div></div>`;
}
function rangeText(r) { return `${fmtDate(r.from)} — ${fmtDate(r.to)}`; }
function currentRange() {
  const p = S.ui.rPeriod || '30d';
  return periodRange(p, { from: S.ui.rFrom, to: S.ui.rTo });
}

VIEWS.reports = () => {
  const role = isAdmin() ? 'admin' : 'marketer';
  const types = REPORT_TYPES[role];
  let type = S.ui.rType || 'summary'; if (!types.includes(type)) type = 'summary';
  const p = S.ui.rPeriod || '30d';
  const range = currentRange();
  const R = buildReport(type, range);
  const showMarketerFilter = isAdmin() && ['summary', 'coupons', 'sales', 'customers', 'payouts'].includes(type);
  S.ui._report = { type, range, R };
  return {
    title: t('nav_reports'),
    html: `
      <div class="chips">${types.map(k => `<button class="fchip ${k === type ? 'active' : ''}" data-act="setUi" data-id="rType|${k}">${t('r_' + k)}</button>`).join('')}</div>
      ${chips('rPeriod', PERIODS, periodLabel, '30d')}
      ${p === 'custom' ? `<div class="period-custom"><input class="input ltr" type="date" id="rFrom" value="${toDateInput(range.from)}"><input class="input ltr" type="date" id="rTo" value="${toDateInput(range.to)}"></div>` : ''}
      ${showMarketerFilter ? `<div class="field"><select class="input" id="rMarketer">${'<option value="">' + t('allMarketers') + '</option>' + marketers().map(m => `<option value="${m.id}" ${S.ui.rMarketer === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>` : ''}
      <div class="card" style="padding:12px 14px;display:flex;align-items:center;gap:10px">
        <span class="ico" style="width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary)">${ic(RICON[type])}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:700">${t('r_' + type)}</div><div class="small muted">${rangeText(range)}${S.ui.rMarketer && isAdmin() && showMarketerFilter ? ' · ' + esc(userName(S.ui.rMarketer)) : ''}</div></div>
      </div>
      <div class="sticky-actions">
        ${can('exportReports') ? `<button class="btn sm" data-act="exportCSV">${ic('file')}CSV</button><button class="btn sm primary" data-act="exportXLSX">${ic('xls')}Excel</button>
        <button class="btn sm" data-act="exportPDF">${ic('pdf')}PDF</button>
        <button class="btn sm" data-act="printReport">${ic('printer')}${t('print')}</button>` : ''}
        <button class="btn sm" data-act="shareReport">${ic('share')}${t('share')}</button>
      </div>
      <div class="grid kpis">${R.kpis.map((k, i) => kpi(k.l, k.v, ['chart', 'coins', 'cart', 'users', 'percent', 'ticket', 'user', 'target'][i % 8], ['', 'c2', 'c3', 'c4'][i % 4], k.d)).join('')}</div>
      ${R.chart ? `<div class="card" style="margin-top:14px"><div class="chart-box"><canvas id="rChart"></canvas></div></div>` : ''}
      <div style="margin-top:14px">${R.tables.map(tableHTML).join('')}</div>`,
    mount() {
      R.chart && R.chart($('#rChart'));
      const mf = $('#rMarketer'); if (mf) mf.onchange = () => { S.ui.rMarketer = mf.value; render(); };
      const f = $('#rFrom'), to = $('#rTo');
      if (f) f.onchange = to.onchange = () => { S.ui.rFrom = f.value; S.ui.rTo = to.value; render(); };
    }
  };
};

function reportMeta() {
  const { type, range } = S.ui._report;
  return { title: t('r_' + type), period: rangeText(range), who: isAdmin() ? (S.ui.rMarketer ? userName(S.ui.rMarketer) : t('allMarketers')) : S.user.name };
}
ACTIONS.exportCSV = () => {
  const { type, range, R } = S.ui._report; const m = reportMeta();
  const rows = [[S.meta.company || t('appName')], [m.title], [t('period'), m.period], [t('scope'), m.who], [t('generatedAt'), fmtDateTime(new Date())], []];
  if (R.kpis.length) { rows.push([t('kpis')]); R.kpis.forEach(k => rows.push([k.l, k.v])); rows.push([]); }
  const raw = (v, c) => v && typeof v === 'object' ? v.v : c.f === 'date' && v ? toDateInput(v) : v;
  R.tables.forEach(tb => {
    rows.push([tb.title]); rows.push(tb.cols.map(c => c.l + (c.f === 'money' ? ` (${S.meta.currency})` : c.f === 'pct' ? ' (%)' : '')));
    tb.rows.forEach(r => rows.push(r.map((v, i) => raw(v, tb.cols[i]))));
    if (tb.foot) rows.push(tb.foot.map((v, i) => raw(v, tb.cols[i])));
    rows.push([]);
  });
  Platform.saveFile(`report-${type}-${toDateInput(range.from)}_${toDateInput(range.to)}.csv`, 'text/csv', toCSV(rows), true);
};
ACTIONS.exportPDF = mode => {
  const { R } = S.ui._report; const m = reportMeta();
  const chart = S.charts[0];
  let img = '';
  try { if (chart) img = `<img src="${chart.toBase64Image('image/png', 1)}" style="width:100%;max-height:260px;object-fit:contain;margin-bottom:12px">`; } catch (e) {}
  const tbl = tb => `<h2>${esc(tb.title)}</h2>${tb.rows.length ? `<table><thead><tr>${tb.cols.map(c => `<th>${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${tb.rows.map(r => `<tr>${r.map((v, i) => `<td>${String(cellHTML(v, tb.cols[i])).replace(/<[^>]+>/g, '')}</td>`).join('')}</tr>`).join('')}</tbody>${tb.foot ? `<tfoot><tr>${tb.foot.map((v, i) => `<td><b>${v === '' ? '' : String(cellHTML(v, tb.cols[i])).replace(/<[^>]+>/g, '')}</b></td>`).join('')}</tr></tfoot>` : ''}</table>` : `<p>${t('noData')}</p>`}`;
  printArea(`<h1>${esc(S.meta.company || t('appName'))} — ${esc(m.title)}</h1>
    <div class="meta">${t('period')}: ${m.period} · ${t('scope')}: ${esc(m.who)} · ${t('generatedAt')}: ${fmtDateTime(new Date())} · ${t('currency')}: ${S.meta.currency}</div>
    <div class="kp">${R.kpis.map(k => `<div>${esc(k.l)}<b>${k.v}</b>${k.d != null && isFinite(k.d) ? `<small>${k.d >= 0 ? '▲' : '▼'} ${fmtPct(Math.abs(k.d))}</small>` : ''}</div>`).join('')}</div>
    ${img}${R.tables.map(tbl).join('')}
    <div class="foot">${t('appName')} · ${t('confidential')}</div>`);
  setTimeout(() => mode === 'print' ? Platform.print(`${m.title} ${toDateInput(new Date())}`) : Platform.pdf(`${m.title} ${toDateInput(new Date())}`), 150);
};
ACTIONS.printReport = () => ACTIONS.exportPDF('print');
ACTIONS.exportXLSX = () => {
  if (!window.XLSX) return toast(t('saveFailed'), 'x');
  const { R } = S.ui._report; const m = reportMeta();
  const rtl = S.prefs.lang === 'ar';
  const raw = (v, c) => v && typeof v === 'object' ? v.v : c.f === 'date' && v ? new Date(v) : v;
  const fmtOf = c => c.f === 'money' ? '#,##0.00' : c.f === 'pct' ? '0.0%' : c.f === 'num' ? '#,##0' : c.f === 'date' ? 'yyyy-mm-dd' : null;
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: rtl }] };
  const sum = [[S.meta.company || t('appName')], [m.title], [t('period'), m.period], [t('scope'), m.who], [t('generatedAt'), fmtDateTime(new Date())], [t('currency'), S.meta.currency], []];
  if (R.kpis.length) { sum.push([t('kpis'), '']); R.kpis.forEach(k => sum.push([k.l, String(k.v).replace(/<[^>]+>/g, '')])); }
  const ws0 = XLSX.utils.aoa_to_sheet(sum); ws0['!cols'] = [{ wch: 30 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, ws0, t('summary').slice(0, 31));
  const used = new Set([t('summary').slice(0, 31)]);
  R.tables.forEach((tb, ti) => {
    const head = tb.cols.map(c => c.l + (c.f === 'money' ? ` (${S.meta.currency})` : ''));
    const body = tb.rows.map(r => r.map((v, i) => { let x = raw(v, tb.cols[i]); if (tb.cols[i].f === 'pct' && typeof x === 'number') x = x / 100; return x; }));
    const aoa = [head, ...body];
    if (tb.foot) aoa.push(tb.foot.map((v, i) => { let x = raw(v, tb.cols[i]); if (tb.cols[i].f === 'pct' && typeof x === 'number') x = x / 100; return x === '' ? null : x; }));
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
    tb.cols.forEach((c, ci) => { const z = fmtOf(c); if (!z) return; for (let ri = 1; ri < aoa.length; ri++) { const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })]; if (cell && (cell.t === 'n' || cell.t === 'd')) cell.z = z; } });
    ws['!cols'] = head.map((h, ci) => ({ wch: Math.min(40, Math.max(10, h.length + 2, ...aoa.slice(1).map(r => String(r[ci] ?? '').length + 2))) }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, aoa.length - 1), c: head.length - 1 } }) };
    let nm = String(tb.title || 'Sheet' + (ti + 1)).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 28) || 'Sheet';
    while (used.has(nm)) nm = nm.slice(0, 26) + ' ' + ti; used.add(nm);
    XLSX.utils.book_append_sheet(wb, ws, nm);
  });
  const b64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  Platform.saveBase64(`${m.title} ${toDateInput(new Date())}.xlsx`.replace(/[\\/:*?"<>|]+/g, '_'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64, true);
};
ACTIONS.shareReport = () => {
  const { R } = S.ui._report; const m = reportMeta();
  const txt = `📊 ${S.meta.company || t('appName')} — ${m.title}\n🗓 ${m.period}\n👤 ${m.who}\n\n` + R.kpis.map(k => `• ${k.l}: ${k.v}${k.d != null && isFinite(k.d) ? ` (${k.d >= 0 ? '▲' : '▼'}${fmtPct(Math.abs(k.d))})` : ''}`).join('\n');
  Platform.share(txt, m.title);
};
