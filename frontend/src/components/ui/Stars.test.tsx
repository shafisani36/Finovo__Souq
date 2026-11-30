import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StarInput, Stars } from './Stars';

describe('stars', () => {
  it('reads out the rating', () => {
    render(<Stars rating={4.7} />);
    expect(screen.getByRole('img', { name: '4.7 out of 5 stars' })).toBeInTheDocument();
  });

  it('picks a rating as a radio group', () => {
    const onChange = vi.fn();
    const { rerender } = render(<StarInput value={0} onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: '4 out of 5 stars' }));
    expect(onChange).toHaveBeenCalledWith(4);
    rerender(<StarInput value={4} onChange={onChange} error="Choose 1 to 5 stars." />);
    expect(screen.getByRole('radio', { name: '4 out of 5 stars' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Very good')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose 1 to 5 stars.');
  });
});
