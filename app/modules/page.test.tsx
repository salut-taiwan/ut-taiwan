import { describe, expect, test, vi, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import ModulesPage from './page';
import { server } from '@/test/setup/msw';
import { signedInAs, url } from '@/test/msw/handlers';
import { renderPage, screen, waitFor } from '@/test/utils/renderWithProviders';
import * as fx from '@/test/fixtures';

const SEARCH_DEBOUNCE_MS = 400;

async function show({ data = [fx.moduleSummary()], total = 1 } = {}) {
  server.use(http.get(url('/modules'), () => HttpResponse.json({ data, total })));
  renderPage(<ModulesPage />);
  await screen.findByRole('heading', { name: 'Semua Modul' });
}

const searchBox = () => screen.getByPlaceholderText(/Cari kode atau nama modul/);

afterEach(() => vi.useRealTimers());

describe('browsing the catalogue', () => {
  test('modules are listed with their code and billing source', async () => {
    await show();

    expect(await screen.findByText('MKDU4109')).toBeInTheDocument();
    expect(screen.queryByText('NT$1,700')).not.toBeInTheDocument();
    expect(screen.getByText(/Permintaan modul · Billing dari pusat/)).toBeInTheDocument();
  });

  test('an empty catalogue says so', async () => {
    await show({ data: [], total: 0 });

    expect(await screen.findByRole('heading', { name: 'Belum ada modul tersedia' })).toBeInTheDocument();
  });

  test('a module with no price is not shown as free', async () => {
    // The whole "gratis" bug family started here.
    await show({
      data: [
        fx.moduleSummary({ price_student: null, price_student_display: null } as never),
      ],
    });

    expect(await screen.findByText(/Billing dari pusat/)).toBeInTheDocument();
    expect(screen.queryByText(/Gratis/)).not.toBeInTheDocument();
  });

  test('a failure to load is reported and can be retried', async () => {
    let attempts = 0;
    server.use(
      http.get(url('/modules'), () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.error()
          : HttpResponse.json({ data: [fx.moduleSummary()], total: 1 });
      }),
    );
    renderPage(<ModulesPage />);
    await screen.findByRole('button', { name: 'Coba lagi' });

    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));

    expect(await screen.findByText('MKDU4109')).toBeInTheDocument();
  });
});

describe('searching', () => {
  test('a query of one character does not search', async () => {
    // Every keystroke would otherwise scan the whole catalogue.
    let searched = false;
    server.use(
      http.get(url('/modules/search'), () => {
        searched = true;
        return HttpResponse.json([]);
      }),
    );
    await show();

    await userEvent.type(searchBox(), 'b');

    await new Promise((r) => setTimeout(r, SEARCH_DEBOUNCE_MS + 100));
    expect(searched).toBe(false);
  });

  test('a real query returns matches', async () => {
    server.use(
      http.get(url('/modules/search'), () =>
        HttpResponse.json([fx.moduleSummary({ id: 'm-9', tbo_code: 'ESPA4122', name: 'Matematika' })]),
      ),
    );
    await show();

    await userEvent.type(searchBox(), 'matematika');

    expect(await screen.findByText('ESPA4122', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  test('a search matching nothing says so rather than showing the full list', async () => {
    server.use(http.get(url('/modules/search'), () => HttpResponse.json([])));
    await show();

    await userEvent.type(searchBox(), 'xyzzy');

    expect(
      await screen.findByRole('heading', { name: 'Modul tidak ditemukan' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  test('clearing the box brings the full list back', async () => {
    server.use(http.get(url('/modules/search'), () => HttpResponse.json([])));
    await show();
    await userEvent.type(searchBox(), 'xyzzy');
    await screen.findByRole('heading', { name: 'Modul tidak ditemukan' }, { timeout: 3000 });

    await userEvent.clear(searchBox());

    expect(await screen.findByText('MKDU4109')).toBeInTheDocument();
  });

  test('a network failure is distinct from a missing book', async () => {
    server.use(http.get(url('/modules/search'), () => HttpResponse.error()));
    await show();

    await userEvent.type(searchBox(), 'matematika');

    expect(
      await screen.findByRole('heading', { name: 'Pencarian gagal' }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });
});

describe('paging through the catalogue', () => {
  test('a single page of results offers no paging', async () => {
    await show({ total: 1 });

    expect(screen.queryByRole('button', { name: 'Selanjutnya' })).not.toBeInTheDocument();
  });

  test('a large catalogue can be paged', async () => {
    const seen: string[] = [];
    server.use(
      http.get(url('/modules'), ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('page') ?? '');
        return HttpResponse.json({ data: [fx.moduleSummary()], total: 200 });
      }),
    );
    renderPage(<ModulesPage />);
    await screen.findByText('MKDU4109');

    await userEvent.click(screen.getByRole('button', { name: 'Selanjutnya' }));

    await waitFor(() => expect(seen).toContain('2'));
  });
});

describe('manual book requests', () => {
  test('a signed-in student can complete a missing book and review it in the cart', async () => {
    server.use(http.get(url('/modules/search'), () => HttpResponse.json([])));
  server.use(signedInAs(fx.profile({ is_salut_active: true })));
    renderPage(<ModulesPage />, { as: 'student' });
    await userEvent.type(searchBox(), 'd1004');
    const open = () => screen.findByRole('button', { name: /Isi data modul di sini/ }, { timeout: 4000 });
    await userEvent.click(await open());
    await userEvent.click(screen.getByRole('button', { name: 'Batal' }));
    await userEvent.click(await open());
    const code = screen.getByLabelText('Kode modul');
    expect(code).toHaveValue('D1004');
    const add = screen.getByRole('button', { name: 'Tambah ke Keranjang' });
    expect(add).toBeDisabled();
    await userEvent.clear(code);
    await userEvent.type(screen.getByLabelText('Nama modul'), 'Buku D');
    expect(add).toBeDisabled();
    await userEvent.type(code, 'd1004');
    await userEvent.click(add);
    expect(screen.getByRole('link', { name: 'Lihat Keranjang' })).toHaveAttribute('href', '/cart');
    expect(screen.getByText(/D1004 sudah masuk/)).toBeVisible();
  });

  test('a nonmember sees activation instead of manual ordering', async () => {
    server.use(http.get(url('/modules/search'), () => HttpResponse.json([])));
    renderPage(<ModulesPage />, { as: 'student' });
    await userEvent.type(searchBox(), 'abc123');
    await screen.findByRole('heading', { name: 'Modul tidak ditemukan' }, { timeout: 4000 });
    expect(screen.getByRole('link', { name: /Aktifkan SALUT/ })).toHaveAttribute('href', '/salut');
  });
});
