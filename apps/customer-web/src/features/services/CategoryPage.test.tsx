import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CategoryDetail } from '@fixit/api-client';
import { renderWithProviders } from '@/test/render';
import { apiMock, resetApiDefaults, service } from '@/test/mocks';
import CategoryPage from './CategoryPage';

vi.mock('@/lib/api', async () => ({ api: (await import('@/test/mocks')).apiMock, API_BASE: '/api/v1', USE_MOCK: false }));

const detail: CategoryDetail = {
  category: {
    id: 'cat1', name: 'AC Repair', slug: 'ac-repair', iconKey: 'ac', description: 'Servicing and repair for split and window ACs.', displayOrder: 1, active: true, servicesCount: 1,
    highlights: ['AC-certified technicians', 'Free gas-level check'], process: [{ title: 'Pre-service check', body: 'Cooling and gas are measured first.' }], faqs: [{ q: 'Does the technician bring a ladder?', a: 'No, please arrange one.' }], warrantyNote: '30-day warranty on repaired components',
  },
  services: [service], rating: 4.7, ratingCount: 1200, completedCount: 15400,
  related: [{ id: 'cat2', name: 'Cleaning', slug: 'cleaning', iconKey: 'cleaning', displayOrder: 2, active: true, servicesCount: 3 }],
};
const render = () => renderWithProviders(<CategoryPage />, { route: '/services/c/ac-repair', path: '/services/c/:slug' });

describe('CategoryPage', () => {
  beforeEach(() => resetApiDefaults());

  it('shows a skeleton while loading', () => {
    apiMock.catalogue!.category!.mockReturnValue(new Promise(() => undefined));
    render();
    expect(screen.getByLabelText('Loading category')).toBeInTheDocument();
  });

  it('renders the rate card with header stats, promises, services, steps, FAQs and related categories', async () => {
    apiMock.catalogue!.category!.mockResolvedValue(detail);
    render();
    expect(await screen.findByRole('heading', { name: 'AC Repair', level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/jobs done/)).toHaveTextContent('15.4K jobs done');
    expect(screen.getByText('30-day warranty on repaired components')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Our promises' })).toHaveTextContent('AC-certified technicians');
    expect(screen.getByRole('heading', { name: 'AC deep clean', level: 3 })).toBeInTheDocument();
    expect(screen.getByText('₹799')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add ac deep clean to cart/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.getByText('Pre-service check')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cleaning' })).toHaveAttribute('href', '/services/c/cleaning');
    expect(apiMock.catalogue!.category).toHaveBeenCalledWith('ac-repair', undefined); // no area chosen in tests
  });

  it('toggles FAQ answers', async () => {
    apiMock.catalogue!.category!.mockResolvedValue(detail);
    render();
    const btn = await screen.findByRole('button', { name: 'Does the technician bring a ladder?' });
    expect(btn).toHaveAttribute('aria-expanded', 'true'); // first one open by default
    await userEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('No, please arrange one.')).not.toBeInTheDocument();
  });

  it('adds a service to the guest cart and shows the cart bar', async () => {
    apiMock.catalogue!.category!.mockResolvedValue(detail);
    render();
    await userEvent.click(await screen.findByRole('button', { name: /add ac deep clean to cart/i }));
    expect(await screen.findByRole('button', { name: /remove ac deep clean from cart/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /view cart/i }).length).toBeGreaterThan(0);
  });

  it('shows an empty state when the category has no services here', async () => {
    apiMock.catalogue!.category!.mockResolvedValue({ ...detail, services: [] });
    render();
    expect(await screen.findByText(/no services in this category yet/i)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    apiMock.catalogue!.category!.mockRejectedValue(new Error('boom'));
    render();
    expect(await screen.findByText(/could not load this category/i)).toBeInTheDocument();
  });
});
