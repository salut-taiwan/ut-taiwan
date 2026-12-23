import { test, expect } from '@playwright/test';

test.describe.serial('active SALUT member', () => {
  test('standalone almamater products are retired', async ({ page }) => {
    await page.goto('/toko');
    await expect(page.getByRole('heading', { name: 'Toko UT Taiwan' })).toBeVisible();
    await expect(page.getByRole('link', { name: /almamater|Gratis SALUT/i })).toHaveCount(0);
  });

  test('can put a real module in a real cart', async ({ page }) => {
    await page.goto('/modules');
    const card = page.locator('div', { hasText: 'E2E-PRICED' }).last();
    await card.getByRole('button', { name: 'Tambah ke Keranjang' }).click();

    await page.goto('/cart');
    await expect(page.getByText('Modul Berharga')).toBeVisible();
  });

  test('can submit a module order for billing', async ({ page }) => {
    await page.goto('/cart');
    await page.getByRole('button', { name: 'Lanjut ke Checkout' }).click();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Lanjut ke Checkout' }).last().click();

    await expect(page).toHaveURL(/\/checkout/);
    await page.getByRole('button', { name: 'Pesan Sekarang' }).click();

    // Lands on the new order, which now exists with a number the backend made.
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}\?new=1/, { timeout: 15_000 });
    await expect(page.getByText(/^UT-/).first()).toBeVisible();
  });

  test('the new order is waiting on a stock check, not on payment', async ({ page }) => {
    // A fresh order is 'pending' until an admin confirms Karunika stock, so
    // the student must not be shown bank details yet — paying early is what
    // produces the refund requests.
    await page.goto('/orders');
    await page.getByText(/^UT-/).first().click();

    await expect(page.getByText(/Menunggu billing dari pusat/)).toBeVisible();
  });

});
