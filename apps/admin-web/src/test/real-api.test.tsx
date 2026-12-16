/**
 * Integration against the real backend: `apps/api` is started as a child process (in-memory
 * PostgreSQL via PGlite, demo seed, fixed OTP) and the admin pages are rendered against it with
 * no mocks. Catches drift between the pages, endpoints.ts and the server that the contract-mock
 * tests cannot see.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { spawnApi, DEMO, type SpawnedApi } from '@fixit/api/testing';
import { api } from '@/lib/api';
import { authStore } from '@/lib/auth-store';
import LoginPage from '@/features/auth/LoginPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import BookingsListPage from '@/features/bookings/BookingsListPage';
import TechniciansListPage from '@/features/technicians/TechniciansListPage';
import PaymentsPage from '@/features/payments/PaymentsPage';
import TicketsPage from '@/features/support/TicketsPage';
import AuditLogPage from '@/features/roles/AuditLogPage';
import RoleMatrixPage from '@/features/roles/RoleMatrixPage';
import SettingsPage from '@/features/settings/SettingsPage';
import { renderPage, signOut } from './render';

let server: SpawnedApi;

beforeAll(async () => {
  server = await spawnApi();
  vi.stubEnv('VITE_API_BASE_URL', server.baseUrl);
}, 90_000);
afterAll(async () => { signOut(); vi.unstubAllEnvs(); await server?.close(); });

const noErrors = () => {
  expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/do not have permission/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/missing permission/i)).not.toBeInTheDocument();
};
/** Every skeleton is gone, i.e. all queries on screen have settled. */
const settled = () => waitFor(() => expect(document.querySelector('.animate-pulse')).toBeNull(), { timeout: 15_000 });

describe('admin web against the real API', { timeout: 60_000 }, () => {
  it('signs in through the login page with the seeded admin', async () => {
    const user = userEvent.setup();
    renderPage(<LoginPage />, '/login');
    await user.type(screen.getByLabelText(/^Email/), DEMO.adminEmail);
    await user.type(screen.getByLabelText(/^Password/), DEMO.adminPassword);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Other page')).toBeInTheDocument(); // navigated to "/"
    expect(authStore.getState().user?.email).toBe(DEMO.adminEmail);
    expect(authStore.getState().session?.accessToken).toBeTruthy();
    signOut();
  });

  it('asks for the two-step code when the account has MFA, then signs in', async () => {
    const user = userEvent.setup();
    renderPage(<LoginPage />, '/login');
    await user.type(screen.getByLabelText(/^Email/), DEMO.superAdminEmail);
    await user.type(screen.getByLabelText(/^Password/), DEMO.adminPassword);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await user.type(await screen.findByLabelText(/6-digit code/), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByText('Other page')).toBeInTheDocument();
    expect(authStore.getState().user?.role).toBe('SUPER_ADMIN');
    signOut();
  });

  it('rejects a wrong password with the server message', async () => {
    const user = userEvent.setup();
    renderPage(<LoginPage />, '/login');
    await user.type(screen.getByLabelText(/^Email/), DEMO.adminEmail);
    await user.type(screen.getByLabelText(/^Password/), 'not-the-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/incorrect email or password/i)).toBeInTheDocument();
    expect(authStore.getState().session).toBeNull();
  });

  describe('pages, signed in as the seeded admin', () => {
    beforeAll(async () => {
      const { session, user } = await api.auth.adminLogin(DEMO.adminEmail, DEMO.adminPassword);
      authStore.getState().signIn(session, user);
    });
    afterAll(() => signOut());

    it('dashboard renders metrics and charts', async () => {
      renderPage(<DashboardPage />, '/');
      await settled();
      expect(screen.getByText(/bookings & revenue/i)).toBeInTheDocument();
      noErrors();
    });

    it('bookings list shows seeded bookings', async () => {
      renderPage(<BookingsListPage />, '/bookings');
      await settled();
      expect(screen.getByRole('heading', { name: 'Bookings' })).toBeInTheDocument();
      expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
      noErrors();
    });

    it('technicians list shows seeded technicians', async () => {
      renderPage(<TechniciansListPage />, '/technicians');
      await settled();
      expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
      noErrors();
    });

    it('payments list shows seeded transactions', async () => {
      renderPage(<PaymentsPage />, '/payments');
      await settled();
      expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
      noErrors();
    });

    it('support tickets: opens a thread and sends a reply', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      renderPage(<TicketsPage />, '/support');
      await settled();
      const first = within(screen.getByRole('region', { name: 'Tickets' })).getAllByRole('listitem')[0]!;
      await user.click(within(first).getByRole('button'));
      await user.type(await screen.findByLabelText(/^Reply/), 'Checked against the real API.');
      await user.click(screen.getByRole('button', { name: 'Send reply' }));
      expect(await screen.findByText('Reply sent')).toBeInTheDocument();
      expect(await within(screen.getByRole('list', { name: 'Messages' })).findByText('Checked against the real API.')).toBeInTheDocument();
      noErrors();
    });

    it('audit log lists entries', async () => {
      renderPage(<AuditLogPage />, '/roles/audit');
      await settled();
      expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
      noErrors();
    });

    it('role matrix lists the seven roles', async () => {
      renderPage(<RoleMatrixPage />, '/roles');
      await settled();
      expect(screen.getAllByText('Super admin').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Customer support').length).toBeGreaterThan(0);
      noErrors();
    });

    it('settings page loads every section', async () => {
      renderPage(<SettingsPage />, '/settings');
      await settled();
      expect(screen.getByDisplayValue('FixiT Home Services')).toBeInTheDocument();
      noErrors();
    });
  });

  it('a customer-support admin can open tickets (API and app agree on reviews:view)', async () => {
    const { session, user } = await api.auth.adminLogin('customer_support@fixit.in', DEMO.adminPassword);
    authStore.getState().signIn(session, user);
    try {
      renderPage(<TicketsPage />, '/support');
      await settled();
      expect(within(screen.getByRole('region', { name: 'Tickets' })).getAllByRole('listitem').length).toBeGreaterThan(0);
      noErrors();
    } finally { signOut(); }
  });
});
