import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/render';
import { apiMock, resetApiDefaults, service } from '@/test/mocks';
import ServicesPage from './ServicesPage';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

describe('ServicesPage states', () => {
  beforeEach(() => resetApiDefaults());

  it('shows skeletons while loading', () => {
    apiMock.catalogue!.services!.mockReturnValue(new Promise(() => undefined));
    const { container } = renderWithProviders(<ServicesPage />, { route: '/services' });
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('renders service cards with price, rating and Add button', async () => {
    apiMock.catalogue!.services!.mockResolvedValue({ items: [service], page: 1, pageSize: 12, total: 1 });
    renderWithProviders(<ServicesPage />, { route: '/services' });
    expect(await screen.findByRole('heading', { name: 'AC deep clean' })).toBeInTheDocument();
    expect(screen.getByText('₹799')).toBeInTheDocument();
    expect(screen.getByLabelText(/rated 4\.7 out of 5/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add ac deep clean to cart/i })).toBeInTheDocument();
  });

  it('shows a specific empty state for a search with no results', async () => {
    apiMock.catalogue!.services!.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 });
    renderWithProviders(<ServicesPage />, { route: '/services?q=zzz' });
    expect(await screen.findByText(/no services match/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing found for "zzz"/i)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    apiMock.catalogue!.services!.mockRejectedValue(new Error('boom'));
    renderWithProviders(<ServicesPage />, { route: '/services' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
