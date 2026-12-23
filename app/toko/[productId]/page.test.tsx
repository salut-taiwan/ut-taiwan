import { describe, expect, test } from 'vitest';
import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import ProductPage from './page';
import { server } from '@/test/setup/msw';
import { url } from '@/test/msw/handlers';
import { renderPage } from '@/test/utils/renderWithProviders';
import * as fx from '@/test/fixtures';

const params = Promise.resolve({ productId: 'pr-1' });

function withProduct(product: unknown) {
  server.use(
    http.get(url('/products/:id'), () =>
      product === null
        ? HttpResponse.json({ error: 'Tidak ditemukan' }, { status: 404 })
        : HttpResponse.json(product as never),
    ),
  );
}

describe('a product page', () => {
  test('it renders the product', async () => {
    withProduct(fx.product({ name: 'Jaket UT', category: 'jaket' }));

    // ProductDetail is a client component: it needs the app's providers.
    renderPage(await ProductPage({ params }));

    expect(await screen.findByText('Jaket UT')).toBeInTheDocument();
  });

  test('unavailable products have no order action', async () => {
    withProduct(null);
    renderPage(await ProductPage({ params }));
    expect(await screen.findByText(/Produk tidak tersedia/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
