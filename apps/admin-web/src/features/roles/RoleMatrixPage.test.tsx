import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RoleDefinition } from '@fixit/api-client';
import { renderPage, signInAs, signOut } from '@/test/render';
import RoleMatrixPage from './RoleMatrixPage';

const mocks = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { admin: { roles: { list: mocks.list, update: mocks.update } } } }));

const ROLES: RoleDefinition[] = [
  { role: 'SUPER_ADMIN', label: 'Super admin', description: 'Full access to every module.', permissions: ['dashboard:view', 'roles:edit'], usersCount: 1, system: true },
  { role: 'CUSTOMER_SUPPORT', label: 'Customer support', description: 'Handles reviews and tickets.', permissions: ['reviews:view'], usersCount: 3, system: false },
];

beforeEach(() => { vi.clearAllMocks(); mocks.list.mockResolvedValue(ROLES); });
afterEach(() => signOut());

describe('RoleMatrixPage', () => {
  it('lists roles and keeps the system role read-only', async () => {
    signInAs('SUPER_ADMIN');
    renderPage(<RoleMatrixPage />, '/roles');
    expect(screen.getByLabelText('Loading roles')).toBeInTheDocument();
    expect(await screen.findByText('System role')).toBeInTheDocument();
    expect(screen.getByText('3 users · 1 permissions')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Dashboard: View' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Dashboard: View' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('saves the edited permission set for the selected role', async () => {
    signInAs('SUPER_ADMIN');
    mocks.update.mockResolvedValue({ ...ROLES[1], permissions: ['reviews:view', 'reviews:edit'] });
    renderPage(<RoleMatrixPage />, '/roles?role=CUSTOMER_SUPPORT');
    const view = await screen.findByRole('checkbox', { name: 'Reviews & support: View' });
    expect(view).toBeChecked();
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Reviews & support: Edit' }));
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('CUSTOMER_SUPPORT', ['reviews:view', 'reviews:edit']));
    expect(await screen.findByText('Customer support permissions saved')).toBeInTheDocument();
  });

  it('selects a whole module row with the "all actions" helper', async () => {
    signInAs('SUPER_ADMIN');
    mocks.update.mockResolvedValue(ROLES[1]);
    renderPage(<RoleMatrixPage />, '/roles?role=CUSTOMER_SUPPORT');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Reports: all actions' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('CUSTOMER_SUPPORT', ['reviews:view', 'reports:view', 'reports:create', 'reports:edit', 'reports:delete', 'reports:approve', 'reports:export']));
  });

  it('is view-only without the roles edit permission', async () => {
    signInAs('ADMIN', ['roles:view']);
    renderPage(<RoleMatrixPage />, '/roles?role=CUSTOMER_SUPPORT');
    expect(await screen.findByRole('checkbox', { name: 'Reviews & support: View' })).toBeDisabled();
    expect(screen.getByText(/You can view this matrix but not change it/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });

  it('shows an error state when roles fail to load', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockRejectedValue(new Error('Roles unavailable'));
    renderPage(<RoleMatrixPage />, '/roles');
    expect(await screen.findByText('Roles unavailable')).toBeInTheDocument();
  });
});
