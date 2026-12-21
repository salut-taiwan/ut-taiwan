export type ModulePriceState = 'purchasable' | 'unavailable';

interface ModulePricingInput {
  is_available?: boolean;
  price_student?: number | string | null;
}

export function modulePriceState(module: ModulePricingInput): ModulePriceState {
  return module.is_available ? 'purchasable' : 'unavailable';
}

export function isModulePurchasable(module: ModulePricingInput): boolean {
  return modulePriceState(module) === 'purchasable';
}

/** Label for the add-to-cart button. Requests read as a favour asked, not a purchase. */
export function moduleCtaLabel(module: ModulePricingInput): string {
  return isModulePurchasable(module) ? 'Tambah ke Keranjang' : 'Minta Buku Ini';
}
