/**
 * Option filtering for the "search-select" dropdown (CustomInputField).
 *
 * Why this exists: the dropdown used to mount one <CommandItem> per option and
 * let cmdk fuzzy-score every one of them on every keystroke. With a long
 * Product list (every product is offered to every department) that made the
 * dropdown slow to open and slow to type in. We now filter here, keep only the
 * best `limit` matches in the DOM, and tell the user how many more there are.
 */

export interface SearchOption {
  label: string;
  value: string | number;
  sublabel?: string;
  /** 'service' shows a small "Service" tag next to the label (the PR page's Product field lists services too). */
  item_type?: string;
}

/** How many options are rendered at once. The rest are reached by typing. */
export const SEARCH_SELECT_MAX_VISIBLE = 50;

export interface SearchResult<T extends SearchOption> {
  /** At most `limit` options, best matches first. */
  items: T[];
  /** Total number of options that matched (>= items.length). */
  total: number;
}

const norm = (s: unknown) => String(s ?? '').toLowerCase();

/**
 * Every whitespace-separated word the user typed must appear somewhere in the
 * label (order does not matter, so "steel pipe" finds "Pipe, Steel 2in").
 * Ranking: label starts with the text > a word in the label starts with it >
 * anywhere else; ties keep the original (master-data) order.
 * An empty query returns the first `limit` options untouched.
 */
export function filterSearchOptions<T extends SearchOption>(
  options: readonly T[],
  query: string,
  limit: number = SEARCH_SELECT_MAX_VISIBLE,
): SearchResult<T> {
  const q = norm(query).trim();
  if (!q) {
    return { items: options.slice(0, limit), total: options.length };
  }

  const tokens = q.split(/\s+/);
  const scored: { opt: T; rank: number; idx: number }[] = [];

  for (let idx = 0; idx < options.length; idx++) {
    const opt = options[idx];
    const label = norm(opt.label);
    const haystack = opt.sublabel ? `${label} ${norm(opt.sublabel)}` : label;
    if (!tokens.every((t) => haystack.includes(t))) continue;

    let rank = 2;
    if (label.startsWith(q)) rank = 0;
    else if (tokens.every((t) => label.startsWith(t) || label.includes(` ${t}`))) rank = 1;
    scored.push({ opt, rank, idx });
  }

  scored.sort((a, b) => a.rank - b.rank || a.idx - b.idx);
  return { items: scored.slice(0, limit).map((s) => s.opt), total: scored.length };
}
