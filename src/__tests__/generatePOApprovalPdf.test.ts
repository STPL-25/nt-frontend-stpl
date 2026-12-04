import { describe, it, expect, vi, beforeEach } from 'vitest';

// Capture every string the PDF draws and every table autoTable is asked to build, so the PO's wording and figures
// can be asserted without parsing a binary PDF.
const drawn: string[] = [];
const tables: { head: unknown[][]; body: unknown[][] }[] = [];
// Where things were drawn: the font size each string was drawn at, every rounded rectangle (cards / blocks), every image.
const sizeOf = new Map<string, number>();
const roundedRects: { x: number; y: number; w: number; h: number }[] = [];
const images: { x: number; y: number; w: number; h: number }[] = [];

vi.mock('jspdf', async (importOriginal) => {
  const mod = await importOriginal<typeof import('jspdf')>();
  class SpyPdf extends mod.jsPDF {
    constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
      super(...args);
      type TextFn = (value: unknown, ...rest: unknown[]) => unknown;
      const self = this as unknown as { text: TextFn; roundedRect: TextFn; addImage: TextFn; getFontSize: () => number };
      const text = self.text.bind(this);
      self.text = (value, ...rest) => {
        const lines = (Array.isArray(value) ? value : [value]).map(String);
        drawn.push(...lines);
        lines.forEach((line) => sizeOf.set(line, self.getFontSize()));
        return text(value, ...rest);
      };
      const roundedRect = self.roundedRect.bind(this);
      self.roundedRect = (x, y, w, h, ...rest) => {
        roundedRects.push({ x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
        return roundedRect(x, y, w, h, ...rest);
      };
      const addImage = self.addImage.bind(this);
      self.addImage = (data, format, x, y, w, h, ...rest) => {
        images.push({ x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
        return addImage(data, format, x, y, w, h, ...rest);
      };
    }
  }
  return { ...mod, jsPDF: SpyPdf };
});

vi.mock('jspdf-autotable', () => ({
  autoTable: (_doc: unknown, opts: { head: unknown[][]; body: unknown[][] }) => { tables.push({ head: opts.head, body: opts.body }); },
}));

// A 1x1 PNG stands in for the QR code image.
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
vi.mock('qrcode', () => ({ default: { toDataURL: async () => TINY_PNG } }));
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('@/Services/Api', () => ({ purchaseTeamGetVendorBankDetails: () => '' }));

import { calcPoItemTotals, createPOApprovalPdfDocument, poItemLineTotal } from '@/utils/generatePOApprovalPdf';

// Rows copied from real po_item_details on a quotation-approved PO (Dev, PO 1147 / 1137 / 1138): total_cost already
// INCLUDES GST and net_cost is only the GST amount — the stored columns must never be trusted for the maths.
const po1147 = { qty: 8, agreed_unit_price: 25000, discount_pct: 0, tax_pct: 5, total_cost: 210000, net_cost: 10000 };
const po1137 = { qty: 10, agreed_unit_price: 700, discount_pct: 0, tax_pct: 5, total_cost: 7350, net_cost: 350 };
const po1138 = { qty: 1000, agreed_unit_price: 7999, discount_pct: 0, tax_pct: 12, total_cost: 8958880, net_cost: 959880 };
// Same shape as a SERVICE-section line from the older path, where net_cost is the GST-inclusive figure instead.
const serviceLine = { qty: 1, agreed_unit_price: 35000, discount_pct: 0, tax_pct: 12, total_cost: 35000, net_cost: 39200 };

describe('calcPoItemTotals - GST is the sum of each line GST, never GST on a total that already has it', () => {
  it('does not tax an already GST-inclusive stored total_cost a second time', () => {
    expect(calcPoItemTotals([po1147])).toEqual({ net: 200000, discount: 0, gst: 10000, total: 210000 });
  });

  it('adds up each line own GST when lines carry different rates', () => {
    const t = calcPoItemTotals([po1147, po1137, po1138]);
    expect(t.gst).toBe(10000 + 350 + 959880);
    expect(t.net).toBe(200000 + 7000 + 7999000);
    expect(t.total).toBe(t.net - t.discount + t.gst);
  });

  it('takes discount off before GST is charged', () => {
    const t = calcPoItemTotals([{ qty: 2, agreed_unit_price: 1000, discount_pct: 10, tax_pct: 18 }]);
    expect(t).toEqual({ net: 2000, discount: 200, gst: 324, total: 2124 });
  });

  it('gives the same answer whichever way the stored total_cost / net_cost columns were filled', () => {
    expect(calcPoItemTotals([serviceLine])).toEqual({ net: 35000, discount: 0, gst: 4200, total: 39200 });
    expect(poItemLineTotal(serviceLine)).toBe(39200);
  });

  it('falls back to unit_price (quotation items) and handles an empty / zero-priced list', () => {
    expect(calcPoItemTotals([{ qty: 3, unit_price: 100, tax_pct: 18 }]).total).toBe(354);
    expect(calcPoItemTotals([])).toEqual({ net: 0, discount: 0, gst: 0, total: 0 });
  });

  it('rounds each line to paise so printed lines add up to the printed total', () => {
    const lines = [{ qty: 1, agreed_unit_price: 33.33, tax_pct: 18 }, { qty: 1, agreed_unit_price: 33.33, tax_pct: 18 }];
    const t = calcPoItemTotals(lines);
    expect(t.gst).toBe(poItemLineTotal(lines[0]) - 33.33 + (poItemLineTotal(lines[1]) - 33.33));
  });
});

const approvalData = (over: Record<string, unknown> = {}) => ({
  po_no: 'PO-2026-0001',
  po_header: {
    po_df_no: 'PO-2026-0001', po_date: '2026-11-26', com_name: 'SPACE TEXTILES PRIVATE LIMITED',
    div_name: 'Textiles Division', brn_name: 'SKTM-Coimbatore', branch_address: '{"add_street":"Cross Cut Road"}',
  },
  vendor: { vendor_name: 'KANINI', vendor_mobile: '9876543210', vendor_email: 'accounts@kanini.example', gst_no: '33ABCDE1234F1Z5' },
  po_items: [{ prod_name: 'Laptop', uom_name: 'Nos', ...po1147 }],
  ...over,
});

const pdfText = () => drawn.join(' | ');
const CHIPS = ['PAID', 'TO PAY'];
// The figure printed to the right of a totals row label (a PAID / TO PAY chip may sit between the two).
const lastTotalsFigure = (label: string) => {
  const i = drawn.lastIndexOf(label);
  if (i < 0) return undefined;
  return CHIPS.includes(drawn[i + 1]) ? drawn[i + 2] : drawn[i + 1];
};
const withHeader = (extra: Record<string, unknown>) => approvalData({ po_header: { ...approvalData().po_header, ...extra } });

describe('createPOApprovalPdfDocument - billing / vendor blocks (design B)', () => {
  beforeEach(() => { drawn.length = 0; tables.length = 0; });

  it('titles the block Billing and Delivery Address and names the division, not the branch', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    expect(drawn).toContain('BILLING AND DELIVERY ADDRESS');
    expect(drawn).not.toContain('DELIVERY DETAILS');
    expect(drawn).toContain('Textiles Division');
    expect(pdfText()).not.toContain('SKTM-Coimbatore');
    expect(pdfText()).not.toContain('BRANCH');
  });

  it('has no side headings: no label column, only the inline GST No. / Ph / Email tags', async () => {
    await createPOApprovalPdfDocument({}, {}, withHeader({ brn_mobile: '9000000001', brn_email: 'store@space.example' }));
    for (const heading of ['DIVISION', 'VENDOR', 'ADDRESS', 'GST NO.', 'MOBILE NO.', 'PHONE', 'EMAIL']) expect(drawn).not.toContain(heading);
    expect(drawn).toContain('GST No. 33ABCDE1234F1Z5'); // vendor, one inline line
    expect(drawn).toContain('VENDOR DETAILS');
  });

  it('shows phone and email under both the delivery (Branch master contact) and the vendor block', async () => {
    await createPOApprovalPdfDocument({}, {}, withHeader({ brn_mobile: '9000000001', brn_email: 'store@space.example' }));
    expect(drawn.filter((s) => s === 'Ph')).toHaveLength(2);
    expect(drawn.filter((s) => s === 'Email')).toHaveLength(2);
    for (const value of ['9876543210', 'accounts@kanini.example', '9000000001', 'store@space.example']) expect(drawn).toContain(value);
  });

  it('falls back to the quotation contact when the vendor block has none', async () => {
    await createPOApprovalPdfDocument({}, { mobile_number: '9111111111', email: 'q@v.example' }, approvalData({ vendor: { vendor_name: 'V' } }));
    expect(drawn).toContain('9111111111');
    expect(drawn).toContain('q@v.example');
  });

  it('leaves out a phone / email nobody has recorded instead of printing "-"', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData({ vendor: { vendor_name: 'V' } }));
    expect(drawn).not.toContain('Ph');
    expect(drawn).not.toContain('Email');
    expect(drawn).not.toContain('-');
  });
});

describe('createPOApprovalPdfDocument - payment type / freight / required by strip', () => {
  beforeEach(() => { drawn.length = 0; tables.length = 0; });

  it('prints the quotation payment terms with "No advance" when no advance is required', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30', advance_payment_required: false }, approvalData());
    expect(drawn).toContain('PAYMENT TYPE');
    expect(drawn).toContain('Net 30');
    expect(drawn).toContain('No advance');
  });

  it('notes the advance percentage when an advance is required', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Advance 50%, Balance on Delivery', advance_payment_required: true, advance_payment_pct: 50 }, approvalData());
    expect(drawn).toContain('Advance 50%, Balance on Delivery');
    expect(drawn).toContain('Advance required: 50%');
  });

  it('takes the advance percentage from the advance details when the quotation column is 0', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30', advance_payment_required: true, advance_payment_pct: 0, advance_details: '{"advance_payment_pct":30}' }, approvalData());
    expect(drawn).toContain('Advance required: 30%');
  });

  it('does not claim "No advance" when the quotation does not say', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'On Delivery' }, approvalData());
    expect(drawn).toContain('On Delivery');
    expect(drawn).not.toContain('No advance');
  });

  // The advance on the Service Agreement behind a Service PO (sql/177) rides in po_header.
  const withAdvance = (advance_type: unknown, advance_amount: unknown) => {
    const base = approvalData();
    return { ...base, po_header: { ...base.po_header, advance_type, advance_amount } };
  };

  it('prints a Service PO\'s agreement advance - type and amount', async () => {
    await createPOApprovalPdfDocument({}, {}, withAdvance('RETURNABLE', 25000));
    expect(drawn).toContain('ADVANCE');
    expect(drawn).toContain('INR 25,000.00');
    expect(drawn).toContain('Returnable advance');
  });

  it('labels a Non-Returnable agreement advance as such', async () => {
    await createPOApprovalPdfDocument({}, {}, withAdvance('NON_RETURNABLE', 12500.5));
    expect(drawn).toContain('INR 12,500.50');
    expect(drawn).toContain('Non-returnable advance');
  });

  it('draws no advance cell when the PO has none (goods PO, or an agreement without one)', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30' }, approvalData());
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30' }, withAdvance(null, null));
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30' }, withAdvance('RETURNABLE', 0));
    expect(drawn).not.toContain('ADVANCE');
  });

  it('shows freight PAID (billed) with the amount in the totals', async () => {
    await createPOApprovalPdfDocument({}, { freight_type: 'PAY', freight_charges: 1000, freight_gst_pct: 18 }, approvalData());
    expect(drawn).toContain('FREIGHT');
    expect(drawn.filter((s) => s === 'PAID')).toHaveLength(2); // strip tag + totals chip
    expect(drawn).toContain('Freight is included in this bill');
    expect(lastTotalsFigure('Transportation / Freight')).toBe('INR 1,000.00');
    expect(lastTotalsFigure('GST on Freight (18%)')).toBe('INR 180.00');
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,11,180.00'); // 210000 + 1000 + 180
  });

  it('shows freight TO PAY as not billed - even if an amount is stored, it is never added to the total', async () => {
    await createPOApprovalPdfDocument({}, { freight_type: 'TO_PAY', freight_charges: 999, freight_gst_pct: 18 }, approvalData());
    expect(drawn.filter((s) => s === 'TO PAY')).toHaveLength(2);
    expect(drawn).toContain('Paid by the receiver to the transporter on delivery');
    expect(lastTotalsFigure('Transportation / Freight')).toBe('Not billed');
    expect(drawn).not.toContain('GST on Freight (18%)');
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,10,000.00');
  });

  it('prints no freight cell or row when the PO says nothing about freight', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30' }, approvalData());
    expect(drawn).not.toContain('FREIGHT');
    expect(drawn).not.toContain('Transportation / Freight');
  });

  it('shows the required-by date and the PR it belongs to', async () => {
    await createPOApprovalPdfDocument({}, {}, withHeader({ pr_required_date: '2026-12-15T00:00:00.000', po_pr_no: 'PR26270099' }));
    expect(drawn).toContain('REQUIRED BY');
    expect(drawn).toContain('15 Dec 2026');
    expect(drawn).toContain('PR26270099');
  });

  it('draws no strip at all when the PO has none of the three (e.g. a Service PO)', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    for (const label of ['PAYMENT TYPE', 'FREIGHT', 'REQUIRED BY']) expect(drawn).not.toContain(label);
  });
});

describe('createPOApprovalPdfDocument - totals and amount in words', () => {
  beforeEach(() => { drawn.length = 0; tables.length = 0; });

  it('prints each line GST amount and the GST-inclusive line total, and the item-wise GST sum in the totals', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    const [row] = tables[0].body;
    expect(row[6]).toBe('5%\nINR 10,000.00');
    expect(row[7]).toBe('INR 2,10,000.00');
    expect(lastTotalsFigure('Net Cost')).toBe('INR 2,00,000.00');
    expect(lastTotalsFigure('GST')).toBe('INR 10,000.00');
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,10,000.00');
  });

  it('adds transportation / freight and other charges (with their GST) to the total cost', async () => {
    const quotation = { freight_charges: 1000, freight_gst_pct: 18, other_charges: 500, other_charges_gst_pct: 0 };
    await createPOApprovalPdfDocument({}, quotation, approvalData());
    expect(lastTotalsFigure('Transportation / Freight')).toBe('INR 1,000.00');
    expect(lastTotalsFigure('GST on Freight (18%)')).toBe('INR 180.00');
    expect(lastTotalsFigure('Other Charges')).toBe('INR 500.00');
    // 210000 items + 1000 freight + 180 freight GST + 500 other
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,11,680.00');
  });

  it('subtracts a buyback from the total cost, and ignores it when buyback is switched off', async () => {
    await createPOApprovalPdfDocument({}, { buyback_available: true, buyback_value: 15000 }, approvalData());
    expect(lastTotalsFigure('Buyback')).toBe('- INR 15,000.00');
    expect(lastTotalsFigure('Total Cost')).toBe('INR 1,95,000.00');

    drawn.length = 0;
    await createPOApprovalPdfDocument({}, { buyback_available: false, buyback_value: 15000 }, approvalData());
    expect(drawn).not.toContain('Buyback');
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,10,000.00');
  });

  it('applies freight, other charges and buyback together', async () => {
    const quotation = { freight_charges: 2000, freight_gst_pct: 18, other_charges: 1000, other_charges_gst_pct: 12, buyback_available: 1, buyback_value: 5000 };
    await createPOApprovalPdfDocument({}, quotation, approvalData());
    // 210000 + 2000 + 360 + 1000 + 120 - 5000
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,08,480.00');
  });

  it('prints the total amount in words under the totals, for exactly the Total Cost figure', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    expect(drawn).toContain('TOTAL AMOUNT IN WORDS');
    expect(drawn).toContain('Indian Rupees Two Lakh Ten Thousand Only');

    drawn.length = 0;
    const quotation = { freight_charges: 2000, freight_gst_pct: 18, other_charges: 1000, other_charges_gst_pct: 12, buyback_available: 1, buyback_value: 5000 };
    await createPOApprovalPdfDocument({}, quotation, approvalData());
    expect(lastTotalsFigure('Total Cost')).toBe('INR 2,08,480.00');
    expect(drawn).toContain('Indian Rupees Two Lakh Eight Thousand Four Hundred Eighty Only');
  });

  it('spells paise in the words when the total has them', async () => {
    const line = { prod_name: 'X', qty: 1, uom_name: 'Nos', agreed_unit_price: 100.5, discount_pct: 0, tax_pct: 0 };
    await createPOApprovalPdfDocument({}, {}, approvalData({ po_items: [line] }));
    expect(lastTotalsFigure('Total Cost')).toBe('INR 100.50');
    expect(drawn).toContain('Indian Rupees One Hundred and Fifty Paise Only');
  });
});

describe('createPOApprovalPdfDocument - QR, PO number and date (header)', () => {
  beforeEach(() => { drawn.length = 0; tables.length = 0; sizeOf.clear(); roundedRects.length = 0; images.length = 0; });

  // The QR column is 42 mm wide against the right margin (x 156..198); it used to be a bordered, tinted card.
  const isHeaderCard = (r: { x: number; w: number }) => r.x === 156 && r.w === 42;

  it('draws no card around the QR, PO number and date', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    expect(roundedRects.some(isHeaderCard)).toBe(false);
  });

  it('still draws the QR (16 mm) inside the right margin, with the PO number and date under it', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    expect(images).toHaveLength(1);
    expect(images[0].w).toBe(16);
    expect(images[0].x + images[0].w).toBeLessThanOrEqual(198);
    expect(drawn).toContain('PO-2026-0001');
    expect(drawn).toContain('Date: 26 Nov 2026');
  });

  it('prints the PO number at 8 pt and the date at 6.5 pt (they were 9 and 7)', async () => {
    await createPOApprovalPdfDocument({}, {}, approvalData());
    expect(sizeOf.get('PO-2026-0001')).toBe(8);
    expect(sizeOf.get('Date: 26 Nov 2026')).toBe(6.5);
  });

  it('keeps the other blocks: the party blocks and strip still use their rounded rectangles', async () => {
    await createPOApprovalPdfDocument({}, { payment_terms: 'Net 30' }, approvalData());
    expect(roundedRects.some((r) => r.x === 12 && r.w > 80)).toBe(true); // Billing and Delivery Address block
    expect(roundedRects.some((r) => r.x === 12 && r.w === 186)).toBe(true); // strip / words strip
  });
});
