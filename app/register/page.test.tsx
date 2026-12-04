import { describe, expect, test } from 'vitest';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import RegisterPage from './page';
import { server } from '@/test/setup/msw';
import { url } from '@/test/msw/handlers';
import { renderPage, screen, waitFor } from '@/test/utils/renderWithProviders';

const programs = [{ id: 'pr-1', code: 'S1SI', name: 'Sistem Informasi', faculty_id: 'f-1' }];
// display_label is what the select renders — config/banks.js composes it.
const ntdBanks = [{ code: '822', name: 'CTBC Bank', display_label: '822 - CTBC Bank' }];
const idrBanks = [{ code: 'BCA', name: 'Bank Central Asia', display_label: 'BCA - Bank Central Asia' }];

async function show({ ntdAvailable = true } = {}) {
  server.use(
    http.get(url('/catalog/programs'), () => HttpResponse.json(programs)),
    http.get(url('/config/banks'), ({ request }) => {
      const currency = new URL(request.url).searchParams.get('currency');
      if (currency === 'NTD' && !ntdAvailable) return HttpResponse.error();
      return HttpResponse.json({
        currency,
        banks: currency === 'NTD' ? ntdBanks : idrBanks,
      });
    }),
  );
  renderPage(<RegisterPage />);
  await screen.findByRole('heading', { name: 'Daftar Akun' });
}

/** Fills every field the browser marks required, by input name. */
async function fillForm(currency: 'NTD' | 'IDR' | null = 'NTD') {
  const values: Record<string, string> = {
    name: 'Budi Santoso',
    email: 'budi@example.com',
    nim: '041234567',
    phone: '+6281234567890',
    phone_taiwan: '0912345678',
    almamater_size: 'Ukuran khusus 2XL',
    password: 'rahasia123',
    confirmPassword: 'rahasia123',
    birth_place: 'Jakarta',
    birth_date: '2000-01-01',
    address_zh_city: '台北市',
    address_zh_district: '信義區',
    address_zh_road: '信義路五段',
    address_zh_number: '7號',
    postal_code: '110',
  };
  for (const [name, value] of Object.entries(values)) {
    const field = document.querySelector(`[name="${name}"]`) as HTMLInputElement | null;
    if (!field) continue;
    await userEvent.clear(field);
    await userEvent.type(field, value);
  }
  for (const name of ['program_id', 'current_semester']) {
    const select = document.querySelector(`[name="${name}"]`) as HTMLSelectElement | null;
    if (select && select.options.length > 1) {
      await userEvent.selectOptions(select, select.options[1].value);
    }
  }
  if (currency === 'NTD') {
    await userEvent.selectOptions(screen.getByLabelText('Bank', { selector: '#register-bank-ntd' }), '822');
    await userEvent.type(screen.getByPlaceholderText('Nomor rekening NTD'), '0012345678');
  }
  if (currency === 'IDR') {
    await userEvent.selectOptions(screen.getByLabelText('Bank', { selector: '#register-bank-idr' }), 'BCA');
    await userEvent.type(screen.getByPlaceholderText('Nomor rekening IDR'), '0012345678');
  }
}

describe('the registration form', () => {
  test('it offers the programmes the backend knows about', async () => {
    await show();

    expect(await screen.findByRole('option', { name: /Sistem Informasi/ })).toBeInTheDocument();
  });

  test('a WhatsApp number is asked for', async () => {
    // Admins cannot add a new member to the SALUT group without one, which is
    // why this field exists at all.
    await show();

    expect(screen.getByLabelText(/Nomor WhatsApp Aktif/)).toBeInTheDocument();
  });

  test('the WhatsApp number is required, not optional', async () => {
    await show();

    expect(screen.getByLabelText(/Nomor WhatsApp Aktif/)).toBeRequired();
  });

  test('the bank lists come from the backend rather than being hard-coded', async () => {
    await show();

    expect(await screen.findByRole('option', { name: /CTBC Bank/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Bank Central Asia/ })).toBeInTheDocument();
  });

  test('a catalogue failure is explained and can be retried without losing entered data', async () => {
    server.use(
      http.get(url('/catalog/programs'), () => HttpResponse.error()),
      http.get(url('/config/banks'), () => HttpResponse.error()),
    );
    renderPage(<RegisterPage />);

    expect(await screen.findByRole('status')).toHaveTextContent('Daftar program studi belum dapat dimuat.');
    expect(screen.getByRole('button', { name: 'Daftar Sekarang' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Nama Lengkap/), 'Nama Dipertahankan');
    server.use(
      http.get(url('/catalog/programs'), () => HttpResponse.json(programs)),
      http.get(url('/config/banks'), () => HttpResponse.json({ banks: idrBanks })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByRole('option', { name: /Sistem Informasi/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nama Lengkap/)).toHaveValue('Nama Dipertahankan');
  });
});

describe('submitting it', () => {
  test('a successful registration tells the student to check their email', async () => {
    await show();
    server.use(http.post(url('/auth/register'), () => HttpResponse.json({ message: 'ok' })));
    await fillForm();

    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));

    expect(
      await screen.findByRole('heading', { name: 'Cek Email Anda' }),
    ).toBeInTheDocument();
  });

  test('a recovered profile directs the student to sign in', async () => {
    await show();
    server.use(http.post(url('/auth/register'), () => HttpResponse.json({ recovered: true })));
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));
    expect(await screen.findByRole('heading', { name: 'Akun berhasil dipulihkan' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kembali ke Halaman Masuk' })).toHaveAttribute('href', '/login');
  });

  test('a rejected registration says why and keeps the form', async () => {
    await show();
    server.use(
      http.post(url('/auth/register'), () =>
        HttpResponse.json({ error: 'Email sudah terdaftar' }, { status: 409 }),
      ),
    );
    await fillForm();

    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));

    expect(await screen.findByText(/sudah terdaftar/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Daftar Akun' })).toBeInTheDocument();
  });

  test('an existing account error provides a link to sign in', async () => {
    await show();
    server.use(http.post(url('/auth/register'), () => HttpResponse.json({
      code: 'ACCOUNT_ALREADY_REGISTERED', error: 'Email sudah terdaftar. Silakan login atau periksa email verifikasi.',
    }, { status: 409 })));
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: 'Daftar Sekarang' }));
    expect(await screen.findByRole('link', { name: 'Buka halaman masuk' })).toHaveAttribute('href', '/login');
  });

  test('a pasted address in the postcode field is rejected without altering it or submitting', async () => {
    let sent = false;
    await show();
    server.use(http.post(url('/auth/register'), () => { sent = true; return HttpResponse.json({}); }));
    await fillForm();
    const postalCode = screen.getByRole('textbox', { name: /Kode pos/ });
    await userEvent.clear(postalCode);
    await userEvent.type(postalCode, '106 Taipei City');
    await userEvent.click(screen.getByRole('button', { name: 'Daftar Sekarang' }));
    expect(postalCode).toHaveAccessibleDescription(/kode pos saja/i);
    expect(postalCode).toHaveValue('106 Taipei City');
    expect(postalCode).toHaveFocus();
    expect(sent).toBe(false);
  });

  test('the address is sent as separate Mandarin fields', async () => {
    let body: Record<string, unknown> | undefined;
    await show();
    server.use(
      http.post(url('/auth/register'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await fillForm();

    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));

    await waitFor(() => expect(body).toBeDefined());
    for (const field of [
      'address_zh_city',
      'address_zh_district',
      'address_zh_road',
      'address_zh_number',
    ]) {
      expect(body).toHaveProperty(field);
    }
  });

  test('the semester is sent as a number, not the string the select holds', async () => {
    // The backend validates 1..9 as an integer; "3" would fail that check.
    let body: Record<string, unknown> | undefined;
    await show();
    server.use(
      http.post(url('/auth/register'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await fillForm();

    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));

    await waitFor(() => expect(body).toBeDefined());
    expect(typeof body!.current_semester).toBe('number');
  });

  test('an empty optional bank field is omitted rather than sent blank', async () => {
    // One complete bank account is required; the other currency is optional.
    let body: Record<string, unknown> | undefined;
    await show();
    server.use(
      http.post(url('/auth/register'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await fillForm();

    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));

    await waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({ bank_ntd_code: '822', bank_ntd_account: '0012345678' });
    expect(body).not.toHaveProperty('bank_idr_account');
  });

  test('an IDR account alone is sufficient even when the NTD list cannot load', async () => {
    let body: Record<string, unknown> | undefined;
    await show({ ntdAvailable: false });
    server.use(
      http.post(url('/auth/register'), async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Daftar bank Taiwan belum dapat dimuat.');
    await fillForm('IDR');
    await userEvent.click(screen.getByRole('button', { name: 'Daftar Sekarang' }));
    await waitFor(() => expect(body).toMatchObject({ bank_idr_name: 'BCA', bank_idr_account: '0012345678' }));
    expect(body).not.toHaveProperty('bank_ntd_code');
  });

  test('a missing bank account is explained before submitting to the backend', async () => {
    let sent = false;
    await show();
    server.use(http.post(url('/auth/register'), () => { sent = true; return HttpResponse.json({}); }));
    await fillForm(null);
    await userEvent.click(screen.getByRole('button', { name: 'Daftar Sekarang' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/pilih bank dan isi nomor rekening/i);
    expect(sent).toBe(false);
  });
});

describe('Taiwan contact and free-text almamater size', () => {
  test('both new fields are required text inputs', async () => {
    await show();
    expect(screen.getByLabelText(/Nomor Taiwan Aktif/)).toBeRequired();
    expect(screen.getByLabelText(/Ukuran Almamater/)).toBeRequired();
    expect(screen.getByLabelText(/Ukuran Almamater/).tagName).toBe('INPUT');
    expect(screen.getByLabelText(/Ukuran Almamater/)).toHaveAttribute('maxlength', '30');
  });

  test('the introduction invites the student to connect with SALUT services', async () => {
    await show();
    expect(screen.getByText('Bersama SALUT Taiwan')).toBeInTheDocument();
    expect(screen.getByText(/Setiap perjalanan studi dimulai dari satu langkah/)).toBeInTheDocument();
    expect(screen.queryByText(/hingga keanggotaan SALUT/)).not.toBeInTheDocument();
  });

  test('submitting keeps WhatsApp separate and sends the normalized Taiwan phone and free-text size', async () => {
    let body: Record<string, unknown> | undefined;
    await show();
    server.use(http.post(url('/auth/register'), async ({ request }) => {
      body = await request.json() as Record<string, unknown>;
      return HttpResponse.json({ message: 'ok' });
    }));
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));
    await waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      profile_fields_version: 1,
      phone: '+6281234567890',
      phone_taiwan: '+886912345678',
      almamater_size: 'Ukuran khusus 2XL',
    });
  });

  test('an invalid Taiwan number prevents registration and explains how to correct it', async () => {
    let sent = false;
    await show();
    server.use(http.post(url('/auth/register'), () => { sent = true; return HttpResponse.json({}); }));
    await fillForm();
    const field = screen.getByLabelText(/Nomor Taiwan Aktif/);
    await userEvent.clear(field);
    await userEvent.type(field, '+6281234567890');
    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/nomor seluler Taiwan/);
    expect(sent).toBe(false);
  });

  test('mismatched passwords cannot create an account', async () => {
    let sent = false;
    await show();
    server.use(http.post(url('/auth/register'), () => { sent = true; return HttpResponse.json({}); }));
    await fillForm();
    await userEvent.type(screen.getByLabelText('Konfirmasi Password *'), 'x');
    await userEvent.click(screen.getByRole('button', { name: /Daftar/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Konfirmasi password belum sesuai/);
    expect(sent).toBe(false);
  });

  test('an older backend cannot silently discard the new registration fields', async () => {
    server.use(http.get(url('/config/registration'), () => HttpResponse.json({}, { status: 404 })));
    await show();
    expect(await screen.findByRole('status')).toHaveTextContent(/Pendaftaran sedang diperbarui/);
    expect(screen.getByRole('button', { name: 'Daftar Sekarang' })).toBeDisabled();
  });

  test('a database outage displays the support reference without submitting the form', async () => {
    server.use(http.get(url('/config/registration'), () => HttpResponse.json({
      error: 'Pendaftaran sementara belum dapat diproses.', code: 'REGISTRATION_STORAGE_UNAVAILABLE',
      reference: 'f61c6a58-3c3c-4037-9d84-d1fe72f1f089',
    }, { status: 503 })));
    await show();
    expect(await screen.findByRole('status')).toHaveTextContent('f61c6a58-3c3c-4037-9d84-d1fe72f1f089');
    expect(screen.getByRole('button', { name: 'Daftar Sekarang' })).toBeDisabled();
  });

  test('configuration can be retried without losing typed details', async () => {
    server.use(http.get(url('/config/registration'), () => HttpResponse.json({}, { status: 503 })));
    await show();
    await screen.findByRole('status');
    await userEvent.type(screen.getByLabelText(/Nama Lengkap/), 'Nama Dipertahankan');
    server.use(http.get(url('/config/registration'), () => HttpResponse.json({
      profile_fields_version: 1, required_fields: ['phone_taiwan', 'almamater_size'], almamater_size_max_length: 30,
    })));
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Daftar Sekarang' })).toBeEnabled());
    expect(screen.getByLabelText(/Nama Lengkap/)).toHaveValue('Nama Dipertahankan');
  });
});
