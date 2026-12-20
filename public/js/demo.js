'use strict';
/* ================= Realistic demo data ================= */
async function seedDemo() {
  let seed = 20261216;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const between = (a, b) => a + rnd() * (b - a);

  // remove previous demo records (keep real admin)
  for (const s of ['coupons', 'customers', 'orders', 'payouts', 'campaigns', 'products', 'stockMoves']) { await DB.clear(s); S.data[s] = []; }
  for (const u of S.data.users.filter(u => u.role === 'marketer' || u.role === 'supplier' || u.role === 'buyer')) await remove('users', u.id);

  const M = [
    ['سارة أحمد', 'sara_ahmed', 'instagram', 128000, 12, 'influencer', 1.6],
    ['محمد علي', 'mo_ali', 'tiktok', 342000, 10, 'influencer', 2.2],
    ['Lina Haddad', 'lina.h', 'youtube', 86000, 15, 'influencer', 1.1],
    ['عمر خالد', 'omar_k', 'snapchat', 61000, 8, 'affiliate', 0.8],
    ['نور الهدى', 'nour_style', 'instagram', 214000, 12, 'ambassador', 1.9],
    ['Yousef Saleh', 'yousef_tech', 'youtube', 151000, 10, 'influencer', 1.3],
    ['ريم عبدالله', 'reem_daily', 'tiktok', 45000, 9, 'affiliate', 0.7],
    ['خالد إبراهيم', 'khalid_deals', 'x', 29000, 7, 'affiliate', 0.4],
    ['هبة مصطفى', 'heba_m', 'facebook', 73000, 8, 'ambassador', 0.6],
    ['Ahmed Store Blog', 'ahmed_blog', 'website', 18000, 6, 'agency', 0.5]
  ];
  const now = new Date();
  const salt = 'demo';
  const pw = await hashPw('123456', salt);
  const users = M.map(([name, username, platform, followers, commissionRate, type, weight], i) => ({
    id: uid(), role: 'marketer', name, username, salt, password: pw, platform, followers, commissionRate, type, weight,
    handle: '@' + username, phone: '+249 9' + String(10000000 + Math.floor(rnd() * 89999999)).slice(0, 8), email: username.replace('.', '') + '@mail.com',
    status: i === 7 ? 'suspended' : 'active', payoutInfo: '', bankName: pick(['bok', 'bok', 'faisal', 'omdurman', 'wallet']), accountName: name, accountNumber: String(1000000 + Math.floor(rnd() * 8999999)),
    age: 19 + Math.floor(rnd() * 18), gender: i % 2 ? 'm' : 'f', city: pick(['الخرطوم', 'أم درمان', 'بحري', 'بورتسودان', 'مدني']),
    perms: { ...(i < 2 ? ROLES.senior : i === 8 || i === 9 ? ROLES.viewer : ROLES.sales) },
    createdAt: addDays(now, -Math.floor(between(200, 400))).toISOString()
  }));

  const camps = [
    { id: uid(), name: t('demoCamp1'), platform: 'instagram', budget: 4000, startDate: toDateInput(addDays(now, -150)), endDate: toDateInput(addDays(now, -120)), description: '' },
    { id: uid(), name: t('demoCamp2'), platform: 'tiktok', budget: 2500, startDate: toDateInput(addDays(now, -100)), endDate: toDateInput(addDays(now, -70)), description: '' },
    { id: uid(), name: t('demoCamp3'), platform: 'youtube', budget: 6000, startDate: toDateInput(addDays(now, -30)), endDate: toDateInput(addDays(now, -2)), description: '' },
    { id: uid(), name: t('demoCamp4'), platform: 'snapchat', budget: 3000, startDate: toDateInput(addDays(now, -10)), endDate: toDateInput(addDays(now, 20)), description: '' }
  ];

  const coupons = [];
  users.forEach((u, i) => {
    const base = u.username.replace(/[^a-z]/gi, '').toUpperCase();
    const d = [10, 15, 10, 12, 15, 10, 8, 5, 10, 7][i];
    coupons.push({ id: uid(), code: (base.slice(0, 5) + 'XXXXX').slice(0, 5) + String(d).padStart(2, '0'), marketerId: u.id, discountType: 'percent', discountValue: d, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true, createdAt: u.createdAt });
    if (i < 6) coupons.push({ id: uid(), code: (base.slice(0, 4) + 'XXXX').slice(0, 4) + ['VIP', 'SAL', 'NEW', 'GFT', 'EID', 'TEC'][i], marketerId: u.id, discountType: i % 2 ? 'fixed' : 'percent', discountValue: i % 2 ? 25 : 20, commissionRate: i % 2 ? '' : u.commissionRate + 3, maxUses: [300, 0, 150, 0, 400, 0][i], minOrder: i % 2 ? 150 : 0, expiresAt: i === 2 ? addDays(now, -5).toISOString() : '', campaignId: camps[i % 4].id, active: true, createdAt: addDays(now, -160).toISOString() });
  });

  const FN = ['أحمد', 'محمد', 'فاطمة', 'عائشة', 'يوسف', 'مريم', 'علي', 'سلمى', 'حسن', 'آمنة', 'Sami', 'Rana', 'خديجة', 'إبراهيم', 'Dina', 'Tariq', 'زينب', 'مصطفى', 'Hala', 'Omar'];
  const LN = ['عثمان', 'الطيب', 'Hassan', 'الأمين', 'بابكر', 'Nasser', 'الزين', 'محجوب', 'Karim', 'إدريس', 'سليمان', 'Fadl'];
  const CITIES = ['الخرطوم', 'أم درمان', 'بورتسودان', 'Riyadh', 'Dubai', 'Cairo', 'Jeddah', 'Doha'];
  const customers = [];

  const orders = [];
  let no = 10001;
  const totalW = users.reduce((a, u) => a + u.weight, 0);
  const DAYS = 365;
  for (let d = DAYS; d >= 0; d--) {
    const day = addDays(now, -d);
    const growth = 0.55 + (DAYS - d) / DAYS * 1.1;
    const weekend = [4, 5].includes(day.getDay()) ? 1.35 : 1;
    const spike = camps.some(c => +new Date(c.startDate) <= +day && +day <= +endOfDay(c.endDate)) ? 1.5 : 1;
    const n = Math.floor(between(1, 5) * growth * weekend * spike);
    for (let k = 0; k < n; k++) {
      const when = new Date(day); when.setHours(Math.floor(between(9, 23)), Math.floor(rnd() * 60), 0, 0);
      if (+when > +now) continue;
      let coupon = null;
      if (rnd() < 0.78) {
        let r = rnd() * totalW, u = users[0];
        for (const x of users) { r -= x.weight; if (r <= 0) { u = x; break; } }
        if (u.status === 'suspended' && d < 60) continue;
        const own = coupons.filter(c => c.marketerId === u.id && !(c.expiresAt && +new Date(c.expiresAt) < +when));
        coupon = rnd() < 0.7 ? own[0] : pick(own);
        if (coupon.campaignId) { const cp = camps.find(c => c.id === coupon.campaignId); if (!(+new Date(cp.startDate) <= +when && +when <= +endOfDay(cp.endDate))) coupon = own[0]; }
      }
      const subtotal = round2(Math.round(between(40, 650) * (rnd() < 0.1 ? 2.2 : 1)));
      if (coupon && coupon.minOrder && subtotal < coupon.minOrder) coupon = coupons.find(c => c.marketerId === coupon.marketerId && !c.minOrder);
      let cu;
      if (!customers.length || rnd() < 0.38) {
        cu = { id: uid(), name: pick(FN) + ' ' + pick(LN), phone: '+249 91' + String(1000000 + Math.floor(rnd() * 8999999)), email: '', city: pick(CITIES), marketerId: coupon ? coupon.marketerId : '', createdAt: when.toISOString() };
        customers.push(cu);
      } else cu = customers[customers.length - 1 - Math.floor(Math.pow(rnd(), 1.6) * customers.length)];
      const calc = computeOrderDemo(subtotal, coupon, users);
      const st = rnd();
      const viaMk = coupon && d < 40 && rnd() < 0.3;
      const bank = pick(['bok', 'bok', 'bok', 'faisal', 'omdurman', 'baraka', 'khartoumIslamic']);
      orders.push({
        id: uid(), number: no++, customerId: cu.id, couponId: coupon?.id || '', marketerId: coupon?.marketerId || '', subtotal,
        discount: calc.discount, total: calc.total, commission: calc.commission, commissionRate: calc.rate,
        status: viaMk && d < 3 ? 'pending' : d < 3 && st < 0.35 ? 'pending' : viaMk && st < 0.05 ? 'rejected' : st < 0.06 ? 'refunded' : 'completed',
        channel: pick(['online', 'online', 'online', 'app', 'app', 'whatsapp', 'store']), note: '', createdAt: when.toISOString(), updatedAt: when.toISOString(),
        ...(viaMk ? { source: 'marketer', createdBy: coupon.marketerId, submittedAt: when.toISOString(), buyerName: cu.name, buyerAddress: cu.city + '، ' + pick(['الحي الأول', 'حي الصفا', 'حي النصر', 'السوق المركزي', 'المربع 12']), payBank: bank, transferRef: String(Math.floor(1e9 + rnd() * 8.9e9)) + String(no), transferAt: when.toISOString(), ...(st < 0.05 && d >= 3 ? { rejectReason: 'المبلغ المحوّل لا يطابق' } : {}), items: pick(['عطر فاخر', 'ساعة ذكية', 'حقيبة جلد', 'سماعات لاسلكية', 'طقم عناية']) } : {})
      });
    }
  }

  /* suppliers, their catalog, and the last 60 days of sales linked to it */
  const SUP = [
    ['آمال عثمان', 'amal_supply', 'مؤسسة آمال للتجارة', 'goods', 'الخرطوم'],
    ['طارق الزين', 'tech_zone', 'تك زون للإلكترونيات', 'goods', 'بحري'],
    ['سلمى إدريس', 'oasis_services', 'خدمات الواحة', 'services', 'أم درمان']
  ];
  const suppliers = SUP.map(([name, username, company, businessType, city]) => ({
    id: uid(), role: 'supplier', name, username, company, businessType, city, salt, password: pw, status: 'active', address: '',
    phone: '+249 9' + String(10000000 + Math.floor(rnd() * 89999999)).slice(0, 8), email: username.replace('_', '.') + '@mail.com', createdAt: addDays(now, -150).toISOString()
  }));
  const P = [ // name, supplier, category, price, cost, unit, reorder, reorderQty, left on the shelf, specs, kind
    ['عطر فاخر 85 مل', 0, 'عطور', 145, 90, 'زجاجة', 10, 40, 34, [['الحجم', '85 مل'], ['النوع', 'أو دو برفان'], ['الثبات', '8–10 ساعات']]],
    ['ساعة ذكية Pro', 1, 'إلكترونيات', 320, 230, 'قطعة', 8, 25, 5, [['الشاشة', 'AMOLED 1.43"'], ['البطارية', 'حتى 7 أيام'], ['مقاومة الماء', 'IP68'], ['اللون', 'أسود']]],
    ['حقيبة جلد طبيعي', 0, 'إكسسوارات', 210, 140, 'قطعة', 6, 20, 0, [['الخامة', 'جلد بقري طبيعي'], ['المقاس', '32×24 سم'], ['اللون', 'بني']]],
    ['سماعات لاسلكية', 1, 'إلكترونيات', 120, 75, 'علبة', 10, 50, 42, [['الاتصال', 'Bluetooth 5.3'], ['عزل الضوضاء', 'نعم'], ['التشغيل', '30 ساعة مع العلبة']]],
    ['طقم عناية بالبشرة', 0, 'عناية', 95, 55, 'طقم', 12, 40, 9, [['المحتوى', 'غسول + تونر + مرطب'], ['نوع البشرة', 'جميع الأنواع']]],
    ['شاحن سريع 65 واط', 1, 'إلكترونيات', 45, 24, 'قطعة', 15, 60, 60, [['القدرة', '65W GaN'], ['المنافذ', 'USB-C ×2 + USB-A']]],
    ['تغليف هدايا فاخر', 2, 'خدمات', 15, 6, 'طلب', 0, 0, null, [['المدة', 'نفس اليوم']], 'service'],
    ['توصيل سريع داخل الخرطوم', 2, 'خدمات', 25, 15, 'توصيلة', 0, 0, null, [['المدة', 'خلال 3 ساعات'], ['التغطية', 'الخرطوم، بحري، أم درمان']], 'service'],
    ['باور بانك 20000 مللي أمبير', 1, 'إلكترونيات', 85, 52, 'قطعة', 10, 40, 27, [['السعة', '20000 mAh'], ['الشحن', '22.5W سريع'], ['المنافذ', 'USB-C + USB-A ×2']]],
    ['نظارة شمسية مستقطبة', 0, 'إكسسوارات', 60, 32, 'قطعة', 8, 30, 18, [['العدسات', 'مستقطبة UV400'], ['الإطار', 'معدني خفيف']]],
    ['مبخرة كهربائية', 0, 'عطور', 70, 40, 'قطعة', 6, 20, 11, [['التشغيل', 'USB قابلة للشحن'], ['اللون', 'ذهبي']]]
  ];
  const COMPARE = { 'عطر فاخر 85 مل': 170, 'ساعة ذكية Pro': 380, 'سماعات لاسلكية': 150, 'طقم عناية بالبشرة': 115, 'نظارة شمسية مستقطبة': 80 };
  const products = P.map(([name, si, category, price, cost, unit, reorderLevel, reorderQty, left, specs, kind]) => ({
    id: uid(), name, supplierId: suppliers[si].id, category, price, cost, unit, reorderLevel, reorderQty, specs, kind: kind || 'product', trackStock: left !== null,
    sku: (category === 'خدمات' ? 'SRV-' : 'PRD-') + String(100 + Math.floor(rnd() * 900)), description: '', active: true, images: [], _left: left, createdAt: addDays(now, -120).toISOString(),
    ...(COMPARE[name] ? { compareAt: COMPARE[name] } : {})
  }));
  products.slice(-3).forEach((p, i) => { p.createdAt = addDays(now, -6 + i * 2).toISOString(); });
  const goods = products.filter(p => p.trackStock);
  for (const o of orders) {
    if (!o.couponId || +new Date(o.createdAt) < +addDays(now, -60)) continue;
    const p = rnd() < 0.12 ? pick(products.filter(x => !x.trackStock)) : pick(goods), qty = p.trackStock && rnd() < 0.25 ? 2 : 1;
    const coupon = coupons.find(c => c.id === o.couponId), calc = computeOrderDemo(round2(p.price * qty), coupon, users);
    Object.assign(o, { productId: p.id, qty, unitPrice: p.price, supplierId: p.supplierId, items: p.name + ' × ' + qty, subtotal: round2(p.price * qty), discount: calc.discount, total: calc.total, commission: calc.commission });
  }
  /* a buyer of the shop app «متجر برو» with orders made in the app (one order = several lines) */
  const buyer = { id: uid(), role: 'buyer', name: 'هبة الطيب', username: 'hiba_shop', salt, password: pw, status: 'active', phone: '+249 912345678', email: '', city: 'الخرطوم', address: 'الخرطوم، الرياض، شارع المشتل، منزل 14', createdAt: addDays(now, -20).toISOString() };
  const bCust = { id: uid(), name: buyer.name, phone: buyer.phone, email: '', city: buyer.city, address: buyer.address, userId: buyer.id, marketerId: '', createdAt: buyer.createdAt };
  customers.push(bCust);
  const byName = n => products.find(p => p.name === n);
  const shopOrder = (daysAgo, picks, status, coupon) => {
    const lines = picks.map(([n, qty]) => { const p = byName(n); return { productId: p.id, name: p.name, qty, unitPrice: p.price, supplierId: p.supplierId }; });
    const subtotal = round2(lines.reduce((a, l) => a + l.qty * l.unitPrice, 0)), calc = computeOrderDemo(subtotal, coupon, users);
    const when = addDays(now, -daysAgo); when.setHours(daysAgo ? 18 : now.getHours(), daysAgo ? 20 : Math.max(0, now.getMinutes() - 25), 0, 0);
    if (coupon && !bCust.marketerId) bCust.marketerId = coupon.marketerId;
    orders.push({
      id: uid(), number: no++, source: 'shop', channel: 'app', buyerId: buyer.id, createdBy: buyer.id, customerId: bCust.id,
      couponId: coupon ? coupon.id : '', couponCode: coupon ? coupon.code : '', marketerId: coupon ? coupon.marketerId : '',
      lines, items: lines.map(l => l.name + ' × ' + l.qty).join('، '), subtotal, discount: calc.discount, total: calc.total, commission: calc.commission, commissionRate: calc.rate,
      status, buyerName: buyer.name, buyerPhone: buyer.phone, buyerCity: buyer.city, buyerAddress: buyer.address, note: '',
      payBank: 'bok', transferRef: String(Math.floor(1e9 + rnd() * 8.9e9)) + String(no), transferAt: when.toISOString(),
      createdAt: when.toISOString(), submittedAt: when.toISOString(), updatedAt: when.toISOString(), ...(status === 'completed' ? { verifiedAt: new Date(+when + 2 * 36e5).toISOString() } : {})
    });
  };
  const saraCode = coupons.find(c => c.marketerId === users[0].id && !c.minOrder && !c.campaignId && !(c.expiresAt && +new Date(c.expiresAt) < +now));
  shopOrder(9, [['عطر فاخر 85 مل', 1], ['مبخرة كهربائية', 1]], 'completed', saraCode);
  shopOrder(4, [['سماعات لاسلكية', 1]], 'completed', null);
  shopOrder(0, [['ساعة ذكية Pro', 1], ['شاحن سريع 65 واط', 2], ['تغليف هدايا فاخر', 1]], 'pending', saraCode);

  const stockMoves = [];
  for (const p of goods) {
    const taken = orders.filter(o => o.status === 'pending' || o.status === 'completed').reduce((a, o) => a + StockCore.qtyFor(o, p.id), 0);
    const total = taken + p._left, first = Math.max(p.reorderQty, Math.ceil(total * 0.6));
    const sup = suppliers.find(u => u.id === p.supplierId);
    stockMoves.push({ id: uid(), productId: p.id, supplierId: p.supplierId, type: 'restock', qty: first, note: 'الدفعة الأولى', by: sup.id, byName: sup.name, at: addDays(now, -90).toISOString() });
    if (total > first) stockMoves.push({ id: uid(), productId: p.id, supplierId: p.supplierId, type: 'restock', qty: total - first, note: '', by: sup.id, byName: sup.name, at: addDays(now, -25).toISOString() });
  }
  products.forEach(p => delete p._left);

  const payouts = [];
  users.forEach(u => {
    for (let mth = 11; mth >= 1; mth--) {
      const end = new Date(now.getFullYear(), now.getMonth() - mth + 1, 0, 23, 59);
      const start = new Date(now.getFullYear(), now.getMonth() - mth, 1);
      const earned = orders.filter(o => o.marketerId === u.id && o.status === 'completed' && +new Date(o.createdAt) >= +start && +new Date(o.createdAt) <= +end).reduce((a, o) => a + o.commission, 0);
      if (earned > 0 && (mth > 1 || rnd() < 0.5)) payouts.push({ id: uid(), marketerId: u.id, amount: round2(earned), method: pick(['bank', 'bank', 'wallet', 'cash']), reference: 'TRX-' + Math.floor(100000 + rnd() * 899999), note: '', createdAt: addDays(end, 5).toISOString() });
    }
  });

  users.forEach(u => delete u.weight);
  const stamp = x => { x.updatedAt = x.updatedAt || nowISO(); x.createdAt = x.createdAt || nowISO(); return x; };
  users.push(...suppliers, buyer);
  await DB.bulkPut('users', users.map(stamp)); S.data.users.push(...users);
  for (const [k, arr] of [['products', products], ['stockMoves', stockMoves], ['coupons', coupons], ['customers', customers], ['orders', orders], ['payouts', payouts], ['campaigns', camps]]) {
    await DB.bulkPut(k, arr.map(stamp)); S.data[k] = arr;
  }
  S.meta.nextOrderNo = no;
  S.meta.demo = true;
}
function computeOrderDemo(subtotal, coupon, users) {
  if (!coupon) return { discount: 0, total: subtotal, commission: 0, rate: 0 };
  const discount = Math.min(round2(coupon.discountType === 'fixed' ? coupon.discountValue : subtotal * coupon.discountValue / 100), subtotal);
  const total = round2(subtotal - discount);
  const m = users.find(u => u.id === coupon.marketerId);
  const rate = coupon.commissionRate !== '' ? +coupon.commissionRate : m.commissionRate;
  return { discount, total, commission: round2(total * rate / 100), rate };
}
