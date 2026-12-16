'use strict';
/* =====================================================================
   AI insights: a local rule-based financial engine (works offline) plus
   an optional deep analysis by Claude using the user's own API key.
   ===================================================================== */
Object.assign(I18N.ar, {
  aiTitle: 'المساعد الذكي', aiSub: 'مقترحات وقرارات مبنية على قراءاتك المالية', healthScore: 'مؤشر صحة الأعمال',
  hs_excellent: 'ممتاز', hs_good: 'جيد', hs_fair: 'يحتاج انتباه', hs_poor: 'حرج',
  aiBasedOn: 'تحليل آخر 30 يوماً مقارنة بالـ30 يوماً السابقة', decisions: 'القرارات المقترحة', decision: 'القرار',
  sev_critical: 'حرج', sev_warning: 'تنبيه', sev_opportunity: 'فرصة', sev_positive: 'إيجابي', sev_info: 'معلومة',
  noInsights: 'لا توجد بيانات كافية بعد. سجّل بعض الطلبات لتظهر المقترحات.',
  deepAnalysis: 'تحليل معمّق بالذكاء الاصطناعي', deepHint: 'يرسل ملخصاً رقمياً مجمّعاً (دون أرقام هواتف أو بيانات بنكية) إلى Claude ليقدم تحليلاً وخطة عمل مفصّلة.',
  analyzeNow: 'حلّل الآن', analyzing: 'جارٍ التحليل…', stop: 'إيقاف', askFollow: 'اسأل سؤالاً عن أرقامك…',
  needKey: 'لتفعيل التحليل المعمّق أضف مفتاح Anthropic API من الإعدادات.', needKeyMarketer: 'التحليل المعمّق غير مفعّل بعد — اطلب من المدير تفعيله.', openSettings: 'فتح الإعدادات',
  err_auth: 'مفتاح API غير صالح. تحقق منه في الإعدادات.', err_permission: 'المفتاح لا يملك صلاحية لهذا النموذج.', err_rate: 'تم تجاوز حد الطلبات، حاول بعد قليل.',
  err_bad: 'تعذّر تنفيذ الطلب.', err_network: 'تعذّر الاتصال بالإنترنت.', err_api: 'خطأ من خادم الذكاء الاصطناعي، حاول لاحقاً.', err_unknown: 'حدث خطأ غير متوقع.',
  aiRefusal: 'اعتذر النموذج عن إكمال هذا الطلب. جرّب صياغة مختلفة.', aiTruncated: '(توقف الرد لبلوغ الحد الأقصى)',
  q1: 'كيف أرفع صافي الربح الشهر القادم؟', q2: 'من المسوقون الذين يجب دعمهم أو إيقافهم؟', q3: 'هل نسب الخصم والعمولة مناسبة؟', q4: 'ضع خطة 30 يوماً',
  qm1: 'كيف أزيد مبيعاتي؟', qm2: 'ما أفضل وقت ومنصة للنشر؟', qm3: 'ضع لي خطة أسبوعية',
  aiCard: 'مقترحات الذكاء الاصطناعي', aiCardSub: '{n} قرارات مقترحة بناءً على أرقامك', viewAll: 'عرض الكل',
  forecast: 'توقع 30 يوماً القادمة'
});
Object.assign(I18N.en, {
  aiTitle: 'AI advisor', aiSub: 'Suggestions and decisions based on your financial readings', healthScore: 'Business health score',
  hs_excellent: 'Excellent', hs_good: 'Good', hs_fair: 'Needs attention', hs_poor: 'Critical',
  aiBasedOn: 'Last 30 days vs. the previous 30 days', decisions: 'Recommended decisions', decision: 'Decision',
  sev_critical: 'Critical', sev_warning: 'Warning', sev_opportunity: 'Opportunity', sev_positive: 'Positive', sev_info: 'Info',
  noInsights: 'Not enough data yet. Record some orders to see suggestions.',
  deepAnalysis: 'Deep AI analysis', deepHint: 'Sends an aggregated numeric summary (no phone numbers or bank details) to Claude for a detailed analysis and action plan.',
  analyzeNow: 'Analyze now', analyzing: 'Analyzing…', stop: 'Stop', askFollow: 'Ask a question about your numbers…',
  needKey: 'Add an Anthropic API key in Settings to enable deep analysis.', needKeyMarketer: 'Deep analysis is not enabled yet — ask the admin to enable it.', openSettings: 'Open settings',
  err_auth: 'Invalid API key. Check it in Settings.', err_permission: 'This key has no access to the model.', err_rate: 'Rate limit reached, try again shortly.',
  err_bad: 'The request could not be processed.', err_network: 'No internet connection.', err_api: 'AI server error, try again later.', err_unknown: 'Unexpected error.',
  aiRefusal: 'The model declined to complete this request. Try rephrasing.', aiTruncated: '(response stopped at the length limit)',
  q1: 'How do I raise net profit next month?', q2: 'Which marketers should I back or pause?', q3: 'Are my discount and commission rates right?', q4: 'Build a 30-day plan',
  qm1: 'How can I grow my sales?', qm2: 'Best time and platform to post?', qm3: 'Give me a weekly plan',
  aiCard: 'AI suggestions', aiCardSub: '{n} recommended decisions based on your numbers', viewAll: 'View all',
  forecast: 'Next 30 days forecast'
});

const L = (ar, en) => (S.prefs.lang === 'ar' ? ar : en);
const pct = v => fmtPct(v);

/* ---------------- Local insights engine ---------------- */
function computeInsights(mid) {
  const now = Date.now(), D = 864e5;
  const cur = { from: now - 30 * D, to: now }, prev = { from: now - 60 * D, to: now - 30 * D - 1 };
  const scope = o => !mid || o.marketerId === mid;
  const oc = S.data.orders.filter(o => scope(o) && inRange(o.createdAt, cur));
  const op = S.data.orders.filter(o => scope(o) && inRange(o.createdAt, prev));
  const a = stats(oc), b = stats(op);
  const out = [];
  const add = (sev, icon, title, body, decision, act, w = 0) => out.push({ sev, icon, title, body, decision, act, w });
  const hasData = S.data.orders.some(scope);
  if (!hasData) return { insights: [], score: null, a, b };

  // 1. Sales trend
  const dn = delta(a.net, b.net);
  if (b.net && dn <= -15) add('critical', 'down', L('تراجع المبيعات', 'Sales are falling'),
    L(`صافي المبيعات انخفض ${pct(-dn)} (${fmtMoney(a.net)} مقابل ${fmtMoney(b.net)}).`, `Net sales dropped ${pct(-dn)} (${fmtMoney(a.net)} vs ${fmtMoney(b.net)}).`),
    mid ? L('كثّف النشر هذا الأسبوع وأعد مشاركة كودك مع عرض محدود المدة.', 'Post more this week and re-share your code with a time-limited offer.')
      : L('أطلق حملة تنشيط عاجلة مع أفضل 3 مسوقين وراجع أسباب التراجع لكل منصة.', 'Launch an urgent reactivation campaign with your top 3 marketers and review the drop per platform.'), mid ? '#/mycodes' : '#/campaigns', 30);
  else if (b.net && dn >= 15) add('positive', 'up', L('نمو قوي في المبيعات', 'Strong sales growth'),
    L(`صافي المبيعات ارتفع ${pct(dn)} ليصل ${fmtMoney(a.net)}.`, `Net sales grew ${pct(dn)} to ${fmtMoney(a.net)}.`),
    L('حافظ على الزخم: ضاعف ميزانية القنوات الأعلى أداءً بنسبة 20%.', 'Keep the momentum: increase budget on the best channels by 20%.'), null, -10);

  if (!mid) {
    // 2. Commission + discount burden
    const burden = a.gross ? (a.discount + a.commission) / a.gross * 100 : 0;
    if (burden > 35) add('critical', 'coins', L('تكلفة التسويق مرتفعة', 'Marketing cost is high'),
      L(`الخصومات والعمولات تستهلك ${pct(burden)} من إجمالي المبيعات.`, `Discounts and commissions consume ${pct(burden)} of gross sales.`),
      L('خفّض الخصم الافتراضي 2–3 نقاط أو اربط العمولة بشرائح أداء.', 'Cut the default discount by 2–3 points or move to tiered commissions.'), '#/settings', 25);
    else if (burden > 25) add('warning', 'coins', L('راقب تكلفة التسويق', 'Watch marketing cost'),
      L(`الخصومات والعمولات تمثل ${pct(burden)} من المبيعات.`, `Discounts and commissions are ${pct(burden)} of sales.`),
      L('راجع الأكواد ذات الخصم الأعلى وقارن عائدها بغيرها.', 'Review the highest-discount codes against their returns.'), '#/coupons', 10);

    // 3. Marketer performance
    const ms = marketers().filter(m => m.status === 'active').map(m => {
      const x = stats(oc.filter(o => o.marketerId === m.id)), y = stats(op.filter(o => o.marketerId === m.id));
      return { m, x, y, d: delta(x.net, y.net) };
    });
    const ranked = [...ms].sort((p, q) => q.x.net - p.x.net);
    if (ranked[0] && ranked[0].x.net > 0) add('positive', 'award', L(`الأفضل أداءً: ${ranked[0].m.name}`, `Top performer: ${ranked[0].m.name}`),
      L(`حقق ${fmtMoney(ranked[0].x.net)} من ${fmtNum(ranked[0].x.count)} طلباً.`, `Generated ${fmtMoney(ranked[0].x.net)} from ${fmtNum(ranked[0].x.count)} orders.`),
      L('كافئه بزيادة العمولة 1–2% أو كود حصري لحملة جديدة.', 'Reward with +1–2% commission or an exclusive campaign code.'), '#/marketer/' + ranked[0].m.id, -5);
    const decl = ms.filter(r => r.y.net > 0 && r.d <= -40).sort((p, q) => p.d - q.d);
    if (decl.length) add('warning', 'down', L(`${fmtNum(decl.length)} مسوقين في تراجع حاد`, `${fmtNum(decl.length)} marketers declining sharply`),
      decl.slice(0, 3).map(r => `${r.m.name} (${pct(r.d)})`).join(L('، ', ', ')),
      L('تواصل معهم لمعرفة الأسباب وقدّم محتوى جاهزاً أو عرضاً خاصاً.', 'Reach out, find the cause and give them ready-made content or a special offer.'), '#/marketers', 12);
    const idle = ms.filter(r => r.x.count === 0);
    if (idle.length && ms.length) add(idle.length / ms.length > .3 ? 'warning' : 'info', 'clock', L(`${fmtNum(idle.length)} مسوقين بلا مبيعات`, `${fmtNum(idle.length)} marketers with no sales`),
      L('لم يحققوا أي طلب خلال 30 يوماً.', 'No orders in the last 30 days.'),
      L('أعد تفعيلهم بتحدٍّ شهري، أو أوقف الأكواد غير المستخدمة.', 'Reactivate them with a monthly challenge, or pause unused codes.'), '#/marketers', idle.length / ms.length > .3 ? 10 : 3);
    const top = ranked[0] && a.net ? ranked[0].x.net / a.net * 100 : 0;
    if (ms.length >= 3 && top > 50) add('warning', 'target', L('اعتماد مرتفع على مسوق واحد', 'High dependence on one marketer'),
      L(`${ranked[0].m.name} يمثل ${pct(top)} من المبيعات.`, `${ranked[0].m.name} accounts for ${pct(top)} of sales.`),
      L('نوّع المصادر: جنّد مسوقين جدد على منصات مختلفة.', 'Diversify: recruit new marketers on other platforms.'), '#/marketers', 10);

    // 4. Payouts
    const owed = marketers().map(m => ({ m, b: marketerBalance(m.id) })).filter(r => r.b.balance > 0);
    const totalOwed = sum(owed, r => r.b.balance);
    if (totalOwed > 0 && a.net && totalOwed > a.commission * 1.5) add('warning', 'wallet', L('عمولات مستحقة متراكمة', 'Commissions piling up'),
      L(`${fmtMoney(totalOwed)} مستحقة لـ ${fmtNum(owed.length)} مسوقين.`, `${fmtMoney(totalOwed)} owed to ${fmtNum(owed.length)} marketers.`),
      L('جدول دفعة هذا الأسبوع للحفاظ على ثقة المسوقين.', 'Schedule a payout this week to keep marketers motivated.'), '#/payouts', 8);

    // 5. Platforms
    const plat = {};
    oc.filter(o => o.status === 'completed').forEach(o => { const p = byId('users', o.marketerId)?.platform || 'other'; plat[p] = (plat[p] || 0) + o.total; });
    const pb = Object.entries(plat).sort((p, q) => q[1] - p[1]);
    if (pb.length > 1) add('opportunity', 'megaphone', L(`أفضل منصة: ${t('pf_' + pb[0][0])}`, `Best platform: ${t('pf_' + pb[0][0])}`),
      L(`حققت ${pct(pb[0][1] / a.net * 100)} من صافي المبيعات.`, `Delivered ${pct(pb[0][1] / a.net * 100)} of net sales.`),
      L('وجّه ميزانية الحملة القادمة لهذه المنصة واستقطب مسوقين منها.', 'Direct the next campaign budget here and recruit more marketers from it.'), '#/campaigns', -3);

    // 6. Campaign ROI
    S.data.campaigns.forEach(cp => {
      if (!cp.budget) return;
      const ids = new Set(S.data.coupons.filter(c => c.campaignId === cp.id).map(c => c.id));
      const rev = sum(S.data.orders.filter(o => ids.has(o.couponId) && o.status === 'completed'), 'total');
      const roi = (rev - cp.budget) / cp.budget * 100;
      if (roi < 0 && (!cp.endDate || +new Date(cp.endDate) < now + 7 * D)) add('warning', 'megaphone', L(`حملة خاسرة: ${cp.name}`, `Losing campaign: ${cp.name}`),
        L(`العائد ${fmtMoney(rev)} مقابل ميزانية ${fmtMoney(cp.budget)}.`, `Revenue ${fmtMoney(rev)} vs budget ${fmtMoney(cp.budget)}.`),
        L('أوقف الإنفاق أو غيّر الرسالة والمنصة قبل الدفعة التالية.', 'Stop spending, or change the message and platform before the next spend.'), '#/campaigns', 8);
      else if (roi > 200) add('opportunity', 'rocket', L(`حملة رابحة: ${cp.name}`, `Winning campaign: ${cp.name}`),
        L(`عائد ${pct(roi)} على الميزانية.`, `${pct(roi)} return on budget.`),
        L('مدّد الحملة وزد ميزانيتها تدريجياً.', 'Extend it and scale the budget gradually.'), '#/campaigns', -3);
    });
  }

  // 7. Refund rate
  if (a.all >= 5 && a.refundRate > 8) add(a.refundRate > 15 ? 'critical' : 'warning', 'refresh', L('نسبة المرتجعات مرتفعة', 'High refund rate'),
    L(`${pct(a.refundRate)} من الطلبات أُرجعت (${fmtMoney(a.refundedAmount)}).`, `${pct(a.refundRate)} of orders were refunded (${fmtMoney(a.refundedAmount)}).`),
    mid ? L('وضّح تفاصيل المنتج في محتواك لتقليل التوقعات الخاطئة.', 'Describe the product clearly in your content to set the right expectations.')
      : L('حلل المرتجعات حسب المسوق والكود؛ أوقف الأكواد المرتبطة بمرتجعات متكررة.', 'Break refunds down by marketer and code; pause codes tied to repeat refunds.'), '#/orders', a.refundRate > 15 ? 20 : 10);

  // 8. Stale pending orders
  const stale = S.data.orders.filter(o => scope(o) && o.status === 'pending' && now - new Date(o.createdAt) > 3 * D);
  if (stale.length) add('info', 'clock', L(`${fmtNum(stale.length)} طلبات معلقة منذ أكثر من 3 أيام`, `${fmtNum(stale.length)} orders pending for over 3 days`),
    L(`بقيمة ${fmtMoney(sum(stale, 'total'))}.`, `Worth ${fmtMoney(sum(stale, 'total'))}.`),
    mid ? L('تابع مع العملاء لتأكيد الطلبات.', 'Follow up with customers to confirm.') : L('راجعها وأكّد أو ألغِ لتصبح التقارير دقيقة.', 'Review and confirm or cancel them so reports stay accurate.'), mid ? '#/mysales' : '#/orders', 5);

  // 9. AOV
  const da = delta(a.aov, b.aov);
  if (b.aov && da <= -12) add('warning', 'cart', L('انخفاض متوسط قيمة الطلب', 'Average order value is down'),
    L(`${fmtMoney(a.aov)} مقابل ${fmtMoney(b.aov)} (${pct(da)}).`, `${fmtMoney(a.aov)} vs ${fmtMoney(b.aov)} (${pct(da)}).`),
    L('اقترح باقات أو حدّاً أدنى للطلب لتفعيل الخصم.', 'Offer bundles or set a minimum order to unlock the discount.'), mid ? null : '#/coupons', 6);
  else if (b.aov && da >= 12) add('positive', 'cart', L('ارتفاع متوسط قيمة الطلب', 'Average order value is up'),
    L(`${fmtMoney(a.aov)} (+${pct(da)}).`, `${fmtMoney(a.aov)} (+${pct(da)}).`), L('استمر في الترويج للمنتجات الأعلى قيمة.', 'Keep promoting higher-value products.'), null, -3);

  // 10. Codes near limits / expiring
  const codes = S.data.coupons.filter(c => (!mid || c.marketerId === mid) && couponStatus(c).k === 'active');
  const near = codes.filter(c => (c.maxUses && couponUses(c) / c.maxUses >= .85) || (c.expiresAt && +new Date(c.expiresAt) - now < 7 * D));
  if (near.length) add('info', 'ticket', L(`${fmtNum(near.length)} أكواد قريبة من الانتهاء`, `${fmtNum(near.length)} codes about to run out`),
    near.slice(0, 4).map(c => c.code).join(' · '),
    L('مدّد الصلاحية أو أنشئ كوداً بديلاً قبل انقطاع المبيعات.', 'Extend them or create a replacement before sales stop.'), mid ? '#/mycodes' : '#/coupons', 3);

  // 11. Coupon share
  if (!mid && a.count >= 10 && a.couponShare < 30) add('opportunity', 'seal', L('ضعف استخدام الأكواد', 'Low code usage'),
    L(`${pct(a.couponShare)} فقط من المبيعات عبر أكواد المسوقين.`, `Only ${pct(a.couponShare)} of sales come through marketer codes.`),
    L('روّج للأكواد في صفحة الدفع وجنّد مسوقين إضافيين.', 'Promote codes at checkout and recruit more marketers.'), '#/marketers', 2);

  // 12. Forecast
  const daily = a.net / 30, trend = b.net ? Math.max(-.5, Math.min(.5, dn / 100)) : 0;
  const fc = daily * 30 * (1 + trend / 2);
  if (a.net) add('info', 'chart', t('forecast'),
    L(`المتوقع ≈ ${fmtMoney(fc)} صافي مبيعات و ${fmtMoney(fc * (a.commission / (a.net || 1)))} عمولات.`, `Expected ≈ ${fmtMoney(fc)} net sales and ${fmtMoney(fc * (a.commission / (a.net || 1)))} commissions.`),
    mid ? L(`هدف مقترح: ${fmtMoney(fc * 1.15)} (+15%).`, `Suggested target: ${fmtMoney(fc * 1.15)} (+15%).`) : L(`ضع هدفاً بـ ${fmtMoney(fc * 1.15)} ووزّعه على المسوقين.`, `Set a ${fmtMoney(fc * 1.15)} target and split it across marketers.`), null, 0);

  const order = { critical: 0, warning: 1, opportunity: 2, positive: 3, info: 4 };
  out.sort((p, q) => order[p.sev] - order[q.sev]);
  const score = Math.max(5, Math.min(100, Math.round(78 - sum(out, 'w') + Math.max(-15, Math.min(15, dn / 3)))));
  return { insights: out, score, a, b };
}

const insightHTML = x => `<div class="insight sev-${x.sev}">
  <span class="ico">${ic(x.icon, '', true)}</span>
  <div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><h4>${esc(x.title)}</h4><span class="chip" style="color:var(--c);background:var(--cs);flex-shrink:0">${t('sev_' + x.sev)}</span></div>
    <p>${esc(x.body)}</p>
    <div class="dec">${ic('bulb', '', true)}<span>${esc(x.decision)}</span></div>
    ${x.act ? `<button class="btn sm ghost" style="margin-top:8px" data-go="${x.act}">${t('viewAll')} ${ic('chevron', 'flip')}</button>` : ''}</div></div>`;

const scoreLabel = s => t(s >= 80 ? 'hs_excellent' : s >= 60 ? 'hs_good' : s >= 40 ? 'hs_fair' : 'hs_poor');

/* Dashboard teaser card */
function aiTeaser(mid) {
  if (!can('aiInsights')) return '';
  const { insights, score } = computeInsights(mid);
  if (!insights.length) return '';
  const top = insights.filter(x => x.sev !== 'info').slice(0, 2);
  return `<div class="section-title"><span>${ic('ai', '', true)} ${t('aiCard')}</span><button data-go="#/ai">${t('viewAll')}</button></div>
    <div class="card" style="padding:12px 14px;display:flex;align-items:center;gap:12px;margin-bottom:10px;cursor:pointer" data-go="#/ai">
      <span class="ico" style="width:46px;height:46px;border-radius:15px;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary-text);font-weight:800;font-size:17px" class="num">${score}</span>
      <div style="flex:1"><b>${t('healthScore')}: ${scoreLabel(score)}</b><div class="small muted">${t('aiCardSub', { n: fmtNum(insights.length) })}</div></div>${ic('chevron', 'flip')}</div>
    ${top.map(insightHTML).join('')}`;
}

/* ---------------- Claude deep analysis ---------------- */
const AI = { history: [], busy: false, ctrl: null };
const aiKey = () => localStorage.getItem('mp_ai_key') || '';

function aiPayload(mid) {
  const now = Date.now(), D = 864e5;
  const r = d => ({ from: now - d * D, to: now });
  const scope = o => !mid || o.marketerId === mid;
  const S2 = range => { const s = stats(S.data.orders.filter(o => scope(o) && inRange(o.createdAt, range))); return { orders: s.count, gross: round2(s.gross), discounts: round2(s.discount), net: round2(s.net), commissions: round2(s.commission), profitAfterCommission: round2(s.profit), avgOrder: round2(s.aov), customers: s.customers, refunds: s.refunded, refundRatePct: round2(s.refundRate), pending: s.pending, couponSharePct: round2(s.couponShare) }; };
  const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const f = startOfDay(d); const e = new Date(f); e.setMonth(e.getMonth() + 1); const s = stats(S.data.orders.filter(o => scope(o) && inRange(o.createdAt, { from: +f, to: +e - 1 }))); months.push({ month: toDateInput(f).slice(0, 7), net: round2(s.net), orders: s.count, commissions: round2(s.commission) }); }
  const ms = (mid ? [byId('users', mid)] : marketers()).filter(Boolean).map(m => {
    const c = stats(S.data.orders.filter(o => o.marketerId === m.id && inRange(o.createdAt, r(30))));
    const p = stats(S.data.orders.filter(o => o.marketerId === m.id && inRange(o.createdAt, { from: now - 60 * D, to: now - 30 * D - 1 })));
    return { name: m.name, status: m.status, platform: m.platform || 'other', followers: +m.followers || 0, commissionRatePct: +m.commissionRate || S.meta.defaultCommission, net30d: round2(c.net), orders30d: c.count, netPrev30d: round2(p.net), refunds30d: c.refunded, balanceOwed: marketerBalance(m.id).balance };
  });
  const codes = S.data.coupons.filter(c => !mid || c.marketerId === mid).map(c => ({ code: c.code, status: couponStatus(c).k, discount: c.discountType === 'percent' ? c.discountValue + '%' : c.discountValue + ' ' + S.meta.currency, uses: couponUses(c), maxUses: c.maxUses || null, revenue: round2(sum(S.data.orders.filter(o => o.couponId === c.id && o.status === 'completed'), 'total')) }));
  const camps = mid ? [] : S.data.campaigns.map(cp => { const ids = new Set(S.data.coupons.filter(c => c.campaignId === cp.id).map(c => c.id)); return { name: cp.name, platform: cp.platform, budget: cp.budget, start: cp.startDate, end: cp.endDate, revenue: round2(sum(S.data.orders.filter(o => ids.has(o.couponId) && o.status === 'completed'), 'total')) }; });
  return {
    business: S.meta.company || 'N/A', currency: S.meta.currency, today: toDateInput(new Date()), scope: mid ? 'single marketer (own data only)' : 'whole business',
    defaults: { discountPct: S.meta.defaultDiscount, commissionPct: S.meta.defaultCommission },
    last30d: S2(r(30)), prev30d: S2({ from: now - 60 * D, to: now - 30 * D - 1 }), last90d: S2(r(90)), monthly: months,
    marketers: ms, codes, campaigns: camps,
    localFindings: computeInsights(mid).insights.map(x => `[${x.sev}] ${x.title}: ${x.body}`)
  };
}

function aiSystem(mid) {
  const lang = S.prefs.lang === 'ar' ? 'Arabic (Modern Standard, clear and professional)' : 'English';
  return `You are a senior financial and affiliate-marketing analyst inside a mobile app that manages marketers, influencer discount codes, orders and commissions.
You are given a JSON snapshot of the ${mid ? 'marketer\'s own' : 'business\'s'} figures. Base every statement on those numbers, cite the figures you rely on, and say so when the data is too thin to support a conclusion. Do not invent data.
Write in ${lang}. Format with short markdown: "### " headings, "- " bullets, "1. " numbered steps and **bold** for key numbers. No tables, no emojis.
For a first analysis use these sections: summary (2–3 sentences); key findings; decisions to take now, prioritized, each with the expected impact and a measurable target; risks to watch; a 30-day action plan by week.
${mid ? 'The reader is a marketer: focus on growing their own sales and earnings, content, platforms and timing.' : 'The reader is the business owner: focus on profit, cost of discounts and commissions, marketer portfolio, payouts and campaign spend.'}
For follow-up questions answer directly and concisely, using the same data.`;
}

function mdLite(s) {
  const e = esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const lines = e.split('\n'); let html = '', list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const ln of lines) {
    let m;
    if ((m = ln.match(/^#{1,6}\s+(.*)/))) { close(); html += `<h4>${m[1]}</h4>`; }
    else if ((m = ln.match(/^\s*[-•*]\s+(.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${m[1]}</li>`; }
    else if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${m[1]}</li>`; }
    else if (ln.trim()) { close(); html += `<p>${ln}</p>`; }
  }
  close(); return html;
}

function aiConvHTML() {
  return AI.history.map((m, i) => {
    if (m.role === 'user') return i === 0 ? '' : `<div class="ai-msg-u">${esc(m.display || '')}</div>`;
    const txt = (m.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
    return `<div class="ai-out">${mdLite(txt)}${m.note ? `<p class="small muted">${esc(m.note)}</p>` : ''}</div>`;
  }).join('');
}

async function aiAsk(question) {
  if (AI.busy || !window.ClaudeAI) return;
  const key = aiKey(); if (!key) return;
  const mid = isAdmin() ? null : S.user.id;
  const first = !AI.history.length;
  const text = first
    ? `Business data snapshot (JSON):\n${JSON.stringify(aiPayload(mid))}\n\n${question || 'Give me the full analysis.'}`
    : question;
  AI.history.push({ role: 'user', content: text, display: question });
  AI.busy = true; AI.ctrl = new AbortController();
  const box = $('#aiConv');
  if (box) box.innerHTML = aiConvHTML() + `<div class="ai-out typing" id="aiLive"></div>`;
  aiButtons();
  let acc = '';
  try {
    const res = await ClaudeAI.run({
      apiKey: key, system: aiSystem(mid), signal: AI.ctrl.signal,
      messages: AI.history.map(m => ({ role: m.role, content: m.content })),
      onText: d => { acc += d; const live = $('#aiLive'); if (live) { live.innerHTML = mdLite(acc); } }
    });
    if (res.stopReason === 'refusal') {
      AI.history.pop(); // drop the declined turn so the conversation can continue
      toast(t('aiRefusal'), 'warn');
      if (!AI.history.length) AI.history = [];
    } else {
      AI.history.push({ role: 'assistant', content: res.content, note: res.stopReason === 'max_tokens' ? t('aiTruncated') : '' });
    }
  } catch (err) {
    AI.history.pop();
    const k = window.ClaudeAI ? ClaudeAI.errorKind(err) : 'unknown';
    if (k !== 'abort') toast(t('err_' + k), 'x');
  } finally {
    AI.busy = false; AI.ctrl = null;
    const b = $('#aiConv'); if (b) b.innerHTML = aiConvHTML();
    aiButtons();
  }
}
function aiButtons() {
  const run = $('#aiRun'); if (!run) return;
  run.innerHTML = AI.busy ? `${ic('x')}${t('stop')}` : `${ic('sparkles', '', true)}${AI.history.length ? t('refresh') : t('analyzeNow')}`;
  run.classList.toggle('danger', AI.busy);
  const ask = $('#aiAsk'); if (ask) ask.hidden = !AI.history.length || AI.busy;
  const chips = $('#aiChips'); if (chips) chips.hidden = AI.busy;
}
ACTIONS.aiRun = () => {
  if (AI.busy) { AI.ctrl && AI.ctrl.abort(); return; }
  AI.history = []; aiAsk('');
};
ACTIONS.aiQuick = q => { if (AI.busy) return; aiAsk(t(q)); };

/* ---------------- View ---------------- */
VIEWS.ai = () => {
  const mid = isAdmin() ? null : S.user.id;
  const { insights, score, a } = computeInsights(mid);
  const key = aiKey();
  const quick = isAdmin() ? ['q1', 'q2', 'q3', 'q4'] : ['qm1', 'qm2', 'qm3'];
  return {
    title: t('aiTitle'),
    html: `
      <div class="hero" style="display:flex;align-items:center;gap:16px">
        ${score != null ? `<div class="gauge" style="--v:${score}"><div><b class="num">${score}</b><small>/100</small></div></div>` : ''}
        <div style="position:relative;z-index:1;flex:1;min-width:0"><div class="lbl">${t('healthScore')}</div>
          <div class="big" style="font-size:24px">${score != null ? scoreLabel(score) : '—'}</div>
          <div style="opacity:.9;font-size:13px">${t('aiBasedOn')}</div>
          ${score != null ? `<div style="opacity:.95;font-size:13px;margin-top:6px" class="num">${fmtMoney(a.net)} · ${fmtNum(a.count)} ${t('orders')}</div>` : ''}</div>
      </div>
      <div class="section-title"><span>${ic('bulb', '', true)} ${t('decisions')}</span></div>
      ${insights.length ? insights.map(insightHTML).join('') : `<div class="empty">${ic('ai', '', true)}<p>${t('noInsights')}</p></div>`}
      <div class="section-title"><span>${ic('sparkles', '', true)} ${t('deepAnalysis')}</span></div>
      <div class="card">
        <p class="small muted" style="margin-top:0">${t('deepHint')}</p>
        ${key ? `
          <div id="aiConv">${aiConvHTML()}</div>
          <div class="chips" id="aiChips" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${quick.map(q => `<button class="chip pri" data-act="aiQuick" data-id="${q}">${t(q)}</button>`).join('')}</div>
          <form class="ask" id="aiAsk" ${AI.history.length ? '' : 'hidden'}><input class="input" name="q" placeholder="${t('askFollow')}" autocomplete="off"><button class="btn primary" aria-label="send">${ic('send', 'flip', true)}</button></form>
          <button class="btn primary block" id="aiRun" data-act="aiRun" style="margin-top:12px"></button>`
        : `<p>${isAdmin() ? t('needKey') : t('needKeyMarketer')}</p>${isAdmin() ? `<button class="btn sm primary" data-go="#/settings">${ic('settings')}${t('openSettings')}</button>` : ''}`}
      </div>`,
    mount() {
      aiButtons();
      const f = $('#aiAsk');
      if (f) f.onsubmit = e => { e.preventDefault(); const q = f.q.value.trim(); if (!q) return; f.q.value = ''; aiAsk(q); };
    }
  };
};
