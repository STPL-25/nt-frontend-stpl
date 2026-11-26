// Supplier onboarding links (backend-stpl sql/164): pure helpers shared by the public page (/supplier_onboarding) and the staff
// screen that sends the links. No React, no network - everything here is unit-tested.

export interface LinkCompany {
  com_sno: number;
  com_name: string;
}

/** What the supplier's page gets back for a usable link. */
export interface OnboardingInvitation {
  recipient_hint: string;
  supplier_name: string | null;
  expires_at: string;
  companies: LinkCompany[];
}

export type LinkState = 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED';

/** One row of the staff screen's history. */
export interface OnboardingLinkRow {
  link_sno: number;
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP';
  recipient: string;
  supplier_name: string | null;
  note: string | null;
  state: LinkState;
  expires_at: string;
  created_by: string;
  created_date: string;
  sent_status: 'Y' | 'N' | null;
  sent_note: string | null;
  sent_date: string | null;
  send_count: number;
  opened_date: string | null;
  open_count: number;
  used_date: string | null;
  kyc_basic_info_sno: number | null;
  kyc_company_name: string | null;
  kyc_status: string | null;
  companies: LinkCompany[];
}

/** What sending (or re-sending) returns. `link_url` is shown so staff can copy it when the e-mail did not go. */
export interface SendResult {
  link_sno: number;
  channel: string;
  recipient: string;
  expires_at: string;
  companies: LinkCompany[];
  link_url: string;
  sent: boolean;
  reason?: string;
}

// ── the token in the address ────────────────────────────────────────────────────────────────────────────────

/** Same shape the server accepts (onboardingToken.js): URL-safe base64, 40-600 characters. */
const TOKEN_RE = /^[A-Za-z0-9_-]{40,600}$/;

/**
 * The token from `#t=<token>` (the address bar keeps it after the #, so it never reaches a server log or a Referer), or from
 * `?t=<token>` for a mail client that rewrote the link. '' when absent or malformed.
 */
export function onboardingTokenFromLocation(hash: string, search = ''): string {
  const fromHash = new URLSearchParams(hash.replace(/^#/, '')).get('t') ?? '';
  if (TOKEN_RE.test(fromHash)) return fromHash;
  const fromQuery = new URLSearchParams(search.replace(/^\?/, '')).get('t') ?? '';
  return TOKEN_RE.test(fromQuery) ? fromQuery : '';
}

// ── the staff form ──────────────────────────────────────────────────────────────────────────────────────────

/** Channels in the order shown. Only e-mail is set up today; the others are listed so people know they are coming. */
export const CHANNELS: { value: 'EMAIL' | 'SMS' | 'WHATSAPP'; label: string; ready: boolean }[] = [
  { value: 'EMAIL', label: 'E-mail', ready: true },
  { value: 'SMS', label: 'SMS', ready: false },
  { value: 'WHATSAPP', label: 'WhatsApp', ready: false },
];

export const VALID_DAY_CHOICES = [3, 7, 14, 30] as const;

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;

export interface InviteForm {
  recipient: string;
  supplierName: string;
  note: string;
  companies: number[];
  validDays: number;
}

export const emptyInvite = (): InviteForm => ({ recipient: '', supplierName: '', note: '', companies: [], validDays: 7 });

/** The first thing wrong with the form, in the user's words, or '' when it can be sent. */
export function inviteProblem(form: InviteForm): string {
  const to = form.recipient.trim();
  if (!to) return "Enter the supplier's e-mail address.";
  if (to.length > 200 || !EMAIL_RE.test(to)) return 'Enter a valid e-mail address.';
  if (form.companies.length === 0) return 'Choose at least one company the supplier is registering for.';
  return '';
}

export function toggleCompany(selected: number[], com_sno: number): number[] {
  return selected.includes(com_sno) ? selected.filter((c) => c !== com_sno) : [...selected, com_sno];
}

// ── the history ─────────────────────────────────────────────────────────────────────────────────────────────

export const STATE_LABEL: Record<LinkState, string> = {
  ACTIVE: 'Waiting for supplier',
  USED: 'Registered',
  EXPIRED: 'Expired',
  REVOKED: 'Cancelled',
};

/** Can this link still be re-sent / cancelled? A used link is finished; a cancelled one stays cancelled. */
export const canResend = (row: Pick<OnboardingLinkRow, 'state'>): boolean => row.state === 'ACTIVE' || row.state === 'EXPIRED';
export const canRevoke = (row: Pick<OnboardingLinkRow, 'state'>): boolean => row.state === 'ACTIVE' || row.state === 'EXPIRED';

/** One line for "what happened": sent, opened, registered. */
export function progressLine(row: OnboardingLinkRow, fmt: (v: string | null) => string | null): string {
  if (row.state === 'USED') {
    const when = fmt(row.used_date);
    return `Registered${when ? ` on ${when}` : ''}${row.kyc_company_name ? ` as ${row.kyc_company_name}` : ''}`;
  }
  if (row.state === 'REVOKED') return 'Cancelled before the supplier registered';
  const parts: string[] = [];
  if (row.sent_status === 'Y') parts.push(`Sent${fmt(row.sent_date) ? ` ${fmt(row.sent_date)}` : ''}${row.send_count > 1 ? ` (${row.send_count} times)` : ''}`);
  else if (row.sent_status === 'N') parts.push(`Not sent${row.sent_note ? `: ${row.sent_note}` : ''}`);
  else parts.push('Not sent yet');
  parts.push(row.opened_date ? `opened ${fmt(row.opened_date) ?? ''}`.trim() : 'not opened yet');
  return parts.join(' · ');
}

export function filterLinks(rows: OnboardingLinkRow[], state: LinkState | 'ALL', term: string): OnboardingLinkRow[] {
  const q = term.trim().toLowerCase();
  return rows.filter((r) => {
    if (state !== 'ALL' && r.state !== state) return false;
    if (!q) return true;
    return [r.recipient, r.supplier_name ?? '', r.kyc_company_name ?? '', ...r.companies.map((c) => c.com_name)].some((v) => v.toLowerCase().includes(q));
  });
}

export function countByState(rows: OnboardingLinkRow[]): Record<LinkState | 'ALL', number> {
  const out: Record<LinkState | 'ALL', number> = { ALL: rows.length, ACTIVE: 0, USED: 0, EXPIRED: 0, REVOKED: 0 };
  for (const r of rows) out[r.state] += 1;
  return out;
}

/** "GARSONS (P) LTD" or "GARSONS (P) LTD and SPACE TEXTILES PRIVATE LIMITED" or "A, B and C" - for sentences. */
export function joinCompanies(companies: LinkCompany[]): string {
  const names = companies.map((c) => c.com_name);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
