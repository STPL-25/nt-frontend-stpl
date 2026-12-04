import type { PRItem, PRRecord, Quotation, QuotationItem } from './types';

// ── Date / Currency helpers ──────────────────────────────────────────────────

export const today = () => new Date().toISOString().split('T')[0];

export const formatDate = (d?: string) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return d; }
};

export const formatINR = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);

// ── Data normalisation ───────────────────────────────────────────────────────

/**
 * Advance split. `advance_pct` is always taken on the net value (grand total EXCLUDING GST).
 *  - Without GST: advance = % of net value.
 *  - With GST:    GST % is calculated on that advance and added to it.
 */
export function calcAdvanceSplit(
  netAmountExGst: number,
  advancePct: number,
  gstApplicable: boolean,
  gstPct: number,
) {
  const base = netAmountExGst * (advancePct / 100);
  const gst = gstApplicable ? base * (gstPct / 100) : 0;
  return { base, gst, total: base + gst };
}

export function parseItemDetails(raw: string | PRItem[] | undefined): PRItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(it => ({ ...it, unit_name: it.unit_name ?? it.uom_name ?? it.uom_code }));
  try {
    const parsed: PRItem[] = JSON.parse(raw as string);
    return parsed.map(it => ({ ...it, unit_name: it.unit_name ?? it.uom_name ?? it.uom_code }));
  } catch { return []; }
}

export function normalisePRRows(rows: PRRecord[]): PRRecord[] {
  if (!rows || rows.length === 0) return [];

  if (rows[0]?.pr_item_details !== undefined) {
    return rows.map((r) => ({ ...r, items: parseItemDetails(r.pr_item_details) }));
  }

  if (rows[0]?.items !== undefined) {
    return rows.map((r) => {
      const items = parseItemDetails(r.items as string | PRItem[] | undefined);
      return { ...r, items };
    });
  }

  // Flat/joined rows — group by PR key
  const map = new Map<string, PRRecord>();
  for (const row of rows) {
    const key = String(row.pr_no ?? row.pr_id ?? row.pr_basic_sno ?? '');
    if (!key) continue;
    if (!map.has(key)) {
      const { prod_name, unit_name, quantity, est_cost, ...header } = row;
      map.set(key, { ...header, items: [] });
    }
    const pr = map.get(key)!;
    (pr.items as PRItem[]).push({
      pr_item_sno: (row as any).pr_item_sno,
      prod_sno: (row as any).prod_sno,
      prod_name: row.prod_name,
      specification: (row as any).specification,
      unit_name: row.unit_name ?? (row as any).uom_name ?? (row as any).uom_code,
      unit: (row as any).unit ?? (row as any).uom_sno ?? (row as any).unit_sno,
      qty: row.quantity ?? (row as any).qty ?? (row as any).req_qty,
      est_cost: row.est_cost ?? (row as any).estimated_price,
      budget_sno: (row as any).budget_sno,
    });
  }
  return Array.from(map.values());
}

export function extractQuotationItems(pr: PRRecord): QuotationItem[] {
  const raw: PRItem[] = Array.isArray(pr.items) ? pr.items : [];
  return raw.map((it) => ({
    pr_item_sno: it.pr_item_sno,
    prod_sno: it.prod_sno,
    prod_name: it.prod_name ?? it.item_name ?? '',
    specification: it.specification ?? '',
    qty: Number(it.qty ?? it.quantity ?? (it as any).req_qty ?? 0),
    unit: it.unit ?? (it as any).uom_sno ?? (it as any).unit_sno ?? 0,
    unit_name: it.unit_name ?? it.uom_name ?? it.uom_code ?? '',
    unit_price: 0,
    discount_pct: 0,
    tax_pct: 0,
    total_amount: 0,
    delivery_days: 0,
    remarks: '',
  }));
}

// ── PR display helpers ───────────────────────────────────────────────────────

export function getPRDisplayNo(pr: PRRecord): string {
  return pr.pr_no ?? `PR-${pr.pr_id ?? pr.pr_basic_sno}`;
}

export function getPRItemCount(pr: PRRecord): number {
  return Array.isArray(pr.items) ? pr.items.length : 0;
}

export function getPRItems(pr: PRRecord | null | undefined): PRItem[] {
  if (!pr) return [];
  return Array.isArray(pr.items) ? pr.items : [];
}

/** Build a flat record from a PR suitable for dynamic field rendering */
export function prToFieldRecord(pr: PRRecord): Record<string, any> {
  return {
    ...pr,
    div_brn: [pr.div_name, pr.brn_name].filter(Boolean).join(' / ') || '—',
    request_date: pr.reg_date ?? pr.request_date ?? pr.req_date,
    required_date: pr.required_date ?? pr.req_by_date,
    created_by_name: pr.created_by_name ?? pr.entered_by ?? pr.created_by ?? '—',
  };
}

/** Get quotation total (items incl. GST, plus quotation-level freight / other charges when given) */
export function getQuotationTotal(
  items: QuotationItem[],
  charges?: {
    freight_charges?: number | string | null; other_charges?: number | string | null;
    freight_gst_pct?: number | string | null; other_charges_gst_pct?: number | string | null;
    freight_type?: string | null;
  },
): number {
  const itemsTotal = items.reduce((s, it) => s + (it.total_amount || it.qty * it.unit_price), 0);
  return itemsTotal + calcChargesTotal(charges).total;
}

// ── Freight: Pay / To Pay ────────────────────────────────────────────────────
// PAY    = the supplier bills the freight (it is part of the bill: amount + GST % below).
// TO_PAY = the receiver pays the transporter directly, so nothing is billed and no freight amount / GST is captured.
export type FreightType = 'PAY' | 'TO_PAY';

export const FREIGHT_TYPE_OPTIONS = [
  { value: 'PAY', label: 'Pay — included in the bill' },
  { value: 'TO_PAY', label: 'To Pay — paid by the receiver' },
];

export const isFreightToPay = (t?: string | null): boolean =>
  String(t ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_') === 'TO_PAY';

export const FREIGHT_TO_PAY_TEXT = 'To Pay (paid by the receiver)';

/** Freight / other charges with GST on each (GST % defaults to 0 = not taxed). A "To Pay" freight is never billed. */
export function calcChargesTotal(charges?: {
  freight_charges?: number | string | null; other_charges?: number | string | null;
  freight_gst_pct?: number | string | null; other_charges_gst_pct?: number | string | null;
  freight_type?: string | null;
}) {
  const freightToPay = isFreightToPay(charges?.freight_type);
  const freight = freightToPay ? 0 : Math.max(0, Number(charges?.freight_charges ?? 0) || 0);
  const other = Math.max(0, Number(charges?.other_charges ?? 0) || 0);
  const freightGst = freight * ((Number(charges?.freight_gst_pct ?? 0) || 0) / 100);
  const otherGst = other * ((Number(charges?.other_charges_gst_pct ?? 0) || 0) / 100);
  return { freight, other, freightGst, otherGst, freightToPay, gst: freightGst + otherGst, total: freight + other + freightGst + otherGst };
}

/** PAID = the supplier bills the freight (it is in the total); TO PAY = the receiver pays the transporter. null = nothing known. */
export type FreightKind = 'PAID' | 'TO_PAY';

export function getFreightKind(q: { freight_type?: string | null; freight_charges?: number | string | null }): FreightKind | null {
  if (isFreightToPay(q.freight_type)) return 'TO_PAY';
  const type = String(q.freight_type ?? '').trim().toUpperCase();
  return type === 'PAY' || (Number(q.freight_charges) || 0) > 0 ? 'PAID' : null;
}

/** Buyback (trade-in credit for the old asset) the supplier gives on a quotation; 0 when buyback is switched off. */
export function getQuotationBuyback(q: { buyback_available?: boolean | number | string | null; buyback_value?: number | string | null }): number {
  const flag = q.buyback_available;
  const on = flag === undefined || flag === null || flag === true || flag === 1 || flag === '1' || /^(y|yes|true)$/i.test(String(flag));
  return on ? Math.max(0, Number(q.buyback_value) || 0) : 0;
}

/**
 * What the PO is payable for: items incl. GST + freight / other charges - buyback. This is the one calculation behind the
 * Total on the Create PO dialog and the Grand Total of the PDF it e-mails, so the two can never disagree.
 */
export function getQuotationPayable(q: Quotation): number {
  const payable = calcQuotationTotals(q.items).grandTotal + calcChargesTotal(q).total - getQuotationBuyback(q);
  return Math.round(payable * 100) / 100;
}

/** Calculate quotation totals breakdown */
export function calcQuotationTotals(items: QuotationItem[]) {
  const subtotal = items.reduce((s, it) => s + it.qty * it.unit_price, 0);
  const discount = items.reduce((s, it) => s + it.qty * it.unit_price * (it.discount_pct / 100), 0);
  const tax = items.reduce((s, it) => {
    const base = it.qty * it.unit_price * (1 - it.discount_pct / 100);
    return s + base * (it.tax_pct / 100);
  }, 0);
  return { subtotal, discount, tax, grandTotal: subtotal - discount + tax };
}

/** Short text for one additional cover, e.g. "Warranty: 2 yrs, Free — terms". */
export function describeCover(c: { type: string; label?: string; years: number | string; cost_type: string; terms?: string }): string {
  const name = c.type === 'Other' ? (c.label || 'Other') : c.type;
  return `${name}: ${c.years} yr${Number(c.years) === 1 ? '' : 's'}, ${c.cost_type}${c.terms ? ` — ${c.terms}` : ''}`;
}

/** First missing Warranty / AMC detail on a quotation line, or '' when it is complete. */
export function warrantyAmcIssue(item: QuotationItem): string {
  const name = item.prod_name || 'item';
  for (const c of item.additional ?? []) {
    const what = c.type === 'Other' ? (c.label?.trim() || 'the other cover') : c.type;
    if (c.type === 'Other' && !c.label?.trim()) return `Enter a name for the other cover on ${name}`;
    if (!(Number(c.years) > 0)) return `Enter the years for ${what} on ${name}`;
  }
  return '';
}

/** Recalculate a single quotation item's total */
export function recalcItemTotal(item: QuotationItem): QuotationItem {
  const base = item.qty * item.unit_price;
  const afterDiscount = base * (1 - item.discount_pct / 100);
  const total = afterDiscount * (1 + item.tax_pct / 100);
  return { ...item, total_amount: total };
}
