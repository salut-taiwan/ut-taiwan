import { test, expect } from '../fixtures';
import {
  emptyCart, modulePriced, moduleUnpriced, moduleOutOfStock, studentProfile, signIn,
} from '../support/apiStubs';

// What someone can do before they have an account, and what the catalogue
// promises them about price and availability.

test.describe('a visitor without an account', () => {
  test('old package links lead to the module catalogue', async ({ page, api }) => {
    await api({ modules: [modulePriced] });
    await page.goto('/packages');
    await expect(page).toHaveURL(/\/modules$/);
    await expect(page.getByRole('heading', { name: 'Semua Modul' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Katalog Kurikulum UT' })).toHaveAttribute('href', 'https://www.ut.ac.id/katalog/');
    await expect(page.getByText('Paket Modul')).toHaveCount(0);
  });

  test('can browse the module catalogue', async ({ page, api }) => {
    await api({ modules: [modulePriced] });

    await page.goto('/modules');

    await expect(page.getByText('MKDU4109')).toBeVisible();
    await expect(page.getByText('Rp 50.000')).toHaveCount(0);
    await expect(page.getByText(/Permintaan modul · Billing dari pusat/)).toBeVisible();
  });

  test('is sent to log in when they try to add something to a cart', async ({ page, api }) => {
    await api({ modules: [modulePriced] });
    await page.goto('/modules');

    await page.getByRole('button', { name: /tambah ke keranjang/i }).first().click();

    await expect(page).toHaveURL(/\/login\?redirect=/);
    expect(new URL(page.url()).searchParams.get('redirect')).toBe('/modules/mod-priced');
  });

  test('is asked to log in before reaching the cart', async ({ page, api }) => {
    await api();
    await page.goto('/cart');
    await expect(page).toHaveURL(/\/login/);
  });

  test('sees the membership fee in the currency they will actually transfer', async ({ page, api }) => {
    await api();

    await page.goto('/salut');

    await expect(page.locator('.fee-card')).toContainText('1.700');
    await expect(page.locator('.fee-card')).toContainText('Satu kali selama masa perkuliahan');
  });

  test('cannot see the QRIS or a bank account on the public SALUT page', async ({ page, api }) => {
    // Students were transferring without logging in or filing an application,
    // which left the payment untraceable. Payment details now live behind the
    // login on the application page.
    await api();

    await page.goto('/salut');

    await expect(page.getByRole('img', { name: /qris/i })).toHaveCount(0);
    await expect(page.getByText('2950211345')).toHaveCount(0);
    await expect(page.locator('#payment-dialog')).not.toBeVisible();
    await expect(page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true})).toHaveAttribute('aria-busy','false');
    await page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true}).click();
    await expect(page.locator('#payment-feedback-dialog')).toBeVisible();
    await expect(page.getByRole('link',{name:'Masuk untuk melanjutkan'})).toBeVisible();
  });

  test('is told where to go to pay', async ({ page, api }) => {
    await api();
    await page.goto('/salut');
    await expect(page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true})).toHaveAttribute('aria-busy','false');
    await page.getByRole('button',{name:'Konfirmasi Pembayaran',exact:true}).click();
    await expect(page.getByRole('link',{name:'Masuk untuk melanjutkan'})).toHaveAttribute('href','/login?redirect=%2Fsalut%3Fconfirm%3D1');
  });
});

test.describe('the catalogue is honest about price and stock', () => {
  test('a module with no price yet is not offered as free', async ({ page, api }) => {
    // A zero price means nobody has entered one, not that the book costs
    // nothing. Showing "Gratis" here would promise something we cannot honour.
    await api({ modules: [moduleUnpriced] });

    await page.goto('/modules');

    await expect(page.getByText(/Permintaan modul · Billing dari pusat/)).toBeVisible();
    await expect(page.getByText('Gratis')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tambah ke Keranjang' })).toBeVisible();
  });

  test('an out-of-stock module can be requested without seeing a price', async ({ page, api }) => {
    await api({ modules: [moduleOutOfStock] });

    await page.goto('/modules');

    await expect(page.getByText(/Permintaan modul/)).toBeVisible();
    await expect(page.getByText('Rp 50.000')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tambah ke Keranjang' })).toBeVisible();
  });

  test('a priced, in-stock module can be bought outright', async ({ page, api }) => {
    await api({ modules: [modulePriced] });

    await page.goto('/modules');

    await expect(page.getByRole('button', { name: 'Tambah ke Keranjang' })).toBeVisible();
  });
});

test.describe('signing in', () => {
  test('a wrong password is reported without ending anyone\'s session', async ({ page, api }) => {
    await api({
      extra: {
        '**/api/auth/login': route => route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Email atau password salah' }),
        }),
      },
    });

    await page.goto('/login');
    await page.getByLabel(/email/i).fill('budi@example.com');
    // Scoped to the textbox: the show/hide toggle also matches "password".
    await page.getByRole('textbox', { name: /password/i }).fill('salah');
    await page.getByRole('button', { name: /masuk/i }).click();

    await expect(page.getByText('Email atau password salah')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('guests can access registration and login directly on mobile', async ({ page, api }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await api();
    await page.goto('/');
    const actions = page.getByRole('group', { name: 'Akses akun' });
    for (const [name, href] of [['Daftar Akun', '/register'], ['Login', '/login']]) {
      const link = actions.getByRole('link', { name, exact: true });
      await expect(link).toBeInViewport();
      await expect(link).toHaveAttribute('href', href);
    }
    await actions.getByRole('link', { name: 'Login' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a signed-in student is greeted by name', async ({ page, api }) => {
    await signIn(page);
    await api({ me: studentProfile });

    await page.goto('/');

    await expect(page.getByText('BS')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Akses akun' })).toHaveCount(0);
  });
});

test('a missing book requires a title and survives a reload through checkout', async ({ page, api }) => {
  await signIn(page);
  await api({ me: studentProfile });
  await page.goto('/modules');
  await page.getByPlaceholder(/Cari kode atau nama modul/).fill('test9999');
  await page.getByRole('button', { name: /Isi data modul di sini/ }).click();
  await expect(page.getByLabel('Kode modul', { exact: true })).toHaveValue('TEST9999');
  const add = page.getByRole('button', { name: 'Tambah ke Keranjang' });
  await expect(add).toBeDisabled();
  await page.getByLabel('Nama modul', { exact: true }).fill('Buku pengujian');
  await add.click();
  await page.getByRole('link', { name: 'Lihat Keranjang' }).click();
  await expect(page.getByText('Buku pengujian')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Buku pengujian')).toBeVisible();
  await page.goto('/checkout');
  await expect(page.getByText(/TEST9999 Buku pengujian/)).toBeVisible();
  await page.getByRole('button', { name: 'Hapus TEST9999' }).click();
  await expect(page.getByText(/Tambahkan modul ke keranjang sebelum checkout/)).toBeVisible();
});

test('a different edition can be added alongside three catalogue books', async ({ page, api }) => {
  await signIn(page);
  const items = ['A1001','B1002','C1003'].map(code => ({
    id: code, itemType: 'module', moduleName: 'Buku ' + code[0], tboCode: code, quantity: 1,
  }));
  await api({ me: studentProfile, cart: { ...emptyCart, items, itemCount: 3 } });
  await page.route('**/api/modules/search**', route => route.fulfill({ json: [modulePriced] }));
  await page.goto('/modules');
  await page.getByPlaceholder(/Cari kode atau nama modul/).fill('D1004');
  await expect(page.getByText('MKDU4109')).toBeVisible();
  await page.getByRole('button', { name: /Isi data modul di sini/ }).click();
  await page.getByLabel('Nama modul', { exact: true }).fill('Buku D');
  await page.locator('form').getByRole('button', { name: 'Tambah ke Keranjang' }).click();
  await page.getByRole('link', { name: 'Lihat Keranjang' }).click();
  for (const letter of 'ABCD') await expect(page.getByText('Buku ' + letter, { exact: true })).toBeVisible();
  await page.goto('/checkout');
  for (const code of ['A1001','B1002','C1003','D1004']) await expect(page.getByText(new RegExp(code + ' Buku'))).toBeVisible();
});
