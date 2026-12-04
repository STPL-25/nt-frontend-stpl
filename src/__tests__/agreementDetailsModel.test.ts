import { describe, it, expect } from 'vitest';
import { advanceRowLabel, advanceStanding, notInForce, previewKind, rateText, versionText } from '@/Application/Payment/agreementDetailsModel';

type Adv = { kind: 'PAYMENT' | 'DUE'; payment_sno: number | null; status: string; gross_amount: number };
const adv = (over: Partial<Adv>): never => ({ kind: 'PAYMENT', payment_sno: 1, status: 'Pending Approval', gross_amount: 0, ...over }) as never;
const money = (n: number) => `₹${n}`;

describe('advanceStanding', () => {
  it('counts this payment, and what is paid / approved / pending in other payments', () => {
    const s = advanceStanding({
      advance_amount: 500000,
      advances: [
        adv({ payment_sno: 10, status: 'Processed', gross_amount: 100000 }),
        adv({ payment_sno: 11, status: 'Approved', gross_amount: 50000 }),
        adv({ payment_sno: 12, status: 'Pending Approval', gross_amount: 25000 }),
        adv({ payment_sno: 13, status: 'Cancelled', gross_amount: 500000 }),
        adv({ payment_sno: 14, status: 'Pending Approval', gross_amount: 250000 }),   // this one
      ],
    }, 14);
    expect(s).toMatchObject({ agreed: 500000, paid: 100000, approved: 50000, pending: 25000, thisPayment: 250000, uncovered: 75000, alreadyPaid: true });
  });

  it('ignores rejected / cancelled tries and advances that are only due', () => {
    const s = advanceStanding({
      advance_amount: 500000,
      advances: [
        adv({ payment_sno: 1, status: 'Cancelled', gross_amount: 500000 }),
        adv({ payment_sno: 2, status: 'Rejected', gross_amount: 500000 }),
        adv({ kind: 'DUE', payment_sno: null, status: 'Due', gross_amount: 500000 }),
        adv({ payment_sno: 3, status: 'Pending Approval', gross_amount: 250000 }),
      ],
    }, 3);
    expect(s).toMatchObject({ paid: 0, approved: 0, pending: 0, thisPayment: 250000, uncovered: 250000, alreadyPaid: false });
  });

  it('a payment that is its own cancelled try adds nothing, and a bill (no advances) has nothing uncovered', () => {
    expect(advanceStanding({ advance_amount: 500000, advances: [adv({ payment_sno: 3, status: 'Cancelled', gross_amount: 500000 })] }, 3).thisPayment).toBe(0);
    expect(advanceStanding({ advance_amount: null, advances: [] }, 9)).toMatchObject({ agreed: 0, uncovered: 0, alreadyPaid: false });
  });

  it('rounds to paise', () => {
    expect(advanceStanding({ advance_amount: 100.1, advances: [adv({ payment_sno: 5, status: 'Processed', gross_amount: 33.3 }), adv({ payment_sno: 6, status: 'Pending Approval', gross_amount: 33.3 })] }, 6).uncovered).toBe(33.5);
  });
});

describe('agreement labels', () => {
  it('names the rate, the version and the payment states', () => {
    expect(rateText({ rate_amount: 50000, rate_uom_name: 'month' }, money)).toBe('₹50000 / month');
    expect(rateText({ rate_amount: 50000, rate_uom_name: null }, money)).toBe('₹50000');
    expect(rateText({ rate_amount: null, rate_uom_name: 'month' }, money)).toBe('—');
    expect(versionText({ version_no: 1, renewal_count: 0 })).toBe('v1');
    expect(versionText({ version_no: 3, renewal_count: 1 })).toBe('v3 · renewed once');
    expect(versionText({ version_no: 4, renewal_count: 2 })).toBe('v4 · renewed 2 times');
    expect(advanceRowLabel('Processed')).toBe('Paid');
    expect(advanceRowLabel('Approved')).toBe('Approved · awaiting payment');
    expect(advanceRowLabel('Due')).toBe('Due');
  });
});

describe('notInForce', () => {
  const today = new Date('2026-12-03T10:00:00');
  it('warns for an expired, rejected, unapproved or ended agreement', () => {
    expect(notInForce({ status: 'X', period_end_date: null }, today)).toMatch(/expired/);
    expect(notInForce({ status: 'R', period_end_date: null }, today)).toMatch(/rejected/);
    expect(notInForce({ status: 'P', period_end_date: null }, today)).toMatch(/not approved/);
    expect(notInForce({ status: 'A', period_end_date: '2026-12-02' }, today)).toMatch(/period has ended/);
  });
  it('says nothing for an approved agreement still in its period (the last day counts)', () => {
    expect(notInForce({ status: 'A', period_end_date: '2026-12-03' }, today)).toBe('');
    expect(notInForce({ status: 'A', period_end_date: '2027-01-01T00:00:00.000Z' }, today)).toBe('');
    expect(notInForce({ status: 'A', period_end_date: null }, today)).toBe('');
  });
});

describe('previewKind', () => {
  it('shows PDFs and pictures inline, and ignores a ?token= query', () => {
    expect(previewKind('/dwl/agr/AGR-29.pdf')).toBe('pdf');
    expect(previewKind('/dwl/agr/AGR-29.PDF?token=abc%3D')).toBe('pdf');
    expect(previewKind('/dwl/agr/scan.jpeg')).toBe('image');
    expect(previewKind('/dwl/agr/scan.PNG?token=x')).toBe('image');
    expect(previewKind('/dwl/agr/terms.docx')).toBe('other');
    expect(previewKind('/dwl/agr/file.pdf.exe')).toBe('other');
    expect(previewKind(null)).toBe('other');
    expect(previewKind('')).toBe('other');
  });
});
