import { useEffect, useRef, useState } from 'react';

export interface RemoteSearchState<T> {
  items: T[];
  /** Matches on the server (>= items.length). */
  total: number;
  /** A request is in flight (the previous items stay on screen meanwhile). */
  loading: boolean;
  error: string | null;
}

/** Wait this long after the last keystroke before asking the server. */
export const REMOTE_SEARCH_DELAY_MS = 250;

/**
 * Fetches options from the server for the keyword typed in a search dropdown.
 *  - the empty keyword (dropdown just opened, or the box was cleared) is fetched immediately;
 *  - any other keyword is fetched REMOTE_SEARCH_DELAY_MS after the last keystroke;
 *  - a newer keyword cancels the older request, and a late reply for an older keyword is ignored;
 *  - when `search` is undefined nothing is fetched (the dropdown is in local mode).
 * `search` may change identity every render — only `query` triggers a fetch.
 */
export function useRemoteSearch<T>(
  search: ((query: string, signal?: AbortSignal) => Promise<{ items: T[]; total: number }>) | undefined,
  query: string,
  delayMs: number = REMOTE_SEARCH_DELAY_MS,
): RemoteSearchState<T> {
  const [state, setState] = useState<RemoteSearchState<T>>({ items: [], total: 0, loading: !!search, error: null });
  const searchRef = useRef(search);
  searchRef.current = search;

  useEffect(() => {
    if (!searchRef.current) return;
    const ctrl = new AbortController();

    const run = async () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const r = await searchRef.current!(query, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setState({ items: r.items, total: r.total, loading: false, error: null });
      } catch {
        if (ctrl.signal.aborted) return;
        setState((s) => ({ ...s, loading: false, error: 'Could not load options. Please try again.' }));
      }
    };

    const timer = setTimeout(run, query.trim() === '' ? 0 : delayMs);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, delayMs]);

  return state;
}
