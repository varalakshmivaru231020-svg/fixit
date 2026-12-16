import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpError } from '@fixit/api-client';
import { renderWithProviders } from '@/test/render';
import { apiMock, customer, resetApiDefaults, session } from '@/test/mocks';
import { AuthFlow } from './AuthFlow';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

describe('AuthFlow (phone -> OTP)', () => {
  beforeEach(() => resetApiDefaults());

  it('rejects an invalid Indian mobile number before calling the API', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AuthFlow onSuccess={() => undefined} />);
    await user.type(screen.getByLabelText(/mobile number/i), '12345');
    await user.click(screen.getByRole('button', { name: /send otp/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid 10-digit/i);
    expect(apiMock.auth!.requestOtp).not.toHaveBeenCalled();
  });

  it('requests an OTP, verifies 6 digits, shows server attempt errors, and signs in', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    apiMock.auth!.requestOtp!.mockResolvedValue({ requestId: 'req1', resendAfterSeconds: 30, expiresInSeconds: 300 });
    apiMock.auth!.verifyOtp!.mockRejectedValueOnce(new HttpError(401, { code: 'OTP_INVALID', message: 'Incorrect code', details: { attemptsLeft: ['2'] } }));
    apiMock.auth!.verifyOtp!.mockResolvedValueOnce({ session, isNewUser: false });
    apiMock.customer!.profile!.mockResolvedValue(customer);
    renderWithProviders(<AuthFlow onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send otp/i }));
    expect(apiMock.auth!.requestOtp).toHaveBeenCalledWith('9876543210', 'CUSTOMER');
    expect(await screen.findByText(/code sent to/i)).toBeInTheDocument();
    expect(screen.getByText(/resend code in 30s/i)).toBeInTheDocument();

    // Paste a wrong code: auto-submits after the 6th digit and shows the server message with attempts left.
    await user.click(screen.getByLabelText('Digit 1 of 6'));
    await user.paste('000000');
    expect(await screen.findByRole('alert')).toHaveTextContent(/incorrect code \(2 attempts left\)/i);

    // Type the right one digit by digit (auto-advance between boxes).
    await user.click(screen.getByLabelText('Digit 1 of 6'));
    await user.keyboard('123456');
    await waitFor(() => expect(apiMock.auth!.verifyOtp).toHaveBeenLastCalledWith('req1', '123456'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it('collects name and email for a new user', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    apiMock.auth!.requestOtp!.mockResolvedValue({ requestId: 'req1', resendAfterSeconds: 0, expiresInSeconds: 300 });
    apiMock.auth!.verifyOtp!.mockResolvedValue({ session, isNewUser: true });
    apiMock.customer!.profile!.mockResolvedValue({ ...customer, name: '' });
    apiMock.customer!.updateProfile!.mockResolvedValue({ ...customer, name: 'Asha Rao' });
    renderWithProviders(<AuthFlow onSuccess={onSuccess} />);
    await user.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await user.click(screen.getByRole('button', { name: /send otp/i }));
    await user.click(await screen.findByLabelText('Digit 1 of 6'));
    await user.paste('123456');
    await user.type(await screen.findByLabelText(/full name/i), 'Asha Rao');
    await user.click(screen.getByRole('button', { name: /create my account/i }));
    await waitFor(() => expect(apiMock.customer!.updateProfile).toHaveBeenCalledWith({ name: 'Asha Rao', email: null }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });
});
