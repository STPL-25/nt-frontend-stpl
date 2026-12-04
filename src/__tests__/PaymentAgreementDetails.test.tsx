import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import PaymentAgreementDetails from '@/Application/Payment/PaymentAgreementDetails';
import type { PaymentAgreement } from '@/Services/GrnService/paymentNetApi';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const agreement = (over: Partial<PaymentAgreement> = {}): PaymentAgreement => ({
  agreement_sno: 28067, agreement_no: 'AGR-2026-0029', status: 'A', version_no: 1, renewal_count: 0,
  com_sno: 1, com_name: 'SPACE TEXTILES PRIVATE LIMITED', div_sno: 3, div_name: 'The Chennai Silks', brn_sno: 4, brn_name: 'TCS-Coimbatore', dept_sno: 8, dept_name: 'EDP',
  service_name: 'SKTM-MTP rent', service_type_code: 'FIXED_RECURRING', service_type_name: 'Fixed',
  vendor_sno: 109, vendor_name: 'GRT Hotels',
  qty: 1, rate_amount: 50000, rate_uom_name: 'month', cadence_name: 'Monthly',
  po_generation_day: 1, notify_days_before: 5, period_start_date: '2026-12-01', period_end_date: '2027-11-30',
  ceiling_amount: null, advance_type: 'RETURNABLE', advance_amount: 500000,
  remarks: 'Rent for the MTP floor', terms_conditions: 'Notice period 3 months', agreement_doc_url: '/files/agr-29.pdf',
  created_by: 'KTM1148', created_at: '2026-12-02T15:54:36.360Z', current_approver_id: null,
  cycle_count: 1, po_count: 0, po_total: 0,
  suppliers: [{ vendor_sno: 109, vendor_name: 'GRT Hotels', share_amount: 50000, share_pct: 100 }],
  signed_docs: [{ signed_doc_sno: 1, version_no: 1, doc_url: '/files/signed.pdf', remarks: null, uploaded_by: 'KTM1148', uploaded_at: '2026-12-02T16:00:00Z' }],
  history: [
    { action_type: 'APPROVED', status_by: 'KTM1006', comment: 'ok', created_at: '2026-12-02T15:56:44Z', version_no: 1 },
    { action_type: 'APPROVED', status_by: 'KTM1166', comment: 'checked rent', created_at: '2026-12-02T15:56:11Z', version_no: 1 },
    { action_type: 'SUBMITTED', status_by: 'KTM1148', comment: null, created_at: '2026-12-02T15:54:36Z', version_no: 1 },
  ],
  advances: [
    { kind: 'PAYMENT', payment_sno: 61203, payment_no: 'PAY-2026-000033', status: 'Cancelled', vendor_sno: 109, vendor_name: 'GRT Hotels', gross_amount: 500000, net_paid: 500000, advance_agreed_amount: 500000, advance_change_reason: null, created_by: 'KTM1148', created_at: '2026-12-02T16:10:00Z' },
    { kind: 'PAYMENT', payment_sno: 62217, payment_no: 'PAY-2026-000035', status: 'Pending Approval', vendor_sno: 109, vendor_name: 'GRT Hotels', gross_amount: 250000, net_paid: 249750, advance_agreed_amount: 500000, advance_change_reason: 'Half now, rest after handover', created_by: 'KTM1148', created_at: '2026-12-03T12:02:50Z' },
  ],
  pos: [{ cycle_sno: 1061, billing_period_start: '2026-12-02', status: 'PENDING_APPROVAL', net_cost: 50000, po_nos: null }],
  ...over,
});

describe('PaymentAgreementDetails', () => {
  it('shows nothing when the payment has no agreement', () => {
    const { container } = render(<PaymentAgreementDetails agreements={[]} paymentSno={1} isAdvancePayment />);
    expect(container).toBeEmptyDOMElement();
    const again = render(<PaymentAgreementDetails agreements={undefined} paymentSno={1} isAdvancePayment={false} />);
    expect(again.container).toBeEmptyDOMElement();
  });

  it('shows the whole agreement: terms, org, supplier, schedule, notes, documents and who approved it', () => {
    render(<PaymentAgreementDetails agreements={[agreement()]} paymentSno={62217} isAdvancePayment />);
    const card = screen.getByTestId('agreement-AGR-2026-0029');
    expect(screen.getByText('Service Agreement AGR-2026-0029')).toBeInTheDocument();
    for (const t of ['SPACE TEXTILES PRIVATE LIMITED', 'The Chennai Silks', 'TCS-Coimbatore', 'EDP', 'SKTM-MTP rent', 'Monthly', '₹50,000 / month']) {
      expect(within(card).getAllByText(t).length).toBeGreaterThan(0);
    }
    expect(within(card).getAllByText('GRT Hotels').length).toBeGreaterThan(0);
    expect(within(card).getByText('Rent for the MTP floor')).toBeInTheDocument();
    expect(within(card).getByText('Notice period 3 months')).toBeInTheDocument();
    const docs = within(screen.getByTestId('agreement-documents'));
    expect(docs.getAllByRole('link')).toHaveLength(2);                                   // an Open link for each file
    expect(docs.getByRole('link', { name: /Open Agreement document/ })).toBeInTheDocument();
    expect(docs.getByRole('link', { name: /Open Signed copy/ })).toBeInTheDocument();
    expect(docs.getAllByRole('button', { name: 'View' })).toHaveLength(2);                // both are PDFs, so both can be read here
    const trail = within(screen.getByTestId('agreement-trail'));
    expect(trail.getAllByText('Approved')).toHaveLength(2);
    expect(trail.getByText('checked rent')).toBeInTheDocument();
    expect(trail.getByText('KTM1166')).toBeInTheDocument();
  });

  it('for an advance payment: the advance on the agreement, this payment, what is paid / uncovered, and every payment tried', () => {
    render(<PaymentAgreementDetails agreements={[agreement()]} paymentSno={62217} isAdvancePayment />);
    const adv = within(screen.getByTestId('agreement-advance'));
    expect(adv.getByText('Returnable Advance')).toBeInTheDocument();
    expect(adv.getByText('Advance on the agreement')).toBeInTheDocument();
    const fact = (label: string) => adv.getAllByText(label).find((el) => el.tagName === 'DT')?.nextSibling?.textContent;
    expect(fact('This payment')).toBe('₹2,50,000');
    expect(fact('Not covered by any payment')).toBe('₹2,50,000');
    expect(fact('Advance on the agreement')).toBe('₹5,00,000');
    expect(adv.getByText('PAY-2026-000033')).toBeInTheDocument();
    expect(adv.getByText('PAY-2026-000035')).toBeInTheDocument();
    expect(adv.getByText('Half now, rest after handover')).toBeInTheDocument();
    expect(adv.getAllByText('This payment').length).toBeGreaterThan(1);       // the fact and the row tag
    expect(adv.queryByText(/already been paid/)).toBeNull();
  });

  it('warns when another payment has already paid this advance', () => {
    const a = agreement({ advances: [
      { kind: 'PAYMENT', payment_sno: 10, payment_no: 'PAY-2026-000020', status: 'Processed', vendor_sno: 109, vendor_name: 'GRT Hotels', gross_amount: 200000, net_paid: 200000, advance_agreed_amount: 500000, advance_change_reason: null, created_by: 'KTM1148', created_at: '2026-12-01T10:00:00Z' },
      { kind: 'PAYMENT', payment_sno: 62217, payment_no: 'PAY-2026-000035', status: 'Pending Approval', vendor_sno: 109, vendor_name: 'GRT Hotels', gross_amount: 250000, net_paid: 250000, advance_agreed_amount: 500000, advance_change_reason: null, created_by: 'KTM1148', created_at: '2026-12-03T12:00:00Z' },
    ] });
    render(<PaymentAgreementDetails agreements={[a]} paymentSno={62217} isAdvancePayment />);
    expect(screen.getByText(/An advance of/).textContent).toContain('₹2,00,000');
    expect(screen.getAllByText('None on record')).toHaveLength(2);                  // both rows differ from the agreed 500,000 and neither has a reason
  });

  it('for a bill payment: the agreement is shown without the "this payment / uncovered" advance figures', () => {
    render(<PaymentAgreementDetails agreements={[agreement()]} paymentSno={500} isAdvancePayment={false} />);
    const adv = within(screen.getByTestId('agreement-advance'));
    expect(adv.queryByText('Not covered by any payment')).toBeNull();
    expect(adv.getByText('Paid before')).toBeInTheDocument();
    expect(screen.getByTestId('agreement-pos')).toBeInTheDocument();
  });

  it('warns that an expired agreement is not in force', () => {
    render(<PaymentAgreementDetails agreements={[agreement({ status: 'X' })]} paymentSno={62217} isAdvancePayment />);
    expect(screen.getByText('This agreement has expired.')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
  });

  it('reads the agreement document on the screen: View opens a viewer with the file in it', () => {
    render(<PaymentAgreementDetails agreements={[agreement()]} paymentSno={62217} isAdvancePayment />);
    expect(screen.queryByTestId('document-preview')).toBeNull();
    fireEvent.click(within(screen.getByTestId('agreement-documents')).getAllByRole('button', { name: 'View' })[0]);
    const viewer = screen.getByTestId('document-preview');
    expect(within(viewer).getByText('AGR-2026-0029 - agreement document')).toBeInTheDocument();
    expect(viewer.querySelector('iframe')?.getAttribute('src')).toContain('/files/agr-29.pdf');
    expect(within(viewer).getByRole('link', { name: /Open/ }).getAttribute('href')).toContain('/files/agr-29.pdf');
    expect(within(viewer).getByRole('link', { name: /Save/ })).toBeInTheDocument();
  });

  it('shows a picture inline, and offers only Open for a file the browser cannot show', () => {
    render(<PaymentAgreementDetails agreements={[agreement({ agreement_doc_url: '/files/scan.png', signed_docs: [{ signed_doc_sno: 2, version_no: 1, doc_url: '/files/signed.docx', remarks: null, uploaded_by: 'KTM1148', uploaded_at: null }] })]} paymentSno={1} isAdvancePayment={false} />);
    const docs = within(screen.getByTestId('agreement-documents'));
    expect(docs.getAllByRole('button', { name: 'View' })).toHaveLength(1);                // the .docx has no View
    expect(docs.getAllByRole('link')).toHaveLength(2);
    fireEvent.click(docs.getByRole('button', { name: 'View' }));
    expect(screen.getByTestId('document-preview').querySelector('img')?.getAttribute('src')).toContain('/files/scan.png');
  });

  it('says so when the agreement has no document at all', () => {
    render(<PaymentAgreementDetails agreements={[agreement({ agreement_doc_url: null, signed_docs: [] })]} paymentSno={1} isAdvancePayment />);
    expect(screen.getByText(/No agreement document or signed copy was uploaded/)).toBeInTheDocument();
  });

  it('a folded card still has a one-click View agreement document', () => {
    render(<PaymentAgreementDetails agreements={[agreement()]} paymentSno={1} isAdvancePayment />);
    expect(screen.queryByRole('button', { name: /View agreement document/ })).toBeNull();   // open: the document section has it
    fireEvent.click(screen.getByRole('button', { name: /Hide details/ }));
    fireEvent.click(screen.getByRole('button', { name: /View agreement document/ }));
    expect(screen.getByTestId('document-preview').querySelector('iframe')).not.toBeNull();
  });

  it('keeps quiet about an expired agreement once the payment is paid, rejected or cancelled', () => {
    render(<PaymentAgreementDetails agreements={[agreement({ status: 'X' })]} paymentSno={62217} isAdvancePayment decisionOpen={false} />);
    expect(screen.queryByText('This agreement has expired.')).toBeNull();
    expect(screen.getByText('Expired')).toBeInTheDocument();         // the status pill still says so
  });

  it('lists several suppliers with their split, and can be folded away', () => {
    const a = agreement({ suppliers: [
      { vendor_sno: 109, vendor_name: 'GRT Hotels', share_amount: 30000, share_pct: 60 },
      { vendor_sno: 110, vendor_name: 'Beta Traders', share_amount: 20000, share_pct: 40 },
    ] });
    render(<PaymentAgreementDetails agreements={[a]} paymentSno={62217} isAdvancePayment />);
    expect(screen.getByText('Suppliers (2)')).toBeInTheDocument();
    expect(screen.getByText('Beta Traders')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Hide details/ }));
    expect(screen.queryByText('Suppliers (2)')).toBeNull();
    expect(screen.getByText(/GRT Hotels · ₹50,000 \/ month/)).toBeInTheDocument();    // the one-line summary stays
    fireEvent.click(screen.getByRole('button', { name: /Show details/ }));
    expect(screen.getByText('Suppliers (2)')).toBeInTheDocument();
  });

  it('shows a bill that spans two agreements as two cards', () => {
    render(<PaymentAgreementDetails agreements={[agreement(), agreement({ agreement_sno: 2, agreement_no: 'AGR-2026-0003', advances: [], advance_amount: null, advance_type: null })]} paymentSno={5} isAdvancePayment={false} />);
    expect(screen.getByText('Service Agreement AGR-2026-0029')).toBeInTheDocument();
    expect(screen.getByText('Service Agreement AGR-2026-0003')).toBeInTheDocument();
  });
});
