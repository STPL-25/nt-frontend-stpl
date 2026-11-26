import { describe, it, expect } from 'vitest';
import {
  CHANNELS, canResend, canRevoke, countByState, emptyInvite, filterLinks, inviteProblem, joinCompanies, onboardingTokenFromLocation,
  progressLine, toggleCompany, type OnboardingLinkRow,
} from '@/Application/SupplierOnboarding/supplierOnboardingModel';

const TOKEN = 'A'.repeat(20) + 'bc_d-E'.repeat(8); // 68 URL-safe chars, the shape of a real token

const row = (over: Partial<OnboardingLinkRow> = {}): OnboardingLinkRow => ({
  link_sno: 1, channel: 'EMAIL', recipient: 'buyer@acme.example', supplier_name: 'Acme', note: null, state: 'ACTIVE',
  expires_at: '2026-11-24T10:00:00Z', created_by: 'KTM1148', created_date: '2026-11-17T10:00:00Z',
  sent_status: 'Y', sent_note: null, sent_date: '2026-11-17T10:01:00Z', send_count: 1, opened_date: null, open_count: 0,
  used_date: null, kyc_basic_info_sno: null, kyc_company_name: null, kyc_status: null,
  companies: [{ com_sno: 2, com_name: 'GARSONS (P) LTD' }], ...over,
});
const fmt = (v: string | null) => (v ? `<${v.slice(0, 10)}>` : null);

describe('onboardingTokenFromLocation', () => {
  it('reads #t= (the address bar keeps it after the #)', () => {
    expect(onboardingTokenFromLocation(`#t=${TOKEN}`)).toBe(TOKEN);
  });
  it('falls back to ?t= for a mail client that rewrote the link', () => {
    expect(onboardingTokenFromLocation('', `?t=${TOKEN}`)).toBe(TOKEN);
  });
  it('prefers the fragment', () => {
    const other = 'Z'.repeat(60);
    expect(onboardingTokenFromLocation(`#t=${TOKEN}`, `?t=${other}`)).toBe(TOKEN);
  });
  it.each([
    ['nothing', '', ''],
    ['no t', '#x=1', ''],
    ['too short', '#t=abc', ''],
    ['not URL-safe', `#t=${'A'.repeat(50)}%20%3Cscript%3E`, ''],
    ['too long', `#t=${'A'.repeat(700)}`, ''],
  ])('refuses %s', (_n, hash, search) => {
    expect(onboardingTokenFromLocation(hash, search)).toBe('');
  });
});

describe('the invite form', () => {
  const ok = { ...emptyInvite(), recipient: 'a@b.co', companies: [2] };

  it('starts empty, valid for a week', () => {
    expect(emptyInvite()).toEqual({ recipient: '', supplierName: '', note: '', companies: [], validDays: 7 });
  });
  it('is fine with an e-mail and a company', () => {
    expect(inviteProblem(ok)).toBe('');
    expect(inviteProblem({ ...ok, recipient: '  A@B.co ' })).toBe('');
  });
  it('asks for the e-mail first, then for a company', () => {
    expect(inviteProblem(emptyInvite())).toMatch(/e-mail address/i);
    expect(inviteProblem({ ...emptyInvite(), recipient: 'a@b.co' })).toMatch(/at least one company/i);
  });
  it.each([['no @', 'nope'], ['two addresses', 'a@b.co, c@d.co'], ['spaces', 'a b@c.de'], ['angle brackets', '<a@b.co>'], ['no dot', 'a@b']])('refuses an invalid e-mail: %s', (_n, recipient) => {
    expect(inviteProblem({ ...ok, recipient })).toMatch(/valid e-mail/i);
  });
  it('toggles a company on and off without disturbing the others', () => {
    expect(toggleCompany([], 2)).toEqual([2]);
    expect(toggleCompany([2], 1)).toEqual([2, 1]);
    expect(toggleCompany([2, 1], 2)).toEqual([1]);
  });
  it('only e-mail is ready today; SMS and WhatsApp are listed as coming', () => {
    expect(CHANNELS.filter((c) => c.ready).map((c) => c.value)).toEqual(['EMAIL']);
    expect(CHANNELS.map((c) => c.value)).toEqual(['EMAIL', 'SMS', 'WHATSAPP']);
  });
});

describe('the history', () => {
  it('can re-send or cancel a link that is waiting or expired - never a registered or cancelled one', () => {
    for (const state of ['ACTIVE', 'EXPIRED'] as const) {
      expect(canResend(row({ state }))).toBe(true);
      expect(canRevoke(row({ state }))).toBe(true);
    }
    for (const state of ['USED', 'REVOKED'] as const) {
      expect(canResend(row({ state }))).toBe(false);
      expect(canRevoke(row({ state }))).toBe(false);
    }
  });

  it('says what happened to each link', () => {
    expect(progressLine(row(), fmt)).toBe('Sent <2026-11-17> · not opened yet');
    expect(progressLine(row({ opened_date: '2026-11-18T09:00:00Z', send_count: 2 }), fmt)).toBe('Sent <2026-11-17> (2 times) · opened <2026-11-18>');
    expect(progressLine(row({ sent_status: 'N', sent_note: 'smtp down', sent_date: null }), fmt)).toBe('Not sent: smtp down · not opened yet');
    expect(progressLine(row({ sent_status: null, sent_date: null }), fmt)).toBe('Not sent yet · not opened yet');
    expect(progressLine(row({ state: 'USED', used_date: '2026-11-19T08:00:00Z', kyc_company_name: 'Acme Traders' }), fmt)).toBe('Registered on <2026-11-19> as Acme Traders');
    expect(progressLine(row({ state: 'REVOKED' }), fmt)).toBe('Cancelled before the supplier registered');
  });

  it('filters by status and by e-mail, supplier, KYC name or company', () => {
    const rows = [
      row({ link_sno: 1 }),
      row({ link_sno: 2, state: 'USED', recipient: 'x@other.example', supplier_name: null, kyc_company_name: 'Zenith Mills', companies: [{ com_sno: 1, com_name: 'SPACE TEXTILES PRIVATE LIMITED' }] }),
      row({ link_sno: 3, state: 'REVOKED', recipient: 'c@d.example', supplier_name: 'Cola' }),
    ];
    expect(filterLinks(rows, 'ALL', '').map((r) => r.link_sno)).toEqual([1, 2, 3]);
    expect(filterLinks(rows, 'USED', '').map((r) => r.link_sno)).toEqual([2]);
    expect(filterLinks(rows, 'ALL', 'zenith').map((r) => r.link_sno)).toEqual([2]);
    expect(filterLinks(rows, 'ALL', 'GARSONS').map((r) => r.link_sno)).toEqual([1, 3]);
    expect(filterLinks(rows, 'ALL', 'c@d').map((r) => r.link_sno)).toEqual([3]);
    expect(filterLinks(rows, 'ACTIVE', 'cola')).toEqual([]);
    expect(countByState(rows)).toEqual({ ALL: 3, ACTIVE: 1, USED: 1, EXPIRED: 0, REVOKED: 1 });
  });

  it('writes company lists as a sentence', () => {
    const c = (n: string, i: number) => ({ com_sno: i, com_name: n });
    expect(joinCompanies([])).toBe('');
    expect(joinCompanies([c('A', 1)])).toBe('A');
    expect(joinCompanies([c('A', 1), c('B', 2)])).toBe('A and B');
    expect(joinCompanies([c('A', 1), c('B', 2), c('C', 3)])).toBe('A, B and C');
  });
});
