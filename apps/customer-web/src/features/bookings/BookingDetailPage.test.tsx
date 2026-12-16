import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpError } from '@fixit/api-client';
import { loginTestUser, renderWithProviders } from '@/test/render';
import { apiMock, booking, resetApiDefaults } from '@/test/mocks';
import BookingDetailPage from './BookingDetailPage';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

describe('Booking cancel flow', () => {
  beforeEach(() => { resetApiDefaults(); loginTestUser(); apiMock.bookings!.get!.mockResolvedValue(booking); });

  it('requires confirmation, shows policy text, sends the reason and updates the status', async () => {
    const user = userEvent.setup();
    const cancelled = { ...booking, status: 'CANCELLED' as const, cancellationReason: 'Change of plans' };
    apiMock.bookings!.cancel!.mockImplementation(async () => { apiMock.bookings!.get!.mockResolvedValue(cancelled); return cancelled; });
    renderWithProviders(<BookingDetailPage />, { route: '/bookings/b1', path: '/bookings/:id' });
    await user.click(await screen.findByRole('button', { name: /^cancel$/i }));
    const dialog = await screen.findByRole('dialog', { name: /cancel this booking/i });
    expect(dialog).toHaveTextContent(/free cancellation until/i);
    expect(apiMock.bookings!.cancel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    await waitFor(() => expect(apiMock.bookings!.cancel).toHaveBeenCalledWith('b1', 'Change of plans'));
    await waitFor(() => expect(screen.getAllByText(/cancelled/i).length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^cancel$/i })).not.toBeInTheDocument());
  });

  it('shows the server policy message when cancellation is refused', async () => {
    const user = userEvent.setup();
    apiMock.bookings!.cancel!.mockRejectedValue(new HttpError(409, { code: 'CANCEL_WINDOW_CLOSED', message: 'Cancellation window closed. A fee of ₹99 applies; contact support.' }));
    renderWithProviders(<BookingDetailPage />, { route: '/bookings/b1', path: '/bookings/:id' });
    await user.click(await screen.findByRole('button', { name: /^cancel$/i }));
    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));
    expect(await screen.findByText(/cancellation window closed/i)).toBeInTheDocument();
  });
});
