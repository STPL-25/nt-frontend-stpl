import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { searchHsn, HSN_SEARCH_LIMIT } from '@/utils/hsnSearch';
import { apiSearchHsnOptions } from '@/Services/Api';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));
const post = axios.post as unknown as ReturnType<typeof vi.fn>;

const motor = { label: '8501 - ELECTRIC MOTORS AND GENERATORS  [18%]', value: '8501', hsn_code: '8501', hsn_description: 'ELECTRIC MOTORS AND GENERATORS', gst_rate: 18, rate_basis: 'Notified' };

describe('searchHsn', () => {
  beforeEach(() => post.mockReset());

  it('sends only the trimmed keyword and a limit to the HSN search endpoint', async () => {
    post.mockResolvedValue({ data: { success: true, data: { items: [motor], total: 34 } } });
    const ctrl = new AbortController();
    const r = await searchHsn('  electric motor ', ctrl.signal);

    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, cfg] = post.mock.calls[0];
    expect(url).toBe(apiSearchHsnOptions);
    expect(body).toEqual({ q: 'electric motor', limit: HSN_SEARCH_LIMIT });
    expect(cfg.withCredentials).toBe(true);
    expect(cfg.signal).toBe(ctrl.signal);
    expect(r).toEqual({ items: [motor], total: 34 });
  });

  it('the empty keyword (dropdown just opened) is a normal request', async () => {
    post.mockResolvedValue({ data: { data: { items: [motor], total: 21598 } } });
    await searchHsn('');
    expect(post.mock.calls[0][1]).toEqual({ q: '', limit: HSN_SEARCH_LIMIT });
  });

  it('falls back to the number of items when the server sends no total', async () => {
    post.mockResolvedValue({ data: { data: { items: [motor] } } });
    expect(await searchHsn('8501')).toEqual({ items: [motor], total: 1 });
  });

  it('tolerates an empty / malformed response', async () => {
    post.mockResolvedValue({ data: {} });
    expect(await searchHsn('x')).toEqual({ items: [], total: 0 });
  });
});
