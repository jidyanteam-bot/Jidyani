/* =====================================================================
   Stock engine shared by the server and the apps (UMD).
   Stock is never typed in directly: it is derived from two ledgers.
     received  = sum of the product's stock movements (restocks, adjustments)
     reserved  = quantity in orders still pending review
     sold      = quantity in approved (completed) orders
     available = received - reserved - sold
   Rejected and refunded orders count for nothing, so their quantity
   returns to the shelf by itself. Services can be set not to track stock.
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StockCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const qtyOf = o => Math.max(0, Math.floor(+o.qty || 0)) || (o.productId ? 1 : 0);
  /* an order's product lines: a cart order (shop) has `lines`, a single sale has productId + qty */
  function linesOf(o) {
    if (!o) return [];
    if (Array.isArray(o.lines) && o.lines.length) return o.lines.filter(l => l && l.productId).map(l => ({ ...l, qty: Math.max(1, Math.floor(+l.qty || 0)), unitPrice: +l.unitPrice || 0 }));
    return o.productId ? [{ productId: o.productId, qty: qtyOf(o), unitPrice: +o.unitPrice || 0, name: o.productName }] : [];
  }
  const productIds = o => [...new Set(linesOf(o).map(l => l.productId))];
  /* quantity of one product in an order */
  const qtyFor = (o, pid) => linesOf(o).reduce((n, l) => n + (l.productId === pid ? l.qty : 0), 0);
  /* how an order affects stock: 'reserved' | 'sold' | null */
  const effect = o => !o || !linesOf(o).length ? null : o.status === 'pending' ? 'reserved' : o.status === 'completed' ? 'sold' : null;

  function tally(orders, moves) {
    const t = new Map();
    const row = id => { let r = t.get(id); if (!r) t.set(id, r = { received: 0, reserved: 0, sold: 0, soldValue: 0, orders: 0 }); return r; };
    for (const m of moves) if (m && m.productId) row(m.productId).received += +m.qty || 0;
    for (const o of orders) {
      const e = effect(o); if (!e) continue;
      for (const l of linesOf(o)) {
        const r = row(l.productId);
        r[e] += l.qty; r.orders++;
        if (e === 'sold') r.soldValue += l.unitPrice * l.qty;
      }
    }
    return t;
  }
  /* the computed fields stored on each product record */
  function fields(p, r) {
    r = r || { received: 0, reserved: 0, sold: 0, soldValue: 0, orders: 0 };
    const track = p.trackStock !== false;
    const available = track ? r.received - r.reserved - r.sold : null;
    const level = Math.max(0, +p.reorderLevel || 0);
    return {
      received: r.received, reserved: r.reserved, sold: r.sold, soldValue: Math.round(r.soldValue * 100) / 100, available,
      stockState: !track ? 'service' : available <= 0 ? 'out' : available <= level ? 'low' : 'ok'
    };
  }
  /* can `qty` more be taken from this product (the order being edited gives its own quantity back)? */
  function canTake(p, qty, exceptOrder) {
    if (!p || p.trackStock === false) return true;
    let avail = +p.available || 0;
    if (exceptOrder && effect(exceptOrder)) avail += qtyFor(exceptOrder, p.id);
    return qty <= avail;
  }
  return { tally, fields, canTake, effect, qtyOf, linesOf, productIds, qtyFor };
});
