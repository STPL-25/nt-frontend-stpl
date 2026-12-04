import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';

vi.mock('axios');
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/globalState/hooks/usePermissions', () => ({
  usePermissions: () => ({ canCreate: () => true, canEdit: () => true, canDelete: () => true, canView: () => true }),
}));
vi.mock('@/hooks/ReUsableHook/useMasterOptions', () => ({ useMasterOptions: () => ({ options: { VendorMaster: [] } }) }));
vi.mock('@/Services/Socket', () => ({
  socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
  SOCKET_CONNECT: 'connect', SOCKET_JOIN_PAYMENT: 'join-payment', SOCKET_LEAVE_PAYMENT: 'leave-payment', SOCKET_PAYMENT_RELEASED: 'payment:released',
}));

import PaymentPage from '@/Application/Payment/PaymentPage';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ADVANCES = [
  {
    advance_due_sno: 11, source_type: 'AGREEMENT', po_basic_sno: null, po_no: null, adv_stage_no: null, agreement_sno: 5, agreement_no: 'SA-2026-0005',
    vendor_sno: 9, vendor_name: 'Acme Services', com_sno: 1, div_sno: 1, brn_sno: 1, dept_sno: 3, com_name: 'Space Textiles',
    amount: 400000, due_date: '2026-12-01', advance_type: 'Fixed', description: null, status: 'DUE', is_overdue: true,
  },
  {
    advance_due_sno: 12, source_type: 'PO', po_basic_sno: 77, po_no: 'PO-77', adv_stage_no: 1, agreement_sno: null, agreement_no: null,
    vendor_sno: 10, vendor_name: 'Beta Traders', com_sno: 1, div_sno: 1, brn_sno: 1, dept_sno: 3, com_name: 'Space Textiles',
    amount: 25000, due_date: '2026-12-20', advance_type: 'Quotation', description: null, status: 'DUE', is_overdue: false,
  },
];

let advanceRows: unknown[];
const getUrls = () => vi.mocked(axios.get).mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  vi.clearAllMocks();
  advanceRows = ADVANCES;
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    if (String(url).endsWith('/advances-due')) return { data: { data: advanceRows } };
    return { data: { data: [] } };
  });
  vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 61, payment_no: 'PAY-2026-000061', net_paid: 400000, status: 'Pending Approval', current_approver_id: 'KTM1148', is_final: false } } });
});

describe('Payment page - advances', () => {
  it('lists every advance that is due on the page, even with no bills to pay', async () => {
    render(<PaymentPage />);
    expect(await screen.findAllByText('Acme Services')).not.toHaveLength(0);
    expect(screen.getAllByText('Beta Traders').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Advances due \(2\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Service Agreement SA-2026-0005/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/PO PO-77 · advance 1/).length).toBeGreaterThan(0);
    expect(getUrls().some((u) => u.endsWith('/advances-due'))).toBe(true);
  });

  it('opens an advance as an editable payment and saves it for approval from there', async () => {
    render(<PaymentPage />);
    fireEvent.click((await screen.findAllByText(/Service Agreement SA-2026-0005/))[0]);
    const amount = (await screen.findByLabelText(/Advance amount to pay/i)) as HTMLInputElement;
    expect(amount.value).toBe('400000');
    fireEvent.change(amount, { target: { value: '390000' } });
    // 390,000 is not the 400,000 the agreement says, so the page asks why (and will not save until it is given)
    fireEvent.change(screen.getByLabelText(/Reason for changing the amount/i), { target: { value: 'Part now, rest after handover' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add line: Subtract value' }));
    fireEvent.change(screen.getByLabelText(/Line 1 description/), { target: { value: 'Early settlement discount' } });
    fireEvent.change(screen.getByLabelText(/Line 1 amount/), { target: { value: '9000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance \(₹3,81,000\.00\)/ }));

    await waitFor(() => expect(vi.mocked(axios.post)).toHaveBeenCalled());
    const [url, body] = vi.mocked(axios.post).mock.calls[0];
    expect(String(url)).toMatch(/advances-due\/release$/);
    expect(body).toMatchObject({ advance_due_sno: 11, amount: 390000, change_reason: 'Part now, rest after handover', lines: [{ kind: 'LESS', description: 'Early settlement discount', amount: 9000 }] });
    // the page reloads its lists afterwards (advances are asked for again)
    await waitFor(() => expect(getUrls().filter((u) => u.endsWith('/advances-due')).length).toBeGreaterThan(1));
  });

  it('still shows the bills page when the advances cannot be loaded', async () => {
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      if (String(url).endsWith('/advances-due')) throw new Error('boom');
      return { data: { data: [] } };
    });
    render(<PaymentPage />);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('advances')));
    expect(screen.queryByText(/Advances due/)).toBeNull();
  });
});
