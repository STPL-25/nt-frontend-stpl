import axios from 'axios';
import { apiSearchProductOptions, getAllRequiredMasterForOptions } from '@/Services/Api';

/**
 * Keyword search for product pickers.
 *
 * Request forms used to download every product on page load and filter in the browser. They now call
 * searchProducts(keyword) — one request per pause in typing — and the backend returns at most
 * PRODUCT_SEARCH_LIMIT matches. Every product returned is remembered in `known`, so the form can still read
 * its unit of measure etc. (getKnownProduct) after the dropdown's results have moved on to another keyword.
 */

export interface ProductOption {
  label: string;
  /** A product's id, or 'S<service_sno>' for a service (only the PR page's search returns services). */
  value: string | number;
  prod_code?: string | null;
  uom_sno?: number | string | null;
  uom_name?: string | null;
  prod_uom_con_uom_sno?: number | string | null;
  /** 'service' for a service option; absent for products. */
  item_type?: 'service';
  service_sno?: number | null;
}

export interface RemoteSearchResult {
  items: ProductOption[];
  /** Total number of matches on the server (>= items.length). */
  total: number;
}

/** What a remote-search dropdown calls with the typed keyword ('' = first page). */
export type RemoteSearchFn = (query: string, signal?: AbortSignal) => Promise<RemoteSearchResult>;

export const PRODUCT_SEARCH_LIMIT = 50;

const known = new Map<string, ProductOption>();

const remember = (items: ProductOption[]) => {
  items.forEach((p) => known.set(String(p.value), p));
};

/** A product this page has already received from the server (search result or by-id lookup), if any. */
export const getKnownProduct = (id: unknown): ProductOption | undefined =>
  id === undefined || id === null || id === '' ? undefined : known.get(String(id));

const runSearch = async (query: string, signal: AbortSignal | undefined, includeServices: boolean): Promise<RemoteSearchResult> => {
  const res = await axios.post(
    apiSearchProductOptions,
    { q: query.trim(), limit: PRODUCT_SEARCH_LIMIT, ...(includeServices ? { includeServices: true } : {}) },
    { withCredentials: true, signal },
  );
  const data = res?.data?.data;
  const items: ProductOption[] = Array.isArray(data?.items) ? data.items : [];
  remember(items);
  return { items, total: typeof data?.total === 'number' ? data.total : items.length };
};

export const searchProducts: RemoteSearchFn = (query, signal) => runSearch(query, signal, false);

/** The PR page's Product field: products AND the active services (value 'S<service_sno>', item_type 'service'). */
export const searchProductsAndServices: RemoteSearchFn = (query, signal) => runSearch(query, signal, true);

/** True for a service option / value ('S12'); products have plain numeric ids. */
export const isServiceOptionValue = (value: unknown): boolean => typeof value === 'string' && /^S[0-9]+$/.test(value);

/**
 * Looks up specific products by id (e.g. to restore the unit order for an item being edited).
 * Pass includeServices for the PR page, whose ids may be services ('S12').
 */
export async function fetchProductsByIds(ids: Array<string | number>, includeServices = false): Promise<ProductOption[]> {
  const wanted = ids.filter((id) => id !== '' && id !== null && id !== undefined);
  if (wanted.length === 0) return [];
  const res = await axios.post(apiSearchProductOptions, { ids: wanted, ...(includeServices ? { includeServices: true } : {}) }, { withCredentials: true });
  const items: ProductOption[] = Array.isArray(res?.data?.data?.items) ? res.data.data.items : [];
  remember(items);
  return items;
}

/**
 * The complete active product list. ONLY for the explicit Excel "download template" / "import items" buttons,
 * which must map product names to ids across the whole catalogue — never call this on page load.
 */
export async function fetchAllProductOptions(): Promise<ProductOption[]> {
  const res = await axios.post(
    getAllRequiredMasterForOptions,
    { masterFields: ['ProductMaster'] },
    { withCredentials: true },
  );
  const all: ProductOption[] = res?.data?.data?.ProductMaster ?? [];
  remember(all);
  return all;
}

/** Test helper. */
export const __resetKnownProducts = () => known.clear();
