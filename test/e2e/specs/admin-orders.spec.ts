import type { Route } from '@playwright/test';
import { test, expect } from '../fixtures';
import { signIn, adminProfile, studentProfile } from '../support/apiStubs';

// The admin order desk. Every mutation here is gated on a native confirm(),
// and Playwright dismisses dialogs by default — the `dialogs` fixture accepts
// them, so a test that never touches it would silently assert nothing.

const item = (over: Record<string, unknown> = {}) => ({
  id: 'oi-1',
  item_type: 'module',
  module_code: 'MKDU4109',
  module_name: 'Bahasa Inggris',
  quantity: 2,
  unit_price: 50000,
  subtotal: 100000,
  subtotal_display: 'Rp 100.000',
  unit_price_display: 'Rp 50.000',
  is_request: false,
  request_status: null,
  price_visible: true,
  ...over,
});

const order = (over: Record<string, unknown> = {}) => ({
  id: 'o-1',
  order_number: 'UT-2026-10001',
  status: 'pending',
  status_label: 'Menunggu Konfirmasi',
  order_kind: 'module',
  subtotal: 100000,
  subtotal_display: 'Rp 100.000',
  total_amount: 525000,
  total_amount_display: 'Rp 525.000',
  is_salut_order: false,
  created_at: '2026-05-20T00:00:00Z',
  created_at_display: '20 Mei 2026',
  shipping_name: 'Budi Santoso',
  shipping_phone: '+886912345678',
  order_items: [item()],
  payments: [],
  fee_lines: [],
  ...over,
});

async function openAdmin(
  page: Parameters<typeof signIn>[0],
  api: (stubs?: object) => Promise<void>,
  orders: unknown[],
) {
  await signIn(page);
  await api({
    me: adminProfile,
    extra: {
      '**/api/orders/admin/all': (route: Route) => route.fulfill({
        status: 200, contentType: 'application/json', body: JSON.stringify(orders),
      }),
    },
  });
  await page.goto('/admin/orders');
}

test.describe('reaching the admin desk', () => {
  test('a student is turned away', async ({ page, api }) => {
    await signIn(page);
    await api({ me: studentProfile });

    await page.goto('/admin/orders');

    await expect(page).toHaveURL('/');
  });

  test('an admin sees the orders waiting on them', async ({ page, api }) => {
    await openAdmin(page, api, [order()]);
    await expect(page.getByText('UT-2026-10001')).toBeVisible();
  });
});

test.describe('separating modules from almet', () => {
  // Addressed by tab role: the navbar has its own "Modul" dropdown button.
  const tab = (page: Parameters<typeof signIn>[0], name: string | RegExp) =>
    page.getByRole('tab', { name });

  test('each queue shows only its own work', async ({ page, api }) => {
    await openAdmin(page, api, [
      order({ id: 'o-1', order_number: 'UT-MODUL', order_kind: 'module' }),
      order({ id: 'o-2', order_number: 'UT-ALMET', order_kind: 'merch' }),
    ]);

    await tab(page, /^Modul$/).click();
    await expect(page.getByText('UT-MODUL')).toBeVisible();
    await expect(page.getByText('UT-ALMET')).toHaveCount(0);

    await tab(page, /almet & merch/i).click();
    await expect(page.getByText('UT-ALMET')).toBeVisible();
    await expect(page.getByText('UT-MODUL')).toHaveCount(0);
  });

  test('an order holding both appears in both queues, so neither team loses it', async ({ page, api }) => {
    await openAdmin(page, api, [order({ order_number: 'UT-CAMPURAN', order_kind: 'mixed' })]);

    await tab(page, /^Modul$/).click();
    await expect(page.getByText('UT-CAMPURAN')).toBeVisible();

    await tab(page, /almet & merch/i).click();
    await expect(page.getByText('UT-CAMPURAN')).toBeVisible();
  });

  test('a mixed order is labelled as such', async ({ page, api }) => {
    await openAdmin(page, api, [order({ order_kind: 'mixed' })]);
    await expect(page.getByText('Campuran')).toBeVisible();
  });
});

test.describe('resolving a request item', () => {
  const withPendingRequest = () => order({
    order_items: [item({
      id: 'oi-req', is_request: true, request_status: 'pending',
      unit_price: 0, subtotal: 0, module_code: 'REQ0001',
    })],
  });

  test('a request can be approved without entering a price', async ({ page, api, dialogs }) => {
    await openAdmin(page, api, [withPendingRequest()]);
    await page.route('**/api/orders/admin/*/items/*/request-status', async route => {
      const approved = item({ id: 'oi-req', is_request: true, request_status: 'approved' });
      await route.fulfill({ json: { order: order({ order_items: [approved] }) } });
    });
    await page.getByRole('button', { name: /permintaan pending/i }).click();
    await page.getByRole('button', { name: 'Setujui' }).click();
    await expect(page.getByText('Disetujui')).toBeVisible();
    expect(dialogs.messages[0]).toMatch(/Setujui/);
    await expect(page.getByPlaceholder('Harga...')).toHaveCount(0);
  });

  test('a pending order can be rejected even when the only item is a request', async ({ page, api, dialogs }) => {
    await openAdmin(page, api, [withPendingRequest()]);
    let rejected = false;
    await page.route('**/api/orders/admin/*/reject', async route => {
      rejected = true;
      await route.fulfill({ json: {} });
    });
    await page.getByRole('button', { name: 'Tolak pesanan' }).click();
    await expect.poll(() => rejected).toBe(true);
    expect(dialogs.messages[0]).toContain('UT-2026-10001');
  });

  test('a combined export follows the range on screen and reset restores all months', async ({ page, api }) => {
    await openAdmin(page, api, ['10', '11', '12'].map(month => order({
      id: month, order_number: 'ORDER-' + month, users: { name: 'Student ' + month },
      created_at: '2026-' + month + '-15T00:00:00Z',
    })));
    await page.getByRole('combobox', { name: 'Dari bulan' }).selectOption('2026-12');
    await page.getByRole('combobox', { name: 'Sampai bulan' }).selectOption('2026-11');
    await expect(page.getByText('ORDER-10')).toHaveCount(0);
    await expect(page.getByText('ORDER-11')).toBeVisible();
    await expect(page.getByText('ORDER-12')).toBeVisible();
    const file = page.waitForEvent('download');
    await page.getByRole('button', { name: /Ekspor Excel/ }).click();
    expect((await file).suggestedFilename()).toBe('Permintaan-Modul-2026-11_sd_2026-12.xlsx');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByText('ORDER-10')).toBeVisible();
  });

  test('the Excel export is scoped to the selected month', async ({ page, api }) => {
    await openAdmin(page, api, [order({ users: { name: 'Budi' } }),
      order({ id: 'o-2', order_number: 'UT-2026-10002', created_at: '2026-04-02T05:00:00Z', users: { name: 'Ani' } })]);
    await page.getByRole('combobox', { name: 'Dari bulan' }).selectOption('2026-04');
    const april = page;
    await expect(page.getByText('UT-2026-10001')).toHaveCount(0);
    await expect(april.getByText('UT-2026-10002')).toBeVisible();
    await page.route('**/api/orders/admin/all', route => route.fulfill({ json: [
      order({ id: 'o-2', order_number: 'UT-2026-10002', created_at: '2026-04-02T05:00:00Z',
        users: { name: 'Ani', nim: '001234567' }, status: 'cancelled', status_label: 'Dibatalkan' }),
    ] }));
    const download = page.waitForEvent('download');
    await april.getByRole('button', { name: /Ekspor Excel/ }).click();
    expect((await download).suggestedFilename()).toBe('Permintaan-Modul-2026-04.xlsx');
    await expect(april.getByText('NIM 001234567')).toBeVisible();
    await expect(april.getByText('Dibatalkan')).toBeVisible();
  });

  test('billing can proceed with legacy module requests', async ({ page, api }) => {
    await openAdmin(page, api, [withPendingRequest()]);

    await expect(page.getByRole('button', { name: /tandai billing sudah dikirim/i })).toBeEnabled();
  });

  test('with nothing outstanding, stock can be confirmed', async ({ page, api }) => {
    await openAdmin(page, api, [order()]);

    await expect(page.getByRole('button', { name: /tandai billing sudah dikirim/i })).toBeEnabled();
  });
});

test.describe('confirmations are asked for, and respected', () => {
  test('declining the prompt leaves the order alone', async ({ page, api, dialogs }) => {
    let called = false;
    await signIn(page);
    await api({
      me: adminProfile,
      extra: {
        '**/api/orders/admin/all': route => route.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify([order()]),
        }),
        '**/api/orders/admin/*/confirm-karunika': route => {
          called = true;
          return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
        },
      },
    });
    await page.goto('/admin/orders');

    dialogs.declineNext();
    await page.getByRole('button', { name: /tandai billing sudah dikirim/i }).click();
    await page.waitForTimeout(300);

    expect(called).toBe(false);
    expect(dialogs.messages.length).toBe(1);
  });

  test('accepting it advances the order', async ({ page, api, dialogs }) => {
    let called = false;
    await signIn(page);
    await api({
      me: adminProfile,
      extra: {
        '**/api/orders/admin/all': route => route.fulfill({
          status: 200, contentType: 'application/json', body: JSON.stringify([order()]),
        }),
        '**/api/orders/admin/*/confirm-karunika': route => {
          called = true;
          return route.fulfill({
            status: 200, contentType: 'application/json',
            body: JSON.stringify({ message: 'ok', status: 'awaiting_payment' }),
          });
        },
      },
    });
    await page.goto('/admin/orders');

    await page.getByRole('button', { name: /tandai billing sudah dikirim/i }).click();
    await expect.poll(() => called).toBe(true);
    expect(dialogs.messages[0]).toMatch(/chat pribadi/i);
  });
});

test.describe('what the desk shows about money', () => {
  test('a request awaiting a price shows no amount rather than "Gratis"', async ({ page, api }) => {
    // A zero here means nobody has priced it yet. Showing "Gratis" told admins
    // the item was free and left the order stuck.
    await openAdmin(page, api, [order({
      order_items: [item({
        id: 'oi-req', is_request: true, request_status: 'pending',
        unit_price: 0, subtotal: 0, subtotal_display: 'Gratis',
      })],
    })]);

    await page.getByRole('button', { name: /permintaan pending/i }).click();

    await expect(page.getByText('Menunggu konfirmasi', { exact: true })).toBeVisible();
    await expect(page.getByText('Gratis')).toHaveCount(0);
  });

  test('an almet line is labelled and priced, not left blank', async ({ page, api }) => {
    await openAdmin(page, api, [order({
      order_kind: 'merch',
      order_items: [item({
        item_type: 'merch', module_code: null, module_name: 'Jas Almamater',
        variant_label: 'L', unit_price: 350000, subtotal: 350000,
        subtotal_display: 'Rp 350.000',
      })],
    })]);

    await page.getByRole('button', { name: /detail item/i }).click();

    await expect(page.getByText('Jas Almamater')).toBeVisible();
    await expect(page.getByText('Rp 350.000')).toBeVisible();
  });
});
