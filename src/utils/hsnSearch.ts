import axios from 'axios';
import { apiSearchHsnOptions } from '@/Services/Api';
import type { RemoteSearchFn } from '@/utils/productSearch';

/**
 * Keyword search for the Product form's HSN picker.
 *
 * The HSN master has ~21.7 thousand codes, so the form never downloads it: the dropdown asks the server for the
 * codes matching what the user types (every word in the description, or the start of the code - "electric motor",
 * "8501") and gets at most HSN_SEARCH_LIMIT back. The option value is the HSN code, which is what the product stores;
 * the label reads "8501 - ELECTRIC MOTORS ...  [18%]".
 */

export const HSN_SEARCH_LIMIT = 50;

export const searchHsn: RemoteSearchFn = async (query, signal) => {
  const res = await axios.post(
    apiSearchHsnOptions,
    { q: query.trim(), limit: HSN_SEARCH_LIMIT },
    { withCredentials: true, signal },
  );
  const data = res?.data?.data;
  const items = Array.isArray(data?.items) ? data.items : [];
  return { items, total: typeof data?.total === 'number' ? data.total : items.length };
};
