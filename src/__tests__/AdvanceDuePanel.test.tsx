import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';

vi.mock('axios');
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { AdvanceDuePanel } from '@/Application/Payment/AdvanceDuePanel';
import { advanceTarget, advanceTdsOptionGroups } from '@/Application/Payment/advanceDueModel';
import type { AdvanceDue, TdsSection } from '@/Services/GrnService/paymentNetApi';

const AGREEMENT_ADVANCE: AdvanceDue = {
  advance_due_sno: 11, source_type: 'AGREEMENT', po_basic_sno: null, po_no: null, adv_stage_no: null, agreement_sno: 5, agreement_no: 'SA-2026-0005',
  vendor_sno: 9, vendor_name: 'Acme Services', com_sno: 1, div_sno: 1, brn_sno: 1, dept_sno: 3, com_name: 'Space Textiles',
  amount: 400000, due_date: '2026-12-01', advance_type: 'Fixed', description: 'Advance on the agreement', status: 'DUE', is_overdue: true,
};
const PO_ADVANCE: AdvanceDue = { ...AGREEMENT_ADVANCE, advance_due_sno: 12, source_type: 'PO', po_basic_sno: 77, po_no: 'PO-77', adv_stage_no: 2, agreement_sno: null, agreement_no: null, is_overdue: false };

const SECTIONS: TdsSection[] = [
  { section_code: '194C', description: 'Payment to contractors', rate_individual: 1, rate_other: 2, is_active: 'Y', applies_to: 'Service' },
  { section_code: '194Q', description: 'Purchase of goods', rate_individual: 0.1, rate_other: 0.1, is_active: 'Y', applies_to: 'Product' },
  { section_code: '194A', description: 'Interest', rate_individual: 10, rate_other: 10, is_active: 'Y', applies_to: 'Both' },
  { section_code: '195', description: 'Non-residents', rate_individual: 0, rate_other: 0, is_active: 'N', applies_to: 'Both' },
];
const previewOf = (over: Record<string, unknown> = {}) => ({
  gross_amount: 100000, tds_amount: 2000, advance_adjusted: 0, debit_notes: 0, credit_notes: 0, net_paid: 98000, line_add: 0, line_less: 0,
  tds_section: '194C', tds_rate_pct: 2, tds_section_rate_pct: 2, tds_taxable: 100000, tds_rate_entered: false, ...over,
});
const posted = () => vi.mocked(axios.post).mock.calls;
const input = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('advanceTarget', () => {
  it('says what the advance is for', () => {
    expect(advanceTarget(AGREEMENT_ADVANCE)).toBe('Service Agreement SA-2026-0005');
    expect(advanceTarget(PO_ADVANCE)).toBe('PO PO-77 · advance 2');
  });
});

describe('advanceTdsOptionGroups', () => {
  it('offers an agreement the service sections only, and a PO every active section; a switched-off section is never offered', () => {
    expect(advanceTdsOptionGroups('AGREEMENT', SECTIONS).map((g) => [g.label, g.items.map((t) => t.section_code)])).toEqual([['Service', ['194C']], ['Service & Product', ['194A']]]);
    expect(advanceTdsOptionGroups('PO', SECTIONS).map((g) => [g.label, g.items.map((t) => t.section_code)])).toEqual([['Service', ['194C']], ['Product', ['194Q']], ['Service & Product', ['194A']]]);
    expect(advanceTdsOptionGroups('PO', [])).toEqual([]);
  });
});

describe('AdvanceDuePanel', () => {
  it('starts with the advance on the agreement, editable, and works the net as lines are added', () => {
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} />);
    expect(input(/Advance amount to pay/i).value).toBe('400000');
    expect(screen.getByRole('button', { name: /Save Advance \(₹4,00,000\.00\)/ })).toBeEnabled();

    fireEvent.change(input(/Advance amount to pay/i), { target: { value: '350000' } });
    expect(screen.getByText(/Different from the/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add line: Add value' }));
    fireEvent.change(input(/Line 1 description/), { target: { value: 'Freight' } });
    fireEvent.change(input(/Line 1 amount/), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add line: Debit note' }));
    fireEvent.change(input(/Line 2 description/), { target: { value: 'DN-9 damaged goods' } });
    fireEvent.change(input(/Line 2 amount/), { target: { value: '500' } });
    fireEvent.change(input(/Reason for changing the amount/i), { target: { value: 'part payment' } });

    // 350000 + 1500 - 500
    expect(screen.getByRole('button', { name: /Save Advance \(₹3,51,000\.00\)/ })).toBeEnabled();
  });

  it('blocks the save while a line is incomplete or the amount is empty', () => {
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add line: Subtract value' }));
    fireEvent.change(input(/Line 1 description/), { target: { value: 'Discount' } });
    expect(screen.getByText('Enter an amount above zero')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();

    fireEvent.change(input(/Line 1 amount/), { target: { value: '400000' } });   // takes the whole advance off
    expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();

    fireEvent.change(input(/Line 1 amount/), { target: { value: '100' } });
    fireEvent.change(input(/Advance amount to pay/i), { target: { value: '' } });
    expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();
  });

  it('saves the advance for approval with the typed amount and lines, then lets the page reload', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 61, payment_no: 'PAY-2026-000061', net_paid: 351000, status: 'Pending Approval', current_approver_id: 'KTM1148', is_final: false } } });
    const onDone = vi.fn();
    const onSaved = vi.fn();
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={onDone} onSaved={onSaved} />);

    fireEvent.change(input(/Advance amount to pay/i), { target: { value: '350000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add line: Credit note' }));
    fireEvent.change(input(/Line 1 description/), { target: { value: '  CN-4 returned goods ' } });
    fireEvent.change(input(/Line 1 amount/), { target: { value: '1000' } });
    fireEvent.change(input(/Remarks for the approver/i), { target: { value: 'Agreed on call' } });
    fireEvent.change(input(/Reason for changing the amount/i), { target: { value: '  Half now, rest after handover ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted()).toHaveLength(1);
    expect(posted()[0][0]).toMatch(/advances-due\/release$/);
    expect(posted()[0][1]).toEqual({
      advance_due_sno: 11, amount: 350000, lines: [{ kind: 'CREDIT', description: 'CN-4 returned goods', amount: 1000 }], remarks: 'Agreed on call',
      change_reason: 'Half now, rest after handover',
    });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ payment_no: 'PAY-2026-000061' }));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('sent to KTM1148 for approval'));
  });

  it('says so when the department has no Payment workflow and the advance is approved at once', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 62, payment_no: 'PAY-2026-000062', net_paid: 400000, status: 'Approved', current_approver_id: null, is_final: true } } });
    render(<AdvanceDuePanel advance={PO_ADVANCE} canSubmit onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/approved - no approval workflow.*Payment Run/));
  });

  it('shows the database reason when the save is refused and does not reload the page', async () => {
    vi.mocked(axios.post).mockRejectedValue({ isAxiosError: true, response: { data: { error: 'This advance has already been saved for payment (or was dismissed). Refresh the Payment page.' } } });
    const onDone = vi.fn();
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(onDone).not.toHaveBeenCalled();
  });

  it('takes an advance off the list only with a reason', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { data: {} } });
    const onDone = vi.fn();
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /Not needed/ }));
    const confirm = screen.getByRole('button', { name: /Take it off the list/ });
    expect(confirm).toBeDisabled();
    fireEvent.change(input(/Reason this advance is not needed/i), { target: { value: 'Supplier waived the advance' } });
    fireEvent.click(screen.getByRole('button', { name: /Take it off the list/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted()[0][0]).toMatch(/advances-due\/dismiss$/);
    expect(posted()[0][1]).toEqual({ advance_due_sno: 11, reason: 'Supplier waived the advance' });
  });

  it('shows no save or dismiss buttons to someone who cannot create payments', () => {
    render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit={false} onDone={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Save Advance/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Not needed/ })).toBeNull();
  });

  describe('a changed amount needs a reason (sql/106)', () => {
    it('asks for no reason while the amount is the agreed one, and sends none', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 1, payment_no: 'PAY-1', net_paid: 400000, status: 'Pending Approval', current_approver_id: 'K1' } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} />);
      expect(screen.queryByLabelText(/Reason for changing the amount/i)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
      await waitFor(() => expect(posted()).toHaveLength(1));
      expect(posted()[0][1]).not.toHaveProperty('change_reason');
    });

    it('a lower amount shows how much less, asks for the reason and blocks the save until it is typed', () => {
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} />);
      fireEvent.change(input(/Advance amount to pay/i), { target: { value: '200000' } });
      expect(screen.getByTestId('advance-change-reason')).toHaveTextContent('₹2,00,000.00 less');
      expect(screen.getByTestId('advance-change-reason')).toHaveTextContent('on the agreement');
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();
      fireEvent.change(input(/Reason for changing the amount/i), { target: { value: '   ' } });
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();   // spaces are no reason
      fireEvent.change(input(/Reason for changing the amount/i), { target: { value: 'site not ready' } });
      expect(screen.getByRole('button', { name: /Save Advance \(₹2,00,000\.00\)/ })).toBeEnabled();
    });

    it('a higher amount needs a reason too, and a PO advance says "PO" not "agreement"', () => {
      render(<AdvanceDuePanel advance={PO_ADVANCE} canSubmit onDone={vi.fn()} />);
      fireEvent.change(input(/Advance amount to pay/i), { target: { value: '450000' } });
      expect(screen.getByTestId('advance-change-reason')).toHaveTextContent('₹50,000.00 more');
      expect(screen.getByTestId('advance-change-reason')).toHaveTextContent('on the PO');
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();
    });

    it('going back to the agreed amount drops the need for a reason, and a reason typed before is not sent', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 1, payment_no: 'PAY-1', net_paid: 400000, status: 'Pending Approval', current_approver_id: 'K1' } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} />);
      fireEvent.change(input(/Advance amount to pay/i), { target: { value: '300000' } });
      fireEvent.change(input(/Reason for changing the amount/i), { target: { value: 'temporary' } });
      fireEvent.click(screen.getByRole('button', { name: /Reset to/ }));
      expect(screen.queryByLabelText(/Reason for changing the amount/i)).toBeNull();
      expect(screen.getByRole('button', { name: /Save Advance \(₹4,00,000\.00\)/ })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
      await waitFor(() => expect(posted()).toHaveLength(1));
      expect(posted()[0][1]).not.toHaveProperty('change_reason');
    });
  });

  describe('TDS on the advance (sql/105)', () => {
    const pickSection = (code: string) => fireEvent.change(screen.getByLabelText(/TDS on this advance/i), { target: { value: code } });

    it('starts with No TDS: no TDS question is asked and the save carries no TDS', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { payment_sno: 1, payment_no: 'PAY-1', net_paid: 400000, status: 'Pending Approval', current_approver_id: 'K1' } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      expect((screen.getByLabelText(/TDS on this advance/i) as HTMLSelectElement).value).toBe('');
      expect(screen.queryByLabelText(/TDS rate in percent/i)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
      await waitFor(() => expect(posted()).toHaveLength(1));
      expect(posted()[0][1]).not.toHaveProperty('tds_section');
      expect(posted()[0][1]).not.toHaveProperty('tds_rate');
    });

    it('offers the sections that fit a Service Agreement, grouped', () => {
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      const options = Array.from((screen.getByLabelText(/TDS on this advance/i) as HTMLSelectElement).options).map((o) => o.value);
      expect(options).toEqual(['', '194C', '194A']);
    });

    it('asks the server for the TDS once a section is picked, shows it, takes it off the net and saves with the section', async () => {
      vi.mocked(axios.post).mockImplementation(async (_url: string, body: any) => {
        if (body?.preview) return { data: { data: { summary: previewOf({ gross_amount: body.amount, tds_amount: body.amount * 0.02, net_paid: body.amount * 0.98 }), invoices: [] } } };
        return { data: { data: { payment_sno: 70, payment_no: 'PAY-2026-000070', net_paid: 392000, status: 'Pending Approval', current_approver_id: 'KTM1148' } } };
      });
      const onDone = vi.fn();
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={onDone} tdsSections={SECTIONS} />);
      pickSection('194C');
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();   // waiting for the figure
      await screen.findByText(/Section rate 2%/);
      expect(screen.getByText(/TDS ₹8,000\.00/)).toBeInTheDocument();
      expect(screen.getByTestId('advance-tds-line')).toHaveTextContent('Less TDS (194C @ 2%)');
      expect(screen.getByTestId('advance-tds-line')).toHaveTextContent('- ₹8,000.00');
      expect(screen.getByRole('button', { name: /Save Advance \(₹3,92,000\.00\)/ })).toBeEnabled();
      expect(screen.getByText(/Recorded as the supplier's advance: ₹4,00,000\.00/)).toBeInTheDocument();
      // the preview was asked for the advance amount with the section only (no rate, no lines)
      expect(posted()[0][1]).toEqual({ advance_due_sno: 11, amount: 400000, tds_section: '194C', preview: true });

      fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      const save = posted().find((c) => !(c[1] as any).preview)!;
      expect(save[1]).toMatchObject({ advance_due_sno: 11, amount: 400000, tds_section: '194C' });
      expect(save[1]).not.toHaveProperty('tds_rate');
    });

    it('a typed rate is sent with the preview and the save, and the box only takes numbers', async () => {
      vi.mocked(axios.post).mockImplementation(async (_url: string, body: any) => (body?.preview
        ? { data: { data: { summary: previewOf({ tds_amount: 12000, net_paid: 388000, tds_rate_pct: 3, tds_rate_entered: true, gross_amount: 400000, tds_taxable: 400000 }), invoices: [] } } }
        : { data: { data: { payment_sno: 71, payment_no: 'PAY-71', net_paid: 388000, status: 'Pending Approval', current_approver_id: 'K1' } } }));
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      pickSection('194C');
      fireEvent.change(screen.getByLabelText(/TDS rate in percent/i), { target: { value: '3x.5abc' } });
      expect((screen.getByLabelText(/TDS rate in percent/i) as HTMLInputElement).value).toBe('3.5');
      fireEvent.change(screen.getByLabelText(/TDS rate in percent/i), { target: { value: '3' } });
      await screen.findByText(/Typed 3% \(section 2%\)/);
      expect(posted().some((c) => (c[1] as any).preview && (c[1] as any).tds_rate === '3')).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: /Save Advance/ }));
      await waitFor(() => expect(posted().some((c) => !(c[1] as any).preview)).toBe(true));
      expect(posted().find((c) => !(c[1] as any).preview)![1]).toMatchObject({ tds_section: '194C', tds_rate: '3' });
    });

    it('a rate above 100 blocks the save and asks nothing of the server; changing the section clears the typed rate', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { summary: previewOf(), invoices: [] } } });
      render(<AdvanceDuePanel advance={PO_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      pickSection('194C');
      await screen.findByText(/Section rate 2%/);
      const callsBefore = posted().length;
      fireEvent.change(screen.getByLabelText(/TDS rate in percent/i), { target: { value: '150' } });
      expect(screen.getByText('The TDS rate must be between 0 and 100 percent')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();
      await new Promise((r) => setTimeout(r, 500));
      expect(posted().length).toBe(callsBefore);
      pickSection('194Q');
      expect((screen.getByLabelText(/TDS rate in percent/i) as HTMLInputElement).value).toBe('');
    });

    it('a section that gives no TDS under its limits says so and still lets the advance be saved', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { summary: previewOf({ tds_amount: 0, net_paid: 100000, tds_taxable: 0 }), invoices: [] } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      pickSection('194C');
      await screen.findByText(/nothing is due yet under this section's limits/);
      expect(screen.queryByTestId('advance-tds-line')).toBeNull();
      expect(screen.getByRole('button', { name: /Save Advance \(₹4,00,000\.00\)/ })).toBeEnabled();
    });

    it('when the server cannot work the TDS out it says why and the advance cannot be saved; going back to No TDS frees it', async () => {
      vi.mocked(axios.post).mockRejectedValue({ isAxiosError: true, response: { data: { error: 'After TDS and the lines nothing is left to pay - the advance must stay above zero.' } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      pickSection('194C');
      expect(await screen.findByRole('alert')).toHaveTextContent('nothing is left to pay');
      expect(screen.getByRole('button', { name: /Save Advance/ })).toBeDisabled();
      pickSection('');
      await waitFor(() => expect(screen.getByRole('button', { name: /Save Advance/ })).toBeEnabled());
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('works the net from the server\'s TDS together with the lines', async () => {
      vi.mocked(axios.post).mockResolvedValue({ data: { data: { summary: previewOf({ gross_amount: 400000, tds_amount: 8000, net_paid: 392000 }), invoices: [] } } });
      render(<AdvanceDuePanel advance={AGREEMENT_ADVANCE} canSubmit onDone={vi.fn()} tdsSections={SECTIONS} />);
      pickSection('194C');
      await screen.findByText(/Section rate 2%/);
      fireEvent.click(screen.getByRole('button', { name: 'Add line: Add value' }));
      fireEvent.change(input(/Line 1 description/), { target: { value: 'Freight' } });
      fireEvent.change(input(/Line 1 amount/), { target: { value: '1500' } });
      // 400000 - 8000 + 1500
      expect(screen.getByRole('button', { name: /Save Advance \(₹3,93,500\.00\)/ })).toBeEnabled();
    });
  });
});
