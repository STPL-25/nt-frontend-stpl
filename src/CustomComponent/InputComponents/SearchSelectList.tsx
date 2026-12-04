import { useMemo, useState } from "react";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import {
  filterSearchOptions,
  SEARCH_SELECT_MAX_VISIBLE,
  type SearchOption,
} from "./searchSelectFilter";
import { useRemoteSearch } from "./useRemoteSearch";

interface SearchSelectListProps {
  /** Used in the search box placeholder, e.g. "Product" -> "Search product...". */
  label: string;
  /** Ready-made options (local mode). Ignored when `remoteSearch` is given. */
  options: SearchOption[];
  /**
   * Remote mode: ask the server for the options matching the typed keyword instead of holding the whole list.
   * Nothing is requested until this list is mounted, i.e. the dropdown is opened.
   */
  remoteSearch?: (query: string, signal?: AbortSignal) => Promise<{ items: SearchOption[]; total: number }>;
  onSelect: (value: string, option: SearchOption) => void;
}

/**
 * The searchable list inside a "search-select" popover. It is only mounted while the popover is open, so the
 * search text resets every time it opens. cmdk's own filtering is switched off:
 *  - local mode filters with filterSearchOptions and renders at most SEARCH_SELECT_MAX_VISIBLE rows;
 *  - remote mode shows whatever the server returned for the keyword (already limited server-side).
 */
export function SearchSelectList({ label, options, remoteSearch, onSelect }: SearchSelectListProps) {
  const [query, setQuery] = useState("");

  const local = useMemo(
    () => (remoteSearch ? { items: [] as SearchOption[], total: 0 } : filterSearchOptions(options, query)),
    [remoteSearch, options, query],
  );
  const remote = useRemoteSearch<SearchOption>(remoteSearch, query);

  const items = remoteSearch ? remote.items : local.items;
  const total = remoteSearch ? remote.total : local.total;
  const loading = remoteSearch ? remote.loading : false;
  const error = remoteSearch ? remote.error : null;

  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder={`Search ${label.toLowerCase()}...`}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {loading ? "Searching..." : error ?? "No options found."}
        </CommandEmpty>
        <CommandGroup>
          {items.map((option) => (
            <CommandItem
              key={option.value}
              value={String(option.value)}
              onSelect={() => onSelect(String(option.value), option)}
              className="items-start"
            >
              {/* wraps (and breaks a very long unbroken word) instead of widening the list */}
              <span className="min-w-0 break-words">{option.label}</span>
              {option.item_type === "service" && (
                <span className="ml-auto shrink-0 rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                  Service
                </span>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
        {items.length > 0 && (loading || error || total > items.length) && (
          <div className="px-3 py-2 text-xs text-muted-foreground border-t">
            {loading
              ? "Searching..."
              : error ?? `Showing ${items.length} of ${total} - type to narrow down`}
          </div>
        )}
      </CommandList>
    </Command>
  );
}

export { SEARCH_SELECT_MAX_VISIBLE };
