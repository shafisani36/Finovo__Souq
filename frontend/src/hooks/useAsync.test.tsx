import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAsync } from './useAsync';

describe('useAsync', () => {
  it('starts loading, then holds the result', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.resolve(42), []));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe(42));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('keeps the error and loads again on reload', async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('ok');
    const { result } = renderHook(() => useAsync(loader, []));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.data).toBeNull();

    await act(() => result.current.reload());
    expect(result.current.data).toBe('ok');
    expect(result.current.error).toBeNull();
  });

  it('ignores an older answer that arrives after a newer one', async () => {
    let finishFirst: (value: string) => void = () => {};
    const first = new Promise<string>((resolve) => (finishFirst = resolve));
    const { result, rerender } = renderHook(({ id }) => useAsync(() => (id === 1 ? first : Promise.resolve('second')), [id]), { initialProps: { id: 1 } });
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.data).toBe('second'));
    await act(async () => finishFirst('first'));
    expect(result.current.data).toBe('second');
  });
});
