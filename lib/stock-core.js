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
  /* how an order affects stock: 'reserved' | 'sold' | null */
  const effect = o => !o || !o.productId ? null : o.status === 'pending' ? 'reserved' : o.status === 'completed' ? 'sold' : null;

  function tally(orders, moves) {
    const t = new Map();
    const row = id => { let r = t.get(id); if (!r) t.set(id, r = { received: 0, reserved: 0, sold: 0, soldValue: 0, orders: 0 }); return r; };
    for (const m of moves) if (m && m.productId) row(m.productId).received += +m.qty || 0;
    for (const o of orders) {
      const e = effect(o); if (!e) continue;
      const r = row(o.productId), q = qtyOf(o);
      r[e] += q; r.orders++;
      if (e === 'sold') r.soldValue += (+o.unitPrice || 0) * q;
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
  /* can `qty` more be taken from this product (ignoring the order being edited)? */
  function canTake(p, qty, exceptOrder) {
    if (!p || p.trackStock === false) return true;
    let avail = +p.available || 0;
    if (exceptOrder && exceptOrder.productId === p.id && effect(exceptOrder)) avail += qtyOf(exceptOrder);
    return qty <= avail;
  }
  return { tally, fields, canTake, effect, qtyOf };
});
