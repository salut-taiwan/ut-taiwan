import { describe, expect, test } from 'vitest';
import { isModulePurchasable, moduleCtaLabel, modulePriceState } from '@/lib/modulePricing';

describe('modulePriceState', () => {
  test('priced and in stock is purchasable', () => {
    expect(modulePriceState({ is_available: true, price_student: 50000 })).toBe('purchasable');
  });

  test('priced but out of stock has to be requested', () => {
    expect(modulePriceState({ is_available: false, price_student: 50000 })).toBe('unavailable');
  });

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['zero', 0],
    ['the string "0.00" a raw query returns', '0.00'],
  ])('stock determines availability with price %s', (_label, price) => {
    expect(modulePriceState({ is_available: true, price_student: price })).toBe('purchasable');
    expect(modulePriceState({ is_available: false, price_student: price })).toBe('unavailable');
  });

  test('a numeric string price is still a price', () => {
    expect(modulePriceState({ is_available: true, price_student: '50000.00' })).toBe('purchasable');
  });

  test('unparseable catalogue prices are ignored', () => {
    expect(modulePriceState({ is_available: true, price_student: 'abc' })).toBe('purchasable');
  });
});

describe('isModulePurchasable / moduleCtaLabel', () => {
  test('available modules can be added without a price', () => {
    expect(isModulePurchasable({ is_available: true, price_student: 50000 })).toBe(true);
    expect(isModulePurchasable({ is_available: false, price_student: 50000 })).toBe(false);
    expect(isModulePurchasable({ is_available: true, price_student: 0 })).toBe(true);
  });

  test('the button asks for a request when the module cannot be bought', () => {
    expect(moduleCtaLabel({ is_available: true, price_student: 50000 })).toBe('Tambah ke Keranjang');
    expect(moduleCtaLabel({ is_available: true, price_student: 0 })).toBe('Tambah ke Keranjang');
  });
});
