import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// What the buyer sees while creating a PO (the dialog summary) and the PDF it e-mails: the same Total, in words, with the
// payment type and the freight kind (PAID / TO PAY).

const drawn: string[] = [];
vi.mock('jspdf', async (importOriginal) => {
  const mod = await importOriginal<typeof import('jspdf')>();
  class SpyPdf extends mod.jsPDF {
    constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
      super(...args);
      type TextFn = (value: unknown, ...rest: unknown[]) => unknown;
      const text = (this.text as unknown as TextFn).bind(this);
      (this as unknown as { text: TextFn }).text = (value, ...rest) => {
        drawn.push(...(Array.isArray(value) ? value : [value]).map(String));
        return text(value, ...rest);
      };
    }
  }
  return { ...mod, jsPDF: SpyPdf };
});
vi.mock('jspdf-autotable', () => ({ autoTable: vi.fn() }));
vi.mock('@/hooks/useFetchHook', () => ({ default: () => ({ data: null, loading: false, error: null }) }));
vi.mock('@/hooks/usePostHook', () => ({ default: () => ({ postData: vi.fn(), loading: false }) }));
vi.mock('@/Services/Api', () => ({ purchaseTeamSendPOEmail: '/send', apiGetTermsConditionsForScope: () => '/tc' }));
vi.mock('./generatePOPdfBlob', () => ({ buildPOPdfBlob: vi.fn() }));

import CreatePODialog from '@/Application/PurchaseOrder/PurchaseTeam/CreatePODialog';
import { buildPOPdfBlob } from '@/Application/PurchaseOrder/PurchaseTeam/generatePOPdfBlob';
import { getFreightKind, getQuotationBuyback, getQuotationPayable } from '@/Application/PurchaseOrder/PurchaseTeam/helpers';
import type { PRRecord, Quotation, QuotationItem } from '@/Application/PurchaseOrder/PurchaseTeam/types';

const item = (over: Partial<QuotationItem> = {}): QuotationItem => ({
  prod_name: 'Laptop', specification: '', qty: 8, unit: 1, unit_name: 'Nos', unit_price: 25000, discount_pct: 0, tax_pct: 5,
  total_amount: 210000, delivery_days: 0, remarks: '', ...over,
});
const quotation = (over: Partial<Quotation> = {}): Quotation => ({
  vendor_name: 'Sample Technologies', quotation_ref_no: 'SQ-2026-114', quotation_date: '2026-11-20', valid_upto: '2026-12-20',
  currency_code: 'INR', payment_terms: 'Net 30', delivery_days: 10, remarks: '', items: [item()], ...over,
});
const pr: PRRecord = { pr_basic_sno: 1, pr_no: 'PR26270099' };

describe('getFreightKind', () => {
  it.each([
    [{ freight_type: 'PAY', freight_charges: 0 }, 'PAID'],
    [{ freight_type: 'PAY' }, 'PAID'],
    [{ freight_charges: 1500 }, 'PAID'],
    [{ freight_type: 'TO_PAY', freight_charges: 0 }, 'TO_PAY'],
    [{ freight_type: 'to pay' }, 'TO_PAY'],
    [{ freight_type: 'To-Pay', freight_charges: 999 }, 'TO_PAY'],
    [{}, null],
    [{ freight_charges: 0 }, null],
  ])('reads %j as %s', (input, kind) => {
    expect(getFreightKind(input)).toBe(kind);
  });
});

describe('getQuotationBuyback', () => {
  it('counts the buyback value only when buyback is available', () => {
    expect(getQuotationBuyback({ buyback_available: true, buyback_value: 12000 })).toBe(12000);
    expect(getQuotationBuyback({ buyback_available: 1, buyback_value: '500' })).toBe(500);
    expect(getQuotationBuyback({ buyback_available: false, buyback_value: 12000 })).toBe(0);
    expect(getQuotationBuyback({ buyback_available: 0, buyback_value: 12000 })).toBe(0);
    expect(getQuotationBuyback({ buyback_value: 12000 })).toBe(12000); // flag missing, value present
    expect(getQuotationBuyback({})).toBe(0);
    expect(getQuotationBuyback({ buyback_available: true, buyback_value: -5 })).toBe(0);
  });
});

describe('getQuotationPayable - the Total on the dialog and the Grand Total of the e-mailed PDF', () => {
  it('is items incl. GST when there are no extras', () => {
    expect(getQuotationPayable(quotation())).toBe(210000);
  });

  it('adds freight / other charges with their GST and takes buyback off', () => {
    const q = quotation({ freight_type: 'PAY', freight_charges: 1500, freight_gst_pct: 18, other_charges: 500, other_charges_gst_pct: 0, buyback_available: true, buyback_value: 12000 });
    expect(getQuotationPayable(q)).toBe(210000 + 1500 + 270 + 500 - 12000);
  });

  it('never adds a TO PAY freight, even if an amount is stored', () => {
    expect(getQuotationPayable(quotation({ freight_type: 'TO_PAY', freight_charges: 999, freight_gst_pct: 18 }))).toBe(210000);
  });
});

describe('Create PO dialog summary', () => {
  const renderDialog = (q: Quotation) => render(
    <CreatePODialog open onOpenChange={() => {}} selectedPR={pr} selectedQuotation={q} onCreatePO={async () => ({})} />,
  );

  it('shows the Total net of buyback, in words, with the payment type and a PAID freight tag', () => {
    renderDialog(quotation({ freight_type: 'PAY', freight_charges: 1500, freight_gst_pct: 18, other_charges: 500, buyback_available: true, buyback_value: 12000 }));
    expect(screen.getByText('₹2,00,270.00', { exact: false })).toBeTruthy();
    expect(screen.getByText('Indian Rupees Two Lakh Two Hundred Seventy Only', { exact: false })).toBeTruthy();
    expect(screen.getByText('Net 30', { exact: false })).toBeTruthy();
    expect(screen.getByText('PAID')).toBeTruthy();
    expect(screen.getByText('included in the bill', { exact: false })).toBeTruthy();
    expect(screen.queryByText('TO PAY')).toBeNull();
  });

  it('shows a TO PAY freight tag and leaves it out of the Total', () => {
    renderDialog(quotation({ freight_type: 'TO_PAY', freight_charges: 0, payment_terms: 'Advance 50%, Balance on Delivery' }));
    expect(screen.getByText('TO PAY')).toBeTruthy();
    expect(screen.getByText('paid by the receiver, not billed', { exact: false })).toBeTruthy();
    expect(screen.getByText('Advance 50%, Balance on Delivery', { exact: false })).toBeTruthy();
    expect(screen.getByText('Indian Rupees Two Lakh Ten Thousand Only', { exact: false })).toBeTruthy();
  });

  it('shows no payment type or freight line when the quotation has neither', () => {
    renderDialog(quotation({ payment_terms: '' }));
    expect(screen.queryByText('Payment type:')).toBeNull();
    expect(screen.queryByText('Freight:')).toBeNull();
    expect(screen.getByText('In words:')).toBeTruthy();
  });

  it('labels the address field Billing and Delivery Address', () => {
    renderDialog(quotation());
    expect(screen.getByText('Billing and Delivery Address')).toBeTruthy();
    expect(screen.queryByText('Delivery Address')).toBeNull();
  });
});

describe('e-mailed PO PDF (generatePOPdfBlob)', () => {
  beforeEach(() => { drawn.length = 0; });
  const build = async (q: Quotation, delivery_address = '') => {
    const actual = await vi.importActual<typeof import('@/Application/PurchaseOrder/PurchaseTeam/generatePOPdfBlob')>('@/Application/PurchaseOrder/PurchaseTeam/generatePOPdfBlob');
    actual.buildPOPdfBlob({ pr, quotation: q, poNo: 'PO-2026-0001', form: { po_date: '2026-11-27', required_date: '2026-12-15', purpose: 'Office', terms_conditions: '', delivery_address } });
  };
  const figureAfter = (label: string) => drawn[drawn.lastIndexOf(label) + 1];

  it('prints the payment type, freight kind, buyback and the total in words for the same Grand Total', async () => {
    const q = quotation({ freight_type: 'PAY', freight_charges: 1500, freight_gst_pct: 18, other_charges: 500, buyback_available: true, buyback_value: 12000, advance_payment_required: true, advance_payment_pct: 30 });
    await build(q, '45 Market Street, Coimbatore');
    expect(drawn).toContain('Payment Type');
    expect(drawn).toContain('Net 30 (advance 30%)');
    expect(drawn).toContain('Freight');
    expect(drawn).toContain('PAID - billed by the supplier, included in the total');
    expect(figureAfter('Buyback')).toBe('- INR 12,000.00');
    expect(figureAfter('Grand Total')).toBe('INR 2,00,270.00');
    expect(drawn).toContain('Total amount in words');
    expect(drawn).toContain('Indian Rupees Two Lakh Two Hundred Seventy Only');
    expect(drawn).toContain('Billing and Delivery Address');
  });

  it('prints a TO PAY freight as not billed', async () => {
    await build(quotation({ freight_type: 'TO_PAY', freight_charges: 0 }));
    // the sentence is wrapped to the column width, so it is recorded as two lines
    expect(drawn.join(' ')).toContain('TO PAY - paid by the receiver to the transporter on delivery');
    expect(figureAfter('Transportation / Freight')).toBe('To Pay (not billed)');
    expect(figureAfter('Grand Total')).toBe('INR 2,10,000.00');
  });

  it('never draws a rupee sign: the PDF font has no such glyph and it garbled every amount and clipped the Grand Total', async () => {
    await build(quotation({ freight_type: 'PAY', freight_charges: 1500, buyback_available: true, buyback_value: 12000 }));
    expect(drawn.join('')).not.toContain('₹');
    expect(drawn.filter((s) => /^[+-]? ?INR /.test(s)).length).toBeGreaterThan(5);
  });

  it('adds nothing for payment type / freight when the quotation has neither', async () => {
    await build(quotation({ payment_terms: '' }));
    expect(drawn).not.toContain('Payment Type');
    expect(drawn).not.toContain('Freight');
    expect(buildPOPdfBlob).toBeDefined();
  });
});
