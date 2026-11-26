import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import {
  searchProducts,
  fetchProductsByIds,
  fetchAllProductOptions,
  getKnownProduct,
  PRODUCT_SEARCH_LIMIT,
  __resetKnownProducts,
} from '@/utils/productSearch';
import { apiSearchProductOptions, getAllRequiredMasterForOptions } from '@/Services/Api';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
const post = axios.post as unknown as ReturnType<typeof vi.fn>;

const bolt = { label: 'Hex Bolt', value: 7, prod_code: 'ELE-001', uom_sno: 3, uom_name: 'Nos', prod_uom_con_uom_sno: null };

describe('productSearch', () => {
  beforeEach(() => { post.mockReset(); __resetKnownProducts(); });

  it('sends only the keyword and a limit to the search endpoint', async () => {
    post.mockResolvedValue({ data: { success: true, data: { items: [bolt], total: 1 } } });
    const ctrl = new AbortController();
    const r = await searchProducts('  bolt ', ctrl.signal);

    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, cfg] = post.mock.calls[0];
    expect(url).toBe(apiSearchProductOptions);
    expect(body).toEqual({ q: 'bolt', limit: PRODUCT_SEARCH_LIMIT });
    expect(cfg.signal).toBe(ctrl.signal);
    expect(r).toEqual({ items: [bolt], total: 1 });
  });

  it('remembers every product it returns so the form can read its unit later', async () => {
    post.mockResolvedValue({ data: { data: { items: [bolt], total: 1 } } });
    expect(getKnownProduct(7)).toBeUndefined();
    await searchProducts('bolt');
    expect(getKnownProduct(7)?.uom_sno).toBe(3);
    expect(getKnownProduct('7')?.label).toBe('Hex Bolt');
    expect(getKnownProduct('')).toBeUndefined();
    expect(getKnownProduct(null)).toBeUndefined();
  });

  it('tolerates an empty / malformed response', async () => {
    post.mockResolvedValue({ data: {} });
    expect(await searchProducts('x')).toEqual({ items: [], total: 0 });
  });

  it('looks products up by id', async () => {
    post.mockResolvedValue({ data: { data: { items: [bolt], total: 1 } } });
    await fetchProductsByIds([7, '', null as any]);
    expect(post.mock.calls[0][1]).toEqual({ ids: [7] });
    expect(getKnownProduct(7)).toBeDefined();
    post.mockClear();
    expect(await fetchProductsByIds([])).toEqual([]);
    expect(post).not.toHaveBeenCalled();
  });

  it('the full list is only available through the explicit fetchAllProductOptions call', async () => {
    post.mockResolvedValue({ data: { data: { ProductMaster: [bolt, { ...bolt, value: 8, label: 'Nut' }] } } });
    const all = await fetchAllProductOptions();
    expect(post.mock.calls[0][0]).toBe(getAllRequiredMasterForOptions);
    expect(post.mock.calls[0][1]).toEqual({ masterFields: ['ProductMaster'] });
    expect(all).toHaveLength(2);
    expect(getKnownProduct(8)?.label).toBe('Nut');
  });
});
