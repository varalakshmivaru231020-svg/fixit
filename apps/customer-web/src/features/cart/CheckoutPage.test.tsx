import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loginTestUser, renderWithProviders } from '@/test/render';
import { address, apiMock, cartWithItem, resetApiDefaults, slot } from '@/test/mocks';
import CheckoutPage from './CheckoutPage';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

describe('Checkout stepper gating', () => {
  beforeEach(() => { resetApiDefaults(); loginTestUser(); apiMock.cart!.get!.mockResolvedValue(cartWithItem); apiMock.catalogue!.slots!.mockResolvedValue([slot, { ...slot, id: 'sl2', available: false }]); });

  it('blocks Continue until an address exists, then until a slot is chosen', async () => {
    const user = userEvent.setup();
    apiMock.customer!.addresses!.mockResolvedValue([]);
    renderWithProviders(<CheckoutPage />, { route: '/checkout' });
    expect(await screen.findByText(/no saved addresses/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^continue$/i })).toBeDisabled();
  });

  it('auto-selects the default address, then requires a slot before payment', async () => {
    const user = userEvent.setup();
    apiMock.customer!.addresses!.mockResolvedValue([address]);
    renderWithProviders(<CheckoutPage />, { route: '/checkout' });
    expect(await screen.findByRole('radio', { name: /home/i })).toHaveAttribute('aria-checked', 'true');
    const next = screen.getByRole('button', { name: /^continue$/i });
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);
    expect(await screen.findByText(/when should we come/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^continue$/i })).toBeDisabled();
    const slots = await screen.findAllByRole('radio', { name: /–/ });
    expect(slots[1]).toBeDisabled(); // unavailable slot cannot be picked
    await user.click(slots[0]!);
    expect(screen.getByRole('button', { name: /^continue$/i })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(await screen.findByText(/how would you like to pay/i)).toBeInTheDocument();
    expect(screen.getByText(/pay after service/i)).toBeInTheDocument();
  });
});
