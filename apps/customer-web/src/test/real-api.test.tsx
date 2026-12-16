/**
 * Integration against the real backend: `apps/api` runs as a child process (in-memory PostgreSQL
 * via PGlite, demo seed, fixed OTP) and the customer pages are rendered against it with no mocks.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { spawnApi, DEMO, type SpawnedApi } from '@fixit/api/testing';
import { api } from '@/lib/api';
import { authStore } from '@/lib/auth-store';
import { AuthFlow } from '@/features/auth/AuthFlow';
import BookingsPage from '@/features/bookings/BookingsPage';
import BookingDetailPage from '@/features/bookings/BookingDetailPage';
import ServicesPage from '@/features/services/ServicesPage';
import CategoryPage from '@/features/services/CategoryPage';
import { renderWithProviders } from './render';

let server: SpawnedApi;
const LONG = { timeout: 15_000 };

beforeAll(async () => {
  server = await spawnApi();
  vi.stubEnv('VITE_API_BASE_URL', server.baseUrl);
}, 90_000);
afterAll(async () => { authStore.getState().signOut(); vi.unstubAllEnvs(); await server?.close(); });

async function sendOtp(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Mobile number/), DEMO.customerPhone);
  await user.click(screen.getByRole('button', { name: 'Send OTP' }));
  return screen.findByLabelText('Digit 1 of 6', {}, LONG);
}

describe('customer web against the real API', { timeout: 60_000 }, () => {
  it('signs in with phone and OTP and loads the profile', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    renderWithProviders(<AuthFlow onSuccess={onSuccess} />);
    const firstDigit = await sendOtp(user);
    await user.click(firstDigit);
    await user.paste(DEMO.otp);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled(), LONG);
    const me = authStore.getState().user;
    expect(me?.phone).toBe(DEMO.customerPhone);
    expect(me?.name).toBeTruthy();
    expect(authStore.getState().session?.refreshToken).toBeTruthy();
    authStore.getState().signOut();
  });

  it('shows the server message for a wrong OTP and keeps the user on the code step', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AuthFlow onSuccess={vi.fn()} />);
    const firstDigit = await sendOtp(user);
    await user.click(firstDigit);
    await user.paste('000000');
    expect(await screen.findByRole('alert', {}, LONG)).toHaveTextContent(/incorrect otp/i);
    expect(screen.getByLabelText('Digit 1 of 6')).toBeInTheDocument();
    expect(authStore.getState().user).toBeNull();
  });

  describe('signed in as the seeded customer', () => {
    beforeAll(async () => {
      const r = await api.auth.requestOtp(DEMO.customerPhone, 'CUSTOMER');
      const v = await api.auth.verifyOtp(r.requestId, DEMO.otp);
      authStore.getState().setSession(v.session);
      authStore.getState().signIn(v.session, await api.customer.profile());
    });
    afterAll(() => authStore.getState().signOut());

    it('my bookings lists the seeded bookings', async () => {
      renderWithProviders(<BookingsPage />, { route: '/bookings' });
      await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(0), LONG);
      expect(screen.queryByRole('button', { name: /try again|retry/i })).not.toBeInTheDocument();
    });

    it('booking detail shows the reference, status and timeline', async () => {
      const upcoming = await api.bookings.list({ status: 'upcoming', page: 1, pageSize: 1 });
      const b = upcoming.items[0] ?? (await api.bookings.list({ status: 'past', page: 1, pageSize: 1 })).items[0];
      expect(b, 'the demo customer should have at least one booking').toBeTruthy();
      renderWithProviders(<BookingDetailPage />, { route: `/bookings/${b!.id}`, path: '/bookings/:id' });
      expect(await screen.findByText(b!.reference, {}, LONG)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /try again|retry/i })).not.toBeInTheDocument();
    });

    it('category page renders the seeded AC Repair rate card with its own content', async () => {
      renderWithProviders(<CategoryPage />, { route: '/services/c/ac-repair', path: '/services/c/:slug' });
      expect(await screen.findByRole('heading', { name: 'AC Repair', level: 1 }, LONG)).toBeInTheDocument();
      expect(screen.getByRole('list', { name: 'Our promises' })).toHaveTextContent('AC-certified technicians');
      expect(screen.getAllByRole('button', { name: /add .* to cart/i }).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'Does the technician bring a ladder?' })).toBeInTheDocument();
    });

    it('services catalogue lists services with links to their detail pages', async () => {
      renderWithProviders(<ServicesPage />, { route: '/services' });
      await waitFor(() => {
        const links = screen.getAllByRole('link').filter((a) => (a.getAttribute('href') ?? '').startsWith('/services/'));
        expect(links.length).toBeGreaterThan(0);
      }, LONG);
      expect(screen.queryByText(/no services match/i)).not.toBeInTheDocument();
    });
  });
});
