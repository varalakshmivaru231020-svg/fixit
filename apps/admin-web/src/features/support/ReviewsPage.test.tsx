import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paginated, Review } from '@fixit/api-client';
import { renderPage, signInAs, signOut } from '@/test/render';
import ReviewsPage from './ReviewsPage';

const mocks = vi.hoisted(() => ({ list: vi.fn(), reply: vi.fn(), flag: vi.fn(), technicians: vi.fn() }));
vi.mock('@/lib/api', () => ({
  api: { admin: { reviews: { list: mocks.list, reply: mocks.reply, flag: mocks.flag }, technicians: { list: mocks.technicians } } },
}));

const review = (over: Partial<Review> = {}): Review => ({ id: 'rev_1', bookingId: 'bk_1', rating: 2, comment: 'Technician arrived late', createdAt: '2026-12-01T10:00:00.000Z', customerName: 'Meera Nair', technicianName: 'Ravi Kumar', serviceName: 'AC service', flagged: false, reply: null, ...over });
const pageOf = (items: Review[]): Paginated<Review> => ({ items, page: 1, pageSize: 20, total: items.length });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.technicians.mockResolvedValue({ items: [], page: 1, pageSize: 200, total: 0 });
});
afterEach(() => signOut());

describe('ReviewsPage', () => {
  it('shows a skeleton while loading, then the reviews', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockResolvedValue(pageOf([review(), review({ id: 'rev_2', customerName: 'Arjun Shah', comment: 'Great job', rating: 5, flagged: true, reply: 'Thank you!' })]));
    renderPage(<ReviewsPage />, '/reviews');
    expect(screen.getByLabelText('Loading reviews')).toBeInTheDocument();
    expect(await screen.findByText('Technician arrived late')).toBeInTheDocument();
    expect(screen.getByText('Arjun Shah')).toBeInTheDocument();
    expect(screen.getByText('Flagged')).toBeInTheDocument();
    expect(screen.getByText('Thank you!')).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 20 }));
  });

  it('passes URL filters to the API and explains an empty result', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockResolvedValue(pageOf([]));
    renderPage(<ReviewsPage />, '/reviews?rating=1&flagged=true');
    expect(await screen.findByText('No reviews match these filters')).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ rating: 1, flagged: true }));
  });

  it('shows the empty state when there are no reviews at all', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockResolvedValue(pageOf([]));
    renderPage(<ReviewsPage />, '/reviews');
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
  });

  it('shows an error with a retry that refetches', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockRejectedValueOnce(new Error('Server exploded')).mockResolvedValue(pageOf([review()]));
    renderPage(<ReviewsPage />, '/reviews');
    expect(await screen.findByText('Server exploded')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }));
    expect(await screen.findByText('Technician arrived late')).toBeInTheDocument();
  });

  it('validates the reply, then posts it to the reply endpoint', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    signInAs('SUPER_ADMIN');
    mocks.list.mockResolvedValue(pageOf([review()]));
    mocks.reply.mockResolvedValue(review({ reply: 'Sorry about the delay.' }));
    renderPage(<ReviewsPage />, '/reviews');
    await user.click(await screen.findByRole('button', { name: 'Reply' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Post reply' }));
    expect(await within(dialog).findByText('Write at least 2 characters')).toBeInTheDocument();
    expect(mocks.reply).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Your reply/), 'Sorry about the delay.');
    await user.click(within(dialog).getByRole('button', { name: 'Post reply' }));
    await waitFor(() => expect(mocks.reply).toHaveBeenCalledWith('rev_1', 'Sorry about the delay.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Reply posted')).toBeInTheDocument();
  });

  it('flags a review through the flag endpoint', async () => {
    signInAs('SUPER_ADMIN');
    mocks.list.mockResolvedValue(pageOf([review()]));
    mocks.flag.mockResolvedValue(review({ flagged: true }));
    renderPage(<ReviewsPage />, '/reviews');
    await userEvent.click(await screen.findByRole('button', { name: 'Flag' }));
    await waitFor(() => expect(mocks.flag).toHaveBeenCalledWith('rev_1', true));
  });

  it('hides reply and flag actions without the reviews edit permission', async () => {
    signInAs('CUSTOMER_SUPPORT', ['reviews:view']);
    mocks.list.mockResolvedValue(pageOf([review()]));
    renderPage(<ReviewsPage />, '/reviews');
    expect(await screen.findByText('Technician arrived late')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Flag' })).not.toBeInTheDocument();
    expect(mocks.technicians).not.toHaveBeenCalled();
  });
});
