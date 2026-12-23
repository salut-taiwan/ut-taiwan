import { expect, test } from 'vitest';
import { setPathname, replace } from '@/test/utils/routerMock';
import { renderPage, screen, waitFor } from '@/test/utils/renderWithProviders';
import { signedInAs } from '@/test/msw/handlers';
import { server } from '@/test/setup/msw';
import { profile } from '@/test/fixtures';
import AccessGate, { SignedIn } from './AccessGate';

test('guest deep links require a login before rendering', async () => {
  setPathname('/toko/book');
  renderPage(<AccessGate>Private product</AccessGate>);
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?redirect=%2Ftoko%2Fbook'));
  expect(screen.queryByText('Private product')).toBeNull();
});

test('registration remains public without opening chat', () => {
  setPathname('/register');
  renderPage(<AccessGate>Register<SignedIn>Chat</SignedIn></AccessGate>);
  expect(screen.getByText('Register')).toBeVisible();
  expect(screen.queryByText('Chat')).toBeNull();
});

for (const [role, active, allowed] of [
  ['student', false, false],
  ['student', true, true],
  ['admin', false, true],
] as const) {
  test('checkout for ' + role + ' active=' + active, async () => {
    setPathname('/checkout');
    server.use(signedInAs(profile({ role, is_salut_active: active })));
    renderPage(<AccessGate>Place order</AccessGate>, { as: role });
    expect(await screen.findByText(allowed ? 'Place order' : 'Aktifkan SALUT untuk memesan')).toBeVisible();
    if (!allowed) expect(screen.queryByText('Place order')).toBeNull();
  });
}
