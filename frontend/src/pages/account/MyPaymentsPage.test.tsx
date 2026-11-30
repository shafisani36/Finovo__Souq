import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { ToastContext } from '../../components/ui/toast-context';
import { paymentsService } from '../../services/payments.service';
import type { MyPayments, Payment } from '../../types';
import { MyPaymentsPage } from './MyPaymentsPage';

vi.mock('../../services/payments.service', () => ({ paymentsService: { mine: vi.fn(), invoice: vi.fn() } }));
const mine = vi.mocked(paymentsService.mine);

const payment = (over: Partial<Payment>): Payment => ({
  id: 'p1',
  listingId: 'l1',
  listingTitle: 'Toyota Camry 2021',
  user: null,
  days: 7,
  amount: 49,
  currency: 'SAR',
  status: 'paid',
  paidAt: '2026-11-20T10:00:00.000Z',
  featuredUntil: null,
  invoiceNumber: 'INV-2026-0001',
  invoiceSent: true,
  reviewedAt: null,
  note: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  ...over,
});

const page = (items: Payment[]): MyPayments => ({ items, page: 1, pageSize: 20, total: items.length, totalPages: 1, totals: { spent: 49, refunded: 0, waiting: 1 } });

const renderPage = () =>
  render(
    <ToastContext.Provider value={{ show: vi.fn() }}>
      <MemoryRouter initialEntries={['/account/payments']}>
        <MyPaymentsPage />
      </MemoryRouter>
    </ToastContext.Provider>,
  );

describe('MyPaymentsPage', () => {
  beforeEach(() => {
    mine.mockReset();
  });

  it('lists payments with their status and invoice', async () => {
    mine.mockResolvedValue(page([payment({}), payment({ id: 'p2', status: 'refunded', invoiceNumber: null, listingId: null })]));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Toyota Camry 2021' })).toHaveAttribute('href', '/listings/l1');
    expect(screen.getByRole('button', { name: /INV-2026-0001/ })).toBeInTheDocument();
    expect(screen.getByText('Removed ad')).toBeInTheDocument();
    expect(screen.getAllByText('Refunded').length).toBeGreaterThan(1);
    expect(mine).toHaveBeenCalledWith(1);
  });

  it('points to promoting an ad when there are no payments', async () => {
    mine.mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('No payments yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Promote an ad/ })).toHaveAttribute('href', '/account/listings?status=published');
  });

  it('shows the error and a retry button when loading fails', async () => {
    mine.mockRejectedValue(new ApiError('Payments are unavailable', 503));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Payments are unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
