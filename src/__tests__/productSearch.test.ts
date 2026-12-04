import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import {
  searchProducts,
  searchProductsAndServices,
  isServiceOptionValue,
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

describe('productSearch - services on the PR page', () => {
  beforeEach(() => { post.mockReset(); __resetKnownProducts(); });
  const aws = { label: 'AWS Cloud Payment', value: 'S9', prod_code: 'AWS', uom_sno: 13, uom_name: 'Piece', prod_uom_con_uom_sno: null, item_type: 'service' as const, service_sno: 9 };

  it('the plain product search never asks for services', async () => {
    post.mockResolvedValue({ data: { data: { items: [bolt], total: 1 } } });
    await searchProducts('bolt');
    expect(post.mock.calls[0][1]).toEqual({ q: 'bolt', limit: PRODUCT_SEARCH_LIMIT });
  });

  it('searchProductsAndServices asks for services and remembers them like products', async () => {
    post.mockResolvedValue({ data: { data: { items: [bolt, aws], total: 2 } } });
    const r = await searchProductsAndServices(' aws ');
    expect(post.mock.calls[0][1]).toEqual({ q: 'aws', limit: PRODUCT_SEARCH_LIMIT, includeServices: true });
    expect(r.items).toHaveLength(2);
    expect(getKnownProduct('S9')?.item_type).toBe('service');
    expect(getKnownProduct('S9')?.service_sno).toBe(9);
    expect(getKnownProduct(7)?.item_type).toBeUndefined();
  });

  it('looks a chosen service up by its S-id only when services are requested', async () => {
    post.mockResolvedValue({ data: { data: { items: [aws], total: 1 } } });
    await fetchProductsByIds(['S9'], true);
    expect(post.mock.calls[0][1]).toEqual({ ids: ['S9'], includeServices: true });
    post.mockClear();
    await fetchProductsByIds([7]);
    expect(post.mock.calls[0][1]).toEqual({ ids: [7] });
  });

  it('isServiceOptionValue recognises only S<digits>', () => {
    expect(isServiceOptionValue('S12')).toBe(true);
    expect(isServiceOptionValue('S')).toBe(false);
    expect(isServiceOptionValue('12')).toBe(false);
    expect(isServiceOptionValue(12)).toBe(false);
    expect(isServiceOptionValue('SX1')).toBe(false);
    expect(isServiceOptionValue(null)).toBe(false);
  });
});
