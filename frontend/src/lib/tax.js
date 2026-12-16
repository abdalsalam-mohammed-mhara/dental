const pct = (baseCents, rate) => Math.floor((baseCents * Math.round(Number(rate) * 100) + 5000) / 10000);

/**
 * Preview of the organization's tax in cents, same rounding as BillingService::tax (the server
 * computes the real one). services / products: what is left of each after its discounts.
 */
export function taxOf({ services, products }, tax) {
  if (!tax?.enabled) return { services: 0, products: 0 };
  return {
    services: tax.applies_to === 'products' ? 0 : pct(Math.max(services, 0), tax.rate),
    products: tax.applies_to === 'services' ? 0 : pct(Math.max(products, 0), tax.rate),
  };
}

/** An invoice-level discount lowers treatments and products in proportion. */
export function splitDiscount(subtotal, products, discount) {
  const onProducts = subtotal > 0 ? Math.floor((discount * products + Math.floor(subtotal / 2)) / subtotal) : 0;
  return { services: subtotal - products - (discount - onProducts), products: products - onProducts };
}
