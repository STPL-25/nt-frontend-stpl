// Pure helpers for the Service Agreement block on the Payment Approval screen (grn-service sql/107). No React, no axios.
import type { PaymentAgreement } from '@/Services/GrnService/paymentNetApi';
import type { Tone } from '@/CustomComponent/ServiceComponents/serviceUtils';

type AdvanceRow = PaymentAgreement['advances'][number];

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Where the agreement's advance stands, as the approver is about to decide on one of its payments.
 * "paid" = Processed; "approved" = approved and waiting in Payment Run; "pending" = other payments still in approval;
 * "thisPayment" = the one being decided; "uncovered" = what no payment covers (the agreement's advance minus all of the above).
 * Rejected / Cancelled tries and advances still DUE do not count - the money is not committed.
 */
export interface AdvanceStanding {
  agreed: number; paid: number; approved: number; pending: number; thisPayment: number; uncovered: number;
  /** another payment has already been paid for this advance - the approver should know before paying it again */
  alreadyPaid: boolean;
}
export function advanceStanding(a: Pick<PaymentAgreement, 'advance_amount' | 'advances'>, paymentSno: number): AdvanceStanding {
  const agreed = num(a.advance_amount);
  const mine = (a.advances ?? []).filter((x) => x.kind === 'PAYMENT');
  const sum = (rows: AdvanceRow[]) => round2(rows.reduce((t, x) => t + num(x.gross_amount), 0));
  const others = mine.filter((x) => x.payment_sno !== paymentSno);
  const paid = sum(others.filter((x) => x.status === 'Processed'));
  const approved = sum(others.filter((x) => x.status === 'Approved'));
  const pending = sum(others.filter((x) => x.status === 'Pending Approval'));
  const thisPayment = sum(mine.filter((x) => x.payment_sno === paymentSno && x.status !== 'Rejected' && x.status !== 'Cancelled'));
  return { agreed, paid, approved, pending, thisPayment, uncovered: round2(agreed - paid - approved - pending - thisPayment), alreadyPaid: paid > 0.005 };
}

/** Pill colour for an advance payment row (or "Due" for an advance still waiting to be saved as a payment). */
export const ADVANCE_ROW_TONE: Record<string, Tone> = {
  'Pending Approval': 'warning', Approved: 'info', Processed: 'success', Rejected: 'danger', Cancelled: 'neutral', Due: 'primary',
};
export const advanceRowLabel = (status: string): string => (status === 'Processed' ? 'Paid' : status === 'Approved' ? 'Approved · awaiting payment' : status);

/** What a browser can show inline for a file link: a PDF or a picture; anything else is opened / saved instead. (A `?token=` query is ignored.) */
export type PreviewKind = 'pdf' | 'image' | 'other';
export function previewKind(url: string | null | undefined): PreviewKind {
  const path = String(url ?? '').split(/[?#]/)[0];
  if (/\.pdf$/i.test(path)) return 'pdf';
  if (/\.(jpe?g|png|gif|webp|bmp|svg)$/i.test(path)) return 'image';
  return 'other';
}

/** "₹50,000 / month" style rate, '—' when the agreement has none. */
export function rateText(a: Pick<PaymentAgreement, 'rate_amount' | 'rate_uom_name'>, money: (n: number) => string): string {
  if (!a.rate_amount) return '—';
  return `${money(num(a.rate_amount))}${a.rate_uom_name ? ` / ${a.rate_uom_name}` : ''}`;
}

/** "v2 · renewed once" - which version of the agreement this is. */
export function versionText(a: Pick<PaymentAgreement, 'version_no' | 'renewal_count'>): string {
  const n = num(a.renewal_count);
  return `v${a.version_no || 1}${n > 0 ? ` · renewed ${n === 1 ? 'once' : `${n} times`}` : ''}`;
}

/** The agreement is not in force - the approver should read this before paying against it. Returns the reason, or '' when it is in force. */
export function notInForce(a: Pick<PaymentAgreement, 'status' | 'period_end_date'>, today = new Date()): string {
  if (a.status === 'X') return 'This agreement has expired.';
  if (a.status === 'R') return 'This agreement was rejected.';
  if (a.status === 'P' || a.status === 'D') return 'This agreement is not approved yet.';
  const end = a.period_end_date ? new Date(`${String(a.period_end_date).slice(0, 10)}T23:59:59`) : null;
  if (end && !Number.isNaN(end.getTime()) && end.getTime() < today.getTime()) return 'The agreement period has ended.';
  return '';
}
