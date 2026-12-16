import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpError } from '@fixit/api-client';
import { loginTestUser, renderWithProviders } from '@/test/render';
import { apiMock, cartWithItem, resetApiDefaults } from '@/test/mocks';
import CartPage from './CartPage';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

describe('CartPage coupon', () => {
  beforeEach(() => { resetApiDefaults(); loginTestUser(); apiMock.cart!.get!.mockResolvedValue(cartWithItem); });

  it('shows the server message when a coupon is rejected, and the breakdown when accepted', async () => {
    const user = userEvent.setup();
    apiMock.cart!.applyCoupon!.mockRejectedValueOnce(new HttpError(422, { code: 'COUPON_MIN_AMOUNT', message: 'Add services worth ₹1,000 to use FIXIT100' }));
    renderWithProviders(<CartPage />, { route: '/cart' });
    expect(await screen.findByText('₹943')).toBeInTheDocument(); // server total, never computed client-side
    await user.type(screen.getByLabelText(/coupon code/i), 'fixit100');
    await user.click(screen.getByRole('button', { name: /apply/i }));
    expect(apiMock.cart!.applyCoupon).toHaveBeenCalledWith('FIXIT100');
    expect(await screen.findByRole('alert')).toHaveTextContent(/add services worth ₹1,000/i);

    apiMock.cart!.applyCoupon!.mockResolvedValueOnce({ ...cartWithItem, couponCode: 'FIXIT100', breakdown: { ...cartWithItem.breakdown, discount: 10000, total: 84282, couponCode: 'FIXIT100', couponMessage: '₹100 off applied' } });
    await user.click(screen.getByRole('button', { name: /apply/i }));
    await waitFor(() => expect(screen.getByText(/FIXIT100 applied/i)).toBeInTheDocument());
    expect(screen.getByText('₹843')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /remove coupon/i })).toBeInTheDocument();
  });

  it('validates an empty coupon field locally', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CartPage />, { route: '/cart' });
    await user.click(await screen.findByRole('button', { name: /apply/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter a coupon code/i);
    expect(apiMock.cart!.applyCoupon).not.toHaveBeenCalled();
  });
});
