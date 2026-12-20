'use strict';
/* =====================================================================
   Products, stock and suppliers.
   - Suppliers (role "supplier", own app «المورد برو») list what they
     sell: price, specs, pictures, stock, reorder level, and restock it.
   - The admin sees every product, every supplier and the stock alerts.
   - Marketers browse the catalog and sell from it: each sale reserves
     stock, approval turns it into sold, rejection or refund returns it.
   Stock comes from StockCore (shared with the server), so every order
   and every restock changes the same numbers everywhere.
   ===================================================================== */
Object.assign(I18N.ar, {
  nav_products: 'المنتجات', nav_suppliers: 'الموردون', nav_catalog: 'المنتجات', nav_shome: 'الرئيسية', nav_sproducts: 'منتجاتي', nav_ssales: 'المبيعات',
  role_supplier: 'مورد', product: 'منتج', service: 'خدمة', newProduct: 'منتج جديد', editProduct: 'تعديل المنتج', addProduct: 'أضف منتجاً أو خدمة',
  p_name: 'اسم المنتج أو الخدمة', p_nameWhy: 'اكتب اسم المنتج (حرفان على الأقل)', p_kind: 'النوع', p_sku: 'رمز المنتج (SKU)', p_category: 'التصنيف', p_unit: 'الوحدة',
  p_unitPh: 'قطعة، علبة، كيلو، ساعة…', p_price: 'سعر البيع للوحدة', p_cost: 'سعر التوريد (للإدارة فقط)', p_desc: 'الوصف', p_specs: 'المواصفات',
  p_specsHint: 'سطر لكل مواصفة بالشكل: الاسم: القيمة. مثال: اللون: أسود', p_track: 'تتبّع الكمية في المخزون', p_trackHint: 'أوقفه للخدمات التي لا تنفد',
  p_initial: 'الكمية الحالية في المخزون', p_reorder: 'حد إعادة الطلب', p_reorderHint: 'عندما تصل الكمية المتاحة إلى هذا الحد يُنبَّه المورد لإعادة التزويد',
  p_reorderQty: 'كمية إعادة التزويد المقترحة', p_active: 'معروض للبيع', p_supplier: 'المورد', p_noSupplier: 'الشركة نفسها', p_images: 'الصور',
  p_addImage: 'أضف صورة', p_imgLimit: 'حتى {n} صور', s_available: 'متاح', s_reserved: 'محجوز', s_sold: 'مباع', s_received: 'المستلم', s_soldValue: 'قيمة المبيعات',
  st_ok: 'متوفر', st_low: 'شارف على النفاد', st_out: 'نفد', st_service: 'خدمة', st_hidden: 'غير معروض',
  restock: 'تزويد المخزون', restockQty: 'الكمية المضافة', adjustStock: 'تصحيح الكمية', adjustQty: 'الفرق (موجب أو سالب)', adjustHint: 'للتالف أو المفقود أو أخطاء الجرد. مثال: ‎-2',
  moveNote: 'ملاحظة', mv_restock: 'تزويد', mv_adjust: 'تصحيح', stockHistory: 'حركة المخزون', salesOfProduct: 'مبيعات المنتج', noMoves: 'لا توجد حركات بعد',
  restocked: 'أُضيفت الكمية وتحدّث المخزون', needsRestock: 'يحتاج إعادة تزويد', allGood: 'كل المنتجات متوفرة بكميات كافية',
  lowStockAlert: 'تنبيه المخزون', lowStockCount: '{n} منتج شارف على النفاد أو نفد', stockValue: 'قيمة المخزون المتاح', productsCount: 'المنتجات',
  unitsAvailable: 'الوحدات المتاحة', unitsSold30: 'المباع (30 يوماً)', unitsReserved: 'محجوز بانتظار الاعتماد', sold30Value: 'قيمة المبيعات (30 يوماً)',
  noProducts: 'لا توجد منتجات بعد', noProductsSupplier: 'لا توجد منتجات بعد. أضف أول منتج أو خدمة لتظهر للمسوقين.', noCatalog: 'لا توجد منتجات معروضة حالياً',
  sellThis: 'سجّل بيعاً لهذا المنتج', qty: 'الكمية', chooseProduct: 'اختر المنتج', availableN: 'متاح {n}', outOfStock: 'نفد', limitedN: 'كمية محدودة: {n}',
  c_qty: 'الكمية صحيحة', c_qtyWhy: 'أدخل كمية صحيحة (1 أو أكثر)', c_stock: 'الكمية متوفرة في المخزون', c_stockWhy: 'المتاح حالياً {n} فقط',
  c_price: 'المبلغ يطابق سعر المنتج × الكمية بعد الخصم', c_priceWhy: 'المتوقع {v}', productInUse: 'لا يمكن حذف منتج له مبيعات. أوقف عرضه بدلاً من ذلك.',
  supplierHasProducts: 'لهذا المورد منتجات. انقلها أو احذفها أولاً.', badQty: 'كمية غير صحيحة', noStockTracking: 'هذه الخدمة لا تتتبع الكمية', tooManyImages: 'الحد الأقصى {n} صور',
  useStockRoute: 'استخدم تزويد المخزون', deleteProductQ: 'حذف هذا المنتج وكل حركات مخزونه؟', deleteImageQ: 'حذف هذه الصورة؟', productSaved: 'حُفظ المنتج',
  addSupplier: 'أضف مورداً', editSupplier: 'تعديل المورد', supplierCompany: 'اسم المؤسسة أو النشاط', businessType: 'نوع النشاط', bt_goods: 'مورد بضائع', bt_services: 'مزوّد خدمات', bt_both: 'بضائع وخدمات',
  noSuppliers: 'لا يوجد موردون بعد. أضف مورداً وأرسل له رابط تطبيق «المورد برو».', supplierProducts: 'منتجات المورد', inviteSuppliers: 'دعوة الموردين لتطبيق المورد برو',
  inviteSupHint: 'أرسل الرابط للمورد مع اسم المستخدم وكلمة المرور. بعد تثبيت «المورد برو» يفتح الرابط التطبيق ويربطه بخادم الشركة.',
  inviteSupText: 'انضم إلى موردي {company} على تطبيق «المورد برو».\n1) ثبّت التطبيق وافتح الرابط: {link}\n2) ادخل باسم المستخدم وكلمة المرور التي أرسلناها لك.',
  sApp: 'المورد برو', sTag: 'تطبيق الموردين المرتبط بالشركة', supplierOnly: 'هذا التطبيق للموردين فقط. استخدم تطبيق «تسويق برو» أو «المسوق برو».',
  ev_sNew: 'طلب جديد: {q} من «{name}» بانتظار الاعتماد', ev_sSold: 'بيع {q} من «{name}» بقيمة {amount}', ev_sReturned: 'عادت {q} من «{name}» إلى المخزون (طلب مرفوض أو مسترجع)',
  ev_sLow: 'شارف على النفاد: «{name}» بقي منه {n}. زوّد الكمية.', ev_sOut: 'نفد المخزون: «{name}». زوّد الكمية ليعود للبيع.', ev_sOff: 'توقف عرض «{name}» للبيع', ev_sOn: 'عاد «{name}» معروضاً للبيع',
  p_compareAt: 'السعر قبل التخفيض', p_compareAtHint: 'اختياري. يظهر في المتجر مشطوباً مع نسبة الخصم', viaShop: 'من المتجر', showAll: 'الكل', search: 'بحث…', deleteQ: 'تأكيد الحذف؟', serverRequired: 'هذه الميزة تعمل مع الخادم المشترك فقط', filterLow: 'يحتاج تزويداً', filterHidden: 'غير معروض', returned: 'مرتجع', pricePer: 'للوحدة', totalValue: 'القيمة', supDemoCreds: 'حساب مورد تجريبي: amal_supply — كلمة المرور 123456'
});
Object.assign(I18N.en, {
  nav_products: 'Products', nav_suppliers: 'Suppliers', nav_catalog: 'Products', nav_shome: 'Home', nav_sproducts: 'My products', nav_ssales: 'Sales',
  role_supplier: 'Supplier', product: 'Product', service: 'Service', newProduct: 'New product', editProduct: 'Edit product', addProduct: 'Add a product or service',
  p_name: 'Product or service name', p_nameWhy: 'Enter the product name (at least 2 letters)', p_kind: 'Type', p_sku: 'Product code (SKU)', p_category: 'Category', p_unit: 'Unit',
  p_unitPh: 'piece, box, kg, hour…', p_price: 'Selling price per unit', p_cost: 'Supply price (admin only)', p_desc: 'Description', p_specs: 'Specifications',
  p_specsHint: 'One per line as Name: Value. Example: Color: Black', p_track: 'Track quantity in stock', p_trackHint: 'Turn off for services that never run out',
  p_initial: 'Quantity in stock now', p_reorder: 'Reorder level', p_reorderHint: 'When the available quantity reaches this level the supplier is told to restock',
  p_reorderQty: 'Suggested restock quantity', p_active: 'Listed for sale', p_supplier: 'Supplier', p_noSupplier: 'The company itself', p_images: 'Pictures',
  p_addImage: 'Add picture', p_imgLimit: 'Up to {n} pictures', s_available: 'Available', s_reserved: 'Reserved', s_sold: 'Sold', s_received: 'Received', s_soldValue: 'Sales value',
  st_ok: 'In stock', st_low: 'Running low', st_out: 'Out of stock', st_service: 'Service', st_hidden: 'Not listed',
  restock: 'Restock', restockQty: 'Quantity added', adjustStock: 'Correct quantity', adjustQty: 'Difference (+ or −)', adjustHint: 'For damaged, lost or count errors. Example: -2',
  moveNote: 'Note', mv_restock: 'Restock', mv_adjust: 'Correction', stockHistory: 'Stock history', salesOfProduct: 'Sales of this product', noMoves: 'No movements yet',
  restocked: 'Quantity added, stock updated', needsRestock: 'Needs restocking', allGood: 'Every product has enough stock',
  lowStockAlert: 'Stock alert', lowStockCount: '{n} product(s) running low or out', stockValue: 'Value of available stock', productsCount: 'Products',
  unitsAvailable: 'Units available', unitsSold30: 'Sold (30 days)', unitsReserved: 'Reserved, awaiting approval', sold30Value: 'Sales value (30 days)',
  noProducts: 'No products yet', noProductsSupplier: 'No products yet. Add your first product or service so marketers can sell it.', noCatalog: 'No products listed right now',
  sellThis: 'Record a sale of this product', qty: 'Quantity', chooseProduct: 'Choose the product', availableN: '{n} available', outOfStock: 'Out of stock', limitedN: 'Limited: {n} left',
  c_qty: 'Quantity is valid', c_qtyWhy: 'Enter a valid quantity (1 or more)', c_stock: 'Quantity is in stock', c_stockWhy: 'Only {n} available now',
  c_price: 'Amount matches product price × quantity after discount', c_priceWhy: 'Expected {v}', productInUse: 'A product with sales cannot be deleted. Stop listing it instead.',
  supplierHasProducts: 'This supplier has products. Move or delete them first.', badQty: 'Invalid quantity', noStockTracking: 'This service does not track quantity', tooManyImages: 'At most {n} pictures',
  useStockRoute: 'Use restock', deleteProductQ: 'Delete this product and all its stock movements?', deleteImageQ: 'Delete this picture?', productSaved: 'Product saved',
  addSupplier: 'Add supplier', editSupplier: 'Edit supplier', supplierCompany: 'Business name', businessType: 'Business type', bt_goods: 'Goods supplier', bt_services: 'Service provider', bt_both: 'Goods and services',
  noSuppliers: 'No suppliers yet. Add one and send them the Supplier Pro app link.', supplierProducts: 'Supplier products', inviteSuppliers: 'Invite suppliers to Supplier Pro',
  inviteSupHint: 'Send the link to the supplier together with their username and password. Once Supplier Pro is installed, the link opens it and links it to the company server.',
  inviteSupText: 'Join {company} suppliers on the Supplier Pro app.\n1) Install the app and open the link: {link}\n2) Sign in with the username and password we sent you.',
  sApp: 'Supplier Pro', sTag: 'The suppliers app linked to the company', supplierOnly: 'This app is for suppliers only. Use Marketing Pro or Marketer Pro.',
  ev_sNew: 'New order: {q} of "{name}" awaiting approval', ev_sSold: '{q} of "{name}" sold for {amount}', ev_sReturned: '{q} of "{name}" back in stock (order rejected or refunded)',
  ev_sLow: 'Running low: "{name}" has {n} left. Restock it.', ev_sOut: 'Out of stock: "{name}". Restock it to sell again.', ev_sOff: '"{name}" is no longer listed for sale', ev_sOn: '"{name}" is listed for sale again',
  p_compareAt: 'Price before discount', p_compareAtHint: 'Optional. Shown struck through in the shop with the discount %', viaShop: 'from the shop', showAll: 'All', search: 'Search…', deleteQ: 'Delete this?', serverRequired: 'This works with the shared server only', filterLow: 'Needs restock', filterHidden: 'Not listed', returned: 'Returned', pricePer: 'per unit', totalValue: 'Value', supDemoCreds: 'Demo supplier account: amal_supply — password 123456'
});

/* ---------- Data ---------- */
const Supply = {
  products() { return S.data.products || []; },
  supplier(p) { return p && p.supplierId ? byId('users', p.supplierId) : null; },
  /* on sale for marketers: listed and its supplier active (the server already filters for marketers) */
  listed(p) {
    if (!p || p.active === false) return false;
    if (!p.supplierId || (Remote.on && !isAdmin())) return true;
    const s = this.supplier(p); return !!(s && s.status === 'active');
  },
  sellable() { return this.products().filter(p => this.listed(p)); },
  /* stock figures: from the server in shared mode, computed here on a single device */
  stock(p) {
    if (Remote.on) return p;
    const t = StockCore.tally(S.data.orders.filter(o => StockCore.productIds(o).includes(p.id)), (S.data.stockMoves || []).filter(m => m.productId === p.id));
    return { ...p, ...StockCore.fields(p, t.get(p.id)) };
  },
  state(p) { return p.active === false ? 'hidden' : this.stock(p).stockState || 'ok'; },
  needsRestock(p) { const st = this.stock(p).stockState; return st === 'low' || st === 'out'; },
  mine() { return S.user.role === 'supplier' ? this.products().filter(p => p.supplierId === S.user.id) : this.products(); },
  canManage(p) { return isAdmin() || (S.user.role === 'supplier' && (!p || p.supplierId === S.user.id)); },
  upsert(rec) { const a = S.data.products, i = a.findIndex(x => x.id === rec.id); if (i >= 0) a[i] = rec; else a.push(rec); return rec; },

  async save(rec, initialStock) {
    if (Remote.on) {
      const r = await Remote.call('PUT', '/api/data/products/' + encodeURIComponent(rec.id), { ...rec, initialStock });
      this.upsert(r.record);
      if (initialStock) Remote.pull(false).then(c => c && Remote.refreshView()).catch(() => { });
      return r.record;
    }
    if (S.user.role === 'supplier') rec.supplierId = S.user.id;
    const isNew = !byId('products', rec.id);
    await save('products', rec);
    if (isNew && initialStock && rec.trackStock !== false) await this.localMove(rec, 'restock', initialStock, '');
    return rec;
  },
  async localMove(p, type, qty, note) {
    const at = nowISO();
    await save('stockMoves', { id: uid(), productId: p.id, supplierId: p.supplierId || '', type, qty, note, by: S.user.id, byName: S.user.name, at });
  },
  async move(p, type, qty, note) {
    if (Remote.on) {
      const r = await Remote.call('POST', '/api/products/' + encodeURIComponent(p.id) + '/stock', { type, qty, note });
      this.upsert(r.product);
      if (!S.data.stockMoves.some(m => m.id === r.move.id)) S.data.stockMoves.push(r.move);
      return r.product;
    }
    if (type === 'restock' ? !(qty >= 1) : !qty) throw Object.assign(new Error('badQty'), { code: 'badQty' });
    if (qty < 0 && -qty > (this.stock(p).available || 0)) throw Object.assign(new Error('c_stock'), { code: 'c_stock' });
    await this.localMove(p, type, qty, note);
    return p;
  },
  async addImage(p, file) {
    if ((p.images || []).length >= 6) throw Object.assign(new Error('tooManyImages'), { code: 'tooManyImages', data: { n: 6 } });
    const dataUrl = await compressImage(file, 1280, 0.82);
    if (Remote.on) {
      const r = await Remote.call('POST', '/api/products/' + encodeURIComponent(p.id) + '/images', { image: dataUrl }, { timeout: 60000 });
      _pImgs.set(r.imageId, dataUrl);
      return this.upsert(r.product);
    }
    const id = uid();
    p.images = [...(p.images || []), id]; p.imageData = { ...(p.imageData || {}), [id]: dataUrl };
    await save('products', p); return p;
  },
  async delImage(p, id) {
    if (Remote.on) { const r = await Remote.call('DELETE', '/api/products/' + encodeURIComponent(p.id) + '/images/' + encodeURIComponent(id)); return this.upsert(r.product); }
    p.images = (p.images || []).filter(x => x !== id); if (p.imageData) delete p.imageData[id];
    await save('products', p); return p;
  },
  async remove(p) {
    if (!Remote.on) {
      if (S.data.orders.some(o => StockCore.productIds(o).includes(p.id))) throw Object.assign(new Error('productInUse'), { code: 'productInUse' });
      for (const m of S.data.stockMoves.filter(m => m.productId === p.id)) await remove('stockMoves', m.id);
    }
    await remove('products', p.id);
    if (Remote.on) S.data.stockMoves = S.data.stockMoves.filter(m => m.productId !== p.id);
  }
};

/* product pictures: loaded once per session (shared mode needs the sign-in token) */
const _pImgs = new Map();
async function pImgSrc(pid, id) {
  if (_pImgs.has(id)) return _pImgs.get(id);
  const p = byId('products', pid);
  if (p && p.imageData && p.imageData[id]) return p.imageData[id];
  if (!Remote.on) return '';
  const url = await Remote.blobUrl('/api/product-images/' + encodeURIComponent(id));
  _pImgs.set(id, url); return url;
}
function hydratePImgs(root = document) {
  root.querySelectorAll('img[data-pimg]:not([src])').forEach(el => {
    const [pid, id] = el.dataset.pimg.split('|');
    pImgSrc(pid, id).then(src => { if (src) el.src = src; else el.remove(); }).catch(() => el.remove());
  });
}

/* ---------- Small builders ---------- */
const STATE_COLOR = { ok: 'var(--accent)', low: 'var(--warn)', out: 'var(--danger)', service: 'var(--primary)', hidden: 'var(--muted)' };
const stateChip = st => `<span class="chip ${st === 'ok' ? 'ok' : st === 'low' ? 'warn' : st === 'out' ? 'bad' : ''}">${t('st_' + st)}</span>`;
function pThumb(p, lg) {
  const id = (p.images || [])[0];
  return `<div class="pthumb${lg ? ' lg' : ''}">${id ? `<img data-pimg="${p.id}|${id}" alt="">` : ic(p.kind === 'service' ? 'wrench' : 'package', '', true)}</div>`;
}
function stockBar(p) {
  const s = Supply.stock(p);
  if (s.stockState === 'service') return '';
  const level = +p.reorderLevel || 0, avail = Math.max(0, s.available || 0);
  const max = Math.max(avail, level * 3, (+p.reorderQty || 0), 1);
  return `<div class="sbar"><i style="width:${Math.min(100, avail / max * 100).toFixed(1)}%;background:${STATE_COLOR[s.stockState]}"></i>${level ? `<b style="inset-inline-start:${Math.min(100, level / max * 100).toFixed(1)}%"></b>` : ''}</div>`;
}
function productRow(p, { forSale } = {}) {
  const s = Supply.stock(p), st = Supply.state(p);
  const sup = isAdmin() ? Supply.supplier(p) : null;
  const avail = s.stockState === 'service' ? t('service') : forSale ? (s.stockState === 'out' ? t('outOfStock') : s.stockState === 'low' ? t('limitedN', { n: fmtNum(s.available) }) : t('availableN', { n: fmtNum(s.available) }))
    : `${t('s_available')} <b class="num">${fmtNum(s.available)}</b> · ${t('s_reserved')} <span class="num">${fmtNum(s.reserved)}</span> · ${t('s_sold')} <span class="num">${fmtNum(s.sold)}</span>`;
  return `<button class="item prow" data-act="productSheet" data-id="${p.id}">${pThumb(p)}
    <div class="body"><div class="t">${esc(p.name)}</div>
      <div class="s">${fmtMoney(+p.price || 0)}${p.unit ? ' / ' + esc(p.unit) : ''}${sup ? ' · ' + esc(sup.company || sup.name) : ''}${p.category ? ' · ' + esc(p.category) : ''}</div>
      <div class="s">${avail}</div>${forSale ? '' : stockBar(p)}</div>
    <div class="end">${stateChip(st)}</div></button>`;
}
const specsToText = specs => (specs || []).map(([k, v]) => k + ': ' + v).join('\n');
const textToSpecs = txt => String(txt || '').split('\n').map(l => { const i = l.search(/[:：]/); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : null; }).filter(x => x && x[0] && x[1]);
const daysAgo = n => Date.now() - n * 864e5;

/* ---------- Product sheet (every role, actions by role) ---------- */
ACTIONS.productSheet = id => {
  const p = byId('products', id); if (!p) return;
  const s = Supply.stock(p), manage = Supply.canManage(p), st = Supply.state(p);
  const moves = manage ? (S.data.stockMoves || []).filter(m => m.productId === p.id).sort((a, b) => String(b.at).localeCompare(String(a.at))) : [];
  const sales = manage ? S.data.orders.filter(o => StockCore.productIds(o).includes(p.id)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) : [];
  const sup = Supply.supplier(p);
  const imgs = (p.images || []).map(i => `<div class="pgal-item"><img data-pimg="${p.id}|${i}" alt="" data-act="productImg" data-id="${p.id}|${i}">${manage ? `<button class="icon-btn" data-act="productImgDel" data-id="${p.id}|${i}">${ic('trash')}</button>` : ''}</div>`).join('');
  const canSell = S.user.role === 'marketer' && can('recordSales') && Supply.listed(p) && s.stockState !== 'out';
  openSheet({
    title: esc(p.name),
    body: `${imgs || manage ? `<div class="pgal">${imgs}${manage && (p.images || []).length < 6 ? `<label class="pgal-add">${ic('images', '', true)}<span>${t('p_addImage')}</span><input type="file" accept="image/*" hidden data-pimgadd="${p.id}"></label>` : ''}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin:8px 0 12px"><div><div class="big num" style="font-size:24px;font-weight:800">${fmtMoney(+p.price || 0)}</div><div class="small muted">${t('pricePer')}${p.unit ? ' · ' + esc(p.unit) : ''}${p.sku ? ' · <span class="ltr-inline">' + esc(p.sku) + '</span>' : ''}</div></div>${stateChip(st)}</div>
      ${s.stockState !== 'service' ? `<div class="grid kpis" style="margin-bottom:10px">
        ${kpi(t('s_available'), fmtNum(s.available), 'package', s.stockState === 'ok' ? 'c2' : 'c3')}
        ${manage || isAdmin() ? kpi(t('s_reserved'), fmtNum(s.reserved), 'clock') + kpi(t('s_sold'), fmtNum(s.sold), 'cart', 'c4') + kpi(t('s_soldValue'), fmtMoney(s.soldValue || 0, true), 'coins') : ''}
      </div>${manage ? stockBar(p) + `<div class="small muted" style="margin:4px 0 12px">${t('p_reorder')}: <b class="num">${fmtNum(+p.reorderLevel || 0)}</b>${p.reorderQty ? ' · ' + t('p_reorderQty') + ': <b class="num">' + fmtNum(p.reorderQty) + '</b>' : ''}</div>` : ''}` : ''}
      ${manage && s.stockState !== 'service' ? `<div class="btn-row" style="margin-bottom:12px"><button class="btn primary" data-act="restock" data-id="${p.id}">${ic('stackPlus')}${t('restock')}</button><button class="btn" data-act="adjustStock" data-id="${p.id}">${ic('stackMinus')}${t('adjustStock')}</button></div>` : ''}
      ${canSell ? `<button class="btn primary block" style="margin-bottom:12px" data-act="sellProduct" data-id="${p.id}">${ic('cart')}${t('sellThis')}</button>` : ''}
      <div class="calc">
        <div><span class="muted">${t('p_kind')}</span><b>${t(p.kind === 'service' ? 'service' : 'product')}</b></div>
        ${p.category ? `<div><span class="muted">${t('p_category')}</span><b>${esc(p.category)}</b></div>` : ''}
        ${isAdmin() ? `<div><span class="muted">${t('p_supplier')}</span><b>${sup ? esc(sup.company || sup.name) : t('p_noSupplier')}</b></div>` : ''}
        ${manage && p.cost ? `<div><span class="muted">${t('p_cost')}</span><b class="num">${fmtMoney(p.cost)}</b></div>` : ''}
        ${(p.specs || []).map(([k, v]) => `<div><span class="muted">${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
      </div>
      ${p.description ? `<p style="white-space:pre-wrap">${esc(p.description)}</p>` : ''}
      ${manage ? `<div class="section-title"><span>${ic('warehouse', '', true)} ${t('stockHistory')}</span></div>
        ${moves.length ? `<div class="list">${moves.slice(0, 30).map(m => `<div class="item"><div class="avatar" style="background:${m.qty > 0 ? 'var(--accent)' : 'var(--danger)'}">${ic(m.type === 'restock' ? 'stackPlus' : 'stackMinus')}</div><div class="body"><div class="t">${t('mv_' + m.type)} <b class="num">${m.qty > 0 ? '+' : ''}${fmtNum(m.qty)}</b></div><div class="s">${fmtDateTime(m.at || m.createdAt)}${m.byName ? ' · ' + esc(m.byName) : ''}${m.note ? ' · ' + esc(m.note) : ''}</div></div></div>`).join('')}</div>` : `<div class="small muted">${t('noMoves')}</div>`}
        <div class="section-title"><span>${ic('cart', '', true)} ${t('salesOfProduct')}</span></div>
        ${sales.length ? `<div class="list">${sales.slice(0, 30).map(o => saleLine(o, p.id)).join('')}</div>` : `<div class="small muted">${t('noSalesYet')}</div>`}` : ''}`,
    foot: manage ? `<button class="btn ghost" data-act="productDel" data-id="${p.id}" style="color:var(--danger)">${ic('trash')}</button><button class="btn" data-act="productEdit" data-id="${p.id}">${ic('edit')}${t('edit')}</button>` : '',
    onMount(el) {
      hydratePImgs(el);
      const add = el.querySelector('[data-pimgadd]');
      if (add) add.onchange = async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { await Supply.addImage(byId('products', id), f); closeAllSheets(); ACTIONS.productSheet(id); render(); } catch (ex) { toast(errText(ex), 'x'); }
      };
    }
  });
};
/* one sale line as a supplier or admin sees it */
/* only the lines that concern this view: one product (product sheet) or the supplier's own products */
function saleLine(o, onlyPid) {
  const mine = S.user.role === 'supplier' ? new Set(Supply.mine().map(p => p.id)) : null;
  const ls = StockCore.linesOf(o).filter(l => onlyPid ? l.productId === onlyPid : !mine || mine.has(l.productId));
  if (!ls.length) return '';
  const p = byId('products', ls[0].productId), q = ls.reduce((n, l) => n + l.qty, 0), val = ls.reduce((n, l) => n + l.qty * l.unitPrice, 0);
  const label = (p ? esc(p.name) : esc(ls[0].name || '—')) + (ls.length > 1 ? ` <span class="muted">+${ls.length - 1}</span>` : '');
  const tag = o.status === 'pending' ? t('s_reserved') : o.status === 'completed' ? t('s_sold') : t('returned');
  return `<div class="item"><div class="avatar" style="background:${o.status === 'completed' ? 'var(--accent)' : o.status === 'pending' ? 'var(--warn)' : 'var(--muted)'}">${ic(o.status === 'completed' ? 'check' : o.status === 'pending' ? 'clock' : 'returnIc')}</div>
    <div class="body"><div class="t">${label} × <span class="num">${fmtNum(q)}</span></div><div class="s">#${o.number || ''} · ${fmtDateTime(o.createdAt)}${o.source === 'shop' ? ' · ' + t('viaShop') : ''}</div></div>
    <div class="end"><div class="t num">${fmtMoney(val)}</div><div class="s">${tag}</div></div></div>`;
}
ACTIONS.productImg = v => { const [pid, id] = v.split('|'); pImgSrc(pid, id).then(src => src && openSheet({ title: t('p_images'), body: `<img src="${src}" style="width:100%;border-radius:14px">` })); };
ACTIONS.productImgDel = async v => {
  const [pid, id] = v.split('|');
  if (!await confirmDlg(t('deleteImageQ'))) return;
  try { await Supply.delImage(byId('products', pid), id); closeAllSheets(); ACTIONS.productSheet(pid); render(); } catch (e) { toast(errText(e), 'x'); }
};
ACTIONS.productDel = async id => {
  if (!await confirmDlg(t('deleteProductQ'))) return;
  try { await Supply.remove(byId('products', id)); closeAllSheets(); toast(t('deleted')); render(); } catch (e) { toast(errText(e), 'x'); }
};
ACTIONS.sellProduct = id => { closeAllSheets(); S.ui.sellProductId = id; setTimeout(() => ACTIONS.addOrder(), 250); };

/* ---------- Product form ---------- */
ACTIONS.addProduct = () => productForm();
ACTIONS.productEdit = id => { closeAllSheets(); setTimeout(() => productForm(byId('products', id)), 250); };
function productForm(p) {
  const isNew = !p;
  p = p || { kind: 'product', trackStock: true, active: true, price: '', reorderLevel: 5, reorderQty: 0, specs: [], supplierId: S.user.role === 'supplier' ? S.user.id : '' };
  const sups = isAdmin() ? S.data.users.filter(u => u.role === 'supplier') : [];
  formSheet(isNew ? t('newProduct') : t('editProduct'), `
    ${fld(t('p_name') + ' *', `<input class="input" name="name" required minlength="2" value="${esc(p.name || '')}">`)}
    <div class="row2">${fld(t('p_kind'), `<select class="input" name="kind">${opt('product', t('product'), p.kind !== 'service')}${opt('service', t('service'), p.kind === 'service')}</select>`)}
      ${fld(t('p_category'), `<input class="input" name="category" value="${esc(p.category || '')}">`)}</div>
    <div class="row2">${fld(t('p_price') + ' *', `<input class="input ltr" name="price" type="number" min="0" step="0.01" required inputmode="decimal" value="${p.price}">`)}
      ${fld(t('p_unit'), `<input class="input" name="unit" value="${esc(p.unit || '')}" placeholder="${t('p_unitPh')}">`)}</div>
    <div class="row2">${fld(t('p_sku'), `<input class="input ltr" name="sku" value="${esc(p.sku || '')}" autocapitalize="characters">`)}
      ${fld(t('p_cost'), `<input class="input ltr" name="cost" type="number" min="0" step="0.01" inputmode="decimal" value="${p.cost || ''}">`)}</div>
    ${fld(t('p_compareAt'), `<input class="input ltr" name="compareAt" type="number" min="0" step="0.01" inputmode="decimal" value="${p.compareAt || ''}" placeholder="${t('optional')}">`, t('p_compareAtHint'))}
    ${isAdmin() ? fld(t('p_supplier'), `<select class="input" name="supplierId">${opt('', t('p_noSupplier'), !p.supplierId)}${sups.map(u => opt(u.id, (u.company || u.name) + ' · @' + u.username, u.id === p.supplierId)).join('')}</select>`) : ''}
    <div class="form-sec">${ic('warehouse', '', true)}${t('stockHistory')}</div>
    <label class="check" style="justify-content:space-between;margin-bottom:10px"><span>${t('p_track')}<br><span class="small muted">${t('p_trackHint')}</span></span><span class="switch"><input type="checkbox" name="trackStock" ${p.trackStock !== false ? 'checked' : ''}><span></span></span></label>
    <div id="stockFields">
      ${isNew ? fld(t('p_initial'), `<input class="input ltr" name="initialStock" type="number" min="0" step="1" inputmode="numeric" value="0">`) : ''}
      <div class="row2">${fld(t('p_reorder'), `<input class="input ltr" name="reorderLevel" type="number" min="0" step="1" inputmode="numeric" value="${+p.reorderLevel || 0}">`)}
        ${fld(t('p_reorderQty'), `<input class="input ltr" name="reorderQty" type="number" min="0" step="1" inputmode="numeric" value="${+p.reorderQty || 0}">`)}</div>
      <div class="hint" style="margin-top:-6px">${t('p_reorderHint')}</div>
    </div>
    <div class="form-sec">${ic('file', '', true)}${t('p_specs')}</div>
    ${fld(t('p_specs'), `<textarea class="input" name="specs" rows="4" placeholder="${t('p_specsHint')}">${esc(specsToText(p.specs))}</textarea>`, t('p_specsHint'))}
    ${fld(t('p_desc'), `<textarea class="input" name="description" rows="3">${esc(p.description || '')}</textarea>`)}
    <label class="check" style="justify-content:space-between"><span>${t('p_active')}</span><span class="switch"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}><span></span></span></label>
    ${isNew ? `<div class="small muted">${ic('images')} ${t('p_imgLimit', { n: 6 })}</div>` : ''}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const rec = {
      ...p, id: p.id || uid(), name: f.name.trim(), kind: f.kind, category: f.category.trim(), price: round2(+f.price || 0), compareAt: +f.compareAt > +f.price ? round2(+f.compareAt) : 0, unit: f.unit.trim(), sku: f.sku.trim(), cost: round2(+f.cost || 0),
      supplierId: isAdmin() ? f.supplierId : S.user.role === 'supplier' ? S.user.id : (p.supplierId || ''), trackStock: !!f.trackStock, active: !!f.active,
      reorderLevel: Math.max(0, Math.floor(+f.reorderLevel || 0)), reorderQty: Math.max(0, Math.floor(+f.reorderQty || 0)), specs: textToSpecs(f.specs), description: f.description
    };
    if (rec.name.length < 2) { form.querySelector('#fErr').textContent = t('p_nameWhy'); return false; }
    try { const r = await Supply.save(rec, isNew ? Math.max(0, Math.floor(+f.initialStock || 0)) : 0); toast(t('productSaved')); render(); if (isNew) setTimeout(() => ACTIONS.productSheet(r.id), 300); }
    catch (e) { form.querySelector('#fErr').textContent = errText(e); return false; }
  }, {
    onMount(el, form) {
      const upd = () => el.querySelector('#stockFields').style.display = form.trackStock.checked ? '' : 'none';
      form.trackStock.onchange = upd;
      form.kind.onchange = () => { if (form.kind.value === 'service' && isNew) form.trackStock.checked = false; upd(); };
      upd();
    }
  });
}

/* ---------- Restock / correction ---------- */
ACTIONS.restock = id => stockForm(id, 'restock');
ACTIONS.adjustStock = id => stockForm(id, 'adjust');
function stockForm(id, type) {
  const p = byId('products', id); if (!p) return;
  const s = Supply.stock(p);
  formSheet((type === 'restock' ? t('restock') : t('adjustStock')) + ' · ' + esc(p.name), `
    <div class="card" style="margin-bottom:12px">${t('s_available')}: <b class="num">${fmtNum(s.available)}</b> · ${t('p_reorder')}: <b class="num">${fmtNum(+p.reorderLevel || 0)}</b></div>
    ${type === 'restock'
      ? fld(t('restockQty') + ' *', `<input class="input ltr" name="qty" type="number" min="1" step="1" required inputmode="numeric" value="${+p.reorderQty || ''}">`)
      : fld(t('adjustQty') + ' *', `<input class="input ltr" name="qty" type="number" step="1" required inputmode="numeric">`, t('adjustHint'))}
    ${fld(t('moveNote'), `<input class="input" name="note" placeholder="${t('optional')}">`)}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    try { await Supply.move(p, type, Math.trunc(+f.qty || 0), f.note.trim()); toast(t('restocked'), 'check'); render(); setTimeout(() => ACTIONS.productSheet(id), 250); }
    catch (e) { form.querySelector('#fErr').textContent = errText(e); return false; }
  }, { submitLabel: type === 'restock' ? t('restock') : t('save') });
}

/* ---------- Admin: products ---------- */
VIEWS.products = () => {
  const all = Supply.products(), f = S.ui.pFilter || 'all', sup = S.ui.pSup || '';
  const arr = all.filter(p => (!sup || p.supplierId === sup) && (f === 'all' || (f === 'low' ? Supply.needsRestock(p) : f === 'hidden' ? p.active === false : true)))
    .filter(p => match(S.ui.q_products, p.name, p.sku, p.category)).sort((a, b) => a.name.localeCompare(b.name));
  const low = all.filter(p => p.active !== false && Supply.needsRestock(p)).length;
  const value = all.reduce((n, p) => { const s = Supply.stock(p); return n + (s.stockState === 'service' ? 0 : Math.max(0, s.available || 0) * (+p.price || 0)); }, 0);
  const sups = S.data.users.filter(u => u.role === 'supplier');
  return {
    title: t('nav_products'), fab: 'addProduct',
    html: `<div class="grid kpis">${kpi(t('productsCount'), fmtNum(all.length), 'package')}${kpi(t('filterLow'), fmtNum(low), 'warn', low ? 'c3' : 'c2')}${kpi(t('stockValue'), fmtMoney(value, true), 'coins', 'c4')}${kpi(t('nav_suppliers'), fmtNum(sups.length), 'truck')}</div>
      <div style="margin-top:12px">${chips('pFilter', ['all', 'low', 'hidden'], v => v === 'all' ? t('showAll') : v === 'low' ? t('filterLow') + (low ? ` (${low})` : '') : t('filterHidden'), 'all')}</div>
      ${sups.length ? `<div class="field" style="margin:6px 0 10px"><select class="input" id="pSup">${opt('', t('p_supplier') + ': ' + t('showAll'), !sup)}${sups.map(u => opt(u.id, u.company || u.name, u.id === sup)).join('')}</select></div>` : ''}
      ${searchBar('products', t('search'))}
      <div id="list">${all.length ? limited('products', arr, p => productRow(p), 'package') : empty('package', t('noProducts'), `<button class="btn primary" data-act="addProduct">${ic('plus')}${t('addProduct')}</button>`)}</div>`,
    mount(el) {
      hydratePImgs(el);
      const s = el.querySelector('#pSup'); if (s) s.onchange = () => { S.ui.pSup = s.value; render(); };
      bindSearch('products', () => { const h = limited('products', Supply.products().filter(p => match(S.ui.q_products, p.name, p.sku, p.category)), p => productRow(p), 'package'); setTimeout(() => hydratePImgs($('#list')), 0); return h; });
    }
  };
};
/* stock alert card on the admin dashboard */
function stockAlertCard() {
  const low = Supply.products().filter(p => p.active !== false && Supply.needsRestock(p));
  if (!low.length) return '';
  return `<div class="section-title"><span>${ic('warn', '', true)} ${t('lowStockAlert')}</span><a href="#/products" data-act="setUi" data-id="pFilter|low">${t('viewAll')}</a></div>
    <div class="list" style="margin-bottom:14px">${low.slice(0, 4).map(p => productRow(p)).join('')}</div>`;
}

/* ---------- Admin: suppliers ---------- */
VIEWS.suppliers = () => {
  const sups = S.data.users.filter(u => u.role === 'supplier').sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name));
  const row = u => {
    const ps = Supply.products().filter(p => p.supplierId === u.id), low = ps.filter(p => p.active !== false && Supply.needsRestock(p)).length;
    const val = ps.reduce((n, p) => n + (+Supply.stock(p).soldValue || 0), 0);
    return `<button class="item" data-act="supplierSheet" data-id="${u.id}">${avatar(u)}<div class="body"><div class="t">${esc(u.company || u.name)} ${u.status !== 'active' ? statusChip('suspended') : ''}</div>
      <div class="s">${esc(u.name)} · @${esc(u.username)} · ${t('bt_' + (u.businessType || 'goods'))}</div><div class="s">${t('productsCount')}: <b class="num">${fmtNum(ps.length)}</b>${low ? ` · <span style="color:var(--warn)">${t('filterLow')}: ${low}</span>` : ''}</div></div>
      <div class="end"><div class="t num">${fmtMoney(val, true)}</div><div class="s">${t('s_soldValue')}</div></div></button>`;
  };
  return {
    title: t('nav_suppliers'), fab: 'addSupplier',
    html: `${Remote.on ? `<button class="btn block" style="margin-bottom:12px" data-act="inviteSuppliers">${ic('share')}${t('inviteSuppliers')}</button>` : ''}
      ${sups.length ? `<div class="list">${sups.map(row).join('')}</div>` : empty('truck', t('noSuppliers'), `<button class="btn primary" data-act="addSupplier">${ic('plus')}${t('addSupplier')}</button>`)}`
  };
};
ACTIONS.addSupplier = () => supplierForm();
ACTIONS.supplierSheet = id => {
  const u = byId('users', id); if (!u) return;
  const ps = Supply.products().filter(p => p.supplierId === id);
  openSheet({
    title: esc(u.company || u.name),
    body: `<div class="profile" style="margin-bottom:12px">${avatar(u, true)}<div><h2>${esc(u.name)}</h2><div class="muted num">@${esc(u.username)} · ${t('bt_' + (u.businessType || 'goods'))}</div></div></div>
      <div class="calc">${u.phone ? `<div><span class="muted">${t('phone')}</span><b class="ltr">${esc(u.phone)}</b></div>` : ''}${u.email ? `<div><span class="muted">${t('email')}</span><b class="ltr">${esc(u.email)}</b></div>` : ''}${u.city || u.address ? `<div><span class="muted">${t('address')}</span><b>${esc([u.city, u.address].filter(Boolean).join('، '))}</b></div>` : ''}<div><span class="muted">${t('status')}</span>${statusChip(u.status)}</div></div>
      <div class="section-title"><span>${t('supplierProducts')} (${ps.length})</span></div>
      ${ps.length ? `<div class="list">${ps.map(p => productRow(p)).join('')}</div>` : `<div class="small muted">${t('noProducts')}</div>`}`,
    foot: `<button class="btn ghost" data-act="supplierDel" data-id="${id}" style="color:var(--danger)">${ic('trash')}</button><button class="btn" data-act="supplierEdit" data-id="${id}">${ic('edit')}${t('edit')}</button>`,
    onMount: el => hydratePImgs(el)
  });
};
ACTIONS.supplierEdit = id => { closeAllSheets(); setTimeout(() => supplierForm(byId('users', id)), 250); };
ACTIONS.supplierDel = async id => {
  if (Supply.products().some(p => p.supplierId === id)) return toast(t('supplierHasProducts'), 'x');
  if (!await confirmDlg(t('deleteQ'))) return;
  try { await remove('users', id); closeAllSheets(); toast(t('deleted')); render(); } catch (e) { toast(errText(e), 'x'); }
};
function supplierForm(u) {
  const isNew = !u;
  u = u || { role: 'supplier', status: 'active', businessType: 'goods' };
  formSheet(isNew ? t('addSupplier') : t('editSupplier'), `
    ${fld(t('supplierCompany') + ' *', `<input class="input" name="company" required value="${esc(u.company || '')}">`)}
    ${fld(t('fullName') + ' *', `<input class="input" name="name" required value="${esc(u.name || '')}">`)}
    <div class="row2">${fld(t('username') + ' *', `<input class="input ltr" name="username" required pattern="[A-Za-z0-9_.]{3,20}" autocapitalize="off" value="${esc(u.username || '')}">`)}
      ${fld(t('password') + (isNew ? ' *' : ''), `<input class="input ltr" name="password" type="password" ${isNew ? 'required' : ''} minlength="6" autocomplete="new-password" placeholder="${isNew ? '' : t('optional')}">`)}</div>
    ${fld(t('businessType'), `<select class="input" name="businessType">${['goods', 'services', 'both'].map(b => opt(b, t('bt_' + b), u.businessType === b)).join('')}</select>`)}
    <div class="row2">${fld(t('phone'), `<input class="input ltr" name="phone" type="tel" value="${esc(u.phone || '')}">`)}${fld(t('email'), `<input class="input ltr" name="email" type="email" value="${esc(u.email || '')}">`)}</div>
    <div class="row2">${fld(t('city'), `<input class="input" name="city" value="${esc(u.city || '')}">`)}${fld(t('address'), `<input class="input" name="address" value="${esc(u.address || '')}">`)}</div>
    ${fld(t('status'), `<select class="input" name="status">${opt('active', t('st_active'), u.status === 'active')}${opt('suspended', t('st_suspended'), u.status === 'suspended')}</select>`)}
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const err = form.querySelector('#fErr');
    const username = f.username.trim().toLowerCase();
    if (S.data.users.some(x => x.username === username && x.id !== u.id)) { err.textContent = t('usernameTaken'); return false; }
    const rec = { ...u, id: u.id || uid(), role: 'supplier', company: f.company.trim(), name: f.name.trim(), username, businessType: f.businessType, phone: f.phone, email: f.email, city: f.city, address: f.address, status: f.status };
    try {
      if (Remote.on) { if (f.password) rec.newPassword = f.password; }
      else if (f.password) await setPw(rec, f.password);
      await save('users', rec); delete rec.newPassword;
      toast(t('saved')); render();
    } catch (e) { err.textContent = errText(e); return false; }
  });
}
ACTIONS.inviteSuppliers = () => {
  if (!Remote.on) return toast(t('serverRequired'), 'info');
  const link = Remote.url + '/join.html?app=supplier', text = t('inviteSupText', { company: S.meta.company || t('appName'), link });
  openSheet({
    title: t('inviteSuppliers'),
    body: `<p class="small muted" style="margin-top:0">${t('inviteSupHint')}</p><div class="qr-box" id="invQr" style="display:grid;place-items:center;margin:8px 0 12px"></div>
      <div class="card"><b class="ltr" style="display:block;word-break:break-all">${esc(link)}</b></div>`,
    foot: `<button class="btn" data-act="copyText" data-id="${esc(text)}">${ic('copy')}${t('copy')}</button><button class="btn primary" data-act="shareSupInvite">${ic('share')}${t('share')}</button>`
  });
  try { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('#invQr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); $('#invQr svg').style.cssText = 'width:200px;height:200px;background:#fff;border-radius:12px'; } catch { /* no qr lib */ }
  ACTIONS.shareSupInvite = () => {
    Platform.share(text, t('inviteSuppliers'));
  };
};

/* ---------- Marketer: catalog ---------- */
VIEWS.catalog = () => {
  const all = Supply.sellable(), cats = [...new Set(all.map(p => p.category).filter(Boolean))].sort();
  const cat = S.ui.cat || '';
  const arr = all.filter(p => (!cat || p.category === cat) && match(S.ui.q_catalog, p.name, p.category, p.sku))
    .sort((a, b) => (Supply.stock(a).stockState === 'out') - (Supply.stock(b).stockState === 'out') || a.name.localeCompare(b.name));
  return {
    title: t('nav_catalog'),
    html: `${cats.length ? `<div class="chips">${['', ...cats].map(c => `<button class="fchip ${cat === c ? 'active' : ''}" data-act="setUi" data-id="cat|${esc(c)}">${c ? esc(c) : t('showAll')}</button>`).join('')}</div>` : ''}
      ${searchBar('catalog', t('search'))}
      <div id="list">${all.length ? limited('catalog', arr, p => productRow(p, { forSale: true }), 'package') : empty('package', t('noCatalog'))}</div>`,
    mount(el) { hydratePImgs(el); bindSearch('catalog', () => { const h = limited('catalog', Supply.sellable().filter(p => match(S.ui.q_catalog, p.name, p.category, p.sku)), p => productRow(p, { forSale: true }), 'package'); setTimeout(() => hydratePImgs($('#list')), 0); return h; }); }
  };
};

/* ---------- Supplier app ---------- */
function supplierStats() {
  const ps = Supply.mine(), ids = new Set(ps.map(p => p.id));
  const my = o => StockCore.linesOf(o).filter(l => ids.has(l.productId));
  const os = S.data.orders.filter(o => my(o).length);
  const recent = os.filter(o => o.status === 'completed' && +new Date(o.updatedAt || o.createdAt) >= daysAgo(30));
  const sumQ = arr => arr.reduce((n, o) => n + my(o).reduce((a, l) => a + l.qty, 0), 0);
  return {
    ps, os,
    avail: ps.reduce((n, p) => n + (Supply.stock(p).stockState === 'service' ? 0 : Math.max(0, Supply.stock(p).available || 0)), 0),
    reserved: sumQ(os.filter(o => o.status === 'pending')),
    sold30: sumQ(recent),
    value30: recent.reduce((n, o) => n + my(o).reduce((a, l) => a + l.qty * l.unitPrice, 0), 0),
    low: ps.filter(p => p.active !== false && Supply.needsRestock(p))
  };
}
VIEWS.shome = () => {
  const st = supplierStats();
  const recent = [...st.os].sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))).slice(0, 6);
  return {
    title: S.meta.company || t('appName'),
    html: `${feedCard()}
      <div class="hero"><div class="lbl">${t('sold30Value')}</div><div class="big num">${fmtMoney(st.value30)}</div>
        <div class="row"><div>${t('unitsSold30')}<b class="num">${fmtNum(st.sold30)}</b></div><div>${t('s_reserved')}<b class="num">${fmtNum(st.reserved)}</b></div><div>${t('unitsAvailable')}<b class="num">${fmtNum(st.avail)}</b></div></div></div>
      <div class="section-title"><span>${ic('warn', '', true)} ${t('needsRestock')}${st.low.length ? ` (${st.low.length})` : ''}</span><a href="#/sproducts" data-act="setUi" data-id="pFilter|low">${t('viewAll')}</a></div>
      ${st.low.length ? `<div class="list">${st.low.slice(0, 5).map(p => productRow(p)).join('')}</div>` : `<div class="card small">${ic('check')} ${st.ps.length ? t('allGood') : t('noProductsSupplier')}</div>`}
      ${!st.ps.length ? `<button class="btn primary block" style="margin-top:12px" data-act="addProduct">${ic('plus')}${t('addProduct')}</button>` : ''}
      <div class="section-title"><span>${t('nav_ssales')}</span><a href="#/ssales">${t('viewAll')}</a></div>
      ${recent.length ? `<div class="list">${recent.map(o => saleLine(o)).join('')}</div>` : `<div class="card small muted">${t('noSalesYet')}</div>`}`,
    mount: el => hydratePImgs(el)
  };
};
VIEWS.sproducts = () => {
  const all = Supply.mine(), f = S.ui.pFilter || 'all';
  const arr = all.filter(p => f === 'all' || (f === 'low' ? Supply.needsRestock(p) : p.active === false)).filter(p => match(S.ui.q_sproducts, p.name, p.sku, p.category)).sort((a, b) => a.name.localeCompare(b.name));
  const low = all.filter(p => Supply.needsRestock(p)).length;
  return {
    title: t('nav_sproducts'), fab: 'addProduct',
    html: `${chips('pFilter', ['all', 'low', 'hidden'], v => v === 'all' ? t('showAll') : v === 'low' ? t('filterLow') + (low ? ` (${low})` : '') : t('filterHidden'), 'all')}
      ${searchBar('sproducts', t('search'))}
      <div id="list">${all.length ? limited('sproducts', arr, p => productRow(p), 'package') : empty('package', t('noProductsSupplier'), `<button class="btn primary" data-act="addProduct">${ic('plus')}${t('addProduct')}</button>`)}</div>`,
    mount(el) { hydratePImgs(el); bindSearch('sproducts', () => { const h = limited('sproducts', Supply.mine().filter(p => match(S.ui.q_sproducts, p.name, p.sku, p.category)), p => productRow(p), 'package'); setTimeout(() => hydratePImgs($('#list')), 0); return h; }); }
  };
};
VIEWS.ssales = () => {
  const st = supplierStats(), f = S.ui.ssFilter || 'all';
  const arr = st.os.filter(o => f === 'all' || (f === 'returned' ? o.status === 'rejected' || o.status === 'refunded' : o.status === f)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return {
    title: t('nav_ssales'),
    html: `<div class="grid kpis">${kpi(t('unitsSold30'), fmtNum(st.sold30), 'cart', 'c2')}${kpi(t('sold30Value'), fmtMoney(st.value30, true), 'coins', 'c4')}${kpi(t('s_reserved'), fmtNum(st.reserved), 'clock', 'c3')}${kpi(t('unitsAvailable'), fmtNum(st.avail), 'package')}</div>
      <div style="margin-top:12px">${chips('ssFilter', ['all', 'pending', 'completed', 'returned'], v => v === 'all' ? t('showAll') : v === 'pending' ? t('s_reserved') : v === 'completed' ? t('s_sold') : t('returned'), 'all')}</div>
      <div id="list">${limited('ssales', arr, o => saleLine(o), 'cart')}</div>`
  };
};

/* ---------- Supplier updates feed ---------- */
const SupplierFeed = {
  snapshot() {
    const ps = Supply.mine(), ids = new Set(ps.map(p => p.id));
    return {
      s: 2,
      products: Object.fromEntries(ps.map(p => { const s = Supply.stock(p); return [p.id, [p.name, s.stockState, s.available, p.active !== false ? 1 : 0]]; })),
      // one entry per order line of this supplier's products
      orders: Object.fromEntries(S.data.orders.flatMap(o => StockCore.linesOf(o).filter(l => ids.has(l.productId)).map(l => [o.id + '|' + l.productId, [o.status, l.qty, l.productId, l.unitPrice * l.qty]])))
    };
  },
  check() {
    const cur = this.snapshot(), prev = Feed.load('snap', null);
    Feed.store('snap', cur);
    if (!prev || prev.s !== 2) return; // first run or an older snapshot format: just remember the state
    const ev = [], add = (k, p, icn, go) => ev.push({ id: uid(), ts: nowISO(), k, p, ic: icn, go, read: false });
    const nm = id => (cur.products[id] || prev.products[id] || ['—'])[0];
    for (const [id, o] of Object.entries(cur.orders)) {
      const [st, q, pid, val] = o, was = prev.orders[id], go = 'product:' + pid;
      if (!was) { if (st === 'pending') add('ev_sNew', { q, name: nm(pid) }, 'cart', go); else if (st === 'completed') add('ev_sSold', { q, name: nm(pid), amount: fmtMoney(val) }, 'check', go); continue; }
      if (was[0] === st) continue;
      if (st === 'completed') add('ev_sSold', { q, name: nm(pid), amount: fmtMoney(val) }, 'check', go);
      else if ((st === 'rejected' || st === 'refunded') && (was[0] === 'pending' || was[0] === 'completed')) add('ev_sReturned', { q, name: nm(pid) }, 'returnIc', go);
    }
    for (const [id, p] of Object.entries(cur.products)) {
      const was = prev.products[id]; if (!was) continue;
      if (was[1] !== p[1] && p[1] === 'out') add('ev_sOut', { name: p[0] }, 'danger', 'product:' + id);
      else if (was[1] !== p[1] && p[1] === 'low') add('ev_sLow', { name: p[0], n: fmtNum(p[2]) }, 'warn', 'product:' + id);
      if (was[3] !== p[3]) add(p[3] ? 'ev_sOn' : 'ev_sOff', { name: p[0] }, p[3] ? 'check' : 'lock', 'product:' + id);
    }
    if (!ev.length) return;
    Feed.store('feed', ev.reverse().concat(Feed.load('feed', [])).slice(0, 150));
    Feed.announce(ev);
  }
};
