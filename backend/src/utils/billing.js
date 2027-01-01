/**
 * Exact monetary calculations rounded to 2 decimal places (avoiding float drift).
 */
function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Computes bill totals from active (non-voided) items, discount, and settings.
 */
function calculateTotals({
  items = [],
  discountType = null,
  discountValue = 0,
  settings = {},
}) {
  const activeItems = items.filter((item) => item.status !== 'voided');
  const subtotal = round2(
    activeItems.reduce((sum, item) => sum + Number(item.unit_price) * Number(item.quantity), 0)
  );

  let discountAmount = 0;
  const rawDiscount = Math.max(0, Number(discountValue || 0));
  if (discountType === 'percent' && rawDiscount > 0) {
    discountAmount = round2((subtotal * Math.min(rawDiscount, 100)) / 100);
  } else if (discountType === 'fixed' && rawDiscount > 0) {
    discountAmount = round2(Math.min(rawDiscount, subtotal));
  }

  const taxableAmount = round2(Math.max(0, subtotal - discountAmount));
  const serviceChargePct = Number(settings.service_charge_percent || 0);
  const serviceCharge = round2((taxableAmount * serviceChargePct) / 100);

  const cgstPct = Number(settings.cgst_percent ?? (Number(settings.tax_rate_percent || 5) / 2));
  const sgstPct = Number(settings.sgst_percent ?? (Number(settings.tax_rate_percent || 5) / 2));
  const taxBase = round2(taxableAmount + serviceCharge);

  const cgstAmount = round2((taxBase * cgstPct) / 100);
  const sgstAmount = round2((taxBase * sgstPct) / 100);
  const taxAmount = round2(cgstAmount + sgstAmount);
  const taxRatePercent = round2(cgstPct + sgstPct);

  const rawTotal = round2(taxBase + taxAmount);
  const grandTotal = Math.round(rawTotal);
  const roundOff = round2(grandTotal - rawTotal);

  return {
    subtotal,
    discountAmount,
    serviceCharge,
    cgstAmount,
    sgstAmount,
    taxAmount,
    taxRatePercent,
    rawTotal,
    roundOff,
    grandTotal,
  };
}

/**
 * Recalculates and persists order financial summary inside an existing client transaction.
 */
async function syncOrderTotals(client, orderId) {
  const settingsRes = await client.query('SELECT * FROM restaurant_settings WHERE id = 1');
  const settings = settingsRes.rows[0] || { cgst_percent: 2.5, sgst_percent: 2.5, service_charge_percent: 0 };

  const orderRes = await client.query(
    'SELECT id, discount_type, discount_value FROM orders WHERE id = $1 FOR UPDATE',
    [orderId]
  );
  if (!orderRes.rows.length) return null;

  const itemsRes = await client.query(
    'SELECT unit_price, quantity, status FROM order_items WHERE order_id = $1',
    [orderId]
  );

  const totals = calculateTotals({
    items: itemsRes.rows,
    discountType: orderRes.rows[0].discount_type,
    discountValue: orderRes.rows[0].discount_value,
    settings,
  });

  await client.query(
    `UPDATE orders
     SET subtotal = $1,
         discount_amount = $2,
         tax_amount = $3,
         service_charge = $4,
         total_amount = $5
     WHERE id = $6`,
    [
      totals.subtotal,
      totals.discountAmount,
      totals.taxAmount,
      totals.serviceCharge,
      totals.grandTotal,
      orderId,
    ]
  );

  return totals;
}

module.exports = {
  round2,
  calculateTotals,
  syncOrderTotals,
};
