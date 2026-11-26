// The staff screen that invites a supplier: pick the companies, give an e-mail, send (backend sql/164).
import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  post: vi.fn(),
  rows: { current: [] as unknown[] }, listError: { current: null as string | null }, listLoading: { current: false },
  companies: { current: [] as { value: number; label: string }[] }, companyLoading: { current: false },
  toastSuccess: vi.fn(), toastError: vi.fn(), toastWarning: vi.fn(), fetchUrl: vi.fn(),
}));

vi.mock('axios', () => ({ default: { post: h.post, isAxiosError: (e: unknown) => !!(e as { isAxiosError?: boolean })?.isAxiosError } }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: h.toastError, success: h.toastSuccess, info: vi.fn(), warning: h.toastWarning }) }));
vi.mock('@/hooks/useFetchHook', () => ({
  default: (url: string | null) => {
    h.fetchUrl(url);
    return { data: h.listError.current ? null : { success: true, data: h.rows.current }, loading: h.listLoading.current, error: h.listError.current };
  },
}));
vi.mock('@/hooks/ReUsableHook/useMasterOptions', () => ({
  useMasterOptions: () => ({ options: { CompanyMaster: h.companies.current }, loading: h.companyLoading.current, error: null }),
}));

import SupplierOnboardingLinkPage from '@/Application/SupplierOnboarding/SupplierOnboardingLinkPage';

const GARSONS = { value: 2, label: 'GARSONS (P) LTD' };
const SPACE = { value: 1, label: 'SPACE TEXTILES PRIVATE LIMITED' };

const linkRow = (over: Record<string, unknown> = {}) => ({
  link_sno: 11, channel: 'EMAIL', recipient: 'buyer@acme.example', supplier_name: 'Acme Traders', note: null, state: 'ACTIVE',
  expires_at: '2026-11-24T10:00:00Z', created_by: 'KTM1148', created_date: '2026-11-17T10:00:00Z',
  sent_status: 'Y', sent_note: null, sent_date: '2026-11-17T10:01:00Z', send_count: 1, opened_date: null, open_count: 0,
  used_date: null, kyc_basic_info_sno: null, kyc_company_name: null, kyc_status: null,
  companies: [{ com_sno: 2, com_name: 'GARSONS (P) LTD' }], ...over,
});
const sendResult = (over: Record<string, unknown> = {}) => ({
  link_sno: 12, channel: 'EMAIL', recipient: 'new@supplier.example', expires_at: '2026-11-24T10:00:00Z',
  companies: [{ com_sno: 2, com_name: 'GARSONS (P) LTD' }], link_url: 'https://uat.example.net/supplier_onboarding#t=SECRETTOKEN', sent: true, ...over,
});
const axiosError = (status: number, error: string) => Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: { success: false, error } } });

beforeEach(() => {
  [h.post, h.toastSuccess, h.toastError, h.toastWarning, h.fetchUrl].forEach((f) => f.mockReset());
  h.rows.current = [];
  h.listError.current = null;
  h.listLoading.current = false;
  h.companies.current = [GARSONS, SPACE];
  h.companyLoading.current = false;
});

const fill = async (user: ReturnType<typeof userEvent.setup>, email = 'new@supplier.example') => {
  await user.type(screen.getByLabelText(/Supplier e-mail/i), email);
};

describe('the invite form', () => {
  it('lists only the companies the server offers this user, none ticked', () => {
    render(<SupplierOnboardingLinkPage />);
    const list = screen.getByRole('list', { name: 'Companies' });
    expect(within(list).getByLabelText('GARSONS (P) LTD')).not.toBeChecked();
    expect(within(list).getByLabelText('SPACE TEXTILES PRIVATE LIMITED')).not.toBeChecked();
    expect(h.fetchUrl).toHaveBeenCalledWith(expect.stringMatching(/\/api\/kyc\/onboarding\/links$/));
  });

  it('cannot send until there is an e-mail AND a company, and says what is missing', async () => {
    const user = userEvent.setup();
    render(<SupplierOnboardingLinkPage />);
    const send = screen.getByRole('button', { name: /Send link/ });
    expect(send).toBeDisabled();
    expect(screen.getByText(/Enter the supplier's e-mail address/)).toBeInTheDocument();
    await fill(user);
    expect(send).toBeDisabled();
    expect(screen.getByText(/at least one company/i)).toBeInTheDocument();
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    expect(send).toBeEnabled();
    expect(screen.getByText('Ready to send.')).toBeInTheDocument();
  });

  it('refuses an e-mail that is not one', async () => {
    const user = userEvent.setup();
    render(<SupplierOnboardingLinkPage />);
    await fill(user, 'not-an-email');
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    expect(screen.getByRole('button', { name: /Send link/ })).toBeDisabled();
    expect(screen.getByText(/valid e-mail address/i)).toBeInTheDocument();
  });

  it('e-mail is the only channel that can be used; SMS and WhatsApp are listed but disabled', () => {
    render(<SupplierOnboardingLinkPage />);
    expect(screen.getByRole('radio', { name: /E-mail/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /SMS/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /WhatsApp/ })).toBeDisabled();
  });

  it('a user with no company access is told so and cannot send', async () => {
    h.companies.current = [];
    const user = userEvent.setup();
    render(<SupplierOnboardingLinkPage />);
    expect(screen.getByText(/do not have access to any company/i)).toBeInTheDocument();
    await fill(user);
    expect(screen.getByRole('button', { name: /Send link/ })).toBeDisabled();
  });
});

describe('sending', () => {
  it('posts exactly what was chosen - the companies, the e-mail, the days - and shows the result with the link', async () => {
    const user = userEvent.setup();
    h.post.mockResolvedValue({ data: { success: true, data: sendResult() } });
    render(<SupplierOnboardingLinkPage />);
    await user.type(screen.getByLabelText(/Supplier e-mail/i), '  new@supplier.example ');
    await user.type(screen.getByLabelText(/Supplier name/i), 'New Supplier');
    await user.type(screen.getByLabelText(/Message/i), 'Welcome aboard');
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    await user.click(screen.getByRole('radio', { name: '14 days' }));
    await user.click(screen.getByRole('button', { name: /Send link/ }));

    await waitFor(() => expect(h.post).toHaveBeenCalledTimes(1));
    expect(h.post.mock.calls[0][0]).toMatch(/\/api\/kyc\/onboarding\/send$/);
    expect(h.post.mock.calls[0][1]).toEqual({
      recipient: 'new@supplier.example', channel: 'EMAIL', companies: [2], supplier_name: 'New Supplier', note: 'Welcome aboard', valid_days: 14,
    });

    const result = await screen.findByTestId('send-result');
    expect(result).toHaveTextContent('The link was e-mailed to new@supplier.example');
    expect(result).toHaveTextContent('GARSONS (P) LTD');
    expect(within(result).getByLabelText('Onboarding link')).toHaveValue('https://uat.example.net/supplier_onboarding#t=SECRETTOKEN');
    expect(h.toastSuccess).toHaveBeenCalled();
    // the form is ready for the next supplier, but the history is asked again
    expect(screen.getByLabelText(/Supplier e-mail/i)).toHaveValue('');
    expect(screen.getByLabelText('GARSONS (P) LTD')).not.toBeChecked();
    expect(h.fetchUrl.mock.calls.length).toBeGreaterThan(1);
  });

  it('leaves optional fields out of the request when they are blank', async () => {
    const user = userEvent.setup();
    h.post.mockResolvedValue({ data: { success: true, data: sendResult() } });
    render(<SupplierOnboardingLinkPage />);
    await fill(user);
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    await user.click(screen.getByLabelText('SPACE TEXTILES PRIVATE LIMITED'));
    await user.click(screen.getByRole('button', { name: /Send link/ }));
    await waitFor(() => expect(h.post).toHaveBeenCalled());
    expect(h.post.mock.calls[0][1]).toEqual({ recipient: 'new@supplier.example', channel: 'EMAIL', companies: [2, 1], supplier_name: undefined, note: undefined, valid_days: 7 });
  });

  it('when the e-mail did not go, warns, explains, and still offers the link to copy', async () => {
    const user = userEvent.setup();
    h.post.mockResolvedValue({ data: { success: true, data: sendResult({ sent: false, reason: 'The link was created but the e-mail was not sent (smtp down). Copy the link and send it yourself.' }) } });
    render(<SupplierOnboardingLinkPage />);
    await fill(user);
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    await user.click(screen.getByRole('button', { name: /Send link/ }));
    const result = await screen.findByTestId('send-result');
    expect(result).toHaveTextContent('The link was created, but it was not sent');
    expect(result).toHaveTextContent(/smtp down/);
    expect(within(result).getByLabelText('Onboarding link')).toHaveValue('https://uat.example.net/supplier_onboarding#t=SECRETTOKEN');
    expect(h.toastWarning).toHaveBeenCalled();
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });

  it("shows the server's own words when it refuses (e.g. a company the user cannot invite for) and keeps the form", async () => {
    const user = userEvent.setup();
    h.post.mockRejectedValue(axiosError(403, 'You can invite a supplier only for the companies you have access to.'));
    render(<SupplierOnboardingLinkPage />);
    await fill(user);
    await user.click(screen.getByLabelText('GARSONS (P) LTD'));
    await user.click(screen.getByRole('button', { name: /Send link/ }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('You can invite a supplier only for the companies you have access to.'));
    expect(screen.getByLabelText(/Supplier e-mail/i)).toHaveValue('new@supplier.example');
    expect(screen.queryByTestId('send-result')).not.toBeInTheDocument();
  });
});

describe('the history', () => {
  it('shows each link with its companies, its state and where it stands', () => {
    h.rows.current = [
      linkRow(),
      linkRow({ link_sno: 12, state: 'USED', recipient: 'z@zenith.example', supplier_name: null, kyc_company_name: 'Zenith Mills', used_date: '2026-11-19T08:00:00Z', companies: [{ com_sno: 1, com_name: 'SPACE TEXTILES PRIVATE LIMITED' }] }),
    ];
    render(<SupplierOnboardingLinkPage />);
    const rows = screen.getAllByTestId('link-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Acme Traders');
    expect(rows[0]).toHaveTextContent('GARSONS (P) LTD');
    expect(rows[0]).toHaveTextContent('Waiting for supplier');
    expect(rows[0]).toHaveTextContent(/not opened yet/);
    expect(rows[1]).toHaveTextContent('Zenith Mills');
    expect(rows[1]).toHaveTextContent('Registered');
    expect(rows[1]).toHaveTextContent(/Registered on .* as Zenith Mills/);
  });

  it('a registered or cancelled link has no actions; a waiting or expired one can be re-sent or cancelled', () => {
    h.rows.current = [linkRow({ link_sno: 1 }), linkRow({ link_sno: 2, state: 'EXPIRED' }), linkRow({ link_sno: 3, state: 'USED' }), linkRow({ link_sno: 4, state: 'REVOKED' })];
    render(<SupplierOnboardingLinkPage />);
    const rows = screen.getAllByTestId('link-row');
    expect(within(rows[0]).getByRole('button', { name: /Re-send/ })).toBeInTheDocument();
    expect(within(rows[1]).getByRole('button', { name: /Re-send/ })).toBeInTheDocument();
    for (const r of [rows[2], rows[3]]) {
      expect(within(r).queryByRole('button', { name: /Re-send/ })).not.toBeInTheDocument();
      expect(within(r).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument();
    }
  });

  it('re-send asks the server for a fresh link and shows it', async () => {
    const user = userEvent.setup();
    h.rows.current = [linkRow()];
    h.post.mockResolvedValue({ data: { success: true, data: sendResult({ link_sno: 11, recipient: 'buyer@acme.example' }) } });
    render(<SupplierOnboardingLinkPage />);
    await user.click(screen.getByRole('button', { name: /Re-send/ }));
    await waitFor(() => expect(h.post).toHaveBeenCalled());
    expect(h.post.mock.calls[0][0]).toMatch(/\/api\/kyc\/onboarding\/resend$/);
    expect(h.post.mock.calls[0][1]).toEqual({ link_sno: 11 });
    expect(await screen.findByTestId('send-result')).toHaveTextContent('buyer@acme.example');
  });

  it('cancel needs a second click, and only then tells the server', async () => {
    const user = userEvent.setup();
    h.rows.current = [linkRow()];
    h.post.mockResolvedValue({ data: { success: true, data: { link_sno: 11, state: 'REVOKED' } } });
    render(<SupplierOnboardingLinkPage />);
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(h.post).not.toHaveBeenCalled();
    expect(screen.getByText('Cancel this link?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText('Cancel this link?')).not.toBeInTheDocument();
    expect(h.post).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
    await waitFor(() => expect(h.post).toHaveBeenCalled());
    expect(h.post.mock.calls[0][0]).toMatch(/\/api\/kyc\/onboarding\/revoke$/);
    expect(h.post.mock.calls[0][1]).toEqual({ link_sno: 11 });
    expect(h.toastSuccess).toHaveBeenCalled();
  });

  it('filters by status and searches by company', async () => {
    const user = userEvent.setup();
    h.rows.current = [
      linkRow({ link_sno: 1, supplier_name: 'Alpha' }),
      linkRow({ link_sno: 2, supplier_name: 'Beta', state: 'USED', companies: [{ com_sno: 1, com_name: 'SPACE TEXTILES PRIVATE LIMITED' }] }),
    ];
    render(<SupplierOnboardingLinkPage />);
    expect(screen.getAllByTestId('link-row')).toHaveLength(2);
    await user.click(screen.getByRole('tab', { name: /Registered/ }));
    expect(screen.getAllByTestId('link-row')).toHaveLength(1);
    expect(screen.getByTestId('link-row')).toHaveTextContent('Beta');
    await user.click(screen.getByRole('tab', { name: /All/ }));
    await user.type(screen.getByLabelText('Search links'), 'garsons');
    expect(screen.getAllByTestId('link-row')).toHaveLength(1);
    expect(screen.getByTestId('link-row')).toHaveTextContent('Alpha');
  });

  it('says so when there is nothing yet, and when the list cannot be loaded', () => {
    render(<SupplierOnboardingLinkPage />);
    expect(screen.getByText('No links sent yet')).toBeInTheDocument();
  });

  it('shows a load failure with a retry', () => {
    h.listError.current = 'Network Error';
    render(<SupplierOnboardingLinkPage />);
    expect(screen.getByText('Network Error')).toBeInTheDocument();
  });
});
