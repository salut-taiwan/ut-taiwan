import { describe, expect, test, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import AdminOrdersPage from './page';
import { server } from '@/test/setup/msw';
import { signedInAs, url } from '@/test/msw/handlers';
import { push } from '@/test/utils/routerMock';
import { renderPage, screen, waitFor } from '@/test/utils/renderWithProviders';
import * as fx from '@/test/fixtures';
import type { OrderDTO } from '@/types';

async function show(orders: OrderDTO[] = [fx.order()]) {
  server.use(
    signedInAs(fx.adminProfile()),
    http.get(url('/orders/admin/all'), () => HttpResponse.json(orders)),
  );
  renderPage(<AdminOrdersPage />, { as: 'admin' });
  if (orders.length > 0) await screen.findByText(orders[0].order_number);
}

/**
 * Expands the first order row so its per-item controls are reachable. The
 * trigger is labelled by what the row contains — "N permintaan pending",
 * "Dokumen" or "Detail Item" — so match on the disclosure arrow instead.
 */
async function expandFirstRow() {
  const trigger = screen
    .getAllByRole('button')
    .find((b) => (b.textContent ?? '').includes('▼'));
  if (trigger) await userEvent.click(trigger);
}

describe('who may see the order queue', () => {
  test('a student is turned away', async () => {
    server.use(signedInAs(fx.profile()));

    renderPage(<AdminOrdersPage />, { as: 'student' });

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
  });

  test('an admin sees the orders', async () => {
    await show();

    expect(screen.getByText('UT-2026-0001')).toBeInTheDocument();
  });
});

describe('splitting jackets from modules', () => {
  // Almet and modul are handled by different people on different timelines, so
  // the queue is filtered by what an order contains.
  const moduleOrder = fx.order({ id: 'o-1', order_number: 'UT-2026-0001', order_kind: 'module' });
  const merchOrder = fx.order({ id: 'o-2', order_number: 'UT-2026-0002', order_kind: 'merch' });
  const mixedOrder = fx.order({ id: 'o-3', order_number: 'UT-2026-0003', order_kind: 'mixed' });

  test('all three tabs are offered', async () => {
    await show([moduleOrder]);

    expect(screen.getByRole('tab', { name: /Semua/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Modul/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Almet/ })).toBeInTheDocument();
  });

  test('the module queue hides jacket-only orders', async () => {
    await show([moduleOrder, merchOrder]);

    await userEvent.click(screen.getByRole('tab', { name: /^Modul/ }));

    expect(screen.getByText('UT-2026-0001')).toBeInTheDocument();
    expect(screen.queryByText('UT-2026-0002')).not.toBeInTheDocument();
  });

  test('the jacket queue hides module-only orders', async () => {
    await show([moduleOrder, merchOrder]);

    await userEvent.click(screen.getByRole('tab', { name: /Almet/ }));

    expect(screen.getByText('UT-2026-0002')).toBeInTheDocument();
    expect(screen.queryByText('UT-2026-0001')).not.toBeInTheDocument();
  });

  test('an order containing both appears in both queues', async () => {
    // Neither team should have to look in the other's list to find it.
    await show([mixedOrder]);

    await userEvent.click(screen.getByRole('tab', { name: /^Modul/ }));
    expect(screen.getByText('UT-2026-0003')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Almet/ }));
    expect(screen.getByText('UT-2026-0003')).toBeInTheDocument();
  });
});

describe('monthly module queue', () => {
  test('rejecting refreshes the queue with the cancelled order', async () => {
    const pending = fx.order({ status: 'pending' });
    await show([pending]);
    server.use(
      http.post(url('/orders/admin/:id/reject'), () => HttpResponse.json({})),
      http.get(url('/orders/admin/all'), () => HttpResponse.json([{ ...pending, status: 'cancelled', status_label: 'Dibatalkan' }])),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tolak pesanan' }));
    expect(await screen.findByText('Dibatalkan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tolak pesanan' })).not.toBeInTheDocument();
  });

  test('new orders are shown for review before exporting', async () => {
    const first = fx.order({ status: 'pending' });
    await show([first]);
    server.use(http.get(url('/orders/admin/all'), () => HttpResponse.json([first, { ...first, id: 'new', order_number: 'NEW' }])));
    await userEvent.click(screen.getByRole('button', { name: /Ekspor Excel/ }));
    expect(await screen.findByText(/Ada pesanan baru/)).toBeVisible();
    expect(screen.getByText('NEW')).toBeVisible();
  });

  test('an empty refreshed month explains why there is no file', async () => {
    await show([fx.order({ status: 'pending' })]);
    server.use(http.get(url('/orders/admin/all'), () => HttpResponse.json([])));
    await userEvent.click(screen.getByRole('button', { name: /Ekspor Excel/ }));
    expect(await screen.findByText(/Tidak ada modul pada periode ini/)).toBeInTheDocument();
  });
});

describe('moving an order along', () => {
  // The status matrix: which action each state offers, and nothing else.
  const at = (status: string) => [fx.order({ status: status as never })];

  test('a pending order offers billing and rejection', async () => {
    await show(at('pending'));
    expect(screen.getByRole('button', { name: 'Tolak pesanan' })).toBeInTheDocument();
    await expandFirstRow();

    expect(screen.getByRole('button', { name: 'Tandai billing sudah dikirim' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proses' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim' })).not.toBeInTheDocument();
  });

  test('an order awaiting proof cannot be marked paid', async () => {
    await show(at('awaiting_payment'));
    await expandFirstRow();

    expect(screen.queryByRole('button', { name: 'Konfirmasi Bayar' })).not.toBeInTheDocument();
  });

  test('a paid order can be processed or shipped', async () => {
    await show(at('paid'));
    await expandFirstRow();

    expect(screen.getByRole('button', { name: 'Proses' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Terima' })).not.toBeInTheDocument();
  });

  test('an order being processed can only be shipped', async () => {
    await show(at('processing'));
    await expandFirstRow();

    expect(screen.getByRole('button', { name: 'Kirim' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proses' })).not.toBeInTheDocument();
  });

  test('a shipped order can only be marked received', async () => {
    await show(at('shipped'));
    await expandFirstRow();

    expect(screen.getByRole('button', { name: 'Terima' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim' })).not.toBeInTheDocument();
  });

  test('a delivered order offers no further transitions', async () => {
    await show(at('delivered'));
    await expandFirstRow();

    for (const name of ['Proses', 'Kirim', 'Terima', 'Konfirmasi Bayar']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  test('a cancelled order offers none either', async () => {
    await show(at('cancelled'));
    await expandFirstRow();

    for (const name of ['Proses', 'Kirim', 'Terima', 'Tandai billing sudah dikirim']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  test('shipping sends the new status and updates the row', async () => {
    await show(at('paid'));
    let body: { status?: string } | undefined;
    server.use(
      http.patch(url('/orders/admin/:id/status'), async ({ request }) => {
        body = (await request.json()) as { status?: string };
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Kirim' }));

    await waitFor(() => expect(body?.status).toBe('shipped'));
    // The row moves on without a refetch, so "Kirim" is gone.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Kirim' })).not.toBeInTheDocument(),
    );
  });

  test('every transition asks first', async () => {
    vi.mocked(globalThis.confirm).mockReturnValue(false);
    await show(at('paid'));
    let called = false;
    server.use(
      http.patch(url('/orders/admin/:id/status'), () => {
        called = true;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Kirim' }));

    expect(called).toBe(false);
    vi.mocked(globalThis.confirm).mockReturnValue(true);
  });

  test('a refused transition is reported and the row stays put', async () => {
    await show(at('paid'));
    server.use(
      http.patch(url('/orders/admin/:id/status'), () =>
        HttpResponse.json({ error: 'Transisi status tidak valid' }, { status: 409 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Kirim' }));

    expect(await screen.findByText(/tidak valid/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirim' })).toBeInTheDocument();
  });
});

describe('confirming Karunika stock', () => {
  test('it asks whether the official bill has been sent by chat', async () => {
    // Doing this by accident tells a student to pay for stock nobody checked.
    vi.mocked(globalThis.confirm).mockReturnValue(false);
    await show([fx.order({ status: 'pending' })]);
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Tandai billing sudah dikirim' }));

    expect(vi.mocked(globalThis.confirm)).toHaveBeenCalledWith(
      expect.stringMatching(/chat pribadi/),
    );
    vi.mocked(globalThis.confirm).mockReturnValue(true);
  });

  test('confirming moves the order to awaiting payment', async () => {
    await show([fx.order({ status: 'pending' })]);
    let confirmed = false;
    server.use(
      http.post(url('/orders/admin/:id/confirm-karunika'), () => {
        confirmed = true;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Tandai billing sudah dikirim' }));

    await waitFor(() => expect(confirmed).toBe(true));
    expect(screen.queryByRole('button', { name: 'Tandai billing sudah dikirim' })).not.toBeInTheDocument();
  });

  test('a failure is reported rather than moving the order on', async () => {
    await show([fx.order({ status: 'pending' })]);
    server.use(
      http.post(url('/orders/admin/:id/confirm-karunika'), () =>
        HttpResponse.json({ error: 'Stok belum tersedia' }, { status: 409 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Tandai billing sudah dikirim' }));

    expect(await screen.findByText(/Stok belum tersedia/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tandai billing sudah dikirim' })).toBeInTheDocument();
  });
});

describe('confirming a payment', () => {
  const awaiting = () => [fx.order({ status: 'awaiting_payment', payments: [fx.payment({ proof_path: 'proof.pdf' })] })];

  test('it asks first', async () => {
    vi.mocked(globalThis.confirm).mockReturnValue(false);
    await show(awaiting());
    let confirmed = false;
    server.use(
      http.post(url('/payments/:orderId/confirm'), () => {
        confirmed = true;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Konfirmasi Bayar' }));

    expect(confirmed).toBe(false);
    vi.mocked(globalThis.confirm).mockReturnValue(true);
  });

  test('confirming marks the order paid and says so', async () => {
    await show(awaiting());
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Konfirmasi Bayar' }));

    expect(await screen.findByText('Pembayaran dikonfirmasi')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Proses' })).toBeInTheDocument();
  });

  test('a double confirmation is reported rather than silently ignored', async () => {
    await show(awaiting());
    server.use(
      http.post(url('/payments/:orderId/confirm'), () =>
        HttpResponse.json({ error: 'Pembayaran sudah dikonfirmasi' }, { status: 409 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Konfirmasi Bayar' }));

    expect(await screen.findByText(/sudah dikonfirmasi/)).toBeInTheDocument();
  });
});

describe('the Karunika invoice', () => {
  const invoiceInput = () =>
    document.querySelector('input[type="file"]') as HTMLInputElement | null;
  const file = () => new File(['pdf'], 'invoice.pdf', { type: 'application/pdf' });

  test('an admin can upload one', async () => {
    await show([fx.order({ status: 'awaiting_payment' })]);
    let uploaded = false;
    server.use(
      http.post(url('/payments/:orderId/invoice'), () => {
        uploaded = true;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    await userEvent.upload(invoiceInput()!, file());

    await waitFor(() => expect(uploaded).toBe(true));
  });

  test('once uploaded the row offers to view it instead', async () => {
    await show([fx.order({ status: 'awaiting_payment' })]);
    await expandFirstRow();

    await userEvent.upload(invoiceInput()!, file());

    expect(await screen.findByText('Lihat Invoice')).toBeInTheDocument();
  });

  test('a rejected upload says why', async () => {
    await show([fx.order({ status: 'awaiting_payment' })]);
    server.use(
      http.post(url('/payments/:orderId/invoice'), () =>
        HttpResponse.json({ error: 'File terlalu besar' }, { status: 400 }),
      ),
    );
    await expandFirstRow();

    await userEvent.upload(invoiceInput()!, file());

    expect(await screen.findByText(/File terlalu besar/)).toBeInTheDocument();
  });

  test('an already-uploaded invoice can be viewed', async () => {
    await show([
      fx.order({
        status: 'awaiting_payment',
        payments: [fx.payment({ invoice_path: 'u/invoice.pdf' })],
      }),
    ]);
    const open = vi.fn();
    vi.stubGlobal('open', open);
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Lihat Invoice' }));

    await waitFor(() => expect(open).toHaveBeenCalled());
  });
});

describe('pricing a requested module', () => {
  const withRequest = () =>
    fx.order({
      status: 'pending',
      order_items: [
        fx.orderItem({
          id: 'oi-9',
          is_request: true,
          request_status: 'pending',
          unit_price: 0,
          display_status: 'pending_request',
          price_visible: false,
          unit_price_display: undefined,
          subtotal_display: undefined,
        }),
      ],
    });

  test('an unpriced request shows as awaiting a price, not as free', async () => {
    // This is the bug the whole area exists to prevent.
    await show([withRequest()]);

    await expandFirstRow();

    expect(screen.queryByPlaceholderText('Harga...')).not.toBeInTheDocument();
    expect(screen.queryByText(/Gratis/)).not.toBeInTheDocument();
  });

  test('approval needs no catalogue price', async () => {
    await show([withRequest()]);
    let body: Record<string, unknown> | undefined;
    server.use(
      http.patch(url('/orders/admin/:orderId/items/:itemId/request-status'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok', status: 'approved', order: fx.order() });
      }),
    );
    await expandFirstRow();

    await userEvent.click(await screen.findByRole('button', { name: 'Setujui' }));

    await waitFor(() => expect(body).toBeDefined());
    expect(body!.status).toBe('approved');
    expect(body!.unit_price).toBeUndefined();
  });


  test('rejecting sends no price at all', async () => {
    await show([withRequest()]);
    let body: Record<string, unknown> | undefined;
    server.use(
      http.patch(url('/orders/admin/:orderId/items/:itemId/request-status'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok', status: 'rejected', order: fx.order() });
      }),
    );
    await expandFirstRow();

    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }));

    await waitFor(() => expect(body).toBeDefined());
    expect(body!.status).toBe('rejected');
    expect(body!.unit_price).toBeUndefined();
  });

  test('the refreshed order from the server replaces the row', async () => {
    // Approving rewrites the order total and the pending payment amount
    // server-side, so the admin must see the new numbers rather than stale
    // optimistic ones.
    await show([withRequest()]);
    server.use(
      http.patch(url('/orders/admin/:orderId/items/:itemId/request-status'), () =>
        HttpResponse.json({
          message: 'ok',
          status: 'approved',
          order: fx.order({
            order_items: [
              fx.orderItem({
                id: 'oi-9',
                is_request: true,
                request_status: 'approved',
                unit_price: 1700,
                subtotal_display: 'NT$9,999',
              }),
            ],
          }),
        }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(await screen.findByRole('button', { name: 'Setujui' }));

    expect(await screen.findByText('Disetujui')).toBeInTheDocument();
    expect(screen.queryByText('NT$9,999')).not.toBeInTheDocument();
  });
});

describe('looking at what the student sent', () => {
  test('a transfer proof can be opened', async () => {
    await show([
      fx.order({
        status: 'awaiting_payment',
        payments: [fx.payment({ proof_path: 'u/bukti.jpg' })],
      }),
    ]);
    const open = vi.fn();
    vi.stubGlobal('open', open);
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Lihat Bukti' }));

    await waitFor(() => expect(open).toHaveBeenCalled());
  });

  test('a proof that will not load is reported rather than a blank tab', async () => {
    await show([
      fx.order({
        status: 'awaiting_payment',
        payments: [fx.payment({ proof_path: 'u/bukti.jpg' })],
      }),
    ]);
    server.use(
      http.get(url('/payments/:orderId/proof'), () =>
        HttpResponse.json({ error: 'Gagal memuat file' }, { status: 500 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Lihat Bukti' }));

    expect(await screen.findByText(/Gagal memuat file/)).toBeInTheDocument();
  });

  test('an invoice that will not load is reported too', async () => {
    await show([
      fx.order({
        status: 'awaiting_payment',
        payments: [fx.payment({ invoice_path: 'u/invoice.pdf' })],
      }),
    ]);
    server.use(
      http.get(url('/payments/:orderId/invoice'), () =>
        HttpResponse.json({ error: 'Gagal memuat file' }, { status: 500 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(screen.getByRole('button', { name: 'Lihat Invoice' }));

    expect(await screen.findByText(/Gagal memuat file/)).toBeInTheDocument();
  });

  test('an uploaded invoice can be replaced', async () => {
    await show([
      fx.order({
        status: 'awaiting_payment',
        payments: [fx.payment({ invoice_path: 'u/invoice.pdf' })],
      }),
    ]);
    let uploaded = false;
    server.use(
      http.post(url('/payments/:orderId/invoice'), () => {
        uploaded = true;
        return HttpResponse.json({ message: 'ok' });
      }),
    );
    await expandFirstRow();

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(['pdf'], 'baru.pdf', { type: 'application/pdf' }));

    await waitFor(() => expect(uploaded).toBe(true));
  });
});

describe('pricing: the paths around the price field', () => {
  const withRequest = () =>
    fx.order({
      status: 'pending',
      order_items: [
        fx.orderItem({
          id: 'oi-9',
          is_request: true,
          request_status: 'pending',
          unit_price: 0,
          price_visible: false,
        }),
      ],
    });


  test('an already-priced request is approved without asking again', async () => {
    // The price field only opens for a zero-priced item.
    await show([
      fx.order({
        status: 'pending',
        order_items: [
          fx.orderItem({ id: 'oi-9', is_request: true, request_status: 'pending', unit_price: 1700 }),
        ],
      }),
    ]);
    let body: Record<string, unknown> | undefined;
    server.use(
      http.patch(url('/orders/admin/:orderId/items/:itemId/request-status'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ message: 'ok', status: 'approved', order: fx.order() });
      }),
    );
    await expandFirstRow();

    await userEvent.click(await screen.findByRole('button', { name: 'Setujui' }));

    await waitFor(() => expect(body?.status).toBe('approved'));
    expect(body!.unit_price).toBeUndefined();
  });

  test('a refused pricing change is reported', async () => {
    await show([withRequest()]);
    server.use(
      http.patch(url('/orders/admin/:orderId/items/:itemId/request-status'), () =>
        HttpResponse.json({ error: 'Item sudah diproses' }, { status: 409 }),
      ),
    );
    await expandFirstRow();

    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }));

    expect(await screen.findByText(/sudah diproses/)).toBeInTheDocument();
  });
});

describe('when the queue cannot be loaded', () => {
  test('the admin is told rather than shown an empty queue', async () => {
    server.use(
      signedInAs(fx.adminProfile()),
      http.get(url('/orders/admin/all'), () =>
        HttpResponse.json({ error: 'Gagal memuat' }, { status: 500 }),
      ),
    );
    renderPage(<AdminOrdersPage />, { as: 'admin' });

    expect(await screen.findByText(/Gagal memuat/)).toBeInTheDocument();
  });
});

test('the module queue identifies the account with its NIM', async () => {
  await show([fx.order({ order_kind: 'module', users: { name: 'Ana', nim: '001234567' } })]);
  expect(screen.getByText('NIM 001234567')).toBeVisible();
});
