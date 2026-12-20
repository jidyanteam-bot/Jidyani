'use strict';
/* =====================================================================
   Shop — the buyer app «متجر برو».
   Buyers sign up, browse every product the suppliers list, fill a cart,
   apply a discount code, pay by bank transfer to the shop account,
   upload the transfer receipt and wait for the admin to confirm.
   An order is one record with "lines"; the server reserves the stock
   at once, and approval/rejection in the main app updates the buyer,
   the suppliers and the marketer whose code was used.
   ===================================================================== */
Object.assign(I18N.ar, {
  nav_shop: 'المنتجات', nav_cart: 'عربة التسوق', nav_checkout: 'إتمام الشراء', nav_sorders: 'طلباتي', nav_favorites: 'المفضلة',
  role_buyer: 'مشترٍ', shApp: 'متجر برو', source: 'المصدر', shopOnly: 'هذا التطبيق للمشترين فقط.',
  shopRegister: 'أنشئ حساباً', shopRegTitle: 'حساب مشترٍ جديد', shopRegHint: 'سجّل لتشتري مباشرة وتتابع طلباتك.', shopClosed: 'المتجر مغلق حالياً',
  shopDemoCreds: 'حساب مشترٍ تجريبي: hiba_shop — كلمة المرور 123456', usernameOpt: 'اسم المستخدم (اختياري)', usernameOptHint: 'إن تركته فارغاً يكون رقم هاتفك هو اسم المستخدم',
  f_all: 'الكل', f_new: 'أضيف حديثاً', f_top: 'الأكثر رواجاً', f_offers: 'العروض', nProducts: '{n} منتج', allCats: 'الكل',
  buy: 'شراء', addToCart: 'أضف إلى العربة', addedToCart: 'أُضيف إلى العربة', buyNow: 'اشترِ الآن', soldN: 'بيع {n}', inCartN: 'في العربة: {n}', onlyN: 'بقي {n} فقط',
  favAdded: 'أُضيف إلى المفضلة', favRemoved: 'أُزيل من المفضلة', noFavs: 'لا توجد منتجات في المفضلة بعد', specs: 'المواصفات', description: 'الوصف',
  cartEmptyMsg: 'عربة التسوق فارغة', continueShopping: 'تابع التسوق', checkoutBtn: 'إتمام الشراء', removeFromCart: 'إزالة', unitPriceX: '{v} للوحدة',
  couponCode: 'كود الخصم', couponPh: 'أدخل كود الخصم', apply: 'تطبيق', couponOk: 'تم تطبيق الكود {code}', removeCode: 'إزالة الكود',
  couponExpired: 'انتهت صلاحية هذا الكود', couponExhausted: 'استُنفد عدد مرات استخدام هذا الكود', couponInactive: 'هذا الكود غير مفعّل', couponMin: 'الحد الأدنى للطلب لاستخدام هذا الكود {v}',
  cartEmpty: 'عربة التسوق فارغة', productGone: 'المنتج «{name}» لم يعد معروضاً للبيع', stockShort: 'المتاح من «{name}» {n} فقط', c_phone: 'رقم هاتف صحيح',
  delivery: 'بيانات الاستلام', recvName: 'اسم المستلم', payTitle: 'الدفع بالتحويل البنكي', payHint: 'حوّل المبلغ المطلوب إلى الحساب التالي، ثم ارفع صورة الإشعار وأدخل رقم العملية.',
  bankLbl: 'البنك', accountNo: 'رقم الحساب', accountHolder: 'اسم صاحب الحساب', branchLbl: 'الفرع', amountDue: 'المبلغ المطلوب', copied: 'نُسخ',
  paidFrom: 'البنك الذي حوّلت منه', placeOrder: 'أرسل الطلب', orderSent: 'أُرسل طلبك. سنؤكده بعد مراجعة الدفع.', orderSummary: 'ملخص الطلب',
  bs_pending: 'بانتظار التأكيد', bs_completed: 'مؤكَّد', bs_rejected: 'مرفوض', bs_refunded: 'مسترجع',
  tl_sent: 'أُرسل الطلب', tl_review: 'مراجعة الدفع', tl_done: 'تأكيد الطلب', tl_rejected: 'رُفض الطلب', tl_refunded: 'استُرجع المبلغ', waitConfirm: 'تراجع الإدارة إشعار الدفع وتؤكد طلبك. ستصلك رسالة فور التأكيد.',
  cancelOrder: 'إلغاء الطلب', cancelOrderQ: 'إلغاء هذا الطلب؟ يعود المخزون للبيع.', orderCancelled: 'أُلغي الطلب', noSOrders: 'لا توجد طلبات بعد. تصفّح المنتجات واطلب ما يعجبك.',
  orderNo: 'طلب #{n}', itemsN: '{n} منتج', transferInfo: 'بيانات التحويل',
  ev_bConfirmed: 'تم تأكيد طلبك #{n} بقيمة {amount}. شكراً لك!', ev_bRejected: 'رُفض طلبك #{n}{why}', ev_bRefunded: 'استُرجع طلبك #{n}', ev_bReview: 'استلمنا طلبك #{n} وإشعار الدفع، وهو قيد المراجعة',
  shopSettings: 'المتجر وتفاصيل الدفع', shopSettingsHint: 'تظهر هذه البيانات للمشتري في تطبيق «متجر برو» عند الدفع، ويُطابَق رقم الحساب مع إشعارات الدفع.',
  shopOpenLbl: 'المتجر مفتوح للتسجيل والشراء', payBankKey: 'البنك', payBankName: 'اسم البنك كما يراه المشتري', payNote: 'ملاحظة للمشتري (اختياري)',
  inviteShop: 'رابط تطبيق المتجر للمشترين', inviteShopHint: 'شارك الرابط مع عملائك. بعد تثبيت «متجر برو» يفتح الرابط التطبيق ويربطه بمتجرك، ثم يسجّل العميل حساباً ويشتري مباشرة.',
  inviteShopText: 'تسوّق من {company} عبر تطبيق «متجر برو».\nثبّت التطبيق وافتح الرابط: {link}', lineTotal: 'المجموع'
});
Object.assign(I18N.en, {
  nav_shop: 'Products', nav_cart: 'Cart', nav_checkout: 'Checkout', nav_sorders: 'My orders', nav_favorites: 'Favorites',
  role_buyer: 'Buyer', shApp: 'Shop Pro', source: 'Source', shopOnly: 'This app is for buyers only.',
  shopRegister: 'Create an account', shopRegTitle: 'New buyer account', shopRegHint: 'Sign up to buy directly and follow your orders.', shopClosed: 'The shop is closed right now',
  shopDemoCreds: 'Demo buyer: hiba_shop — password 123456', usernameOpt: 'Username (optional)', usernameOptHint: 'Leave it empty to use your phone number as the username',
  f_all: 'All', f_new: 'New', f_top: 'Best sellers', f_offers: 'Offers', nProducts: '{n} products', allCats: 'All',
  buy: 'Buy', addToCart: 'Add to cart', addedToCart: 'Added to cart', buyNow: 'Buy now', soldN: '{n} sold', inCartN: 'In cart: {n}', onlyN: 'Only {n} left',
  favAdded: 'Added to favorites', favRemoved: 'Removed from favorites', noFavs: 'No favorite products yet', specs: 'Specifications', description: 'Description',
  cartEmptyMsg: 'Your cart is empty', continueShopping: 'Continue shopping', checkoutBtn: 'Checkout', removeFromCart: 'Remove', unitPriceX: '{v} each',
  couponCode: 'Discount code', couponPh: 'Enter a discount code', apply: 'Apply', couponOk: 'Code {code} applied', removeCode: 'Remove code',
  couponExpired: 'This code has expired', couponExhausted: 'This code has reached its use limit', couponInactive: 'This code is not active', couponMin: 'The minimum order for this code is {v}',
  cartEmpty: 'Your cart is empty', productGone: '“{name}” is no longer for sale', stockShort: 'Only {n} of “{name}” available', c_phone: 'A valid phone number',
  delivery: 'Delivery details', recvName: 'Recipient name', payTitle: 'Pay by bank transfer', payHint: 'Transfer the amount due to the account below, then upload the receipt and enter the transaction number.',
  bankLbl: 'Bank', accountNo: 'Account number', accountHolder: 'Account holder', branchLbl: 'Branch', amountDue: 'Amount due', copied: 'Copied',
  paidFrom: 'Bank you paid from', placeOrder: 'Place order', orderSent: 'Order sent. We will confirm it after checking the payment.', orderSummary: 'Order summary',
  bs_pending: 'Awaiting confirmation', bs_completed: 'Confirmed', bs_rejected: 'Rejected', bs_refunded: 'Refunded',
  tl_sent: 'Order sent', tl_review: 'Payment review', tl_done: 'Order confirmed', tl_rejected: 'Order rejected', tl_refunded: 'Refunded', waitConfirm: 'The shop is checking your payment receipt. You will be notified as soon as the order is confirmed.',
  cancelOrder: 'Cancel order', cancelOrderQ: 'Cancel this order? The stock goes back on sale.', orderCancelled: 'Order cancelled', noSOrders: 'No orders yet. Browse the products and order what you like.',
  orderNo: 'Order #{n}', itemsN: '{n} items', transferInfo: 'Transfer details',
  ev_bConfirmed: 'Your order #{n} ({amount}) is confirmed. Thank you!', ev_bRejected: 'Your order #{n} was rejected{why}', ev_bRefunded: 'Your order #{n} was refunded', ev_bReview: 'We received order #{n} and its receipt; it is under review',
  shopSettings: 'Shop & payment details', shopSettingsHint: 'Buyers see these details in the «Shop Pro» app at checkout; the account number is matched against payment receipts.',
  shopOpenLbl: 'Shop open for sign-up and orders', payBankKey: 'Bank', payBankName: 'Bank name shown to buyers', payNote: 'Note for buyers (optional)',
  inviteShop: 'Shop app link for buyers', inviteShopHint: 'Share the link with your customers. After installing «Shop Pro» the link opens the app connected to your shop; they sign up and buy directly.',
  inviteShopText: 'Shop at {company} with the «Shop Pro» app.\nInstall it and open: {link}', lineTotal: 'Total'
});

const shopPay = () => Object.assign({ bank: 'bok', bankName: '', account: '', holder: '', branch: '', note: '' }, S.meta.shopPay || {});
const bStatus = s => `<span class="chip ${{ completed: 'ok', pending: 'warn', refunded: 'bad', rejected: 'bad' }[s] || ''}">${t('bs_' + s)}</span>`;
function shopErr(e) {
  if (e && e.code === 'c_stock' && e.data && e.data.name) return t('stockShort', { name: e.data.name, n: fmtNum(e.data.n || 0) });
  return errText(e);
}

/* ---------- Cart & favorites: kept on the device, per server and user ---------- */
const Cart = {
  k(s) { return 'mp_' + s + ':' + (Remote.url || 'local') + ':' + (S.user ? S.user.id : ''); },
  get() { try { return JSON.parse(localStorage.getItem(this.k('cart'))) || []; } catch { return []; } },
  set(a) { localStorage.setItem(this.k('cart'), JSON.stringify(a.filter(l => l.qty > 0))); this.paint(); },
  qty(pid) { return (this.get().find(l => l.productId === pid) || {}).qty || 0; },
  count() { return this.lines().reduce((n, l) => n + l.qty, 0); },
  max(p) { return p.stockState === 'service' || p.trackStock === false ? 1000 : Math.max(0, Math.floor(+p.available || 0)); },
  add(pid, q = 1) {
    const p = byId('products', pid); if (!p) return false;
    const a = this.get(), l = a.find(x => x.productId === pid), cur = l ? l.qty : 0, n = Math.min(this.max(p), cur + q);
    if (n <= cur) { toast(t('stockShort', { name: p.name, n: fmtNum(this.max(p)) }), 'warn'); return false; }
    if (l) l.qty = n; else a.push({ productId: pid, qty: n });
    this.set(a); return true;
  },
  setQty(pid, q) { const p = byId('products', pid); const a = this.get().map(l => l.productId === pid ? { ...l, qty: Math.max(0, Math.min(p ? this.max(p) : q, q)) } : l); this.set(a); },
  /* lines with their product; drops what is no longer listed */
  lines() { return this.get().map(l => ({ ...l, p: byId('products', l.productId) })).filter(l => l.p && l.p.active !== false); },
  subtotal() { return round2(this.lines().reduce((s, l) => s + l.qty * (+l.p.price || 0), 0)); },
  clear() { localStorage.removeItem(this.k('cart')); this.paint(); },
  paint() {
    const n = this.count();
    document.querySelectorAll('.bottom-nav [data-r="cart"] .pill, .side [data-r="cart"]').forEach(b => {
      let s = b.querySelector('.cbadge');
      if (!s) { s = document.createElement('span'); s.className = 'cbadge'; b.appendChild(s); }
      s.textContent = n > 99 ? '99+' : n; s.hidden = !n;
    });
  }
};
const Favs = {
  get() { try { return JSON.parse(localStorage.getItem(Cart.k('favs'))) || []; } catch { return []; } },
  has(id) { return this.get().includes(id); },
  toggle(id) { const a = this.get(), on = !a.includes(id); localStorage.setItem(Cart.k('favs'), JSON.stringify(on ? [...a, id] : a.filter(x => x !== id))); return on; }
};

/* ---------- Product card / helpers ---------- */
const offPct = p => +p.compareAt > +p.price && +p.price > 0 ? Math.round((1 - p.price / p.compareAt) * 100) : 0;
const pOut = p => p.stockState === 'out' || (p.stockState !== 'service' && p.trackStock !== false && !(+p.available > 0));
function pImgBox(p) {
  const id = (p.images || [])[0];
  return id ? `<img data-pimg="${p.id}|${id}" alt="" loading="lazy">` : `<span class="pph">${ic(p.kind === 'service' ? 'wrench' : 'package', '', true)}</span>`;
}
function pCard(p) {
  const off = offPct(p), out = pOut(p), fav = Favs.has(p.id), inCart = Cart.qty(p.id);
  return `<div class="pcard${out ? ' out' : ''}" data-act="shopProduct" data-id="${p.id}">
    <div class="pimg">${pImgBox(p)}${off ? `<span class="pbadge"><bdi dir="ltr">-${off}%</bdi></span>` : ''}${out ? `<span class="pout">${t('outOfStock')}</span>` : ''}
      <button class="pfav${fav ? ' on' : ''}" data-act="shopFav" data-id="${p.id}" aria-label="fav">${ic('heart', '', fav)}</button></div>
    <div class="pinfo"><div class="pname">${esc(p.name)}</div>
      <div class="pmeta">${+p.sold ? `${ic('fire', '', true)}${t('soldN', { n: fmtNum(p.sold) })}` : p.category ? esc(p.category) : '&nbsp;'}</div>
      <div class="pprice"><b class="num">${fmtMoney(+p.price || 0)}</b>${off ? `<s class="num">${fmtMoney(+p.compareAt)}</s>` : ''}</div>
      <button class="btn primary sm pbuy" data-act="shopAdd" data-id="${p.id}" ${out ? 'disabled' : ''}>${ic(inCart ? 'check' : 'basket')}${inCart ? t('inCartN', { n: inCart }) : t('buy')}</button></div></div>`;
}
const pRowList = p => pCard(p);
function shopProducts() { return (S.data.products || []).filter(p => p.active !== false); }

/* ---------- Storefront ---------- */
VIEWS.shop = () => {
  const all = shopProducts();
  const cats = [...new Set(all.map(p => p.category).filter(Boolean))];
  const catImg = c => { const p = all.find(x => x.category === c && (x.images || []).length); return p ? `<img data-pimg="${p.id}|${p.images[0]}" alt="">` : ic('tag', '', true); };
  const cat = S.ui.shopCat || '';
  return {
    html: `<label class="search shop-search">${ic('search')}<input id="q" type="search" placeholder="${esc(t('search'))}" value="${esc(S.ui.q_shop || '')}" autocomplete="off"></label>
      ${cats.length ? `<div class="cats">${[['', `<span class="cat-all">${ic('grid', '', true)}</span>`, t('allCats')], ...cats.map(c => [c, catImg(c), c])].map(([v, img, l]) =>
        `<button class="cat${cat === v ? ' active' : ''}" data-act="shopCat" data-id="${esc(v)}"><span class="ci">${img}</span><span class="cl">${esc(l)}</span></button>`).join('')}</div>` : ''}
      ${chips('shopF', ['all', 'new', 'top', 'offers'], v => t('f_' + v), 'all')}
      <div class="shop-bar"><span class="muted small" id="pCount"></span><span style="flex:1"></span>
        <button class="icon-btn${S.ui.shopView === 'list' ? '' : ' on'}" data-act="setUi" data-id="shopView|grid">${ic('grid', '', S.ui.shopView !== 'list')}</button>
        <button class="icon-btn${S.ui.shopView === 'list' ? ' on' : ''}" data-act="setUi" data-id="shopView|list">${ic('list', '', S.ui.shopView === 'list')}</button></div>
      <div id="grid"></div>`,
    mount(el) {
      const paint = () => {
        const f = S.ui.shopF || 'all', q = S.ui.q_shop || '';
        let ps = shopProducts().filter(p => (!cat || p.category === cat) && match(q, p.name, p.category, p.sku, p.description));
        if (f === 'offers') ps = ps.filter(offPct);
        if (f === 'new') ps.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        else if (f === 'top') ps.sort((a, b) => (+b.sold || 0) - (+a.sold || 0));
        else ps.sort((a, b) => pOut(a) - pOut(b));
        $('#pCount').textContent = t('nProducts', { n: fmtNum(ps.length) });
        const lim = S.ui.lim_shop || 40;
        $('#grid').innerHTML = !ps.length ? `<div class="empty">${ic('storefront')}<div>${t(all.length ? 'noResults' : 'noCatalog')}</div></div>`
          : `<div class="pgrid${S.ui.shopView === 'list' ? ' plist' : ''}">${ps.slice(0, lim).map(pCard).join('')}</div>` +
            (ps.length > lim ? `<button class="btn ghost block" style="margin-top:12px" data-act="more" data-id="shop">${t('showMore')} (${fmtNum(ps.length - lim)})</button>` : '');
        hydratePImgs($('#grid'));
      };
      const i = $('#q'); i.oninput = () => { S.ui.q_shop = i.value; S.ui.lim_shop = 40; paint(); };
      paint(); hydratePImgs(el);
      const ac = el.querySelector('.cat.active'); if (ac) ac.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
  };
};
ACTIONS.shopCat = v => { S.ui.shopCat = v || ''; render(); };
ACTIONS.shopFav = (id, btn, e) => {
  e.stopPropagation();
  const on = Favs.toggle(id); toast(t(on ? 'favAdded' : 'favRemoved'), 'heart');
  btn.classList.toggle('on', on); btn.innerHTML = ic('heart', '', on);
  if (parseHash()[0] === 'favorites') render();
};
ACTIONS.shopAdd = (id, btn, e) => {
  e.stopPropagation();
  if (Cart.add(id, 1)) { toast(t('addedToCart'), 'basket'); if (btn && btn.classList.contains('pbuy')) btn.innerHTML = ic('check') + t('inCartN', { n: Cart.qty(id) }); }
};

/* product sheet: gallery, price, specs, quantity */
ACTIONS.shopProduct = id => {
  const p = byId('products', id); if (!p) return;
  const off = offPct(p), out = pOut(p), max = Cart.max(p), imgs = p.images || [];
  let qty = 1;
  const s = openSheet({
    title: esc(p.name),
    body: `<div class="sgal">${imgs.length ? imgs.map(i => `<div class="sgi"><img data-pimg="${p.id}|${i}" alt=""></div>`).join('') : `<div class="sgi ph">${ic(p.kind === 'service' ? 'wrench' : 'package', '', true)}</div>`}</div>
      ${imgs.length > 1 ? `<div class="sdots">${imgs.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
      <div class="sp-price"><b class="num">${fmtMoney(+p.price || 0)}</b>${p.unit ? `<span class="muted"> / ${esc(p.unit)}</span>` : ''}${off ? `<s class="num">${fmtMoney(+p.compareAt)}</s><span class="pbadge static"><bdi dir="ltr">-${off}%</bdi></span>` : ''}</div>
      <div class="sp-meta">${p.category ? `<span class="chip">${ic('tag', '', true)}${esc(p.category)}</span>` : ''}${+p.sold ? `<span class="chip">${ic('fire', '', true)}${t('soldN', { n: fmtNum(p.sold) })}</span>` : ''}
        ${out ? `<span class="chip bad">${t('outOfStock')}</span>` : p.stockState === 'low' ? `<span class="chip warn">${t('onlyN', { n: fmtNum(p.available) })}</span>` : ''}</div>
      ${p.description ? `<div class="form-sec">${ic('file', '', true)}${t('description')}</div><p class="sp-desc">${esc(p.description)}</p>` : ''}
      ${(p.specs || []).length ? `<div class="form-sec">${ic('list', '', true)}${t('specs')}</div><div class="specs">${p.specs.map(([k, v]) => `<div><span class="muted">${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      ${out ? '' : `<div class="sp-qty"><span>${t('qty')}</span>${stepper('pq', 1)}</div>`}`,
    foot: out ? `<button class="btn ghost" data-close2>${t('cancel')}</button>` : `<button class="btn" data-add>${ic('basket')}${t('addToCart')}</button><button class="btn primary" data-buy>${ic('creditCard')}${t('buyNow')}</button>`,
    onMount(el) {
      hydratePImgs(el);
      const g = el.querySelector('.sgal'), dots = el.querySelectorAll('.sdots i');
      if (dots.length) g.addEventListener('scroll', () => { const i = Math.round(Math.abs(g.scrollLeft) / g.clientWidth); dots.forEach((d, j) => d.classList.toggle('on', i === j)); }, { passive: true });
      bindStepper(el, 'pq', v => { qty = v; }, 1, Math.max(1, max - Cart.qty(id)));
      const c2 = el.querySelector('[data-close2]'); if (c2) c2.onclick = () => s.close();
      const add = () => Cart.add(id, qty);
      const a = el.querySelector('[data-add]'); if (a) a.onclick = () => { if (add()) { toast(t('addedToCart'), 'basket'); s.close(); if (parseHash()[0] === 'shop') render(); } };
      const b = el.querySelector('[data-buy]'); if (b) b.onclick = () => { if (Cart.qty(id) || add()) { s.close(); go('#/cart'); } };
    }
  });
};
const stepper = (k, v) => `<span class="stepper" data-step="${k}"><button type="button" data-d="-1">${ic('minus')}</button><b class="num">${v}</b><button type="button" data-d="1">${ic('plus')}</button></span>`;
function bindStepper(root, k, onChange, min, max) {
  const st = root.querySelector(`[data-step="${k}"]`); if (!st) return;
  const b = st.querySelector('b');
  st.onclick = e => {
    const d = e.target.closest('[data-d]'); if (!d) return; e.stopPropagation();
    const v = Math.max(min, Math.min(max, (+b.textContent || 0) + +d.dataset.d));
    if (v === +b.textContent) { if (+d.dataset.d > 0) toast(t('onlyN', { n: fmtNum(max) }), 'warn'); return; }
    b.textContent = v; onChange(v);
  };
}

/* ---------- Favorites ---------- */
VIEWS.favorites = () => {
  const ps = Favs.get().map(id => byId('products', id)).filter(p => p && p.active !== false);
  return {
    back: true,
    html: ps.length ? `<div class="pgrid">${ps.map(pCard).join('')}</div>` : empty('heart', t('noFavs'), `<button class="btn primary" data-go="#/shop">${t('continueShopping')}</button>`),
    mount: el => hydratePImgs(el)
  };
};

/* ---------- Cart & discount code ---------- */
/* asks the server what the code is worth for this cart (the server re-checks on the order) */
async function shopQuote() {
  const lines = Cart.lines(), sub = Cart.subtotal(), code = S.ui.shopCode || '';
  if (!code || !lines.length) return { subtotal: sub, discount: 0, total: sub };
  try {
    const r = await Remote.call('POST', '/api/shop/coupon', { code, lines: lines.map(l => ({ productId: l.productId, qty: l.qty })) });
    return { ...r, code: r.code };
  } catch (e) {
    if (e.code !== 'offline') S.ui.shopCode = '';
    return { subtotal: sub, discount: 0, total: sub, error: shopErr(e) };
  }
}
const totalsHTML = q => `<div class="calc">
  <div><span class="muted">${t('subtotal')}</span><span class="num">${fmtMoney(q.subtotal)}</span></div>
  ${q.discount ? `<div><span class="muted">${t('discount')}${q.code ? ` <span class="code-badge" style="font-size:11px;padding:1px 6px">${esc(q.code)}</span>` : ''}</span><span class="num down">− ${fmtMoney(q.discount)}</span></div>` : ''}
  <div class="tot"><span>${t('total')}</span><span class="num">${fmtMoney(q.total)}</span></div></div>`;

VIEWS.cart = () => {
  const lines = Cart.lines();
  if (!lines.length) return { html: empty('basket', t('cartEmptyMsg'), `<button class="btn primary" data-go="#/shop">${ic('storefront')}${t('continueShopping')}</button>`) };
  return {
    html: `<div class="list cart-list">${lines.map(l => {
      const p = l.p, out = pOut(p), short = !out && l.qty > Cart.max(p);
      return `<div class="item cline" data-id="${p.id}"><div class="cthumb" data-act="shopProduct" data-id="${p.id}">${pImgBox(p)}</div>
        <div class="body"><div class="t">${esc(p.name)}</div><div class="s">${t('unitPriceX', { v: fmtMoney(+p.price || 0) })}</div>
          ${out ? `<div class="s bad">${t('outOfStock')}</div>` : short ? `<div class="s bad">${t('onlyN', { n: fmtNum(Cart.max(p)) })}</div>` : ''}
          <div class="cact">${stepper('c' + p.id, l.qty)}<button class="icon-btn sm" data-act="cartDel" data-id="${p.id}" title="${t('removeFromCart')}">${ic('trash')}</button></div></div>
        <div class="end"><b class="num">${fmtMoney(l.qty * (+p.price || 0))}</b></div></div>`;
    }).join('')}</div>
      <div class="card cpn-box"><div class="form-sec" style="margin-top:0">${ic('ticket', '', true)}${t('couponCode')}</div>
        ${S.ui.shopCode ? `<div class="code-on"><span class="code-badge">${esc(S.ui.shopCode)}</span><span class="small muted" id="cpMsg"></span><button class="btn ghost sm" data-act="cartCode" data-id="">${ic('x')}${t('removeCode')}</button></div>`
          : `<form id="cpForm" class="cp-row"><input class="input code ltr" name="code" maxlength="20" autocapitalize="characters" placeholder="${esc(t('couponPh'))}"><button class="btn primary">${t('apply')}</button></form><div class="hint bad" id="cpErr"></div>`}</div>
      <div class="card" id="cartTotals">${totalsHTML({ subtotal: Cart.subtotal(), discount: 0, total: Cart.subtotal() })}</div>
      <button class="btn primary block lg" data-go="#/checkout" ${lines.some(l => pOut(l.p) || l.qty > Cart.max(l.p)) ? 'disabled' : ''}>${ic('creditCard')}${t('checkoutBtn')}</button>`,
    mount(el) {
      hydratePImgs(el);
      lines.forEach(l => bindStepper(el, 'c' + l.productId, v => { Cart.setQty(l.productId, v); render(); }, 1, Math.max(1, Cart.max(l.p))));
      const f = $('#cpForm');
      if (f) f.onsubmit = async e => {
        e.preventDefault();
        const code = normCode(f.code.value); if (!code) return;
        S.ui.shopCode = code;
        const q = await shopQuote();
        if (q.error) { S.ui.shopCode = ''; $('#cpErr').textContent = q.error; return; }
        toast(t('couponOk', { code }), 'ticket'); render();
      };
      shopQuote().then(q => {
        const box = $('#cartTotals'); if (!box) return;
        box.innerHTML = totalsHTML(q);
        if (q.error) { const m = $('#cpErr') || $('#cpMsg'); toast(q.error, 'x'); if (!S.ui.shopCode && $('.code-on')) render(); else if (m) m.textContent = q.error; }
      });
    }
  };
};
ACTIONS.cartDel = id => { Cart.setQty(id, 0); render(); };
ACTIONS.cartCode = v => { S.ui.shopCode = v || ''; render(); };

/* ---------- Checkout: delivery, bank details, receipt ---------- */
let shopRc = { state: 'none' };
VIEWS.checkout = () => {
  const lines = Cart.lines();
  if (!lines.length) { setTimeout(() => go('#/cart'), 0); return {}; }
  const sp = shopPay(), u = S.user, v = S.ui.co || {};
  const val = (k, d) => esc(v[k] != null ? v[k] : d || '');
  const local = d => new Date(d - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const row = (lbl, value, copy, ltr) => `<div class="pay-row"><span class="muted">${lbl}</span><b class="${ltr ? 'ltr-inline num' : ''}">${esc(value)}</b>${copy ? `<button type="button" class="icon-btn sm" data-act="copyText" data-id="${esc(copy)}" title="${t('copy')}">${ic('copySimple')}</button>` : ''}</div>`;
  return {
    back: true,
    html: `<form id="coForm" novalidate>
      <div class="card"><div class="form-sec" style="margin-top:0">${ic('basket', '', true)}${t('orderSummary')}</div>
        <div class="co-lines">${lines.map(l => `<div><span>${esc(l.p.name)} <span class="muted num">× ${l.qty}</span></span><span class="num">${fmtMoney(l.qty * (+l.p.price || 0))}</span></div>`).join('')}</div>
        <div id="coTotals">${totalsHTML({ subtotal: Cart.subtotal(), discount: 0, total: Cart.subtotal() })}</div></div>

      <div class="card"><div class="form-sec" style="margin-top:0">${ic('truck', '', true)}${t('delivery')}</div>
        <div class="row2">${fld(t('recvName'), `<input class="input" name="name" required minlength="2" value="${val('name', u.name)}">`)}
          ${fld(t('phone'), `<input class="input ltr" name="phone" type="tel" required value="${val('phone', u.phone)}">`)}</div>
        <div class="row2">${fld(t('city'), `<input class="input" name="city" value="${val('city', u.city)}">`)}
          ${fld(t('address'), `<input class="input" name="address" required minlength="8" value="${val('address', u.address)}">`)}</div>
        ${fld(t('note'), `<input class="input" name="note" maxlength="300" value="${val('note')}">`)}</div>

      <div class="card pay-card"><div class="pay-head">${ic('bank', '', true)}<div><b>${t('payTitle')}</b><div class="small">${t('payHint')}</div></div></div>
        ${row(t('bankLbl'), sp.bankName || t('bk_' + sp.bank))}
        ${row(t('accountNo'), sp.account, sp.account, true)}
        ${row(t('accountHolder'), sp.holder)}
        ${sp.branch ? row(t('branchLbl'), sp.branch) : ''}
        <div class="pay-row due"><span>${t('amountDue')}</span><b class="num" id="coDue">${fmtMoney(Cart.subtotal())}</b><button type="button" class="icon-btn sm" id="coDueCopy" title="${t('copy')}">${ic('copySimple')}</button></div>
        ${sp.note ? `<div class="hint">${ic('info')} ${esc(sp.note)}</div>` : ''}</div>

      <div class="card"><div class="form-sec" style="margin-top:0">${ic('scan', '', true)}${t('receiptSec')}</div>
        <input type="file" id="rcFile" accept="image/*" hidden><div id="rcPanel"></div>
        <div class="row2" style="margin-top:12px">${fld(t('paidFrom'), `<select class="input" name="payBank">${PAY_BANKS.map(b => opt(b, t('bk_' + b), (v.payBank || sp.bank) === b)).join('')}</select>`)}
          ${fld(t('transferRef'), `<input class="input ltr code" name="transferRef" required autocomplete="off" autocapitalize="characters" value="${val('transferRef')}">`)}</div>
        ${fld(t('transferAt'), `<input class="input ltr" name="transferAt" type="datetime-local" required value="${val('transferAt', local(Date.now()))}">`)}
        <div class="hint bad" id="coErr"></div></div>
      <button class="btn primary block lg" id="coSubmit">${ic('send')}${t('placeOrder')}</button></form>`,
    mount(el) {
      const form = $('#coForm');
      let q = { subtotal: Cart.subtotal(), discount: 0, total: Cart.subtotal() };
      const keep = () => { S.ui.co = Object.fromEntries(new FormData(form)); };
      const upd = () => {
        const rcc = el.querySelector('#rcChecks'), man = el.querySelector('#rcManual');
        let cmp = null;
        if (shopRc.state === 'ready' && shopRc.extracted) cmp = ReceiptCore.compare(shopRc.extracted, { transferRef: normRef(form.transferRef.value), payBank: form.payBank.value, amount: q.total, transferAt: form.transferAt.value }, { accounts: shopPay().account });
        if (rcc) rcc.innerHTML = cmp ? rcChecksHTML(cmp.checks) : '';
        if (man) { const show = !!(cmp && cmp.status === 'mismatch'); man.style.display = show ? '' : 'none'; if (!show) man.querySelector('input').checked = false; }
      };
      const paint = () => {
        const panel = $('#rcPanel'); if (!panel) return;
        panel.innerHTML = receiptPanelHTML(shopRc);
        const fill = panel.querySelector('#rcFill');
        if (fill) fill.onclick = () => {
          const x = shopRc.extracted, set = (n, val) => { if (val != null && val !== '') form.elements[n].value = val; };
          set('transferRef', x.transaction_ref);
          if (x.bank_key && PAY_BANKS.includes(x.bank_key)) set('payBank', x.bank_key);
          if (x.date) set('transferAt', x.date.length > 10 ? x.date.slice(0, 16) : x.date + 'T12:00');
          keep(); upd();
        };
        upd();
      };
      $('#rcFile').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) loadReceipt(file, shopRc, paint); };
      ['input', 'change'].forEach(ev => form.addEventListener(ev, () => { keep(); upd(); }));
      paint();
      shopQuote().then(r => { q = r; const b = $('#coTotals'); if (b) b.innerHTML = totalsHTML(q); const d = $('#coDue'); if (d) d.textContent = fmtMoney(q.total); if (r.error) toast(r.error, 'x'); upd(); });
      $('#coDueCopy').onclick = () => Platform.copy(String(q.total));
      form.onsubmit = async e => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const f = Object.fromEntries(new FormData(form)), btn = $('#coSubmit'), err = $('#coErr');
        if (shopRc.state === 'reading') return toast(t('receiptReading'), 'clock');
        btn.disabled = true; err.textContent = '';
        try {
          const r = await Remote.call('POST', '/api/shop/orders', {
            lines: Cart.lines().map(l => ({ productId: l.productId, qty: l.qty })), code: S.ui.shopCode || '',
            name: f.name, phone: f.phone, city: f.city, address: f.address, note: f.note,
            payBank: f.payBank, transferRef: normRef(f.transferRef), transferAt: new Date(f.transferAt).toISOString(),
            receiptId: shopRc.receiptId || '', manualReview: !!f.manualReview
          }, { timeout: 60000 });
          const o = r.order, a = S.data.orders, i = a.findIndex(x => x.id === o.id);
          if (i >= 0) a[i] = o; else a.push(o);
          Cart.clear(); S.ui.shopCode = ''; S.ui.co = { name: f.name, phone: f.phone, city: f.city, address: f.address }; shopRc = { state: 'none' };
          BuyerFeed.snapshotOnly();
          toast(t('orderSent'), 'confetti');
          Remote.pull(false).catch(() => { });
          go('#/sorders'); setTimeout(() => ACTIONS.sorderSheet(o.id), 250);
        } catch (ex) {
          err.textContent = shopErr(ex);
          if (ex.data && ex.data.receiptChecks) { const rcc = el.querySelector('#rcChecks'); if (rcc) rcc.innerHTML = rcChecksHTML(ex.data.receiptChecks); }
          toast(shopErr(ex), 'x');
        } finally { btn.disabled = false; }
      };
    }
  };
};

/* ---------- My orders ---------- */
const myShopOrders = () => S.data.orders.filter(o => o.buyerId === S.user.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
const linesCount = o => StockCore.linesOf(o).reduce((n, l) => n + l.qty, 0);
VIEWS.sorders = () => {
  const os = myShopOrders();
  return {
    html: os.length ? `<div class="list">${os.map(o => `<button class="item" data-act="sorderSheet" data-id="${o.id}">
        <div class="avatar" style="background:${o.status === 'completed' ? 'var(--accent)' : o.status === 'pending' ? 'var(--warn)' : 'var(--danger)'}">${ic(o.status === 'completed' ? 'checkCircle' : o.status === 'pending' ? 'hourglass' : 'x', '', true)}</div>
        <div class="body"><div class="t">${t('orderNo', { n: o.number })} · <span class="muted">${t('itemsN', { n: fmtNum(linesCount(o)) })}</span></div><div class="s">${esc(o.items || '')}</div><div class="s">${fmtDateTime(o.createdAt)}</div></div>
        <div class="end"><div class="t num">${fmtMoney(o.total)}</div>${bStatus(o.status)}</div></button>`).join('')}</div>`
      : empty('invoice', t('noSOrders'), `<button class="btn primary" data-go="#/shop">${ic('storefront')}${t('continueShopping')}</button>`)
  };
};
function orderTimeline(o) {
  const done = o.status === 'completed', bad = o.status === 'rejected' || o.status === 'refunded';
  const steps = [['tl_sent', 'send', true, o.createdAt], ['tl_review', 'hourglass', true, ''],
    [bad ? (o.status === 'rejected' ? 'tl_rejected' : 'tl_refunded') : 'tl_done', bad ? 'x' : 'checkCircle', done || bad, o.verifiedAt || (done || bad ? o.updatedAt : '')]];
  return `<div class="tline">${steps.map(([k, icn, on, at], i) => `<div class="tstep${on ? ' on' : ''}${i === 2 && bad ? ' bad' : ''}${i === 1 && o.status === 'pending' ? ' cur' : ''}"><span class="tdot">${ic(icn, '', true)}</span><div><b>${t(k)}</b>${at ? `<small>${fmtDateTime(at)}</small>` : ''}</div></div>`).join('')}</div>`;
}
function orderLinesHTML(o) {
  const ls = StockCore.linesOf(o); if (!ls.length) return '';
  return `<div class="co-lines">${ls.map(l => `<div><span>${esc(l.name || (byId('products', l.productId) || {}).name || '—')} <span class="muted num">× ${l.qty}</span></span><span class="num">${fmtMoney(l.qty * l.unitPrice)}</span></div>`).join('')}</div>`;
}
ACTIONS.sorderSheet = id => {
  const o = byId('orders', id); if (!o) return;
  const s = openSheet({
    title: t('orderNo', { n: o.number }),
    body: `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><span class="muted">${fmtDateTime(o.createdAt)}</span>${bStatus(o.status)}</div>
      ${orderTimeline(o)}
      ${o.status === 'pending' ? `<div class="hint" style="margin:0 0 10px">${ic('info')} ${t('waitConfirm')}</div>` : ''}
      ${o.status === 'rejected' && o.rejectReason ? `<div class="card" style="border-color:var(--danger);margin-bottom:10px">${ic('danger')} <b>${t('rejectReason')}:</b> ${esc(o.rejectReason)}</div>` : ''}
      <div class="form-sec">${ic('basket', '', true)}${t('orderSummary')}</div>${orderLinesHTML(o)}
      ${totalsHTML({ subtotal: +o.subtotal || 0, discount: +o.discount || 0, total: +o.total || 0, code: o.couponCode })}
      <div class="form-sec">${ic('truck', '', true)}${t('delivery')}</div>
      <div class="small">${esc(o.buyerName || '')} · <span class="ltr-inline">${esc(o.buyerPhone || '')}</span><br>${esc([o.buyerCity, o.buyerAddress].filter(Boolean).join('، '))}${o.note ? `<br><span class="muted">${esc(o.note)}</span>` : ''}</div>
      <div class="form-sec">${ic('bank', '', true)}${t('transferInfo')}</div>
      <div class="small">${t('bk_' + o.payBank)} · <span class="ltr-inline">${esc(o.transferRef || '')}</span>${o.transferAt ? ' · ' + fmtDateTime(o.transferAt) : ''}</div>`,
    foot: o.status === 'pending' ? `<button class="btn danger" data-cancel>${ic('x')}${t('cancelOrder')}</button>` : '',
    onMount(el) {
      const c = el.querySelector('[data-cancel]');
      if (c) c.onclick = async () => {
        if (!await confirmDlg(t('cancelOrderQ'))) return;
        await Remote.call('DELETE', '/api/data/orders/' + encodeURIComponent(o.id));
        S.data.orders = S.data.orders.filter(x => x.id !== o.id);
        BuyerFeed.snapshotOnly();
        toast(t('orderCancelled')); s.close(); render();
        Remote.pull(false).catch(() => { });
      };
    }
  });
};

/* ---------- Buyer updates feed: confirmations and rejections ---------- */
const BuyerFeed = {
  snapshot() { return { s: 1, orders: Object.fromEntries(myShopOrders().map(o => [o.id, [o.status, o.number, o.total, o.rejectReason || '']])) }; },
  snapshotOnly() { Feed.store('snap', this.snapshot()); },
  check() {
    const cur = this.snapshot(), prev = Feed.load('snap', null);
    Feed.store('snap', cur);
    if (!prev || prev.s !== 1) return;
    const ev = [], add = (k, p, icn, go) => ev.push({ id: uid(), ts: nowISO(), k, p, ic: icn, go, read: false });
    for (const [id, [st, n, total, why]] of Object.entries(cur.orders)) {
      const was = prev.orders[id], go = 'sorder:' + id;
      if (was && was[0] === st) continue;
      if (st === 'completed') add('ev_bConfirmed', { n, amount: fmtMoney(total) }, 'checkCircle', go);
      else if (st === 'rejected') add('ev_bRejected', { n, why: why ? ' — ' + why : '' }, 'x', go);
      else if (st === 'refunded') add('ev_bRefunded', { n }, 'returnIc', go);
      else if (!was && st === 'pending') add('ev_bReview', { n }, 'hourglass', go);
    }
    if (!ev.length) return;
    Feed.store('feed', ev.reverse().concat(Feed.load('feed', [])).slice(0, 150));
    Feed.announce(ev);
  }
};

/* ---------- Buyer sign-up ---------- */
ACTIONS.shopRegister = () => {
  if (!Remote.on) return toast(t('serverRequired'), 'info');
  if (S.meta.shopOpen === false) return toast(t('shopClosed'), 'lock');
  formSheet(t('shopRegTitle'), `<p class="small muted" style="margin-top:0">${t('shopRegHint')}</p>
    ${fld(t('fullName'), `<input class="input" name="name" required minlength="2" autocomplete="name">`)}
    <div class="row2">${fld(t('phone'), `<input class="input ltr" name="phone" type="tel" required autocomplete="tel">`)}
      ${fld(t('password'), `<input class="input ltr" name="password" type="password" required minlength="6" autocomplete="new-password">`)}</div>
    ${fld(t('usernameOpt'), `<input class="input ltr" name="username" pattern="[A-Za-z0-9_.]{3,20}" autocapitalize="off" autocomplete="username">`, t('usernameOptHint'))}
    <div class="row2">${fld(t('city'), `<input class="input" name="city">`)}${fld(t('address'), `<input class="input" name="address">`)}</div>
    <div class="hint bad" id="regErr"></div>`, async (f, form) => {
    try {
      const j = await Remote.call('POST', '/api/shop/register', { ...f, username: (f.username || '').trim().toLowerCase() }, { auth: false });
      const u = await Remote.session(j);
      toast(t('accountCreated'));
      closeAllSheets(); login(u);
    } catch (e) { form.querySelector('#regErr').textContent = errText(e); return false; }
  }, { submitLabel: t('createAccount') });
};

/* ---------- Admin: shop settings + invite ---------- */
function shopAdminCard() {
  if (!isAdmin()) return '';
  const sp = shopPay();
  return `<div class="section-title"><span>${ic('storefront', '', true)} ${t('shopSettings')}</span></div>
    <div class="card"><form id="shopForm">
      <p class="small muted" style="margin-top:0">${t('shopSettingsHint')}</p>
      <label class="check" style="justify-content:space-between;margin-bottom:10px"><span>${t('shopOpenLbl')}</span><span class="switch"><input type="checkbox" name="shopOpen" ${S.meta.shopOpen !== false ? 'checked' : ''}><span></span></span></label>
      <div class="row2">${fld(t('payBankKey'), `<select class="input" name="bank">${PAY_BANKS.map(b => opt(b, t('bk_' + b), sp.bank === b)).join('')}</select>`)}
        ${fld(t('payBankName'), `<input class="input" name="bankName" value="${esc(sp.bankName)}">`)}</div>
      <div class="row2">${fld(t('accountNo'), `<input class="input ltr" name="account" required value="${esc(sp.account)}">`)}
        ${fld(t('accountHolder'), `<input class="input" name="holder" required value="${esc(sp.holder)}">`)}</div>
      <div class="row2">${fld(t('branchLbl'), `<input class="input" name="branch" value="${esc(sp.branch)}">`)}
        ${fld(t('payNote'), `<input class="input" name="note" maxlength="200" value="${esc(sp.note)}">`)}</div>
      <button class="btn primary block">${t('save')}</button></form></div>`;
}
function mountShopAdmin() {
  const f = $('#shopForm'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(f));
    S.meta.shopOpen = !!v.shopOpen;
    S.meta.shopPay = { bank: v.bank, bankName: v.bankName.trim(), account: v.account.trim(), holder: v.holder.trim(), branch: v.branch.trim(), note: v.note.trim() };
    await saveMeta(); toast(t('saved'));
  };
}
ACTIONS.inviteShop = () => {
  if (!Remote.on) return toast(t('serverRequired'), 'info');
  const link = Remote.url + '/join.html?app=shop', text = t('inviteShopText', { company: S.meta.company || t('appName'), link });
  openSheet({
    title: t('inviteShop'),
    body: `<p class="small muted" style="margin-top:0">${t('inviteShopHint')}</p><div class="card"><b class="ltr" style="display:block;word-break:break-all">${esc(link)}</b></div>`,
    foot: `<button class="btn" data-act="copyText" data-id="${esc(text)}">${ic('copy')}${t('copy')}</button><button class="btn primary" data-share>${ic('share')}${t('share')}</button>`,
    onMount: el => { el.querySelector('[data-share]').onclick = () => Platform.share(text, t('shApp')); }
  });
};
