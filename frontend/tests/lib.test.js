import { describe, expect, test } from 'vitest';
import { auditLabel } from '../src/lib/audit';
import { splitDiscount, taxOf } from '../src/lib/tax';
import { dict } from '../src/lib/i18n';
import { shiftDay } from '../src/lib/org';

describe('tax preview matches the server (BillingService::tax)', () => {
  const tax = (rate, applies_to = 'all') => ({ enabled: true, rate, applies_to });
  test('after a proportional invoice discount', () => {
    // 100.00 treatments + 50.00 products − 30.00 → 8.00 + 4.00, as in TaxAndPdfTest
    expect(taxOf(splitDiscount(15000, 5000, 3000), tax('10.00'))).toEqual({ services: 800, products: 400 });
  });
  test('scope, rounding and off', () => {
    expect(taxOf({ services: 10000, products: 5000 }, tax(7.5, 'services'))).toEqual({ services: 750, products: 0 });
    expect(taxOf({ services: 333, products: 0 }, tax(5, 'all')).services).toBe(17); // 16.65 → 17
    expect(taxOf({ services: 10000, products: 0 }, { enabled: false, rate: 10 })).toEqual({ services: 0, products: 0 });
    expect(splitDiscount(0, 0, 0)).toEqual({ services: 0, products: 0 });
  });
});

test('audit codes become readable, unknown ones stay', () => {
  const t = (k) => dict.ar[k] ?? k;
  expect(auditLabel(t, 'prescription.allergy_overridden')).toBe('وصفة: حفظ رغم تنبيه الحساسية');
  expect(auditLabel(t, 'something.new')).toBe('something.new');
});

test('days cross months and years', () => {
  expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
});
