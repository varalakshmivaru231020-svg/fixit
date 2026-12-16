/**
 * Integration: the support, reports, roles and settings pages rendered against the real
 * contract mock (`@fixit/api-client/mock` handlers on an MSW node server), signed in through
 * the real admin login endpoint. Catches drift between pages, endpoints.ts and the mock.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { handlers, mockCredentials, setLatency } from '@fixit/api-client/mock';
import { api } from '@/lib/api';
import { authStore } from '@/lib/auth-store';
import ReviewsPage from '@/features/support/ReviewsPage';
import ComplaintsPage from '@/features/support/ComplaintsPage';
import TicketsPage from '@/features/support/TicketsPage';
import ReportsPage from '@/features/reports/ReportsPage';
import RoleMatrixPage from '@/features/roles/RoleMatrixPage';
import AdminUsersPage from '@/features/roles/AdminUsersPage';
import AuditLogPage from '@/features/roles/AuditLogPage';
import SettingsPage from '@/features/settings/SettingsPage';
import { renderPage, signOut } from './render';

vi.hoisted(() => { vi.stubEnv('VITE_API_BASE_URL', 'http://localhost/api/v1'); });

const server = setupServer(...handlers);
beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  setLatency(0, 0);
  const { session, user } = await api.auth.adminLogin(mockCredentials.admin.email, mockCredentials.admin.password);
  authStore.getState().signIn(session, user);
});
afterAll(() => { signOut(); server.close(); });

const noErrors = () => {
  expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/do not have permission/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/missing permission/i)).not.toBeInTheDocument();
};
/** Every skeleton is gone, i.e. all queries on screen have settled. */
const settled = () => waitFor(() => expect(document.querySelector('.animate-pulse')).toBeNull(), { timeout: 8000 });

describe('system pages against the contract mock', { timeout: 30_000 }, () => {
  it('reviews: lists seeded reviews', async () => {
    renderPage(<ReviewsPage />, '/reviews');
    await settled();
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
    noErrors();
  });

  it('complaints: lists the queue and opens the update drawer', async () => {
    renderPage(<ComplaintsPage />, '/complaints');
    await settled();
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBeGreaterThan(1);
    noErrors();
    await userEvent.click(within(rows[1]!).getAllByRole('cell')[3]!);
    expect(await screen.findByRole('button', { name: 'Update complaint' })).toBeInTheDocument();
  });

  it('support: opens a thread and sends a reply', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderPage(<TicketsPage />, '/support');
    await settled();
    const first = within(screen.getByRole('region', { name: 'Tickets' })).getAllByRole('listitem')[0]!;
    await user.click(within(first).getByRole('button'));
    await user.type(await screen.findByLabelText(/^Reply/), 'We are looking into this for you.');
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('Reply sent')).toBeInTheDocument();
    expect(await within(screen.getByRole('list', { name: 'Messages' })).findByText('We are looking into this for you.')).toBeInTheDocument();
    noErrors();
  });

  it('reports: picker lists every report, and each one runs', async () => {
    const first = renderPage(<ReportsPage />, '/reports');
    expect(within(screen.getByRole('list', { name: 'Reports' })).getAllByRole('listitem')).toHaveLength(12);
    first.unmount();
    for (const type of ['bookings', 'revenue', 'commissions', 'payments', 'payouts', 'customers', 'technicians', 'services', 'products', 'inventory', 'cancellations']) {
      const r = renderPage(<ReportsPage />, `/reports?type=${type}`);
      await settled();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/report$/);
      expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(3);
      expect(screen.queryByText('That report does not exist')).not.toBeInTheDocument();
      noErrors();
      r.unmount();
    }
  });

  it('reports: technician performance leaderboard', async () => {
    renderPage(<ReportsPage />, '/reports?type=technician-performance');
    await settled();
    expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
    expect(screen.getByRole('columnheader', { name: /On-time rate/ })).toBeInTheDocument();
    noErrors();
  });

  it('roles: matrix, users and audit log load', async () => {
    const m = renderPage(<RoleMatrixPage />, '/roles');
    expect(await screen.findByRole('checkbox', { name: 'Dashboard: View' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Roles' })).getAllByRole('button')).toHaveLength(7);
    noErrors();
    m.unmount();

    const u = renderPage(<AdminUsersPage />, '/roles/users');
    await settled();
    expect(screen.getAllByText(mockCredentials.admin.email).length).toBeGreaterThan(0);
    noErrors();
    u.unmount();

    renderPage(<AuditLogPage />, '/roles/audit');
    await settled();
    expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
    noErrors();
  });

  it('settings: every section renders, and a change saves', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    for (const [tab, heading] of [['booking', 'Booking rules'], ['taxes', 'Taxes'], ['commission', 'Commission and payouts'], ['integrations', 'API keys and secrets'], ['notifications', 'Notifications'], ['legal', 'Legal']] as const) {
      const r = renderPage(<SettingsPage />, `/settings?tab=${tab}`);
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      noErrors();
      r.unmount();
    }
    renderPage(<SettingsPage />, '/settings');
    const name = await screen.findByLabelText(/Business name/);
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    await user.type(name, ' Pvt Ltd');
    expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Taxes' }));
    expect(await screen.findByText('Leave without saving?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    await user.click(save);
    expect(await screen.findByText('Settings saved')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument());
    expect(screen.getByLabelText(/Business name/)).toHaveValue('FixiT Home Services Pvt Ltd');
  });
});
