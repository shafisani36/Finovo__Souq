import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { LineTabs } from './LineTabs';
import { MiniStat } from './MiniStat';
import { Panel } from './Panel';
import { EmptyState, ErrorState } from './States';

describe('shared UI pieces', () => {
  it('shows a plain stat tile, and a pressable one when it works as a filter', () => {
    const onClick = vi.fn();
    const { rerender } = render(<MiniStat icon={null} label="Live ads" value="12" hint="This week" />);
    expect(screen.getByText('Live ads')).toBeInTheDocument();
    expect(screen.getByText('This week')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    rerender(<MiniStat icon={null} label="Live ads" value="12" onClick={onClick} active />);
    const tile = screen.getByRole('button', { name: /Live ads/ });
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(tile);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('marks the selected tab, shows counts and reports a change', () => {
    const onChange = vi.fn();
    render(
      <LineTabs
        label="Ad status"
        value="all"
        onChange={onChange}
        tabs={[
          { value: 'all', label: 'All', count: 1200 },
          { value: 'pending', label: 'Pending' },
        ]}
      />,
    );
    expect(screen.getByRole('tablist', { name: 'Ad status' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /All/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('1,200')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Pending' }));
    expect(onChange).toHaveBeenCalledWith('pending');
  });

  it('renders a panel with its title, subtitle, actions and body', () => {
    render(
      <Panel title="Recent ads" subtitle="Last 7 days" actions={<button type="button">Export</button>} flush>
        <p>rows</p>
      </Panel>,
    );
    expect(screen.getByRole('heading', { name: 'Recent ads' })).toBeInTheDocument();
    expect(screen.getByText('Last 7 days')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
    expect(screen.getByText('rows').parentElement).toHaveClass('panel__body--flush');
  });

  it('shows an empty state with its call to action', () => {
    render(<EmptyState title="No ads yet" text="Post your first ad." action={<a href="/post">Post an ad</a>} />);
    expect(screen.getByRole('heading', { name: 'No ads yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post an ad' })).toBeInTheDocument();
  });

  it('shows the server message in an error state and retries on request', () => {
    const onRetry = vi.fn();
    render(<ErrorState error={new ApiError('The server is busy', 503)} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The server is busy');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
