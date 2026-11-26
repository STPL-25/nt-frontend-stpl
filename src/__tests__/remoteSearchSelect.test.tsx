import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

// jsdom has no ResizeObserver / scrollIntoView; cmdk and Radix Popover need them.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as any;
(Element.prototype as any).scrollIntoView = vi.fn();

import { useRemoteSearch, REMOTE_SEARCH_DELAY_MS } from '@/CustomComponent/InputComponents/useRemoteSearch';
import { CustomInputField } from '@/CustomComponent/InputComponents/CustomInputField';

const result = (labels: string[], total = labels.length) => ({
  items: labels.map((label, i) => ({ value: i + 1, label })),
  total,
});

describe('useRemoteSearch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fetches the empty keyword immediately, once', async () => {
    const search = vi.fn().mockResolvedValue(result(['A', 'B']));
    const { result: r } = renderHook(() => useRemoteSearch(search, ''));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe('');
    expect(r.current.items.map((o: any) => o.label)).toEqual(['A', 'B']);
    expect(r.current.loading).toBe(false);
  });

  it('does not ask the server again for every keystroke - only for the last keyword after a pause', async () => {
    const search = vi.fn().mockResolvedValue(result(['Steel Pipe']));
    const { rerender } = renderHook(({ q }) => useRemoteSearch(search, q), { initialProps: { q: '' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    search.mockClear();

    for (const q of ['s', 'st', 'ste', 'stee', 'steel']) {
      rerender({ q });
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    }
    expect(search).not.toHaveBeenCalled(); // still typing

    await act(async () => { await vi.advanceTimersByTimeAsync(REMOTE_SEARCH_DELAY_MS); });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe('steel');
  });

  it('ignores a late reply for an older keyword and aborts the older request', async () => {
    let resolveOld: (v: any) => void = () => {};
    const signals: AbortSignal[] = [];
    const search = vi.fn((q: string, signal?: AbortSignal) => {
      signals.push(signal!);
      if (q === 'old') return new Promise((res) => { resolveOld = res; });
      return Promise.resolve(result(['New match']));
    });
    const { result: r, rerender } = renderHook(({ q }) => useRemoteSearch(search as any, q), { initialProps: { q: 'old' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(REMOTE_SEARCH_DELAY_MS); });
    rerender({ q: 'new' });
    await act(async () => { await vi.advanceTimersByTimeAsync(REMOTE_SEARCH_DELAY_MS); });
    expect(r.current.items.map((o: any) => o.label)).toEqual(['New match']);

    expect(signals[0].aborted).toBe(true);
    await act(async () => { resolveOld(result(['Stale'])); await vi.advanceTimersByTimeAsync(0); });
    expect(r.current.items.map((o: any) => o.label)).toEqual(['New match']);
  });

  it('reports an error and keeps going when the request fails', async () => {
    const search = vi.fn().mockRejectedValue(new Error('boom'));
    const { result: r } = renderHook(() => useRemoteSearch(search, ''));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(r.current.error).toMatch(/could not load/i);
    expect(r.current.loading).toBe(false);
  });

  it('does nothing without a search function (local mode)', async () => {
    const { result: r } = renderHook(() => useRemoteSearch(undefined, 'abc'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(r.current).toEqual({ items: [], total: 0, loading: false, error: null });
  });
});

describe('CustomInputField search-select with remoteSearch', () => {
  const Harness = ({ search, onPick }: { search: any; onPick?: (v: string) => void }) => {
    const [v, setV] = useState('');
    return (
      <CustomInputField
        field="prod_sno"
        label="Product"
        type="search-select"
        options={[]}
        remoteSearch={search}
        value={v}
        onChange={(x: string) => { setV(x); onPick?.(x); }}
      />
    );
  };

  it('requests nothing until the dropdown is opened, then searches by the typed keyword', async () => {
    const search = vi.fn(async (q: string) =>
      q === ''
        ? { items: [{ value: 1, label: 'Steel Pipe' }, { value: 2, label: 'Copper Wire' }], total: 120 }
        : { items: [{ value: 1, label: 'Steel Pipe' }], total: 1 });
    const user = userEvent.setup();
    render(<Harness search={search} />);

    expect(search).not.toHaveBeenCalled(); // page load: no product download

    await user.click(screen.getByRole('combobox'));
    await waitFor(() => expect(search).toHaveBeenCalledWith('', expect.anything()));
    expect(await screen.findByText('Copper Wire')).toBeInTheDocument();
    expect(screen.getByText(/Showing 2 of 120/)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/search product/i), 'steel');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('steel', expect.anything()), { timeout: 2000 });
    await waitFor(() => expect(screen.queryByText('Copper Wire')).not.toBeInTheDocument());
    // never one request per letter
    expect(search.mock.calls.map((c) => c[0]).filter((q) => q !== '')).toEqual(['steel']);
  });

  it('keeps the chosen product on the button even though it is not in `options`', async () => {
    const search = vi.fn(async () => ({ items: [{ value: 7, label: 'Hex Bolt' }], total: 1 }));
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(<Harness search={search} onPick={onPick} />);

    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByText('Hex Bolt'));

    expect(onPick).toHaveBeenCalledWith('7');
    expect(screen.getByRole('combobox')).toHaveTextContent('Hex Bolt');
  });

  it('shows the parent-supplied label for a value that was set from outside (e.g. editing a saved item)', () => {
    render(
      <CustomInputField
        field="prod_sno" label="Product" type="search-select" options={[]}
        remoteSearch={vi.fn()} value="42" selectedLabel="Packing Tape" onChange={() => {}}
      />,
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('Packing Tape');
  });
});
