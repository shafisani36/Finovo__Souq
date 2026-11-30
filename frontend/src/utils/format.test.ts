import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatChatDay, formatRelative, initials, percentChange } from './format';

describe('format helpers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 15, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('labels message days as today, yesterday or a full date', () => {
    expect(formatChatDay(new Date(2026, 10, 30, 9, 0).toISOString())).toBe('Today');
    expect(formatChatDay(new Date(2026, 10, 29, 23, 30).toISOString())).toBe('Yesterday');
    expect(formatChatDay(new Date(2026, 10, 20, 12, 0).toISOString())).toMatch(/2026/);
  });

  it('describes how long ago something happened', () => {
    expect(formatRelative(new Date(Date.now() - 20_000).toISOString())).toBe('Just now');
    expect(formatRelative(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5 min ago');
    expect(formatRelative(new Date(Date.now() - 3 * 3_600_000).toISOString())).toBe('3 h ago');
    expect(formatRelative(new Date(Date.now() - 2 * 86_400_000).toISOString())).toBe('2 days ago');
  });

  it('works out the change between two periods without dividing by zero', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(5, 0)).toBeNull();
  });

  it('builds initials from at most two words', () => {
    expect(initials('Sara  Ahmed Khan')).toBe('SA');
    expect(initials('  ')).toBe('');
  });
});
