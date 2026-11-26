// /supplier_onboarding#t=<token> - the supplier's side of an onboarding link (backend sql/164).
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ post: vi.fn(), entry: vi.fn() }));

vi.mock('axios', () => ({
  default: { post: h.post, isAxiosError: (e: unknown) => !!(e as { isAxiosError?: boolean })?.isAxiosError },
}));
// the real form is a huge screen of its own: here it is only a stand-in that shows what the page hands it
vi.mock('@/Application/Kyc-Screen/SupplierKYCEntry', () => ({
  default: (props: { onboardingToken?: string; onSubmitted?: () => void; submitUrl?: string }) => {
    h.entry(props);
    return (
      <div data-testid="kyc-form">
        <span data-testid="kyc-token">{props.onboardingToken}</span>
        <button type="button" onClick={() => props.onSubmitted?.()}>submit-kyc</button>
      </div>
    );
  },
}));

import SupplierKycPage from '@/ApplicationPages/SupplierKycPage';

const TOKEN = 'Qx9_' + 'abcDEF-12'.repeat(8); // 76 URL-safe characters
const invitation = (over: Record<string, unknown> = {}) => ({
  recipient_hint: 'bu***@acme.example', supplier_name: 'Acme Traders', expires_at: '2026-11-24T10:00:00Z',
  companies: [{ com_sno: 2, com_name: 'GARSONS (P) LTD' }], ...over,
});
const axiosError = (status: number, error: string) => Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, error } } });
const visit = (hash: string, search = '') => {
  window.history.replaceState(null, '', `/supplier_onboarding${search}${hash}`);
  return render(<SupplierKycPage />);
};

beforeEach(() => {
  h.post.mockReset();
  h.entry.mockReset();
});
afterEach(() => window.history.replaceState(null, '', '/'));

describe('opening the link', () => {
  it('without a link shows an explanation and NEVER the form - the old open page is gone', async () => {
    visit('');
    expect(await screen.findByText('This link cannot be used')).toBeInTheDocument();
    expect(screen.getByText(/needs the private link we sent you/i)).toBeInTheDocument();
    expect(screen.queryByTestId('kyc-form')).not.toBeInTheDocument();
    expect(h.post).not.toHaveBeenCalled();
  });

  it('a malformed token never reaches the server either', async () => {
    visit('#t=not-a-real-token');
    expect(await screen.findByText('This link cannot be used')).toBeInTheDocument();
    expect(h.post).not.toHaveBeenCalled();
    expect(screen.queryByTestId('kyc-form')).not.toBeInTheDocument();
  });

  it('sends the token in the BODY (never in the URL) and shows the companies it is for', async () => {
    h.post.mockResolvedValue({ data: { success: true, data: invitation() } });
    visit(`#t=${TOKEN}`);
    const banner = await screen.findByTestId('invitation-banner');
    expect(h.post).toHaveBeenCalledTimes(1);
    expect(h.post.mock.calls[0][0]).toMatch(/\/api\/public_kyc\/onboarding\/open$/);
    expect(h.post.mock.calls[0][0]).not.toContain(TOKEN);
    expect(h.post.mock.calls[0][1]).toEqual({ token: TOKEN });
    expect(banner).toHaveTextContent('Acme Traders');
    expect(banner).toHaveTextContent('GARSONS (P) LTD');
    expect(banner).toHaveTextContent('bu***@acme.example');
  });

  it('lists several companies as a sentence', async () => {
    h.post.mockResolvedValue({ data: { success: true, data: invitation({ companies: [{ com_sno: 2, com_name: 'GARSONS (P) LTD' }, { com_sno: 1, com_name: 'SPACE TEXTILES PRIVATE LIMITED' }] }) } });
    visit(`#t=${TOKEN}`);
    expect(await screen.findByTestId('invitation-banner')).toHaveTextContent('GARSONS (P) LTD and SPACE TEXTILES PRIVATE LIMITED');
  });

  it('hands the form its token and the PUBLIC endpoints', async () => {
    h.post.mockResolvedValue({ data: { success: true, data: invitation() } });
    visit(`#t=${TOKEN}`);
    expect(await screen.findByTestId('kyc-form')).toBeInTheDocument();
    expect(screen.getByTestId('kyc-token')).toHaveTextContent(TOKEN);
    const props = h.entry.mock.calls[h.entry.mock.calls.length - 1][0] as { submitUrl: string; masterOptionsUrl: string };
    expect(props.submitUrl).toMatch(/\/api\/public_kyc\/create_kyc_records$/);
    expect(props.masterOptionsUrl).toMatch(/\/api\/public_kyc\/master_options$/);
  });

  it('also accepts ?t= for a mail client that rewrote the link', async () => {
    h.post.mockResolvedValue({ data: { success: true, data: invitation() } });
    visit('', `?t=${TOKEN}`);
    expect(await screen.findByTestId('kyc-form')).toBeInTheDocument();
    expect(h.post.mock.calls[0][1]).toEqual({ token: TOKEN });
  });

  it.each([
    ['used', 'This link has already been used to register.'],
    ['cancelled', 'This link was cancelled. Ask our purchase team to send you a new one.'],
    ['expired', 'This link has expired. Ask our purchase team to send you a new one.'],
  ])('a %s link says so and shows no form', async (_n, message) => {
    h.post.mockRejectedValue(axiosError(410, message));
    visit(`#t=${TOKEN}`);
    expect(await screen.findByText('This link cannot be used')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(message.slice(0, 30)))).toBeInTheDocument();
    expect(screen.getByText(/ask for a new link/i)).toBeInTheDocument();
    expect(screen.queryByTestId('kyc-form')).not.toBeInTheDocument();
  });

  it('a server failure gets a plain message, not a stack trace', async () => {
    h.post.mockRejectedValue(axiosError(500, 'Something went wrong on our side. Please try again in a few minutes.'));
    visit(`#t=${TOKEN}`);
    expect(await screen.findByText(/Something went wrong on our side/)).toBeInTheDocument();
  });
});

describe('after the KYC is saved', () => {
  it('shows a thank-you naming the companies instead of an empty form (the link is spent)', async () => {
    const user = userEvent.setup();
    h.post.mockResolvedValue({ data: { success: true, data: invitation() } });
    visit(`#t=${TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'submit-kyc' }));
    expect(await screen.findByText(/your KYC was submitted/i)).toBeInTheDocument();
    expect(screen.getByText('GARSONS (P) LTD')).toBeInTheDocument();
    expect(screen.getByText(/link has now been used/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('kyc-form')).not.toBeInTheDocument());
  });
});

describe('the page itself', () => {
  it('asks crawlers not to index it and browsers not to pass the address on', async () => {
    h.post.mockResolvedValue({ data: { success: true, data: invitation() } });
    const { unmount } = visit(`#t=${TOKEN}`);
    await screen.findByTestId('kyc-form');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
    expect(document.head.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer');
    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });
});
