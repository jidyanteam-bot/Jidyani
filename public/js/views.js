'use strict';
/* ================= Views ================= */
const VIEWS = {};
const ACTIONS = {};

/* ---------- small UI builders ---------- */
function kpi(label, value, icon, cls = '', d) {
  const dh = d == null || !isFinite(d) ? '' : `<div class="delta ${d >= 0 ? 'up' : 'down'}">${ic(d >= 0 ? 'up' : 'down')}<span class="num">${fmtPct(Math.abs(d))}</span></div>`;
  return `<div class="kpi ${cls}"><div class="lbl"><span class="ico">${ic(icon)}</span>${label}</div><div class="val num">${value}</div>${dh}</div>`;
}
function chips(key, values, labelFn, def) {
  const cur = S.ui[key] ?? def;
  return `<div class="chips">${values.map(v => `<button class="fchip ${cur === v ? 'active' : ''}" data-act="setUi" data-id="${key}|${v}">${labelFn(v)}</button>`).join('')}</div>`;
}
function searchBar(key, ph) {
  return `<div class="toolbar"><label class="search">${ic('search')}<input id="q" type="search" placeholder="${esc(ph)}" value="${esc(S.ui['q_' + key] || '')}" autocomplete="off"></label></div>`;
}
function bindSearch(key, fn) {
  const i = $('#q'); if (!i) return;
  i.oninput = () => { S.ui['q_' + key] = i.value; S.ui['lim_' + key] = 40; $('#list').innerHTML = fn(); };
}
const match = (q, ...f) => !q || f.some(x => String(x || '').toLowerCase().includes(q.toLowerCase()));
function limited(key, arr, rowFn, emptyIcon = 'search') {
  if (!arr.length) return `<div class="empty">${ic(emptyIcon)}<div>${t('noResults')}</div></div>`;
  const lim = S.ui['lim_' + key] || 40;
  return `<div class="list">${arr.slice(0, lim).map(rowFn).join('')}</div>` +
    (arr.length > lim ? `<button class="btn ghost block" style="margin-top:12px" data-act="more" data-id="${key}">${t('showMore')} (${fmtNum(arr.length - lim)})</button>` : '');
}
const empty = (icon, msg, btn) => `<div class="card empty">${ic(icon)}<div>${msg}</div>${btn || ''}</div>`;
const userName = id => byId('users', id)?.name || '—';
const custName = id => byId('customers', id)?.name || t('guest');
const codeOf = id => byId('coupons', id)?.code || '';

function orderRow(o, forMarketer) {
  const c = codeOf(o.couponId);
  const cust = forMarketer && !can('viewCustomers') ? (custName(o.customerId).split(' ')[0]) : custName(o.customerId);
  return `<button class="item" data-act="${forMarketer ? 'mySaleSheet' : 'orderSheet'}" data-id="${o.id}">
    <div class="avatar" style="background:${o.status === 'refunded' || o.status === 'rejected' ? 'var(--danger)' : o.status === 'pending' ? 'var(--warn)' : 'var(--accent)'}">${ic('cart')}</div>
    <div class="body"><div class="t">#${o.number} · ${esc(cust)}</div><div class="s">${o.transferRef && o.status === 'pending' ? `<span class="chip warn" style="font-size:10.5px;padding:1px 6px">${ic('bank')}${t('needsReview')}</span> ` : ''}${fmtDateTime(o.createdAt)}${c ? ` · <span class="code-badge" style="font-size:11px;padding:1px 6px">${esc(c)}</span>` : ''}</div></div>
    <div class="end"><div class="t num">${fmtMoney(forMarketer ? (o.status === 'rejected' ? 0 : o.commission) : o.total)}</div>${statusChip(o.status)}</div></button>`;
}
function marketerRow(m, extra) {
  const st = stats(ordersOf({ marketerId: m.id }));
  return `<button class="item" data-go="#/marketer/${m.id}">${avatar(m)}
    <div class="body"><div class="t">${esc(m.name)} ${m.status !== 'active' ? statusChip(m.status) : ''}</div><div class="s"><span class="num">@${esc(m.username)}</span> · ${t('pf_' + m.platform)} · ${fmtCompact(m.followers)} ${t('followersShort')}</div></div>
    <div class="end"><div class="t num">${fmtMoney(st.net, true)}</div><div class="s num">${fmtNum(st.count)} ${t('ordersShort')}</div></div>${extra || ''}</button>`;
}
function couponRow(c, showOwner = true) {
  const st = couponStatus(c), uses = couponUses(c);
  const rev = sum(S.data.orders.filter(o => o.couponId === c.id && o.status === 'completed'), 'total');
  return `<button class="item" data-act="couponSheet" data-id="${c.id}">
    <div class="avatar" style="background:var(--primary-soft);color:var(--primary)">${ic('ticket')}</div>
    <div class="body"><div class="t"><span class="code-badge">${esc(c.code)}</span> <span class="chip ${st.cls}">${t('st_' + st.k)}</span></div>
      <div class="s">${c.discountType === 'percent' ? fmtPct(c.discountValue, 2) : fmtMoney(c.discountValue)} ${t('off')}${showOwner ? ' · ' + esc(userName(c.marketerId)) : ''}</div></div>
    <div class="end"><div class="t num">${fmtMoney(rev, true)}</div><div class="s num">${fmtNum(uses)}${c.maxUses ? '/' + fmtNum(c.maxUses) : ''} ${t('uses')}</div></div></button>`;
}
function leaderboard(range, limit = 5) {
  const rows = marketers().map(m => ({ m, s: stats(ordersOf({ marketerId: m.id, range })) })).filter(r => r.s.net > 0).sort((a, b) => b.s.net - a.s.net).slice(0, limit);
  if (!rows.length) return `<div class="empty">${ic('award')}<div>${t('noData')}</div></div>`;
  const max = rows[0].s.net;
  return rows.map((r, i) => `<button class="item" data-go="#/marketer/${r.m.id}" style="flex-wrap:wrap">
    <span class="rank r${i + 1}">${i + 1}</span>${avatar(r.m)}
    <div class="body"><div class="t">${esc(r.m.name)}</div><div class="progress" style="margin-top:6px"><i style="width:${(r.s.net / max * 100).toFixed(1)}%"></i></div></div>
    <div class="end"><div class="t num">${fmtMoney(r.s.net, true)}</div><div class="s num">${fmtMoney(r.s.commission, true)} ${t('commShort')}</div></div></button>`).join('');
}
function trendData(range, filter = {}) {
  const bs = buckets(range);
  const orders = ordersOf({ ...filter, range }).filter(o => o.status === 'completed');
  return {
    labels: bs.map(b => b.label),
    net: bs.map(b => round2(sum(orders.filter(o => { const x = +new Date(o.createdAt); return x >= b.from && x <= b.to; }), 'total'))),
    comm: bs.map(b => round2(sum(orders.filter(o => { const x = +new Date(o.createdAt); return x >= b.from && x <= b.to; }), 'commission'))),
    cnt: bs.map(b => orders.filter(o => { const x = +new Date(o.createdAt); return x >= b.from && x <= b.to; }).length)
  };
}
function drawTrend(canvas, td, showComm = true) {
  const ds = [lineDS(t('netSales'), td.net, cssVar('--primary-text'), canvas)];
  if (showComm) ds.push(lineDS(t('commissions'), td.comm, cssVar('--accent'), canvas, false));
  mkChart(canvas, 'line', { labels: td.labels, datasets: ds }, { legend: true });
}
const periodLabel = p => t('p_' + p);

/* ================= ADMIN: Dashboard ================= */
VIEWS.dashboard = () => {
  if (!S.data.orders.length && !marketers().length) {
    return {
      title: t('nav_dashboard'), html: `<div class="hero"><div class="lbl">${t('hello')}, ${esc(S.user.name)} 👋</div><div class="big" style="font-size:22px">${t('emptyDashTitle')}</div><div style="position:relative;z-index:1;opacity:.9">${t('emptyDashHint')}</div></div>
      <div class="grid" style="margin-top:14px">
        <button class="btn primary" data-act="addMarketer">${ic('users')}${t('addMarketer')}</button>
        <button class="btn" data-act="loadDemo">${ic('sparkles')}${t('loadDemo')}</button>
      </div>`
    };
  }
  const p = S.ui.dashPeriod || '30d';
  const r = periodRange(p), pr = prevRange(r);
  const cur = stats(ordersOf({ range: r })), prev = stats(ordersOf({ range: pr }));
  const newCust = S.data.customers.filter(c => inRange(c.createdAt, r)).length;
  const newCustPrev = S.data.customers.filter(c => inRange(c.createdAt, pr)).length;
  const activeM = marketers().filter(m => m.status === 'active').length;
  const activeCodes = S.data.coupons.filter(c => couponStatus(c).k === 'active').length;
  const recent = [...S.data.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return {
    title: t('nav_dashboard'), fab: 'addOrder',
    html: `
      ${chips('dashPeriod', ['7d', '30d', 'month', '90d', '12m'], periodLabel, '30d')}
      ${(() => { const n = S.data.orders.filter(o => o.status === 'pending' && o.transferRef); return n.length ? `<div class="card" style="margin-bottom:14px;border-color:var(--warn);display:flex;gap:12px;align-items:center;cursor:pointer" data-act="openReview"><span class="ico" style="width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:var(--warn-soft);color:var(--warn)">${ic('bank', '', true)}</span><div style="flex:1"><b>${t('reviewTitle', { n: fmtNum(n.length) })}</b><div class="small muted">${t('reviewSub', { v: fmtMoney(sum(n, 'total')) })}</div></div>${ic('chevron', 'flip')}</div>` : ''; })()}
      ${stockAlertCard()}
      <div class="hero">
        <div class="lbl">${t('netSales')} · ${periodLabel(p)}</div>
        <div class="big num">${fmtMoney(cur.net)}</div>
        <div class="chip" style="background:rgba(255,255,255,.2);color:#fff;position:relative;z-index:1">${ic(delta(cur.net, prev.net) >= 0 ? 'up' : 'down')} <span class="num">${fmtPct(delta(cur.net, prev.net))}</span> ${t('vsPrev')}</div>
        <div class="row">
          <div>${t('netProfit')}<b class="num">${fmtMoney(cur.profit, true)}</b></div>
          <div>${t('orders')}<b class="num">${fmtNum(cur.count)}</b></div>
          <div>${t('couponShare')}<b class="num">${fmtPct(cur.couponShare)}</b></div>
        </div>
      </div>
      <div class="grid kpis" style="margin-top:14px">
        ${kpi(t('commissions'), fmtMoney(cur.commission, true), 'coins', 'c2', delta(cur.commission, prev.commission))}
        ${kpi(t('discounts'), fmtMoney(cur.discount, true), 'percent', 'c3', delta(cur.discount, prev.discount))}
        ${kpi(t('aov'), fmtMoney(cur.aov, true), 'cart', 'c4', delta(cur.aov, prev.aov))}
        ${kpi(t('newCustomers'), fmtNum(newCust), 'user', '', delta(newCust, newCustPrev))}
        ${kpi(t('activeMarketers'), fmtNum(activeM), 'users', 'c2')}
        ${kpi(t('activeCodes'), fmtNum(activeCodes), 'ticket', 'c3')}
        ${kpi(t('refundRate'), fmtPct(cur.refundRate), 'refresh', 'c5')}
        ${kpi(t('pendingOrders'), fmtNum(cur.pending), 'calendar', 'c4')}
      </div>
      <div class="two-col" style="margin-top:14px">
        <div class="card"><h3>${ic('chart')}${t('salesTrend')}</h3><div class="chart-box"><canvas id="cTrend"></canvas></div></div>
        <div class="card"><h3>${ic('globe')}${t('salesByPlatform')}</h3><div class="chart-box sm"><canvas id="cPlat"></canvas></div></div>
      </div>
      ${aiTeaser(null)}
      <div class="section-title"><span>${ic('award')} ${t('topMarketers')}</span><button data-go="#/reports" data-act="noop">${t('fullReport')}</button></div>
      <div class="list">${leaderboard(r)}</div>
      <div class="section-title"><span>${t('recentOrders')}</span><a href="#/orders">${t('viewAll')}</a></div>
      ${recent.length ? `<div class="list">${recent.map(o => orderRow(o)).join('')}</div>` : empty('cart', t('noOrders'))}`,
    mount() {
      drawTrend($('#cTrend'), trendData(r));
      const plat = {};
      ordersOf({ range: r }).filter(o => o.status === 'completed' && o.marketerId).forEach(o => { const pf = byId('users', o.marketerId)?.platform || 'other'; plat[pf] = (plat[pf] || 0) + o.total; });
      const keys = Object.keys(plat).sort((a, b) => plat[b] - plat[a]);
      mkChart($('#cPlat'), 'doughnut', { labels: keys.map(k => t('pf_' + k)), datasets: [{ data: keys.map(k => round2(plat[k])), backgroundColor: keys.map(k => PLATFORMS[k]), borderWidth: 0, hoverOffset: 6 }] });
    }
  };
};

/* ================= ADMIN: Marketers ================= */
VIEWS.marketers = () => {
  const f = S.ui.mFilter || 'all';
  const list = () => {
    const q = S.ui.q_m || '';
    const arr = marketers().filter(m => (f === 'all' || m.status === f || m.platform === f) && match(q, m.name, m.username, m.phone, m.email, m.handle))
      .map(m => ({ m, n: stats(ordersOf({ marketerId: m.id })).net })).sort((a, b) => b.n - a.n).map(x => x.m);
    return limited('m', arr, m => marketerRow(m), 'users');
  };
  return {
    title: t('nav_marketers'), fab: 'addMarketer',
    html: `${searchBar('m', t('searchMarketers'))}
      ${chips('mFilter', ['all', 'active', 'suspended', ...Object.keys(PLATFORMS)], v => v === 'all' ? t('all') : (PLATFORMS[v] ? t('pf_' + v) : t('st_' + v)), 'all')}
      <div id="list">${marketers().length ? list() : empty('users', t('noMarketers'), `<button class="btn primary" style="margin-top:12px" data-act="addMarketer">${ic('plus')}${t('addMarketer')}</button>`)}</div>`,
    mount: () => bindSearch('m', list)
  };
};

VIEWS.marketer = id => {
  const m = byId('users', id);
  if (!m) return { title: '—', back: true, html: empty('users', t('notFound')) };
  const all = stats(ordersOf({ marketerId: id }));
  const b = marketerBalance(id);
  const codes = S.data.coupons.filter(c => c.marketerId === id);
  const orders = ordersOf({ marketerId: id }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cust = S.data.customers.filter(c => c.marketerId === id).length;
  return {
    title: m.name, back: true, tab: 'marketers',
    html: `
      <div class="card">
        <div class="profile">${avatar(m, true)}<div style="flex:1;min-width:0"><h2>${esc(m.name)}</h2><div class="muted num">@${esc(m.username)}${m.handle ? ' · ' + esc(m.handle) : ''}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${platformChip(m.platform)}<span class="chip pri">${t('type_' + m.type)}</span>${statusChip(m.status)}</div></div></div>
        <div class="stat-row"><div><b class="num">${fmtCompact(m.followers)}</b><span>${t('followers')}</span></div><div><b class="num">${fmtPct(m.commissionRate, 2)}</b><span>${t('commissionRate')}</span></div><div><b class="num">${fmtNum(cust)}</b><span>${t('customers')}</span></div></div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn sm" data-act="editMarketer" data-id="${id}">${ic('edit')}${t('edit')}</button>
          <button class="btn sm ${m.status === 'active' ? 'danger' : 'success'}" data-act="toggleMarketer" data-id="${id}">${ic(m.status === 'active' ? 'lock' : 'check')}${t(m.status === 'active' ? 'suspend' : 'activate')}</button>
          <button class="btn sm" data-act="mReport" data-id="${id}">${ic('file')}${t('report')}</button>
        </div>
      </div>
      <div class="hero" style="margin-top:14px">
        <div class="lbl">${t('balanceDue')}</div><div class="big num">${fmtMoney(b.balance)}</div>
        <div class="row"><div>${t('earned')}<b class="num">${fmtMoney(b.earned, true)}</b></div><div>${t('paid')}<b class="num">${fmtMoney(b.paid, true)}</b></div><div>${t('pendingComm')}<b class="num">${fmtMoney(b.pending, true)}</b></div></div>
        <button class="btn sm" style="margin-top:14px;background:#fff;color:#111;position:relative;z-index:1" data-act="addPayout" data-id="${id}">${ic('wallet')}${t('recordPayout')}</button>
      </div>
      <div class="grid kpis" style="margin-top:14px">
        ${kpi(t('netSales'), fmtMoney(all.net, true), 'chart')}
        ${kpi(t('orders'), fmtNum(all.count), 'cart', 'c2')}
        ${kpi(t('aov'), fmtMoney(all.aov, true), 'coins', 'c3')}
        ${kpi(t('discounts'), fmtMoney(all.discount, true), 'percent', 'c4')}
      </div>
      <div class="card" style="margin-top:14px"><h3>${ic('chart')}${t('last12m')}</h3><div class="chart-box sm"><canvas id="cM"></canvas></div></div>
      <div class="section-title"><span>${t('discountCodes')} (${codes.length})</span><button data-act="addCoupon" data-id="${id}">+ ${t('addCode')}</button></div>
      ${codes.length ? `<div class="list">${codes.map(c => couponRow(c, false)).join('')}</div>` : empty('ticket', t('noCodes'))}
      <div class="section-title"><span>${t('recentOrders')} (${fmtNum(orders.length)})</span></div>
      ${orders.length ? `<div class="list">${orders.slice(0, 15).map(o => orderRow(o)).join('')}</div>` : empty('cart', t('noOrders'))}
      ${personalCard(m)}
      ${bankCard(m, true)}
      <div class="card" style="margin-top:14px"><h3>${ic('shield')}${t('permissions')}</h3><div style="display:flex;gap:6px;flex-wrap:wrap">${PERMS.map(p => `<span class="chip ${Object.assign({}, DEFAULT_PERMS, m.perms)[p] ? 'ok' : ''}">${ic(Object.assign({}, DEFAULT_PERMS, m.perms)[p] ? 'check' : 'lock', '', true)} ${t('perm_' + p)}</span>`).join('')}</div></div>
      <button class="btn danger block" style="margin-top:14px" data-act="deleteMarketer" data-id="${id}">${ic('trash')}${t('deleteMarketer')}</button>`,
    mount() { drawTrend($('#cM'), trendData(periodRange('12m'), { marketerId: id })); }
  };
};

/* ================= ADMIN: Coupons ================= */
VIEWS.coupons = () => {
  const f = S.ui.cFilter || 'all';
  const list = () => {
    const q = S.ui.q_c || '';
    const arr = S.data.coupons.filter(c => (f === 'all' || couponStatus(c).k === f) && match(q, c.code, userName(c.marketerId)))
      .sort((a, b) => couponUses(b) - couponUses(a));
    return limited('c', arr, c => couponRow(c), 'ticket');
  };
  return {
    title: t('nav_coupons'), fab: 'addCoupon',
    html: `${searchBar('c', t('searchCodes'))}
      ${chips('cFilter', ['all', 'active', 'inactive', 'expired', 'exhausted'], v => v === 'all' ? t('all') : t('st_' + v), 'all')}
      <div id="list">${S.data.coupons.length ? list() : empty('ticket', t('noCodes'))}</div>`,
    mount: () => bindSearch('c', list)
  };
};

/* ================= ADMIN: Orders ================= */
VIEWS.orders = () => {
  const f = S.ui.oFilter || 'all';
  const list = () => {
    const q = S.ui.q_o || '';
    const arr = S.data.orders.filter(o => (f === 'all' || o.status === f || (f === 'review' && o.status === 'pending' && o.transferRef) || (f === 'coupon' && o.couponId) || (f === 'organic' && !o.couponId)) && match(q, o.number, custName(o.customerId), codeOf(o.couponId), userName(o.marketerId)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return limited('o', arr, o => orderRow(o), 'cart');
  };
  const today = stats(ordersOf({ range: periodRange('today') }));
  return {
    title: t('nav_orders'), fab: 'addOrder',
    html: `<div class="grid kpis" style="grid-template-columns:repeat(2,1fr);margin-bottom:12px">
        ${kpi(t('todaySales'), fmtMoney(today.net, true), 'chart')}${kpi(t('todayOrders'), fmtNum(today.count), 'cart', 'c2')}</div>
      ${searchBar('o', t('searchOrders'))}
      ${chips('oFilter', ['all', 'review', 'completed', 'pending', 'rejected', 'refunded', 'coupon', 'organic'], v => v === 'all' ? t('all') : v === 'review' ? `${t('needsReview')} (${fmtNum(S.data.orders.filter(o => o.status === 'pending' && o.transferRef).length)})` : t(v === 'coupon' ? 'withCoupon' : v === 'organic' ? 'organic' : 'st_' + v), 'all')}
      <div id="list">${S.data.orders.length ? list() : empty('cart', t('noOrders'))}</div>`,
    mount: () => bindSearch('o', list)
  };
};

/* ================= ADMIN: Customers ================= */
VIEWS.customers = () => {
  const spend = {}; const cnt = {};
  S.data.orders.forEach(o => { if (o.status === 'completed' && o.customerId) { spend[o.customerId] = (spend[o.customerId] || 0) + o.total; cnt[o.customerId] = (cnt[o.customerId] || 0) + 1; } });
  const list = () => {
    const q = S.ui.q_cu || '';
    const arr = S.data.customers.filter(c => match(q, c.name, c.phone, c.email, c.city)).sort((a, b) => (spend[b.id] || 0) - (spend[a.id] || 0));
    return limited('cu', arr, c => `<button class="item" data-act="customerSheet" data-id="${c.id}">${avatar({ name: c.name, username: c.id })}
      <div class="body"><div class="t">${esc(c.name)}</div><div class="s">${c.marketerId ? t('via') + ' @' + esc(byId('users', c.marketerId)?.username || '') : t('organic')}${c.city ? ' · ' + esc(c.city) : ''}</div></div>
      <div class="end"><div class="t num">${fmtMoney(spend[c.id] || 0, true)}</div><div class="s num">${fmtNum(cnt[c.id] || 0)} ${t('ordersShort')}</div></div></button>`, 'user');
  };
  const viaCoupon = S.data.customers.filter(c => c.marketerId).length;
  return {
    title: t('nav_customers'), fab: 'addCustomer',
    html: `<div class="grid kpis" style="grid-template-columns:repeat(2,1fr);margin-bottom:12px">
      ${kpi(t('totalCustomers'), fmtNum(S.data.customers.length), 'users')}${kpi(t('acquiredByMarketers'), fmtPct(S.data.customers.length ? viaCoupon / S.data.customers.length * 100 : 0), 'target', 'c2')}</div>
      ${searchBar('cu', t('searchCustomers'))}<div id="list">${S.data.customers.length ? list() : empty('user', t('noCustomers'))}</div>`,
    mount: () => bindSearch('cu', list)
  };
};

/* ================= ADMIN: Campaigns ================= */
function campaignStats(cp) {
  const codes = S.data.coupons.filter(c => c.campaignId === cp.id).map(c => c.id);
  const r = { from: +startOfDay(cp.startDate || 0), to: cp.endDate ? +endOfDay(cp.endDate) : Date.now() };
  const os = S.data.orders.filter(o => codes.includes(o.couponId) && inRange(o.createdAt, r));
  const s = stats(os);
  const cost = (+cp.budget || 0) + s.commission;
  return { ...s, codes: codes.length, cost, roi: cost ? (s.net - cost) / cost * 100 : 0, roas: cost ? s.net / cost : 0 };
}
function campaignState(cp) {
  const now = Date.now();
  if (cp.startDate && +startOfDay(cp.startDate) > now) return 'upcoming';
  if (cp.endDate && +endOfDay(cp.endDate) < now) return 'ended';
  return 'running';
}
VIEWS.campaigns = () => {
  const arr = [...S.data.campaigns].sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  return {
    title: t('nav_campaigns'), fab: 'addCampaign',
    html: arr.length ? arr.map(cp => {
      const s = campaignStats(cp), st = campaignState(cp);
      return `<div class="card" data-act="editCampaign" data-id="${cp.id}" style="cursor:pointer">
        <div style="display:flex;align-items:center;gap:10px"><div class="avatar" style="background:${PLATFORMS[cp.platform] || 'var(--primary)'}">${ic('megaphone')}</div>
          <div style="flex:1;min-width:0"><div style="font-weight:700">${esc(cp.name)}</div><div class="small muted">${fmtDate(cp.startDate)} → ${fmtDate(cp.endDate)}</div></div>
          <span class="chip ${st === 'running' ? 'ok' : st === 'upcoming' ? 'info' : ''}">${t('cs_' + st)}</span></div>
        <div class="stat-row" style="grid-template-columns:repeat(4,1fr)">
          <div><b class="num">${fmtMoney(s.net, true)}</b><span>${t('netSales')}</span></div>
          <div><b class="num">${fmtMoney(cp.budget || 0, true)}</b><span>${t('budget')}</span></div>
          <div><b class="num">${fmtNum(s.count)}</b><span>${t('orders')}</span></div>
          <div><b class="num ${s.roi >= 0 ? 'up' : 'down'}">${fmtPct(s.roi, 0)}</b><span>ROI</span></div>
        </div></div>`;
    }).join('') : empty('megaphone', t('noCampaigns'))
  };
};

/* ================= ADMIN: Payouts ================= */
VIEWS.payouts = () => {
  const bal = marketers().map(m => ({ m, b: marketerBalance(m.id) })).sort((a, b) => b.b.balance - a.b.balance);
  const due = sum(bal, x => Math.max(0, x.b.balance));
  const paid30 = sum(S.data.payouts.filter(p => inRange(p.createdAt, periodRange('30d'))), 'amount');
  const hist = [...S.data.payouts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    title: t('nav_payouts'), fab: 'addPayout',
    html: `<div class="hero"><div class="lbl">${t('totalDue')}</div><div class="big num">${fmtMoney(due)}</div>
        <div class="row"><div>${t('paid30')}<b class="num">${fmtMoney(paid30, true)}</b></div><div>${t('totalPaid')}<b class="num">${fmtMoney(sum(S.data.payouts, 'amount'), true)}</b></div></div></div>
      <div class="section-title"><span>${t('balances')}</span></div>
      ${bal.length ? `<div class="list">${bal.map(({ m, b }) => `<div class="item">${avatar(m)}<div class="body"><div class="t">${esc(m.name)}</div><div class="s">${t('earned')} <span class="num">${fmtMoney(b.earned, true)}</span> · ${t('paid')} <span class="num">${fmtMoney(b.paid, true)}</span></div></div>
        <div class="end"><div class="t num ${b.balance > 0 ? '' : 'muted'}">${fmtMoney(b.balance, true)}</div>${b.balance > 0 ? `<button class="btn sm primary" style="height:30px;margin-top:4px" data-act="addPayout" data-id="${m.id}">${t('pay')}</button>` : ''}</div></div>`).join('')}</div>` : empty('wallet', t('noMarketers'))}
      <div class="section-title"><span>${t('payoutHistory')}</span></div>
      ${hist.length ? `<div class="list">${hist.slice(0, 50).map(p => `<button class="item" data-act="payoutSheet" data-id="${p.id}"><div class="avatar" style="background:var(--accent)">${ic('wallet')}</div>
        <div class="body"><div class="t">${esc(userName(p.marketerId))}</div><div class="s">${fmtDate(p.createdAt)} · ${t('pm_' + p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}</div></div>
        <div class="end"><div class="t num">${fmtMoney(p.amount)}</div></div></button>`).join('')}</div>` : empty('wallet', t('noPayouts'))}`
  };
};

/* ================= More & Settings ================= */
VIEWS.more = () => {
  const role = S.user.role;
  const items = isAdmin()
    ? [['coupons', 'ticket'], ['suppliers', 'truck'], ['customers', 'user'], ['campaigns', 'megaphone'], ['payouts', 'wallet'], ['reports', 'chart'], ['ai', 'ai'], ['settings', 'settings']]
    : role === 'supplier' ? [['sproducts', 'package'], ['ssales', 'cart'], ['settings', 'settings']]
    : role === 'buyer' ? [['shop', 'storefront'], ['sorders', 'invoice'], ['favorites', 'heart'], ['settings', 'settings']]
    : [['mycodes', 'ticket'], ['reports', 'chart', 'viewReports'], ['ai', 'ai', 'aiInsights'], ['settings', 'settings']].filter(x => !x[2] || can(x[2]));
  return {
    title: t('nav_more'),
    html: `<div class="card"><div class="profile">${avatar(S.user, true)}<div><h2>${esc(S.user.name)}</h2><div class="muted num">@${esc(S.user.username)} · ${t('role_' + role)}${S.user.company ? ' · ' + esc(S.user.company) : ''}</div></div></div></div>
      ${role === 'marketer' ? myPermsCard() : ''}
      <div class="more-grid" style="margin-top:14px">${items.map(([r, i]) => `<button data-go="#/${r}"><span class="ico">${ic(i, '', true)}</span>${t('nav_' + r)}</button>`).join('')}</div>
      <button class="btn ghost block" style="margin-top:18px" data-act="logout">${ic('logout', 'flip')}${t('logout')}</button>`
  };
};

const ACCENTS = { violet: ['#7b6dff', '#4c3bd6'], blue: ['#1d4ed8', '#172f74'], red: ['#ef4444', '#7f1d1d'], green: ['#10b981', '#064e3b'], pink: ['#ec4899', '#831843'], gold: ['#e0b23c', '#7a5608'], teal: ['#0d9488', '#134e4a'], black: ['#3f3f46', '#09090b'] };
VIEWS.settings = () => {
  const seg = (key, vals, cur, act) => `<div class="seg">${vals.map(v => `<button class="${cur === v ? 'active' : ''}" data-act="${act}" data-id="${v}">${t(key + v)}</button>`).join('')}</div>`;
  const admin = isAdmin();
  const item = (act, icon, title, sub, danger) => `<button class="setting-item" style="width:100%;text-align:start${danger ? ';color:var(--danger)' : ''}" data-act="${act}"><span class="ico"${danger ? ' style="color:var(--danger)"' : ''}>${ic(icon, '', true)}</span><div class="body"><div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>${ic('chevron', 'flip')}</button>`;
  const admins = S.data.users.filter(u => u.role === 'admin');
  const key = localStorage.getItem('mp_ai_key') || '';
  return {
    title: t('nav_settings'),
    html: `
      <div class="section-title" style="margin-top:4px"><span>${t('appearance')}</span></div>
      <div class="card">
        <div class="field"><label>${t('systemColor')}</label>
          <div class="swatches">${Object.entries(ACCENTS).map(([k, [a, b]]) => `<button class="swatch-w ${S.prefs.accent === k ? 'active' : ''}" data-act="setAccent" data-id="${k}"><span class="swatch" style="background:linear-gradient(135deg,${a},${b})">${S.prefs.accent === k ? ic('check', '', true) : ''}</span>${t('ac_' + k)}</button>`).join('')}</div></div>
        <div class="field"><label>${t('theme')}</label>${seg('th_', ['light', 'dark', 'system'], S.prefs.theme, 'setTheme')}</div>
        <div class="field" style="margin:0"><label>${t('language')}</label>${seg('lang_', ['ar', 'en'], S.prefs.lang, 'setLang')}</div>
      </div>
      <div class="section-title"><span>${t('security')}</span></div>
      <div class="card">
        <div class="field" style="margin:0"><label>${t('autoLock')}</label>
          <select class="input" id="autoLock">${[[0, 'lockOnClose'], [1, 'lock1'], [5, 'lock5'], [15, 'lock15']].map(([v, k]) => opt(v, t(k), +S.prefs.autoLock === v)).join('')}</select>
          <div class="hint">${t('autoLockHint')}</div></div>
      </div>
      ${offlineSettingHTML()}
      <div class="section-title"><span>${t('account')}</span></div>
      <div class="list">
        ${item('editProfile', 'user', t('editProfile'), esc(S.user.name) + ' · @' + esc(S.user.username))}
        ${item('changePassword', 'lock', t('changePassword'))}
        ${!admin && !Remote.on ? '' : item('serverSheet', 'globe', t('serverMode'), Remote.on ? t('connectedTo') + ' ' + esc(Remote.host()) : t('localMode'))}
        ${admin && Remote.on ? item('inviteMarketers', 'megaphone', t('inviteMarketers'), t('mApp')) : ''}
        ${admin && Remote.on ? item('inviteShop', 'storefront', t('inviteShop'), t('shApp')) : ''}
      </div>
      ${admin ? `
      <div class="section-title"><span>${t('adminAccounts')}</span><button data-act="addAdmin">+ ${t('addAdmin')}</button></div>
      <div class="list">${admins.map(u => `<div class="item">${avatar(u)}<div class="body"><div class="t">${esc(u.name)} ${u.id === S.user.id ? `<span class="chip pri">${t('you')}</span>` : ''}</div><div class="s num">@${esc(u.username)}</div></div>${u.id !== S.user.id ? `<button class="icon-btn" data-act="deleteAdmin" data-id="${u.id}" style="color:var(--danger)">${ic('trash')}</button>` : ''}</div>`).join('')}</div>
      <div class="section-title"><span>${ic('ai', '', true)} ${t('aiSettings')}</span></div>
      <div class="card">
        <p class="small muted" style="margin-top:0">${t('aiKeyHint')}</p>
        <div class="field"><label>Anthropic API Key</label><input class="input ltr" id="aiKey" type="password" autocomplete="off" placeholder="sk-ant-..." value="${esc(key)}"></div>
        <div class="btn-row"><button class="btn sm primary" data-act="saveAiKey">${ic('key')}${t('save')}</button>${key ? `<button class="btn sm danger" data-act="clearAiKey">${ic('trash')}${t('remove')}</button>` : ''}</div>
        <div class="hint">${t('aiPrivacy')}</div>
      </div>
      <div class="section-title"><span>${t('business')}</span></div>
      <div class="card"><form id="bizForm">
        <div class="field"><label>${t('companyName')}</label><input class="input" name="company" value="${esc(S.meta.company)}"></div>
        <div class="row2"><div class="field"><label>${t('phone')}</label><input class="input ltr" name="bizPhone" value="${esc(S.meta.bizPhone || '')}"></div>
          <div class="field"><label>${t('taxNo')}</label><input class="input ltr" name="taxNo" value="${esc(S.meta.taxNo || '')}"></div></div>
        <div class="field"><label>${t('address')}</label><input class="input" name="bizAddress" value="${esc(S.meta.bizAddress || '')}"></div>
        <div class="field"><label>${t('invoiceNote')}</label><input class="input" name="invoiceNote" value="${esc(S.meta.invoiceNote || '')}" placeholder="${t('invoiceNotePh')}"></div>
        <div class="row2"><div class="field"><label>${t('currency')}</label><select class="input" name="currency">${CURRENCIES.map(c => `<option ${c === S.meta.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="field"><label>${t('defaultDiscount')} %</label><input class="input ltr" name="defaultDiscount" type="number" step="0.5" min="0" max="100" value="${S.meta.defaultDiscount}"></div></div>
        <div class="field"><label>${t('defaultCommission')} %</label><input class="input ltr" name="defaultCommission" type="number" step="0.5" min="0" max="100" value="${S.meta.defaultCommission}"></div>
        <label class="check" style="justify-content:space-between"><span>${t('allowSignup')}<br><span class="small muted">${t('allowSignupHint')}</span></span><span class="switch"><input type="checkbox" name="allowSignup" ${S.meta.allowSignup ? 'checked' : ''}><span></span></span></label>
        <button class="btn primary block">${t('save')}</button></form></div>
      <div class="section-title"><span>${ic('shield', '', true)} ${t('saleConditions')}</span></div>
      <div class="card"><form id="ruleForm">
        <p class="small muted" style="margin-top:0">${t('saleRulesHint')}</p>
        <div class="row2"><div class="field"><label>${t('r_minAmount')}</label><input class="input ltr" name="minAmount" type="number" min="0" step="1" value="${saleRules().minAmount}"></div>
          <div class="field"><label>${t('r_maxAmount')}</label><input class="input ltr" name="maxAmount" type="number" min="0" step="1" value="${saleRules().maxAmount}"><div class="hint">${t('zeroNoLimit')}</div></div></div>
        <div class="row2"><div class="field"><label>${t('r_maxDays')}</label><input class="input ltr" name="maxDays" type="number" min="1" max="90" step="1" value="${saleRules().maxDays}"></div>
          <div class="field"><label>${t('r_dailyLimit')}</label><input class="input ltr" name="dailyLimit" type="number" min="0" step="1" value="${saleRules().dailyLimit}"><div class="hint">${t('zeroNoLimit')}</div></div></div>
        <label class="check" style="justify-content:space-between;margin-bottom:10px"><span>${t('requireReceipt')}</span><span class="switch"><input type="checkbox" name="requireReceipt" ${saleRules().requireReceipt ? 'checked' : ''}><span></span></span></label>
        <div class="field"><label>${t('receiptAccounts')}</label><input class="input ltr" name="receiptAccounts" value="${esc(S.meta.receiptAccounts || '')}" placeholder="1234567, 7654321"><div class="hint">${t('receiptAccountsHint')}</div></div>
        <div class="small muted" style="margin-bottom:10px">${t('fixedRules')}</div>
        <button class="btn primary block">${t('save')}</button></form></div>
      ${shopAdminCard()}
      <div class="section-title"><span>${t('dataMgmt')}</span></div>
      <div class="list">
        ${item('backup', 'download', t('backup'), t('backupHint'))}
        <label class="setting-item" style="cursor:pointer"><span class="ico">${ic('upload', '', true)}</span><div class="body"><div class="t">${t('restore')}</div><div class="s">${t('restoreHint')}</div></div><input type="file" id="restoreFile" accept="application/json,.json" hidden></label>
        ${item('loadDemo', 'sparkles', t('loadDemo'), t('loadDemoHint'))}
        ${item('wipe', 'trash', t('wipeAll'), t('wipeHint'), true)}
      </div>
      <div class="card" style="margin-top:14px"><div class="small muted">${ic('database')} ${t('dbStats', { u: fmtNum(S.data.users.length), c: fmtNum(S.data.coupons.length), o: fmtNum(S.data.orders.length), cu: fmtNum(S.data.customers.length) })}</div></div>` : ''}
      <button class="btn ghost block" style="margin-top:18px" data-act="logout">${ic('logout', 'flip')}${t('logout')}</button>
      <p class="small muted" style="text-align:center;margin-top:18px">${t('appName')} · v${{ marketer: '1.4.1', supplier: '1.1.0', shop: '1.0.0' }[window.FLAVOR] || '3.4.0'}</p>`,
    mount() {
      mountShopAdmin();
      $('#autoLock').onchange = e => { S.prefs.autoLock = +e.target.value; savePrefs(); toast(t('saved')); };
      const bf = $('#bizForm');
      if (bf) bf.onsubmit = async e => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(bf));
        Object.assign(S.meta, { company: f.company.trim(), currency: f.currency, defaultDiscount: +f.defaultDiscount || 0, defaultCommission: +f.defaultCommission || 0, allowSignup: !!f.allowSignup, bizPhone: f.bizPhone, bizAddress: f.bizAddress, taxNo: f.taxNo, invoiceNote: f.invoiceNote });
        await saveMeta(); toast(t('saved')); rerender(true);
      };
      const rl = $('#ruleForm');
      if (rl) rl.onsubmit = async e => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(rl));
        S.meta.saleRules = { minAmount: Math.max(0, +f.minAmount || 0), maxAmount: Math.max(0, +f.maxAmount || 0), maxDays: Math.min(90, Math.max(1, +f.maxDays || 7)), dailyLimit: Math.max(0, +f.dailyLimit || 0), requireReceipt: !!f.requireReceipt };
        S.meta.receiptAccounts = String(f.receiptAccounts || '').trim();
        await saveMeta(); toast(t('saved'));
      };
      const rf = $('#restoreFile');
      if (rf) rf.onchange = async () => {
        const file = rf.files[0]; if (!file) return;
        if (!await confirmDlg(t('restoreConfirm'))) return;
        try {
          const json = JSON.parse(await file.text());
          await DB.importAll(json); await loadAll();
          if (Remote.on && !S.data.users.some(u => u.id === S.user.id)) { toast(t('restored')); return logout(); }
          S.user = byId('users', S.user.id) || S.data.users.find(u => u.role === 'admin');
          if (!S.user) return logout();
          toast(t('restored')); rerender(true);
        } catch (err) { toast(t('invalidFile'), 'x'); }
      };
    }
  };
};
ACTIONS.setAccent = k => { S.prefs.accent = k; savePrefs(); applyTheme(); rerender(true); };
ACTIONS.saveAiKey = () => { const v = $('#aiKey').value.trim(); if (v) localStorage.setItem('mp_ai_key', v); else localStorage.removeItem('mp_ai_key'); toast(t('saved')); render(); };
ACTIONS.clearAiKey = () => { localStorage.removeItem('mp_ai_key'); toast(t('deleted')); render(); };
ACTIONS.addAdmin = () => formSheet(t('addAdmin'), `
    ${fld(t('fullName'), `<input class="input" name="name" required>`)}
    <div class="row2">${fld(t('username'), `<input class="input ltr" name="username" required pattern="[A-Za-z0-9_.]{3,20}" autocapitalize="off">`)}${fld(t('password'), `<input class="input ltr" name="password" type="password" required minlength="6">`)}</div>
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
  const username = f.username.trim().toLowerCase();
  if (S.data.users.some(u => u.username === username)) { form.querySelector('#fErr').textContent = t('usernameTaken'); return false; }
  const salt = uid();
  await save('users', await setPw({ id: uid(), role: 'admin', name: f.name.trim(), username, status: 'active' }, f.password));
  toast(t('saved')); render();
});
ACTIONS.deleteAdmin = async id => { if (id === S.user.id || !await confirmDlg(t('deleteAdminConfirm'))) return; await remove('users', id); toast(t('deleted')); render(); };

/* ================= MARKETER views ================= */
function myRank(range) {
  if (Remote.on && S.peers) {
    const tot = Object.fromEntries(S.peers.ids.map(p => [p, 0]));
    for (const [p, d, n] of S.peers.days) { const x = +new Date(d + 'T12:00:00'); if (x >= range.from - 432e5 && x <= range.to + 432e5) tot[p] = (tot[p] || 0) + n; }
    const rows = Object.entries(tot).sort((a, b) => b[1] - a[1]);
    return { rank: rows.findIndex(r => r[0] === 'me') + 1, of: rows.length };
  }
  const rows = marketers().filter(m => m.status === 'active').map(m => ({ id: m.id, n: stats(ordersOf({ marketerId: m.id, range })).net })).sort((a, b) => b.n - a.n);
  return { rank: rows.findIndex(r => r.id === S.user.id) + 1, of: rows.length };
}
function shareText(c) {
  const d = c.discountType === 'percent' ? fmtPct(c.discountValue, 2) : fmtMoney(c.discountValue);
  return t('shareMsg', { code: c.code, d, company: S.meta.company || t('appName') });
}
VIEWS.home = () => {
  const me = S.user.id;
  const p = S.ui.homePeriod || '30d';
  const r = periodRange(p), pr = prevRange(r);
  const cur = stats(ordersOf({ marketerId: me, range: r })), prev = stats(ordersOf({ marketerId: me, range: pr }));
  const b = marketerBalance(me);
  const rk = myRank(r);
  const codes = S.data.coupons.filter(c => c.marketerId === me);
  const recent = ordersOf({ marketerId: me }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  return {
    title: t('hello') + (isRTL() ? '، ' : ', ') + S.user.name.split(' ')[0],
    html: `
      ${S.user.status !== 'active' ? `<div class="card" style="border-color:var(--warn);margin-bottom:12px">${ic('info')} ${t('accountNotActive')}</div>` : ''}
      ${outboxHTML()}
      ${feedCard()}
      <div class="hero"><div class="lbl">${t('availableBalance')}</div><div class="big num">${fmtMoney(b.balance)}</div>
        <div class="row"><div>${t('totalEarned')}<b class="num">${fmtMoney(b.earned, true)}</b></div><div>${t('pendingComm')}<b class="num">${fmtMoney(b.pending, true)}</b></div><div>${t('yourRank')}<b class="num">${rk.rank ? '#' + rk.rank + ' / ' + rk.of : '—'}</b></div></div></div>
      ${codes[0] ? `<div class="coupon-card" style="margin-top:14px" data-act="couponSheet" data-id="${codes[0].id}"><div class="small" style="opacity:.8">${t('yourCode')}</div><div class="code">${esc(codes[0].code)}</div>
        <div style="display:flex;gap:8px;margin-top:12px;position:relative;z-index:1"><button class="btn sm" style="background:rgba(255,255,255,.18);color:#fff" data-act="copyCode" data-id="${codes[0].id}">${ic('copy')}${t('copy')}</button><button class="btn sm" style="background:#fff;color:#1e1b4b" data-act="shareCode" data-id="${codes[0].id}">${ic('share')}${t('share')}</button></div></div>` : ''}
      <div style="margin-top:14px">${chips('homePeriod', ['7d', '30d', 'month', '90d', '12m'], periodLabel, '30d')}</div>
      <div class="grid kpis">
        ${kpi(t('myCommission'), fmtMoney(cur.commission, true), 'coins', 'c2', delta(cur.commission, prev.commission))}
        ${kpi(t('salesGenerated'), fmtMoney(cur.net, true), 'chart', '', delta(cur.net, prev.net))}
        ${kpi(t('orders'), fmtNum(cur.count), 'cart', 'c3', delta(cur.count, prev.count))}
        ${kpi(t('customers'), fmtNum(cur.customers), 'users', 'c4', delta(cur.customers, prev.customers))}
      </div>
      <div class="card" style="margin-top:14px"><h3>${ic('chart')}${t('performance')}</h3><div class="chart-box sm"><canvas id="cMe"></canvas></div></div>
      ${aiTeaser(me)}
      <div class="section-title"><span>${t('latestSales')}</span><a href="#/mysales">${t('viewAll')}</a></div>
      ${recent.length ? `<div class="list">${recent.map(o => orderRow(o, true)).join('')}</div>` : empty('cart', t('noSalesYet'))}`,
    mount() { drawTrend($('#cMe'), trendData(r, { marketerId: me })); }
  };
};
VIEWS.mycodes = () => {
  const codes = S.data.coupons.filter(c => c.marketerId === S.user.id);
  return {
    title: t('nav_mycodes'), fab: can('createCodes') ? 'myNewCode' : null,
    html: codes.length ? codes.map(c => {
      const st = couponStatus(c), uses = couponUses(c);
      const s = stats(ordersOf({ couponId: c.id }));
      return `<div class="card"><div class="coupon-card"><div style="display:flex;justify-content:space-between;align-items:center;position:relative;z-index:1"><span class="small" style="opacity:.85">${c.discountType === 'percent' ? fmtPct(c.discountValue, 2) : fmtMoney(c.discountValue)} ${t('off')}</span><span class="chip" style="background:rgba(255,255,255,.2);color:#fff">${t('st_' + st.k)}</span></div>
          <div class="code" style="margin-top:6px">${esc(c.code)}</div>${c.expiresAt ? `<div class="small" style="opacity:.8">${t('expires')}: ${fmtDate(c.expiresAt)}</div>` : ''}</div>
        <div class="stat-row"><div><b class="num">${fmtNum(uses)}${c.maxUses ? '/' + fmtNum(c.maxUses) : ''}</b><span>${t('uses')}</span></div><div><b class="num">${fmtMoney(s.net, true)}</b><span>${t('sales')}</span></div><div><b class="num">${fmtMoney(s.commission, true)}</b><span>${t('myCommission')}</span></div></div>
        <div class="btn-row" style="margin-top:12px"><button class="btn sm" data-act="copyCode" data-id="${c.id}">${ic('copy')}${t('copy')}</button><button class="btn sm" data-act="couponSheet" data-id="${c.id}">${ic('qr')}QR</button><button class="btn sm primary" data-act="shareCode" data-id="${c.id}">${ic('share')}${t('share')}</button></div>${can('editCode') ? `<button class="btn sm ghost block" style="margin-top:10px" data-act="myEditCode" data-id="${c.id}">${ic('edit')}${t('changeMyCode')}</button>` : ''}</div>`;
    }).join('') : empty('ticket', t('noCodesMarketer'))
  };
};
VIEWS.mysales = () => {
  const f = S.ui.msFilter || 'all';
  const arr = ordersOf({ marketerId: S.user.id }).filter(o => f === 'all' || o.status === f).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    title: t('nav_mysales'), fab: can('recordSales') ? 'addOrder' : null,
    html: `${chips('msFilter', ['all', 'completed', 'pending', 'rejected', 'refunded'], v => v === 'all' ? t('all') : t('st_' + v), 'all')}
      <div class="small muted" style="margin:0 2px 10px">${t('mySalesHint')}</div>
      ${outboxHTML()}
      ${can('recordSales') && Offline.active && !Outbox.ready() ? `<div class="card small muted" style="margin-bottom:12px">${ic('globe')} ${t('offlineMode')}</div>` : can('recordSales') ? `<button class="btn primary block" style="margin-bottom:12px" data-act="addOrder">${ic('plus')}${t('recordSale')}</button>` : `<div class="card" style="margin-bottom:12px">${ic('lock')} ${t('noRecordPerm')}</div>`}
      <div id="list">${limited('ms', arr, o => orderRow(o, true), 'cart')}</div>`
  };
};
VIEWS.earnings = () => {
  const b = marketerBalance(S.user.id);
  const hist = S.data.payouts.filter(p => p.marketerId === S.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    title: t('nav_earnings'),
    html: `<div class="hero"><div class="lbl">${t('availableBalance')}</div><div class="big num">${fmtMoney(b.balance)}</div>
      <div class="row"><div>${t('totalEarned')}<b class="num">${fmtMoney(b.earned, true)}</b></div><div>${t('paid')}<b class="num">${fmtMoney(b.paid, true)}</b></div><div>${t('pendingComm')}<b class="num">${fmtMoney(b.pending, true)}</b></div></div></div>
      ${bankCard(S.user, false, true)}
      <div class="section-title"><span>${t('payoutHistory')}</span></div>
      ${hist.length ? `<div class="list">${hist.map(p => `<div class="item"><div class="avatar" style="background:var(--accent)">${ic('wallet')}</div><div class="body"><div class="t">${t('pm_' + p.method)}</div><div class="s">${fmtDate(p.createdAt)}${p.reference ? ' · ' + esc(p.reference) : ''}</div></div><div class="end"><div class="t num">${fmtMoney(p.amount)}</div></div></div>`).join('')}</div>` : empty('wallet', t('noPayouts'))}`
  };
};

/* ================= Sheets & forms ================= */
const fld = (label, inner, hint) => `<div class="field"><label>${label}</label>${inner}${hint != null ? `<div class="hint">${hint}</div>` : ''}</div>`;
const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;
function formSheet(title, body, onSubmit, { submitLabel, onMount, extraFoot = '' } = {}) {
  return openSheet({
    title, body: `<form id="sheetForm" novalidate>${body}<button type="submit" hidden></button></form>`,
    foot: `${extraFoot}<button class="btn primary" data-submit>${submitLabel || t('save')}</button>`,
    onMount(el, api) {
      const form = el.querySelector('#sheetForm');
      const submit = async e => {
        e && e.preventDefault();
        if (!form.reportValidity()) return;
        const r = await onSubmit(Object.fromEntries(new FormData(form)), form, api);
        if (r !== false) api.close();
      };
      form.onsubmit = submit;
      el.querySelector('[data-submit]').onclick = submit;
      onMount && onMount(el, form, api);
    }
  });
}

ACTIONS.noop = () => {};
ACTIONS.logout = () => { Push.signOut(); logout(); };
ACTIONS.toggleTheme = () => toggleTheme();
ACTIONS.toggleLang = () => { toggleLang(); if (Push.token) window.__onPushToken(Push.token); };
ACTIONS.setTheme = v => { S.prefs.theme = v; savePrefs(); applyTheme(); rerender(true); };
ACTIONS.setLang = v => { S.prefs.lang = v; savePrefs(); applyLang(); rerender(true); };
ACTIONS.authMode = m => renderAuth(m);
ACTIONS.setUi = v => { const [k, val] = v.split('|'); S.ui[k] = val; render(); };
ACTIONS.more = k => { S.ui['lim_' + k] = (S.ui['lim_' + k] || 40) + 40; render(); };
ACTIONS.copyCode = (id, el, e) => { e.stopPropagation(); Platform.copy(byId('coupons', id).code); };
ACTIONS.shareCode = (id, el, e) => { e.stopPropagation(); Platform.share(shareText(byId('coupons', id)), t('shareTitle')); };
ACTIONS.mReport = id => { S.ui.rType = 'summary'; S.ui.rMarketer = id; go('#/reports'); };

/* ---------- Marketer form ---------- */
ACTIONS.addMarketer = () => marketerForm();
ACTIONS.editMarketer = id => marketerForm(byId('users', id));
function marketerForm(m) {
  const isNew = !m;
  m = m || { platform: 'instagram', type: 'influencer', commissionRate: S.meta.defaultCommission, status: 'active', perms: { ...DEFAULT_PERMS } };
  const perms = Object.assign({}, DEFAULT_PERMS, m.perms);
  const primary = isNew ? null : S.data.coupons.find(c => c.marketerId === m.id);
  const sec = (icon, label) => `<div class="form-sec">${ic(icon, '', true)}${label}</div>`;
  formSheet(isNew ? t('addMarketer') : t('editMarketer'), `
    ${sec('user', t('secPersonal'))}
    ${fld(t('fullName'), `<input class="input" name="name" required value="${esc(m.name || '')}">`)}
    <div class="row2">${fld(t('age'), `<input class="input ltr" name="age" type="number" min="13" max="100" inputmode="numeric" value="${esc(m.age || '')}">`)}
      ${fld(t('gender'), `<select class="input" name="gender">${opt('', '—', !m.gender)}${opt('m', t('male'), m.gender === 'm')}${opt('f', t('female'), m.gender === 'f')}</select>`)}</div>
    <div class="row2">${fld(t('nationalId'), `<input class="input ltr" name="nationalId" value="${esc(m.nationalId || '')}">`)}
      ${fld(t('nationality'), `<input class="input" name="nationality" value="${esc(m.nationality || '')}">`)}</div>
    <div class="row2">${fld(t('phone'), `<input class="input ltr" name="phone" type="tel" value="${esc(m.phone || '')}">`)}
      ${fld(t('whatsapp'), `<input class="input ltr" name="whatsapp" type="tel" value="${esc(m.whatsapp || '')}">`)}</div>
    <div class="row2">${fld(t('email'), `<input class="input ltr" name="email" type="email" value="${esc(m.email || '')}">`)}
      ${fld(t('city'), `<input class="input" name="city" value="${esc(m.city || '')}">`)}</div>
    ${fld(t('address'), `<input class="input" name="address" value="${esc(m.address || '')}">`)}

    ${sec('key', t('secAccount'))}
    <div class="row2">${fld(t('username'), `<input class="input ltr" name="username" required pattern="[A-Za-z0-9_.]{3,20}" autocapitalize="off" value="${esc(m.username || '')}">`)}
      ${fld(isNew ? t('password') : t('newPassword'), `<input class="input ltr" name="password" type="password" ${isNew ? 'required' : ''} minlength="6" placeholder="${isNew ? '' : t('leaveBlank')}">`)}</div>
    <div class="row2">${fld(t('status'), `<select class="input" name="status">${['active', 'suspended'].map(s => opt(s, t('st_' + s), m.status === s)).join('')}</select>`)}
      ${fld(t('type'), `<select class="input" name="type">${['influencer', 'affiliate', 'ambassador', 'agency'].map(p => opt(p, t('type_' + p), m.type === p)).join('')}</select>`)}</div>

    ${sec('ticket', t('secCode'))}
    <div class="row2">${fld(t('code'), `<div style="display:flex;gap:6px"><input class="input code ltr" name="code" ${isNew || primary ? 'required' : ''} maxlength="7" minlength="7" pattern="[A-Za-z0-9]{7}" value="${esc(primary?.code || '')}" style="flex:1;min-width:0"><button type="button" class="btn" style="padding:0 12px" data-gen>${ic('sparkles')}</button></div>`, t('codeRule'))}
      ${fld(t('discount') + ' %', `<input class="input ltr" name="discount" type="number" min="0" max="100" step="0.5" value="${primary ? (primary.discountType === 'percent' ? primary.discountValue : '') : S.meta.defaultDiscount}" ${primary && primary.discountType !== 'percent' ? 'disabled placeholder="' + esc(fmtMoney(primary.discountValue)) + '"' : ''}>`)}</div>

    ${sec('megaphone', t('secSocial'))}
    <div class="row2">${fld(t('platform'), `<select class="input" name="platform">${Object.keys(PLATFORMS).map(p => opt(p, t('pf_' + p), m.platform === p)).join('')}</select>`)}
      ${fld(t('followers'), `<input class="input ltr" name="followers" type="number" min="0" value="${m.followers || ''}">`)}</div>
    ${fld(t('handle'), `<input class="input ltr" name="handle" value="${esc(m.handle || '')}" placeholder="@name">`)}

    ${sec('bank', t('secBank'))}
    ${fld(t('commissionRate') + ' %', `<input class="input ltr" name="commissionRate" type="number" step="0.5" min="0" max="100" required value="${m.commissionRate}">`)}
    <div class="row2">${fld(t('bankName'), `<select class="input" name="bankName">${opt('', '—', !m.bankName)}${BANKS.map(b => opt(b, t('bk_' + b), m.bankName === b)).join('')}</select>`)}
      ${fld(t('accountName'), `<input class="input" name="accountName" value="${esc(m.accountName || '')}">`)}</div>
    <div class="row2">${fld(t('accountNumber'), `<input class="input ltr" name="accountNumber" inputmode="numeric" value="${esc(m.accountNumber || '')}">`)}
      ${fld('IBAN', `<input class="input ltr" name="iban" value="${esc(m.iban || '')}">`)}</div>

    ${sec('shield', t('permissions'))}
    ${fld(t('roleTemplate'), `<select class="input" name="roleTpl">${[...Object.keys(ROLES), 'custom'].map(r => opt(r, t('role_' + r) + ' — ' + t('roleh_' + r), roleOf(m.perms) === r)).join('')}</select>`, t('rbacNote'))}
    <div class="list" style="box-shadow:none">${PERMS.map(p => `<label class="item" style="cursor:pointer"><div class="body"><div class="t">${t('perm_' + p)}</div><div class="s">${t('permh_' + p)}</div></div><span class="switch"><input type="checkbox" name="perm_${p}" ${perms[p] ? 'checked' : ''}><span></span></span></label>`).join('')}</div>
    ${fld(t('notes'), `<textarea class="input" name="notes">${esc(m.notes || '')}</textarea>`)}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const err = msg => { form.querySelector('#fErr').textContent = msg; form.querySelector('#fErr').scrollIntoView({ block: 'center' }); return false; };
    const username = f.username.trim().toLowerCase();
    if (S.data.users.some(u => u.username === username && u.id !== m.id)) return err(t('usernameTaken'));
    const code = normCode(f.code);
    if (code && !CODE_RE.test(code)) return err(t('codeRule'));
    if (code && S.data.coupons.some(c => c.code === code && c.id !== primary?.id)) return err(t('codeTaken'));
    const data = {
      name: f.name.trim(), username, age: +f.age || '', gender: f.gender, nationalId: f.nationalId, nationality: f.nationality, phone: f.phone, whatsapp: f.whatsapp,
      email: f.email, city: f.city, address: f.address, status: f.status, type: f.type, platform: f.platform, followers: +f.followers || 0, handle: f.handle,
      commissionRate: +f.commissionRate || 0, bankName: f.bankName, accountName: f.accountName, accountNumber: f.accountNumber, iban: f.iban, notes: f.notes,
      perms: Object.fromEntries(PERMS.map(p => [p, !!f['perm_' + p]]))
    };
    if (isNew) {
      const u = await createMarketer({ ...data, password: f.password }, !!code, f.discount === undefined ? S.meta.defaultDiscount : +f.discount, code);
      toast(t('marketerAdded')); go('#/marketer/' + u.id);
    } else {
      Object.assign(m, data);
      if (f.password) await setPw(m, f.password);
      await save('users', m);
      if (primary) {
        primary.code = code;
        if (primary.discountType === 'percent' && f.discount !== undefined && f.discount !== '') primary.discountValue = +f.discount;
        await save('coupons', primary);
      } else if (code) {
        await save('coupons', { id: uid(), code, marketerId: m.id, discountType: 'percent', discountValue: +f.discount || S.meta.defaultDiscount, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true });
      }
      if (S.user.id === m.id) S.user = m;
      toast(t('saved')); render();
    }
  }, {
    onMount(el, form) {
      const tpl = form.roleTpl;
      tpl.onchange = () => { const r = ROLES[tpl.value]; if (r) PERMS.forEach(k => { form['perm_' + k].checked = !!r[k]; }); };
      PERMS.forEach(k => form['perm_' + k].addEventListener('change', () => { tpl.value = roleOf(Object.fromEntries(PERMS.map(p => [p, form['perm_' + p].checked]))); }));
      const gen = () => { form.code.value = genCode(form.username.value || form.name.value, String(form.discount.value || '').replace('.', '').padStart(2, '0').slice(0, 2)); };
      el.querySelector('[data-gen]').onclick = gen;
      form.code.addEventListener('input', () => { form.code.value = normCode(form.code.value).slice(0, 7); });
      if (isNew) form.username.addEventListener('change', () => { if (!form.code.value) gen(); });
    }
  });
}
function infoRow(label, val, full) { return val ? `<div class="${full ? 'full' : ''}"><span>${label}</span><b>${esc(val)}</b></div>` : ''; }
function personalCard(m) {
  return `<div class="card" style="margin-top:14px"><h3>${ic('id')}${t('secPersonal')}</h3><div class="info-grid">
    ${infoRow(t('age'), m.age ? m.age + ' ' + t('years') : '')}${infoRow(t('gender'), m.gender ? t(m.gender === 'm' ? 'male' : 'female') : '')}
    ${infoRow(t('nationalId'), m.nationalId)}${infoRow(t('nationality'), m.nationality)}
    ${infoRow(t('phone'), m.phone)}${infoRow(t('whatsapp'), m.whatsapp)}
    ${infoRow(t('email'), m.email, true)}${infoRow(t('city'), m.city)}${infoRow(t('joined'), fmtDate(m.createdAt))}
    ${infoRow(t('address'), m.address, true)}${infoRow(t('notes'), m.notes, true)}</div></div>`;
}
function bankCard(m, admin, self) {
  const has = m.accountNumber || m.iban || m.bankName || m.payoutInfo;
  return `<div class="card" style="margin-top:14px"><h3>${ic('bank')}${t('secBank')}</h3>
    ${has ? `<div class="info-grid">${infoRow(t('bankName'), m.bankName ? t('bk_' + m.bankName) : '')}${infoRow(t('accountName'), m.accountName)}
      ${infoRow(t('accountNumber'), m.accountNumber, true)}${infoRow('IBAN', m.iban, true)}${!m.accountNumber && m.payoutInfo ? infoRow(t('payoutInfo'), m.payoutInfo, true) : ''}</div>
      ${m.accountNumber ? `<button class="btn sm ghost" style="margin-top:10px" data-act="copyText" data-id="${esc(m.accountNumber)}">${ic('copy')}${t('copyAccount')}</button>` : ''}`
    : `<div class="muted">${t('noPayoutInfo')}</div>`}
    ${self ? `<button class="btn sm" style="margin-top:10px" data-act="editProfile">${ic('edit')}${t('edit')}</button>` : ''}</div>`;
}
ACTIONS.copyText = v => Platform.copy(v);
ACTIONS.toggleMarketer = async id => {
  const m = byId('users', id);
  m.status = m.status === 'active' ? 'suspended' : 'active';
  await save('users', m); toast(t(m.status === 'active' ? 'activated' : 'suspended')); render();
};
ACTIONS.deleteMarketer = async id => {
  const hasOrders = S.data.orders.some(o => o.marketerId === id);
  if (!await confirmDlg(hasOrders ? t('deleteMarketerWithOrders') : t('deleteMarketerConfirm'))) return;
  if (hasOrders) { const m = byId('users', id); m.status = 'suspended'; await save('users', m); for (const c of S.data.coupons.filter(c => c.marketerId === id)) { c.active = false; await save('coupons', c); } toast(t('suspended')); render(); return; }
  for (const c of S.data.coupons.filter(c => c.marketerId === id)) await remove('coupons', c.id);
  for (const p of S.data.payouts.filter(p => p.marketerId === id)) await remove('payouts', p.id);
  await remove('users', id); toast(t('deleted')); go('#/marketers');
};

/* ---------- Coupon ---------- */
ACTIONS.addCoupon = mid => couponForm(null, mid);
ACTIONS.editCoupon = id => { closeAllSheets(); setTimeout(() => couponForm(byId('coupons', id)), 200); };
function couponForm(c, mid) {
  const isNew = !c;
  const ms = marketers();
  if (!ms.length) { toast(t('addMarketerFirst'), 'info'); return; }
  const m0 = byId('users', mid) || ms[0];
  c = c || { code: '', marketerId: m0.id, discountType: 'percent', discountValue: S.meta.defaultDiscount, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true };
  formSheet(isNew ? t('addCode') : t('editCode'), `
    ${fld(t('marketer'), `<select class="input" name="marketerId">${ms.map(m => opt(m.id, m.name + ' (@' + m.username + ')', m.id === c.marketerId)).join('')}</select>`)}
    ${fld(t('code'), `<div style="display:flex;gap:8px"><input class="input code ltr" name="code" required maxlength="7" minlength="7" pattern="[A-Za-z0-9]{7}" value="${esc(c.code)}" style="flex:1"><button type="button" class="btn" data-gen title="auto">${ic('sparkles')}</button></div>`, t('codeRule'))}
    <div class="row2">${fld(t('discountType'), `<select class="input" name="discountType">${opt('percent', t('percent'), c.discountType === 'percent')}${opt('fixed', t('fixed'), c.discountType === 'fixed')}</select>`)}
      ${fld(t('discountValue'), `<input class="input ltr" name="discountValue" type="number" step="0.01" min="0" required value="${c.discountValue}">`)}</div>
    <div class="row2">${fld(t('commissionOverride') + ' %', `<input class="input ltr" name="commissionRate" type="number" step="0.5" min="0" max="100" value="${c.commissionRate}" placeholder="${t('useMarketerRate')}">`)}
      ${fld(t('maxUses'), `<input class="input ltr" name="maxUses" type="number" min="0" value="${c.maxUses || ''}" placeholder="${t('unlimited')}">`)}</div>
    <div class="row2">${fld(t('minOrder'), `<input class="input ltr" name="minOrder" type="number" min="0" step="0.01" value="${c.minOrder || ''}">`)}
      ${fld(t('expiryDate'), `<input class="input ltr" name="expiresAt" type="date" value="${c.expiresAt ? toDateInput(c.expiresAt) : ''}">`)}</div>
    ${fld(t('campaign'), `<select class="input" name="campaignId">${opt('', '—', !c.campaignId)}${S.data.campaigns.map(cp => opt(cp.id, cp.name, cp.id === c.campaignId)).join('')}</select>`)}
    <label class="check" style="justify-content:space-between"><span>${t('active')}</span><span class="switch"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}><span></span></span></label>
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const code = normCode(f.code);
    if (!CODE_RE.test(code)) { form.querySelector('#fErr').textContent = t('codeRule'); return false; }
    if (S.data.coupons.some(x => x.code === code && x.id !== c.id)) { form.querySelector('#fErr').textContent = t('codeTaken'); return false; }
    if (f.discountType === 'percent' && +f.discountValue > 100) { form.querySelector('#fErr').textContent = t('pctMax'); return false; }
    Object.assign(c, { id: c.id || uid(), code, marketerId: f.marketerId, discountType: f.discountType, discountValue: +f.discountValue, commissionRate: f.commissionRate === '' ? '' : +f.commissionRate, maxUses: +f.maxUses || 0, minOrder: +f.minOrder || 0, expiresAt: f.expiresAt ? new Date(f.expiresAt + 'T23:59:59').toISOString() : '', campaignId: f.campaignId, active: !!f.active });
    await save('coupons', c); toast(t('saved')); render();
  }, {
    onMount(el, form) {
      const gen = () => { const m = byId('users', form.marketerId.value); form.code.value = genCode(m?.username || 'CODE', form.discountType.value === 'percent' ? String(Math.round(+form.discountValue.value || 0)).padStart(2, '0').slice(-2) : ''); };
      el.querySelector('[data-gen]').onclick = gen;
      form.code.addEventListener('input', () => { form.code.value = normCode(form.code.value).slice(0, 7); });
      if (isNew) gen();
    }
  });
}
/* Marketer: change own code / create own code (permission based) */
function myCodeForm(c) {
  const isNew = !c;
  formSheet(isNew ? t('addCode') : t('changeMyCode'), `
    ${fld(t('newCode'), `<input class="input code ltr" name="code" required maxlength="7" minlength="7" pattern="[A-Za-z0-9]{7}" value="${esc(c?.code || '')}" style="font-size:20px;text-align:center;letter-spacing:.3em">`, t('codeRule'))}
    ${isNew ? `<div class="calc"><div><span class="muted">${t('discount')}</span><b class="num">${fmtPct(S.meta.defaultDiscount, 2)}</b></div></div>` : `<div class="small muted">${t('changeCodeNote')}</div>`}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const code = normCode(f.code);
    const e = form.querySelector('#fErr');
    if (!CODE_RE.test(code)) { e.textContent = t('codeRule'); return false; }
    if (S.data.coupons.some(x => x.code === code && x.id !== c?.id)) { e.textContent = t('codeTaken'); return false; }
    if (isNew) await save('coupons', { id: uid(), code, marketerId: S.user.id, discountType: 'percent', discountValue: S.meta.defaultDiscount, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true });
    else { c.code = code; await save('coupons', c); }
    toast(t('saved')); render();
  }, { onMount(el, form) { form.code.addEventListener('input', () => { form.code.value = normCode(form.code.value).slice(0, 7); }); } });
}
ACTIONS.myEditCode = id => { const c = byId('coupons', id); if (c && c.marketerId === S.user.id && can('editCode')) myCodeForm(c); };
ACTIONS.myNewCode = () => { if (can('createCodes')) myCodeForm(); };
ACTIONS.couponSheet = id => {
  const c = byId('coupons', id); if (!c) return;
  const m = byId('users', c.marketerId), st = couponStatus(c), s = stats(ordersOf({ couponId: id }));
  const admin = isAdmin();
  const s2 = openSheet({
    title: t('codeDetails'),
    body: `<div class="coupon-card"><div class="small" style="opacity:.85;position:relative;z-index:1">${esc(m?.name || '')} · ${c.discountType === 'percent' ? fmtPct(c.discountValue, 2) : fmtMoney(c.discountValue)} ${t('off')}</div><div class="code">${esc(c.code)}</div><span class="chip" style="background:rgba(255,255,255,.2);color:#fff">${t('st_' + st.k)}</span></div>
      <div style="text-align:center;margin:16px 0"><div class="qr">${qrSVG(c.code)}</div><div class="small muted" style="margin-top:6px">${t('qrHint')}</div></div>
      <div class="stat-row"><div><b class="num">${fmtNum(couponUses(c))}${c.maxUses ? '/' + fmtNum(c.maxUses) : ''}</b><span>${t('uses')}</span></div><div><b class="num">${fmtMoney(s.net, true)}</b><span>${t('sales')}</span></div><div><b class="num">${fmtMoney(s.commission, true)}</b><span>${t('commissions')}</span></div></div>
      <div class="calc" style="margin-top:14px">
        <div><span class="muted">${t('commissionRate')}</span><b class="num">${fmtPct(c.commissionRate !== '' ? c.commissionRate : (m?.commissionRate || 0), 2)}</b></div>
        <div><span class="muted">${t('minOrder')}</span><b class="num">${c.minOrder ? fmtMoney(c.minOrder) : '—'}</b></div>
        <div><span class="muted">${t('expiryDate')}</span><b>${c.expiresAt ? fmtDate(c.expiresAt) : t('never')}</b></div>
        <div><span class="muted">${t('campaign')}</span><b>${esc(byId('campaigns', c.campaignId)?.name || '—')}</b></div>
        <div><span class="muted">${t('discountsGiven')}</span><b class="num">${fmtMoney(s.discount)}</b></div>
      </div>
      <div class="btn-row"><button class="btn sm" data-act="copyCode" data-id="${id}">${ic('copy')}${t('copy')}</button><button class="btn sm primary" data-act="shareCode" data-id="${id}">${ic('share')}${t('share')}</button></div>
      ${admin ? `<div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="editCoupon" data-id="${id}">${ic('edit')}${t('edit')}</button><button class="btn sm" data-act="toggleCoupon" data-id="${id}">${ic(c.active ? 'lock' : 'check')}${t(c.active ? 'deactivate' : 'activate')}</button><button class="btn sm danger" data-act="deleteCoupon" data-id="${id}">${ic('trash')}</button></div>` : ''}`
  });
  return s2;
};
ACTIONS.toggleCoupon = async id => { const c = byId('coupons', id); c.active = !c.active; await save('coupons', c); closeAllSheets(); toast(t('saved')); render(); };
ACTIONS.deleteCoupon = async id => {
  const used = S.data.orders.some(o => o.couponId === id);
  if (!await confirmDlg(used ? t('deleteCodeUsed') : t('deleteCodeConfirm'))) return;
  if (used) { const c = byId('coupons', id); c.active = false; await save('coupons', c); } else await remove('coupons', id);
  closeAllSheets(); toast(used ? t('deactivated') : t('deleted')); render();
};

/* ---------- Order ---------- */
ACTIONS.addOrder = () => isAdmin() ? orderForm() : saleForm();
ACTIONS.editOrder = id => { if (!isAdmin()) return; closeAllSheets(); setTimeout(() => orderForm(byId('orders', id)), 200); };
function orderForm(o) {
  const isNew = !o;
  o = o || { customerId: '', couponId: '', subtotal: '', status: 'completed', createdAt: nowISO(), channel: 'online', note: '', items: '' };
  const admin = isAdmin();
  const myCodes = admin ? [] : S.data.coupons.filter(c => c.marketerId === S.user.id && couponStatus(c).k === 'active');
  if (!admin && !myCodes.length) { toast(t('noActiveCode'), 'info'); return; }
  const custs = admin ? [...S.data.customers].sort((a, b) => a.name.localeCompare(b.name)) : [];
  formSheet(isNew ? t('newOrder') : t('editOrder') + ' #' + o.number, `
    ${fld(t('customer'), `<select class="input" name="customerId">${opt('', t('guest'), !o.customerId)}${opt('__new', '+ ' + t('newCustomer'), !admin)}${custs.map(c => opt(c.id, c.name + (c.phone ? ' · ' + c.phone : ''), c.id === o.customerId)).join('')}</select>`)}
    <div id="newCust" class="row2 hidden">${fld(t('name'), `<input class="input" name="cName">`)}${fld(t('phone'), `<input class="input ltr" name="cPhone" type="tel">`)}</div>
    ${admin && Supply.products().length ? `<div class="row2">${fld(t('product'), `<select class="input" name="productId">${opt('', '—', !o.productId)}${[...Supply.products()].sort((a, b) => a.name.localeCompare(b.name)).map(p => opt(p.id, p.name + ' · ' + fmtMoney(+p.price || 0) + (Supply.stock(p).stockState === 'service' ? '' : ' · ' + t('availableN', { n: fmtNum(Supply.stock(p).available) })), p.id === o.productId)).join('')}</select>`)}
      ${fld(t('qty'), `<input class="input ltr" name="qty" type="number" min="1" step="1" inputmode="numeric" value="${o.qty || 1}">`)}</div>` : ''}
    ${fld(t('items'), `<input class="input" name="items" value="${esc(o.items || '')}" placeholder="${t('itemsPh')}">`)}
    ${admin ? fld(t('discountCode'), `<input class="input code ltr" name="code" maxlength="7" value="${esc(codeOf(o.couponId))}" placeholder="${t('optional')}" autocapitalize="characters">`, '')
      : fld(t('discountCode'), `<select class="input code" name="code">${myCodes.map(c => opt(c.code, c.code)).join('')}</select>`, '')}
    <div class="row2">${fld(t('subtotal'), `<input class="input ltr" name="subtotal" type="number" min="0" step="0.01" required inputmode="decimal" value="${o.subtotal}">`)}
      ${admin ? fld(t('status'), `<select class="input" name="status">${['completed', 'pending', 'refunded'].map(s => opt(s, t('st_' + s), o.status === s)).join('')}</select>`) : fld(t('status'), `<input class="input" disabled value="${t('st_pending')} — ${t('awaitApproval')}">`)}</div>
    <div class="row2">${fld(t('date'), `<input class="input ltr" name="createdAt" type="datetime-local" required value="${toDTInput(o.createdAt)}">`)}
      ${fld(t('channel'), `<select class="input" name="channel">${['online', 'store', 'app', 'whatsapp', 'phone'].map(s => opt(s, t('ch_' + s), o.channel === s)).join('')}</select>`)}</div>
    <div class="row2">${fld(t('payBank'), `<select class="input" name="payBank">${opt('', '—', !o.payBank)}${bankOpts(o.payBank)}</select>`)}
      ${fld(t('transferRef'), `<input class="input ltr" name="transferRef" value="${esc(o.transferRef || '')}" placeholder="${t('optional')}" autocapitalize="characters">`)}</div>
    <div class="calc" id="calc"></div>
    ${fld(t('note'), `<input class="input" name="note" value="${esc(o.note || '')}">`)}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const err = form.querySelector('#fErr');
    const v = validateCoupon(f.code, +f.subtotal, o.id);
    if (!v.ok) { err.textContent = v.reason; return false; }
    if (f.transferRef && refUsed(f.transferRef, f.payBank, o.id)) { err.textContent = t('c_refDup'); return false; }
    let customerId = f.customerId;
    if (customerId === '__new') {
      if (!f.cName.trim()) { err.textContent = t('customerNameReq'); return false; }
      const cu = await save('customers', { id: uid(), name: f.cName.trim(), phone: f.cPhone, email: '', city: '', marketerId: v.coupon ? v.coupon.marketerId : '', createdAt: new Date(f.createdAt).toISOString() });
      customerId = cu.id;
    } else if (customerId && v.coupon) {
      const cu = byId('customers', customerId);
      if (cu && !cu.marketerId) { cu.marketerId = v.coupon.marketerId; await save('customers', cu); }
    }
    // linked to a product: the stock must cover the quantity (the order's own quantity counts back)
    const prod = f.productId ? byId('products', f.productId) : null, qty = Math.max(1, Math.floor(+f.qty || 1));
    const st = admin ? f.status : 'pending';
    if (prod && (st === 'pending' || st === 'completed') && !StockCore.canTake(Supply.stock(prod), qty, isNew ? null : { ...o })) { err.textContent = t('c_stock') + ' — ' + t('c_stockWhy', { n: fmtNum(Math.max(0, Supply.stock(prod).available || 0)) }); return false; }
    if (prod) Object.assign(o, { productId: prod.id, qty, unitPrice: +o.unitPrice && o.productId === prod.id ? o.unitPrice : +prod.price || 0, supplierId: prod.supplierId || '' });
    else { delete o.productId; delete o.qty; delete o.unitPrice; delete o.supplierId; }
    const calc = computeOrder(f.subtotal, v.coupon);
    if (isNew) { o.id = uid(); o.number = S.meta.nextOrderNo++; await saveMeta(); }
    Object.assign(o, { customerId, couponId: v.coupon?.id || '', marketerId: v.coupon?.marketerId || '', subtotal: round2(+f.subtotal), discount: calc.discount, total: calc.total, commission: calc.commission, commissionRate: calc.rate, status: admin ? f.status : 'pending', createdAt: new Date(f.createdAt).toISOString(), channel: f.channel, note: f.note, items: f.items, createdBy: o.createdBy || S.user.id, payBank: f.payBank || '', transferRef: normRef(f.transferRef) });
    await save('orders', o);
    toast(isNew ? t('orderAdded') : t('saved')); render();
  }, {
    onMount(el, form) {
      const upd = () => {
        el.querySelector('#newCust').classList.toggle('hidden', form.customerId.value !== '__new');
        const sub = +form.subtotal.value || 0;
        const v = validateCoupon(form.code.value, sub, o.id);
        const hint = form.code.parentElement.querySelector('.hint');
        hint.className = 'hint ' + (v.none ? '' : v.ok ? 'ok' : 'bad');
        hint.textContent = v.none ? '' : v.ok ? `✓ ${v.marketer?.name || ''} · ${v.coupon.discountType === 'percent' ? fmtPct(v.coupon.discountValue, 2) : fmtMoney(v.coupon.discountValue)}` : '✕ ' + v.reason;
        const c = computeOrder(sub, v.ok ? v.coupon : null);
        el.querySelector('#calc').innerHTML = `<div><span class="muted">${t('subtotal')}</span><span class="num">${fmtMoney(sub)}</span></div>
          <div><span class="muted">${t('discount')}</span><span class="num down">− ${fmtMoney(c.discount)}</span></div>
          <div><span class="muted">${t('commission')} (${fmtPct(c.rate, 2)})</span><span class="num">${fmtMoney(c.commission)}</span></div>
          <div class="tot"><span>${t('total')}</span><span class="num">${fmtMoney(c.total)}</span></div>`;
      };
      ['input', 'change'].forEach(ev => form.addEventListener(ev, upd));
      if (form.productId) ['productId', 'qty'].forEach(n => form.elements[n].addEventListener('input', () => {
        const p = byId('products', form.productId.value); if (!p) return;
        const q = Math.max(1, Math.floor(+form.qty.value || 1));
        if (+p.price > 0) form.subtotal.value = round2(p.price * q);
        form.items.value = p.name + ' × ' + q; upd();
      }));
      upd();
    }
  });
}
ACTIONS.orderSheet = id => {
  if (!isAdmin()) return ACTIONS.mySaleSheet(id);
  const o = byId('orders', id); if (!o) return;
  const cu = byId('customers', o.customerId), m = byId('users', o.marketerId);
  openSheet({
    title: t('order') + ' #' + o.number,
    body: `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><div class="muted">${fmtDateTime(o.createdAt)}</div>${statusChip(o.status)}</div>
      <div class="calc">
        ${o.source === 'shop' ? `<div><span class="muted">${t('source')}</span><span class="chip pri">${ic('storefront')}${t('shApp')}</span></div>` : ''}
        <div><span class="muted">${t('customer')}</span><b>${esc(o.buyerName || cu?.name || t('guest'))}</b></div>
        ${o.buyerPhone || cu?.phone ? `<div><span class="muted">${t('phone')}</span><span class="num ltr">${esc(o.buyerPhone || cu.phone)}</span></div>` : ''}
        <div><span class="muted">${t('channel')}</span><span>${t('ch_' + (o.channel || 'online'))}</span></div>
        <div><span class="muted">${t('discountCode')}</span>${o.couponId ? `<span class="code-badge">${esc(codeOf(o.couponId))}</span>` : '<span>—</span>'}</div>
        <div><span class="muted">${t('marketer')}</span><span>${m ? `<a href="#/marketer/${m.id}" data-go="#/marketer/${m.id}">${esc(m.name)}</a>` : '—'}</span></div>
      </div>
      <div class="calc">
        <div><span class="muted">${t('subtotal')}</span><span class="num">${fmtMoney(o.subtotal)}</span></div>
        <div><span class="muted">${t('discount')}</span><span class="num down">− ${fmtMoney(o.discount)}</span></div>
        <div><span class="muted">${t('commission')} (${fmtPct(o.commissionRate || 0, 2)})</span><span class="num">${fmtMoney(o.commission)}</span></div>
        <div class="tot"><span>${t('total')}</span><span class="num">${fmtMoney(o.total)}</span></div>
      </div>
      ${Array.isArray(o.lines) && o.lines.length ? orderLinesHTML(o) : o.items ? `<p><b>${t('items')}:</b> ${esc(o.items)}</p>` : ''}${o.note ? `<p class="muted">${esc(o.note)}</p>` : ''}
      ${paymentBlock(o)}
      <div class="field" style="margin-top:12px"><label>${t('changeStatus')}</label><div class="seg">${['completed', 'pending', 'refunded', 'rejected'].map(s => `<button class="${o.status === s ? 'active' : ''}" data-act="setOrderStatus" data-id="${id}|${s}">${t('st_' + s)}</button>`).join('')}</div></div>
      <div class="form-sec">${ic('invoice', '', true)}${t('invoice')}</div>
      <div class="btn-row"><button class="btn sm primary" data-act="invoicePdf" data-id="${id}">${ic('pdf')}PDF</button><button class="btn sm" data-act="invoicePrint" data-id="${id}">${ic('printer')}${t('print')}</button><button class="btn sm" data-act="invoiceShare" data-id="${id}">${ic('share')}${t('share')}</button></div>
      <div class="btn-row" style="margin-top:10px"><button class="btn sm" data-act="editOrder" data-id="${id}">${ic('edit')}${t('edit')}</button><button class="btn sm danger" data-act="deleteOrder" data-id="${id}">${ic('trash')}${t('delete')}</button></div>`
  });
};
ACTIONS.setOrderStatus = async v => { if (!isAdmin()) return; const [id, s] = v.split('|'); const o = byId('orders', id); o.status = s; await save('orders', o); closeAllSheets(); toast(t('saved')); render(); };
ACTIONS.deleteOrder = async id => { if (!isAdmin()) return; if (!await confirmDlg(t('deleteOrderConfirm'))) return; await remove('orders', id); closeAllSheets(); toast(t('deleted')); render(); };

/* ---------- Customer ---------- */
ACTIONS.addCustomer = () => customerForm();
ACTIONS.editCustomer = id => { closeAllSheets(); setTimeout(() => customerForm(byId('customers', id)), 200); };
function customerForm(c) {
  const isNew = !c; c = c || { marketerId: '' };
  formSheet(isNew ? t('newCustomer') : t('editCustomer'), `
    ${fld(t('name'), `<input class="input" name="name" required value="${esc(c.name || '')}">`)}
    <div class="row2">${fld(t('phone'), `<input class="input ltr" name="phone" type="tel" value="${esc(c.phone || '')}">`)}${fld(t('email'), `<input class="input ltr" name="email" type="email" value="${esc(c.email || '')}">`)}</div>
    ${fld(t('city'), `<input class="input" name="city" value="${esc(c.city || '')}">`)}
    ${fld(t('acquiredBy'), `<select class="input" name="marketerId">${opt('', t('organic'), !c.marketerId)}${marketers().map(m => opt(m.id, m.name, m.id === c.marketerId)).join('')}</select>`)}`,
    async f => { Object.assign(c, { id: c.id || uid(), name: f.name.trim(), phone: f.phone, email: f.email, city: f.city, marketerId: f.marketerId }); await save('customers', c); toast(t('saved')); render(); });
}
ACTIONS.customerSheet = id => {
  const c = byId('customers', id); if (!c) return;
  const os = S.data.orders.filter(o => o.customerId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const s = stats(os);
  openSheet({
    title: c.name,
    body: `<div class="stat-row" style="margin-top:0"><div><b class="num">${fmtMoney(s.net, true)}</b><span>${t('totalSpent')}</span></div><div><b class="num">${fmtNum(s.count)}</b><span>${t('orders')}</span></div><div><b class="num">${fmtMoney(s.discount, true)}</b><span>${t('saved_')}</span></div></div>
      <div class="calc" style="margin-top:14px"><div><span class="muted">${t('phone')}</span><span class="num">${esc(c.phone || '—')}</span></div><div><span class="muted">${t('email')}</span><span class="num">${esc(c.email || '—')}</span></div><div><span class="muted">${t('city')}</span><span>${esc(c.city || '—')}</span></div><div><span class="muted">${t('acquiredBy')}</span><span>${esc(byId('users', c.marketerId)?.name || t('organic'))}</span></div><div><span class="muted">${t('since')}</span><span>${fmtDate(c.createdAt)}</span></div></div>
      ${os.length ? `<div class="list">${os.slice(0, 20).map(o => orderRow(o)).join('')}</div>` : ''}
      <div class="btn-row" style="margin-top:14px"><button class="btn sm" data-act="editCustomer" data-id="${id}">${ic('edit')}${t('edit')}</button><button class="btn sm danger" data-act="deleteCustomer" data-id="${id}">${ic('trash')}${t('delete')}</button></div>`
  });
};
ACTIONS.deleteCustomer = async id => {
  if (!await confirmDlg(t('deleteCustomerConfirm'))) return;
  for (const o of S.data.orders.filter(o => o.customerId === id)) { o.customerId = ''; await save('orders', o); }
  await remove('customers', id); closeAllSheets(); toast(t('deleted')); render();
};

/* ---------- Campaign ---------- */
ACTIONS.addCampaign = () => campaignForm();
ACTIONS.editCampaign = id => campaignForm(byId('campaigns', id));
function campaignForm(cp) {
  const isNew = !cp; cp = cp || { platform: 'instagram', startDate: toDateInput(new Date()), endDate: toDateInput(addDays(new Date(), 30)), budget: '' };
  const s = !isNew && campaignStats(cp);
  formSheet(isNew ? t('newCampaign') : cp.name, `
    ${!isNew ? `<div class="stat-row" style="margin:0 0 14px;grid-template-columns:repeat(4,1fr)"><div><b class="num">${fmtMoney(s.net, true)}</b><span>${t('netSales')}</span></div><div><b class="num">${fmtMoney(s.cost, true)}</b><span>${t('totalCost')}</span></div><div><b class="num">${s.roas.toFixed(2)}x</b><span>ROAS</span></div><div><b class="num ${s.roi >= 0 ? 'up' : 'down'}">${fmtPct(s.roi, 0)}</b><span>ROI</span></div></div>` : ''}
    ${fld(t('campaignName'), `<input class="input" name="name" required value="${esc(cp.name || '')}">`)}
    <div class="row2">${fld(t('platform'), `<select class="input" name="platform">${Object.keys(PLATFORMS).map(p => opt(p, t('pf_' + p), cp.platform === p)).join('')}</select>`)}
      ${fld(t('budget'), `<input class="input ltr" name="budget" type="number" min="0" step="0.01" value="${cp.budget}">`)}</div>
    <div class="row2">${fld(t('startDate'), `<input class="input ltr" name="startDate" type="date" required value="${cp.startDate || ''}">`)}${fld(t('endDate'), `<input class="input ltr" name="endDate" type="date" value="${cp.endDate || ''}">`)}</div>
    ${fld(t('description'), `<textarea class="input" name="description">${esc(cp.description || '')}</textarea>`)}
    <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:var(--muted)">${t('linkedCodes')}</label>
    <div class="list" style="max-height:220px;overflow:auto">${S.data.coupons.length ? S.data.coupons.map(c => `<label class="item" style="cursor:pointer"><input type="checkbox" name="cp_${c.id}" ${c.campaignId === cp.id && cp.id ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary)"><div class="body"><span class="code-badge">${esc(c.code)}</span> <span class="small muted">${esc(userName(c.marketerId))}</span></div></label>`).join('') : `<div class="empty small">${t('noCodes')}</div>`}</div>`,
    async f => {
      Object.assign(cp, { id: cp.id || uid(), name: f.name.trim(), platform: f.platform, budget: +f.budget || 0, startDate: f.startDate, endDate: f.endDate, description: f.description });
      await save('campaigns', cp);
      for (const c of S.data.coupons) {
        const on = !!f['cp_' + c.id];
        if (on && c.campaignId !== cp.id) { c.campaignId = cp.id; await save('coupons', c); }
        else if (!on && c.campaignId === cp.id) { c.campaignId = ''; await save('coupons', c); }
      }
      toast(t('saved')); render();
    }, { extraFoot: isNew ? '' : `<button class="btn danger" type="button" data-act="deleteCampaign" data-id="${cp.id}" style="flex:0 0 auto">${ic('trash')}</button>` });
}
ACTIONS.deleteCampaign = async id => {
  if (!await confirmDlg(t('deleteCampaignConfirm'))) return;
  for (const c of S.data.coupons.filter(c => c.campaignId === id)) { c.campaignId = ''; await save('coupons', c); }
  await remove('campaigns', id); closeAllSheets(); toast(t('deleted')); render();
};

/* ---------- Payout ---------- */
ACTIONS.addPayout = mid => {
  const ms = marketers(); if (!ms.length) return toast(t('addMarketerFirst'), 'info');
  const m0 = byId('users', mid) || ms.map(m => ({ m, b: marketerBalance(m.id).balance })).sort((a, b) => b.b - a.b)[0].m;
  formSheet(t('recordPayout'), `
    ${fld(t('marketer'), `<select class="input" name="marketerId">${ms.map(m => opt(m.id, m.name + ' — ' + fmtMoney(marketerBalance(m.id).balance), m.id === m0.id)).join('')}</select>`)}
    <div class="row2">${fld(t('amount'), `<input class="input ltr" name="amount" type="number" min="0.01" step="0.01" required value="${Math.max(0, marketerBalance(m0.id).balance)}">`)}
      ${fld(t('method'), `<select class="input" name="method">${['bank', 'cash', 'wallet', 'other'].map(p => opt(p, t('pm_' + p))).join('')}</select>`)}</div>
    <div class="row2">${fld(t('reference'), `<input class="input ltr" name="reference">`)}${fld(t('date'), `<input class="input ltr" name="date" type="date" required value="${toDateInput(new Date())}">`)}</div>
    ${fld(t('note'), `<input class="input" name="note">`)}
    <div class="small muted" id="pInfo"></div>`, async f => {
    await save('payouts', { id: uid(), marketerId: f.marketerId, amount: round2(+f.amount), method: f.method, reference: f.reference, note: f.note, createdAt: new Date(f.date + 'T12:00:00').toISOString() });
    toast(t('payoutRecorded')); render();
  }, {
    submitLabel: t('confirmPayout'),
    onMount(el, form) {
      const upd = () => { const m = byId('users', form.marketerId.value); el.querySelector('#pInfo').textContent = m?.payoutInfo ? t('payoutInfo') + ': ' + m.payoutInfo : ''; };
      form.marketerId.onchange = () => { form.amount.value = Math.max(0, marketerBalance(form.marketerId.value).balance); upd(); };
      upd();
    }
  });
};
ACTIONS.payoutSheet = async id => {
  const p = byId('payouts', id);
  if (await confirmDlg(t('deletePayoutConfirm', { a: fmtMoney(p.amount), m: userName(p.marketerId) }), { ok: t('delete') })) { await remove('payouts', id); toast(t('deleted')); render(); }
};

/* ---------- Profile & data ---------- */
ACTIONS.editProfile = () => {
  const u = S.user;
  formSheet(t('editProfile'), `
    ${fld(t('fullName'), `<input class="input" name="name" required value="${esc(u.name)}">`)}
    <div class="row2">${fld(t('phone'), `<input class="input ltr" name="phone" value="${esc(u.phone || '')}">`)}${fld(t('email'), `<input class="input ltr" name="email" type="email" value="${esc(u.email || '')}">`)}</div>
    ${u.role === 'marketer' ? `
      <div class="row2">${fld(t('age'), `<input class="input ltr" name="age" type="number" min="13" max="100" value="${esc(u.age || '')}">`)}${fld(t('gender'), `<select class="input" name="gender">${opt('', '—', !u.gender)}${opt('m', t('male'), u.gender === 'm')}${opt('f', t('female'), u.gender === 'f')}</select>`)}</div>
      <div class="row2">${fld(t('nationalId'), `<input class="input ltr" name="nationalId" value="${esc(u.nationalId || '')}">`)}${fld(t('whatsapp'), `<input class="input ltr" name="whatsapp" value="${esc(u.whatsapp || '')}">`)}</div>
      <div class="row2">${fld(t('city'), `<input class="input" name="city" value="${esc(u.city || '')}">`)}${fld(t('address'), `<input class="input" name="address" value="${esc(u.address || '')}">`)}</div>
      <div class="row2">${fld(t('platform'), `<select class="input" name="platform">${Object.keys(PLATFORMS).map(p => opt(p, t('pf_' + p), u.platform === p)).join('')}</select>`)}${fld(t('followers'), `<input class="input ltr" name="followers" type="number" value="${u.followers || 0}">`)}</div>
      ${fld(t('handle'), `<input class="input ltr" name="handle" value="${esc(u.handle || '')}">`)}
      <div class="form-sec">${ic('bank', '', true)}${t('secBank')}</div>
      <div class="row2">${fld(t('bankName'), `<select class="input" name="bankName">${opt('', '—', !u.bankName)}${BANKS.map(b => opt(b, t('bk_' + b), u.bankName === b)).join('')}</select>`)}${fld(t('accountName'), `<input class="input" name="accountName" value="${esc(u.accountName || '')}">`)}</div>
      <div class="row2">${fld(t('accountNumber'), `<input class="input ltr" name="accountNumber" inputmode="numeric" value="${esc(u.accountNumber || '')}">`)}${fld('IBAN', `<input class="input ltr" name="iban" value="${esc(u.iban || '')}">`)}</div>` : ''}
    ${u.role === 'buyer' ? `<div class="row2">${fld(t('city'), `<input class="input" name="city" value="${esc(u.city || '')}">`)}${fld(t('address'), `<input class="input" name="address" value="${esc(u.address || '')}">`)}</div>` : ''}
    ${u.role === 'supplier' ? `
      ${fld(t('supplierCompany'), `<input class="input" name="company" value="${esc(u.company || '')}">`)}
      ${fld(t('businessType'), `<select class="input" name="businessType">${['goods', 'services', 'both'].map(b => opt(b, t('bt_' + b), u.businessType === b)).join('')}</select>`)}
      <div class="row2">${fld(t('city'), `<input class="input" name="city" value="${esc(u.city || '')}">`)}${fld(t('address'), `<input class="input" name="address" value="${esc(u.address || '')}">`)}</div>` : ''}`,
    async f => {
      Object.assign(u, { name: f.name.trim(), phone: f.phone, email: f.email });
      if (u.role === 'marketer') Object.assign(u, { age: +f.age || '', gender: f.gender, nationalId: f.nationalId, whatsapp: f.whatsapp, city: f.city, address: f.address, platform: f.platform, followers: +f.followers || 0, handle: f.handle, bankName: f.bankName, accountName: f.accountName, accountNumber: f.accountNumber, iban: f.iban });
      if (u.role === 'buyer') Object.assign(u, { city: f.city, address: f.address });
      if (u.role === 'supplier') Object.assign(u, { company: f.company.trim(), businessType: f.businessType, city: f.city, address: f.address });
      await save('users', u); toast(t('saved')); rerender(true);
    });
};
ACTIONS.changePassword = () => {
  formSheet(t('changePassword'), `${fld(t('currentPassword'), `<input class="input ltr" type="password" name="cur" required>`)}${fld(t('newPassword'), `<input class="input ltr" type="password" name="pw" required minlength="6">`)}${fld(t('confirmPassword'), `<input class="input ltr" type="password" name="pw2" required>`)}<div class="hint bad" id="fErr"></div>`,
    async (f, form) => {
      const e = form.querySelector('#fErr');
      if (f.pw !== f.pw2) { e.textContent = t('pwMismatch'); return false; }
      if (Remote.on) {
        try { await Remote.call('POST', '/api/me/password', { current: f.cur, next: f.pw }); } catch (er) { e.textContent = errText(er); return false; }
        toast(t('passwordChanged')); return;
      }
      if (await hashPw(f.cur, S.user.salt) !== S.user.password) { e.textContent = t('wrongPassword'); return false; }
      S.user.salt = uid(); S.user.password = await hashPw(f.pw, S.user.salt); await save('users', S.user); toast(t('passwordChanged'));
    });
};
ACTIONS.backup = async () => { const j = await DB.exportAll(); if (Remote.on) j.note = 'server backup — includes password hashes, keep it private'; Platform.saveFile(`marketing-backup-${toDateInput(new Date())}.json`, 'application/json', JSON.stringify(j)); };
ACTIONS.loadDemo = async () => {
  if (S.data.orders.length && !await confirmDlg(t('demoConfirm'), { danger: false })) return;
  toast(t('generating'), 'sparkles');
  await seedDemo(); S.meta.demo = true; await saveMeta(); if (Remote.on) await Remote.pull(true); toast(t('demoLoaded'), 'sparkles'); rerender(true);
};
ACTIONS.wipe = async () => {
  if (!await confirmDlg(t('wipeConfirm'))) return;
  const admin = S.user;
  await DB.clearAll();
  for (const s of Object.keys(S.data)) S.data[s] = [];
  S.meta.nextOrderNo = 10001; S.meta.demo = false;
  await save('users', admin); await saveMeta();
  toast(t('wiped')); rerender(true);
};

/* ---------- Invoices ---------- */
function printArea(html) {
  let pa = $('#print-area'); if (!pa) { pa = document.createElement('div'); pa.id = 'print-area'; document.body.appendChild(pa); }
  pa.innerHTML = html; return pa;
}
function invoiceHTML(o) {
  const cu = byId('customers', o.customerId), m = byId('users', o.marketerId), M = S.meta;
  const no = 'INV-' + String(o.number).padStart(5, '0');
  const c = cssVar('--primary-text');
  const items = (o.items || '').split(/[\n,،]+/).map(s => s.trim()).filter(Boolean);
  const rows = items.length === 1 ? `<tr><td>1</td><td>${esc(items[0])}</td><td class="num">${fmtMoney(o.subtotal)}</td></tr>`
    : items.length ? items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it)}</td><td></td></tr>`).join('') + `<tr><td></td><td><b>${t('subtotal')}</b></td><td class="num">${fmtMoney(o.subtotal)}</td></tr>`
    : `<tr><td>1</td><td>${t('orderItemsDefault')}</td><td class="num">${fmtMoney(o.subtotal)}</td></tr>`;
  return `<div class="inv" style="--inv-c:${c}">
    <div class="inv-head"><div><h1>${esc(M.company || t('appName'))}</h1>
      <div style="color:#555;line-height:1.7">${[M.bizAddress && esc(M.bizAddress), M.bizPhone && `<span dir="ltr">${esc(M.bizPhone)}</span>`, M.taxNo && `${t('taxNo')}: <span dir="ltr">${esc(M.taxNo)}</span>`].filter(Boolean).join('<br>')}</div></div>
      <div><div class="inv-title">${t('invoice')}</div><div style="text-align:end;margin-top:6px"><b dir="ltr">${no}</b><br>${fmtDateTime(o.createdAt)}</div></div></div>
    <div class="inv-meta">
      <div><b>${t('billTo')}</b><br>${esc(o.buyerName || cu?.name || t('guest'))}${cu?.phone ? `<br><span dir="ltr">${esc(cu.phone)}</span>` : ''}${o.buyerAddress || cu?.address ? '<br>' + esc(o.buyerAddress || cu.address) : cu?.city ? '<br>' + esc(cu.city) : ''}</div>
      <div><b>${t('details')}</b><br>${t('status')}: ${t('st_' + o.status)}<br>${t('channel')}: ${t('ch_' + (o.channel || 'online'))}${o.couponId ? `<br>${t('discountCode')}: <b dir="ltr">${esc(codeOf(o.couponId))}</b>${m ? ' · ' + esc(m.name) : ''}` : ''}${o.payBank ? `<br>${t('payBank')}: ${t('bk_' + o.payBank)}` : ''}${o.transferRef ? `<br>${t('transferRef')}: <b dir="ltr">${esc(o.transferRef)}</b>` : ''}</div>
    </div>
    <table><thead><tr><th style="width:40px">#</th><th>${t('description')}</th><th style="width:130px">${t('amount')}</th></tr></thead><tbody>${rows}</tbody></table>
    <table class="inv-tot">
      <tr><td>${t('subtotal')}</td><td class="num" style="text-align:end">${fmtMoney(o.subtotal)}</td></tr>
      ${o.discount ? `<tr><td>${t('discount')}${o.couponId ? ` (${esc(codeOf(o.couponId))})` : ''}</td><td class="num" style="text-align:end">− ${fmtMoney(o.discount)}</td></tr>` : ''}
      <tr class="g"><td>${t('total')}</td><td class="num" style="text-align:end">${fmtMoney(o.total)}</td></tr></table>
    <div class="inv-foot"><div style="color:#555;max-width:70%">${esc(M.invoiceNote || t('invoiceThanks'))}<br><small>${t('appName')} · ${fmtDateTime(new Date())}</small></div>
      <div class="inv-qr">${qrSVG(`${M.company || ''}|${no}|${o.total}|${M.currency}`, 96)}</div></div></div>`;
}
const invNo = o => 'INV-' + String(o.number).padStart(5, '0');
ACTIONS.invoicePdf = id => { const o = byId('orders', id); if (!o) return; printArea(invoiceHTML(o)); setTimeout(() => Platform.pdf(invNo(o)), 150); };
ACTIONS.invoicePrint = id => { const o = byId('orders', id); if (!o) return; printArea(invoiceHTML(o)); setTimeout(() => Platform.print(invNo(o)), 150); };
ACTIONS.invoiceShare = id => {
  const o = byId('orders', id); if (!o) return; const cu = byId('customers', o.customerId);
  Platform.share(`🧾 ${S.meta.company || t('appName')} — ${t('invoice')} ${invNo(o)}\n🗓 ${fmtDateTime(o.createdAt)}\n👤 ${cu?.name || t('guest')}\n${o.items ? '📦 ' + o.items + '\n' : ''}\n${t('subtotal')}: ${fmtMoney(o.subtotal)}\n${o.discount ? `${t('discount')}${o.couponId ? ' (' + codeOf(o.couponId) + ')' : ''}: − ${fmtMoney(o.discount)}\n` : ''}${t('total')}: ${fmtMoney(o.total)}\n${t('status')}: ${t('st_' + o.status)}\n\n${S.meta.invoiceNote || t('invoiceThanks')}`, invNo(o));
};

/* ================= Marketer sale recording (conditions-based) ================= */
const bankOpts = sel => PAY_BANKS.map(b => opt(b, t('bk_' + b), b === sel)).join('');
function saleForm() {
  if (!can('recordSales')) return toast(t('noPermission'), 'lock');
  const myCodes = S.data.coupons.filter(c => c.marketerId === S.user.id && couponStatus(c).k === 'active');
  if (!myCodes.length) { toast(t('noActiveCode'), 'info'); return; }
  const sec = (icon, label) => `<div class="form-sec">${ic(icon, '', true)}${label}</div>`;
  const rc = { state: 'none' };
  // a catalog exists: the sale picks one of its products, otherwise the product name is typed
  const catalog = Supply.sellable().sort((a, b) => a.name.localeCompare(b.name)), pre = S.ui.sellProductId || ''; delete S.ui.sellProductId;
  const pLabel = p => { const st = Supply.stock(p); return p.name + ' · ' + fmtMoney(+p.price || 0) + (st.stockState === 'service' ? '' : ' · ' + (st.stockState === 'out' ? t('outOfStock') : t('availableN', { n: fmtNum(st.available) }))); };
  formSheet(t('recordSale'), `
    <div class="small muted" style="margin-bottom:8px">${t('recordSaleHint')}</div>
    ${sec('user', t('buyerInfo'))}
    ${fld(t('buyerName') + ' *', `<input class="input" name="buyerName" required autocomplete="off" placeholder="${t('buyerNamePh')}">`)}
    ${fld(t('buyerAddress') + ' *', `<input class="input" name="buyerAddress" required placeholder="${t('buyerAddressPh')}">`)}
    ${fld(t('phone'), `<input class="input ltr" name="buyerPhone" type="tel" inputmode="tel" placeholder="${t('optional')}">`)}
    ${sec('storefront', t('purchaseInfo'))}
    ${catalog.length ? `<div class="row2">${fld(t('chooseProduct') + ' *', `<select class="input" name="productId" required>${opt('', t('chooseProduct'), !pre)}${catalog.map(p => `<option value="${p.id}" ${p.id === pre ? 'selected' : ''} ${Supply.stock(p).stockState === 'out' ? 'disabled' : ''}>${esc(pLabel(p))}</option>`).join('')}</select>`)}
      ${fld(t('qty') + ' *', `<input class="input ltr" name="qty" type="number" min="1" step="1" required inputmode="numeric" value="1">`)}</div><div class="small muted" id="pInfo" style="margin:-6px 0 12px"></div>`
      : fld(t('productName') + ' *', `<input class="input" name="product" required placeholder="${t('itemsPh')}">`)}
    <div class="row2">${fld(t('paidAmount') + ' *', `<input class="input ltr" name="amount" type="number" min="0" step="0.01" required inputmode="decimal">`)}
      ${fld(t('discountCode'), `<select class="input code" name="code">${myCodes.map(c => opt(c.code, c.code)).join('')}</select>`)}</div>
    ${sec('bank', t('transferInfo'))}
    ${fld(t('payBank') + ' *', `<select class="input" name="payBank" required>${opt('', t('chooseBank'), true)}${bankOpts('')}</select>`)}
    <div class="row2">${fld(t('transferRef') + ' *', `<input class="input ltr" name="transferRef" required autocomplete="off" autocapitalize="characters" placeholder="e.g. 20261216123456">`)}
      ${fld(t('transferAt') + ' *', `<input class="input ltr" name="transferAt" type="datetime-local" required value="${toDTInput(new Date())}">`)}</div>
    ${sec('scan', t('receiptSec') + (saleRules().requireReceipt ? ' *' : ''))}
    <input type="file" id="rcFile" accept="image/*" hidden>
    <div id="rcPanel"></div>
    <div class="calc" id="calc"></div>
    <div class="form-sec">${ic('shield', '', true)}${t('saleConditions')}</div>
    <div class="checks" id="checks"></div>`, async (f, form) => {
    const r = checkSale(f, undefined, rc);
    if (!r.ok) { toast(t('conditionsNotMet'), 'x'); form.querySelector('#checks').scrollIntoView({ block: 'center', behavior: 'smooth' }); return false; }
    const at = new Date(f.transferAt).toISOString();
    if (Remote.on) { // the server re-checks every condition and assigns the order number
      const queue = async () => { // no connection: keep it on the phone and send it later
        try { await Outbox.add(f, at, rc); } catch (e) { toast(errText(e), 'x'); return false; }
        toast(t('outboxQueued'), 'clock'); render();
      };
      if (Offline.active || rc.queued) return Outbox.ready() ? queue() : (toast(t('offlineMode'), 'globe'), false);
      let j;
      try { j = await Remote.call('POST', '/api/sales', { ...f, transferAt: at, receiptId: rc.receiptId || undefined, manualReview: !!f.manualReview }); }
      catch (e) { if (e.code === 'offline' && Outbox.ready()) return queue(); toast(errText(e), 'x'); return false; }
      S.data.customers.push(j.customer); S.data.orders.push(j.order); if (j.order.productId) stockSync();
      toast(t('awaitApproval'), 'check'); render(); return;
    }
    const cu = await save('customers', { id: uid(), name: f.buyerName.trim().replace(/\s+/g, ' '), phone: f.buyerPhone || '', email: '', city: '', address: f.buyerAddress.trim(), marketerId: S.user.id, createdAt: at });
    const o = { id: uid(), number: S.meta.nextOrderNo++ };
    await saveMeta();
    Object.assign(o, {
      customerId: cu.id, couponId: r.coupon.id, marketerId: S.user.id, subtotal: r.calc.subtotal, discount: r.calc.discount, total: r.calc.total,
      commission: r.calc.commission, commissionRate: r.calc.rate, status: 'pending', createdAt: at, submittedAt: nowISO(), channel: 'online',
      items: r.product ? r.product.name + ' × ' + r.qty : f.product.trim(), note: '', createdBy: S.user.id, source: 'marketer',
      ...(r.product ? { productId: r.product.id, qty: r.qty, unitPrice: +r.product.price || 0, supplierId: r.product.supplierId || '' } : {}),
      buyerName: cu.name, buyerAddress: cu.address, payBank: f.payBank, transferRef: normRef(f.transferRef), transferAt: at
    });
    if (rc.state === 'ready') Object.assign(o, {
      receiptId: uid(), receiptImage: rc.dataUrl, receiptHash: rc.hash, receiptData: rc.extracted || null, receiptAiError: rc.aiError || '',
      receiptCheck: r.cmp ? r.cmp.status : 'unverified', receiptChecks: r.cmp ? r.cmp.checks : []
    });
    await save('orders', o);
    toast(t('awaitApproval'), 'check'); render();
  }, {
    submitLabel: t('submitSale'),
    onMount(el, form) {
      const btn = el.querySelector('[data-submit]');
      const panel = el.querySelector('#rcPanel');
      const paint = () => {
        panel.innerHTML = receiptPanelHTML(rc);
        const fill = panel.querySelector('#rcFill');
        if (fill) fill.onclick = () => {
          const x = rc.extracted, set = (n, v) => { if (v != null && v !== '') form.elements[n].value = v; };
          set('transferRef', x.transaction_ref); set('amount', x.amount);
          if (x.bank_key && PAY_BANKS.includes(x.bank_key)) set('payBank', x.bank_key);
          if (x.date) set('transferAt', x.date.length > 10 ? x.date.slice(0, 16) : x.date + 'T12:00');
          upd();
        };
        upd();
      };
      el.querySelector('#rcFile').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) loadReceipt(file, rc, paint); };
      const upd = () => {
        const r = checkSale(Object.fromEntries(new FormData(form)), undefined, rc);
        const rcc = el.querySelector('#rcChecks'), man = el.querySelector('#rcManual');
        if (rcc) rcc.innerHTML = r.cmp ? rcChecksHTML(r.cmp.checks) : '';
        if (man) { const show = !!(r.cmp && r.cmp.status === 'mismatch'); man.style.display = show ? '' : 'none'; if (!show) man.querySelector('input').checked = false; }
        const c = r.calc;
        el.querySelector('#calc').innerHTML = `<div><span class="muted">${t('subtotal')}</span><span class="num">${fmtMoney(c.subtotal)}</span></div>
          <div><span class="muted">${t('discount')}</span><span class="num down">− ${fmtMoney(c.discount)}</span></div>
          <div class="tot"><span>${t('paidAmount')}</span><span class="num">${fmtMoney(c.total)}</span></div>
          <div><span class="muted">${t('myCommission')} (${fmtPct(c.rate, 2)})</span><span class="num up">${fmtMoney(c.commission)}</span></div>`;
        el.querySelector('#checks').innerHTML = r.checks.map(x => `<div class="chk ${x.ok ? 'ok' : 'bad'}">${ic(x.ok ? 'check' : 'x', '', true)}<div><b>${t(x.k)}</b>${!x.ok && x.why ? `<small>${esc(x.why)}</small>` : ''}</div></div>`).join('');
        btn.disabled = !r.ok;
      };
      ['input', 'change'].forEach(ev => form.addEventListener(ev, upd));
      // product, quantity or code changed: the amount to pay follows price × quantity minus the discount
      const fillAmount = () => {
        const p = form.productId && byId('products', form.productId.value), info = el.querySelector('#pInfo');
        if (info) info.innerHTML = p ? `${p.sku ? '<span class="ltr-inline">' + esc(p.sku) + '</span> · ' : ''}${fmtMoney(+p.price || 0)} ${t('pricePer')}${Supply.stock(p).stockState !== 'service' ? ' · ' + t('availableN', { n: fmtNum(Supply.stock(p).available) }) : ''}` : '';
        if (!p || !(+p.price > 0)) return;
        const q = Math.max(1, Math.floor(+form.qty.value || 1)), c = S.data.coupons.find(x => x.code === form.code.value && x.marketerId === S.user.id);
        form.amount.value = computeOrder(round2(p.price * q), c).total; upd();
      };
      if (form.productId) ['productId', 'qty', 'code'].forEach(n => form.elements[n].addEventListener('input', fillAmount));
      paint(); if (pre) fillAmount();
    }
  });
}
ACTIONS.mySaleSheet = id => {
  const o = byId('orders', id); if (!o || o.marketerId !== S.user.id) return;
  const cust = can('viewCustomers') || o.createdBy === S.user.id ? (o.buyerName || custName(o.customerId)) : custName(o.customerId).split(' ')[0];
  openSheet({
    title: t('order') + ' #' + o.number,
    body: `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><div class="muted">${fmtDateTime(o.createdAt)}</div>${statusChip(o.status)}</div>
      ${o.status === 'rejected' && o.rejectReason ? `<div class="card" style="border-color:var(--danger);margin-bottom:10px">${ic('danger')} <b>${t('rejectReason')}:</b> ${esc(o.rejectReason)}</div>` : ''}
      ${o.status === 'pending' && o.createdBy === S.user.id ? `<div class="card" style="border-color:var(--warn);margin-bottom:10px">${ic('clock')} ${t('awaitApproval')}</div>` : ''}
      <div class="calc">
        <div><span class="muted">${t('buyerName')}</span><b>${esc(cust)}</b></div>
        ${o.createdBy === S.user.id && o.buyerAddress ? `<div><span class="muted">${t('buyerAddress')}</span><span>${esc(o.buyerAddress)}</span></div>` : ''}
        ${o.items ? `<div><span class="muted">${t('productName')}</span><span>${esc(o.items)}</span></div>` : ''}
        <div><span class="muted">${t('discountCode')}</span><span class="code-badge">${esc(codeOf(o.couponId))}</span></div>
        ${o.transferRef && o.createdBy === S.user.id ? `<div><span class="muted">${t('payBank')}</span><span>${t('bk_' + o.payBank)}</span></div><div><span class="muted">${t('transferRef')}</span><span class="num">${esc(o.transferRef)}</span></div>` : ''}
      </div>
      <div class="calc">
        <div><span class="muted">${t('paidAmount')}</span><span class="num">${fmtMoney(o.total)}</span></div>
        <div class="tot"><span>${t('myCommission')}</span><span class="num">${fmtMoney(o.status === 'rejected' ? 0 : o.commission)}</span></div>
      </div>
      ${o.createdBy === S.user.id ? receiptBlock(o) : ''}
      ${o.status === 'pending' && o.createdBy === S.user.id ? `<button class="btn danger block" data-act="withdrawSale" data-id="${o.id}">${ic('trash')}${t('withdrawSale')}</button>` : ''}
      ${o.status === 'completed' ? `<div class="btn-row"><button class="btn sm primary" data-act="invoicePdf" data-id="${o.id}">${ic('pdf')}PDF</button><button class="btn sm" data-act="invoiceShare" data-id="${o.id}">${ic('share')}${t('share')}</button></div>` : ''}`
  });
};
ACTIONS.withdrawSale = async id => {
  const o = byId('orders', id);
  if (!o || o.createdBy !== S.user.id || o.status !== 'pending') return;
  if (!await confirmDlg(t('withdrawConfirm'))) return;
  await remove('orders', id); closeAllSheets(); toast(t('deleted')); render();
};

/* ---------- Admin verification of transfers ---------- */
ACTIONS.approveSale = async id => {
  if (!isAdmin()) return;
  const o = byId('orders', id); if (!o) return;
  if (o.transferRef && refUsed(o.transferRef, o.payBank, o.id)) { toast(t('c_refDup'), 'x'); return; }
  for (const pid of StockCore.productIds(o)) { const p = byId('products', pid); if (p && !StockCore.canTake(Supply.stock(p), StockCore.qtyFor(o, pid), o)) return toast(t('c_stock') + ': ' + p.name, 'x'); }
  if ((o.source === 'marketer' || o.source === 'shop') && receiptEval(o).status !== 'match' && !await confirmDlg(t('receiptConfirm'))) return;
  Object.assign(o, { status: 'completed', verifiedBy: S.user.id, verifiedAt: nowISO(), rejectReason: '' });
  await save('orders', o); closeAllSheets(); toast(t('saleApproved')); render();
};
ACTIONS.rejectSale = id => {
  if (!isAdmin()) return;
  const o = byId('orders', id); if (!o) return;
  closeAllSheets();
  setTimeout(() => formSheet(t('rejectSale') + ' #' + o.number, `
    ${fld(t('rejectReason'), `<select class="input" name="preset">${['rr_noTransfer', 'rr_amount', 'rr_dupRef', 'rr_receipt', 'rr_data', 'rr_other'].map(k => opt(k, t(k))).join('')}</select>`)}
    ${fld(t('details'), `<input class="input" name="reason" placeholder="${t('optional')}">`)}`, async f => {
    Object.assign(o, { status: 'rejected', verifiedBy: S.user.id, verifiedAt: nowISO(), rejectReason: t(f.preset) + (f.reason ? ' — ' + f.reason : '') });
    await save('orders', o); toast(t('saleRejected'), 'x'); render();
  }, { submitLabel: t('rejectSale') }), 200);
};
function paymentBlock(o) {
  if (!o.transferRef && !o.payBank) return '';
  const dup = o.transferRef && refUsed(o.transferRef, o.payBank, o.id);
  return `<div class="form-sec">${ic('bank', '', true)}${t('transferInfo')}</div>
    <div class="calc">
      ${o.buyerAddress ? `<div><span class="muted">${t('buyerAddress')}</span><span>${esc(o.buyerAddress)}</span></div>` : ''}
      ${o.payBank ? `<div><span class="muted">${t('payBank')}</span><b>${t('bk_' + o.payBank)}</b></div>` : ''}
      ${o.transferRef ? `<div><span class="muted">${t('transferRef')}</span><span style="display:inline-flex;align-items:center;gap:6px"><b class="num">${esc(o.transferRef)}</b><button class="icon-btn" style="width:28px;height:28px" data-act="copyText" data-id="${esc(o.transferRef)}">${ic('copy')}</button></span></div>` : ''}
      ${o.transferAt ? `<div><span class="muted">${t('transferAt')}</span><span>${fmtDateTime(o.transferAt)}</span></div>` : ''}
      ${o.submittedAt ? `<div><span class="muted">${t('submittedBy')}</span><span>${esc(userName(o.createdBy))} · ${fmtDateTime(o.submittedAt)}</span></div>` : ''}
      ${o.verifiedAt ? `<div><span class="muted">${t('verifiedBy')}</span><span>${esc(userName(o.verifiedBy))} · ${fmtDateTime(o.verifiedAt)}</span></div>` : ''}
      ${o.rejectReason ? `<div><span class="muted">${t('rejectReason')}</span><span class="down">${esc(o.rejectReason)}</span></div>` : ''}
    </div>
    ${dup ? `<div class="hint bad">${ic('warn')} ${t('c_refDup')}</div>` : ''}
    ${receiptBlock(o)}
    ${o.status === 'pending' ? `<div class="card" style="border-color:var(--warn);margin:10px 0">${ic('info')} ${t('verifyHint', { amount: fmtMoney(o.total), bank: t('bk_' + o.payBank), ref: o.transferRef || '—' })}</div>
      <div class="btn-row"><button class="btn primary" data-act="approveSale" data-id="${o.id}">${ic('check')}${t('approveSale')}</button><button class="btn danger" data-act="rejectSale" data-id="${o.id}">${ic('x')}${t('rejectSale')}</button></div>` : ''}`;
}

/* ---------- Marketer: my role & permissions ---------- */
function myPermsCard() {
  const p = Object.assign({}, DEFAULT_PERMS, S.user.perms), r = roleOf(S.user.perms);
  return `<div class="card" style="margin-top:14px"><h3>${ic('shield')}${t('myPermissions')} <span class="chip pri" style="margin-inline-start:auto">${t('role_' + r)}</span></h3>
    <div class="perm-list">${PERMS.map(k => `<div class="chk ${p[k] ? 'ok' : 'off'}">${ic(p[k] ? 'check' : 'lock', '', true)}<div><b>${t('perm_' + k)}</b><small>${t('permh_' + k)}</small></div></div>`).join('')}
    ${['fx_ownData', 'fx_noEdit', 'fx_noStatus', 'fx_noOthers'].map(k => `<div class="chk off">${ic('lock', '', true)}<div><b>${t(k)}</b></div></div>`).join('')}</div>
    <div class="hint">${t('rbacNote')}</div></div>`;
}
ACTIONS.openReview = () => { S.ui.oFilter = 'review'; go('#/orders'); };
