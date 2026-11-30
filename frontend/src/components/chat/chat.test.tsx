import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../../types';
import { OfferCard } from './OfferCard';
import { chatPreview } from './preview';

const offer = (status: 'pending' | 'accepted' | 'declined' | 'withdrawn'): Message => ({
  id: 'm1',
  conversationId: 'c1',
  senderId: 'buyer',
  type: 'offer',
  body: '',
  attachment: null,
  offer: { amount: 81000, status, answeredAt: null },
  deleted: false,
  createdAt: '2026-11-30T10:00:00.000Z',
});

describe('chat offers', () => {
  it('lets the seller accept or decline a waiting offer', () => {
    const onAction = vi.fn();
    render(<OfferCard message={offer('pending')} mine={false} onAction={onAction} />);
    expect(screen.getByText('SAR 81,000')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Accept/ }));
    fireEvent.click(screen.getByRole('button', { name: /Decline/ }));
    expect(onAction.mock.calls).toEqual([['accept'], ['decline']]);
  });

  it('lets the buyer withdraw, and offers no actions once answered', () => {
    const onAction = vi.fn();
    const { rerender } = render(<OfferCard message={offer('pending')} mine onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(onAction).toHaveBeenCalledWith('withdraw');

    rerender(<OfferCard message={offer('accepted')} mine onAction={onAction} />);
    expect(screen.getByText('Accepted')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows no actions in the safety team view', () => {
    render(<OfferCard message={offer('pending')} mine={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it("turns server previews into readable text, and leaves people's words alone", () => {
    expect(chatPreview('Offer: SAR 68,000')).toBe('Offer: SAR 68,000');
    expect(chatPreview('Photo')).toBe('Photo');
    expect(chatPreview('Offer: free tea')).toBe('Offer: free tea');
  });
});
