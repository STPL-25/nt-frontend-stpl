// Merge / split / child POs against an approved PO (grn-service sql/102) - shared by the staff "PO Amendment" screen and the supplier
// portal. The database enforces every rule; the checks here only let a dialog say what is wrong BEFORE the request is sent, so they
// mirror sp_nt_MergePOs / sp_nt_SplitPO / sp_nt_CreateChildPO.

export type ReceiptStatus = 'Open' | 'Partially Received' | 'Received';

export interface POLine {
  po_item_sno: number;
  /** The product behind the line (absent in older list responses). */
  prod_sno?: number | null;
  prod_name: string | null;
  specification?: string | null;
  unit_name: string | null;
  ordered_qty: number;
  received_qty: number;
  /** ordered - received: what a split may still move. */
  pending_qty: number;
  unit_price: number;
  discount_pct: number;
  tax_pct: number;
}

export interface LinkedPO { po_basic_sno: number; po_no: string; child_kind?: 'SPLIT' | 'CHILD'; receipt_status?: ReceiptStatus }

/** One row of sp_nt_GetPOsForFamilyOps. JSON columns arrive as strings until normalisePOs parses them. */
export interface FamilyPO {
  po_basic_sno: number;
  po_no: string;
  pr_no?: string | null;
  vendor_sno: number | null;
  vendor_name?: string | null;
  com_sno: number | null;
  com_name?: string | null;
  div_sno: number | null;
  brn_sno: number | null;
  brn_name?: string | null;
  dept_sno: number | null;
  dept_name?: string | null;
  po_date?: string | null;
  required_date?: string | null;
  status: string;
  supplier_ack_status?: string | null;
  receipt_status: ReceiptStatus;
  merged_into_po_sno: number | null;
  merged_into_po_no?: string | null;
  parent_po_sno: number | null;
  parent_po_no?: string | null;
  child_kind: 'SPLIT' | 'CHILD' | null;
  has_gate_entry: boolean;
  has_grn: boolean;
  po_value: number;
  merged_children: LinkedPO[];
  children: LinkedPO[];
  items: POLine[];
}

export interface FamilyMember {
  po_basic_sno: number;
  po_no: string;
  relation: string;
  status: string;
  is_active: string;
  receipt_status: ReceiptStatus;
  supplier_ack_status?: string | null;
  total_qty: number;
}

export interface FamilyLogEntry {
  log_sno: number;
  action: 'MERGE' | 'UNMERGE' | 'SPLIT' | 'CHILD' | 'CHILD_REQUEST' | 'CHILD_APPROVED' | 'CHILD_REJECTED';
  po_no: string | null;
  related_po_nos: string | null;
  actor_type: 'STAFF' | 'SUPPLIER';
  actor_id: string | null;
  remarks: string | null;
  created_at: string;
}

export interface ChildRequestLine { po_item_sno: number; prod_name: string | null; unit_name: string | null; extra_qty: number; ordered_qty: number; unit_price: number }

export interface ChildPORequest {
  request_sno: number;
  parent_po_sno: number;
  po_no: string;
  vendor_sno: number;
  vendor_name?: string | null;
  remarks?: string | null;
  status: 'Pending' | 'Approved' | 'Rejected';
  approver_ecno: string;
  approver_name?: string | null;
  requested_at: string;
  decided_by?: string | null;
  decided_at?: string | null;
  decision_remarks?: string | null;
  child_po_sno?: number | null;
  child_po_no?: string | null;
  lines: ChildRequestLine[];
}

export const ACTION_LABEL: Record<FamilyLogEntry['action'], string> = {
  MERGE: 'Merged', UNMERGE: 'Taken out of a merge', SPLIT: 'Split', CHILD: 'Child PO created',
  CHILD_REQUEST: 'Child PO requested', CHILD_APPROVED: 'Child PO request approved', CHILD_REJECTED: 'Child PO request declined',
};

/** A FOR JSON column: already an array, a JSON string, or nothing. */
export function parseJsonArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (typeof v !== 'string' || !v.trim()) return [];
  try { const p = JSON.parse(v); return Array.isArray(p) ? (p as T[]) : []; } catch { return []; }
}

const num = (v: unknown) => Number(v ?? 0);

export function normalisePOs(rows: unknown): FamilyPO[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => ({
    ...r,
    has_gate_entry: Boolean(r.has_gate_entry),
    has_grn: Boolean(r.has_grn),
    po_value: num(r.po_value),
    merged_children: parseJsonArray<LinkedPO>(r.merged_children),
    children: parseJsonArray<LinkedPO>(r.children),
    items: parseJsonArray<POLine>(r.items).map((i) => ({
      ...i, ordered_qty: num(i.ordered_qty), received_qty: num(i.received_qty), pending_qty: num(i.pending_qty),
      unit_price: num(i.unit_price), discount_pct: num(i.discount_pct), tax_pct: num(i.tax_pct),
    })),
  }));
}

export function normaliseRequests(rows: unknown): ChildPORequest[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => ({
    ...r,
    lines: parseJsonArray<ChildRequestLine>(r.lines).map((l) => ({ ...l, extra_qty: num(l.extra_qty), ordered_qty: num(l.ordered_qty), unit_price: num(l.unit_price) })),
  }));
}

// ── what a PO may do ─────────────────────────────────────────────────────────
export const isMergedChild = (po: FamilyPO) => po.merged_into_po_sno != null;
export const hasMergedChildren = (po: FamilyPO) => po.merged_children.length > 0;
// A PO can be amended until its GRN is made - also after its gate entry, when the invoice shows what really arrived (sql/108).

/** Same supplier and same company / division / branch / department: one GRN approval route. */
export const sameScope = (a: FamilyPO, b: FamilyPO) =>
  a.vendor_sno != null && a.vendor_sno === b.vendor_sno
  && a.com_sno === b.com_sno && a.div_sno === b.div_sno && a.brn_sno === b.brn_sno && a.dept_sno === b.dept_sno;

/** Why this PO cannot be the main PO of a merge (null = it can). Its gate entry may already exist; its GRN must not. */
export function cannotMergeReason(po: FamilyPO): string | null {
  if (isMergedChild(po)) return `Already merged under ${po.merged_into_po_no ?? 'another PO'}`;
  if (po.has_grn) return 'Its GRN is already made, so nothing more can be merged under it';
  return null;
}

/** POs that can be merged under `po`: same supplier + scope, no gate entry / GRN of their own, not already part of a merge. */
export function mergeCandidates(po: FamilyPO, all: FamilyPO[]): FamilyPO[] {
  return all.filter((p) => p.po_basic_sno !== po.po_basic_sno && sameScope(p, po) && !isMergedChild(p) && !hasMergedChildren(p) && !p.has_gate_entry && !p.has_grn);
}

export function cannotSplitReason(po: FamilyPO): string | null {
  if (isMergedChild(po)) return `Merged under ${po.merged_into_po_no ?? 'another PO'} - take it out of the merge first`;
  if (!po.items.some((i) => i.pending_qty > 0)) return 'Everything on this PO is already received';
  return null;
}

/** The main PO of a child PO, if it is in the list and has no GRN yet (so the merge can still be undone, also after its gate entry). */
export function unmergeable(po: FamilyPO, all: FamilyPO[]): boolean {
  if (!isMergedChild(po)) return false;
  const main = all.find((p) => p.po_basic_sno === po.merged_into_po_sno);
  return !main || !main.has_grn;
}

export type QtyInputs = Record<number, string>;

/** Lines with a positive qty, as the API wants them. */
export function buildLines(inputs: QtyInputs): { po_item_sno: number; qty: number }[] {
  return Object.entries(inputs)
    .map(([k, v]) => ({ po_item_sno: Number(k), qty: Number(v) }))
    .filter((l) => Number.isFinite(l.qty) && l.qty > 0);
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Mirrors sp_nt_SplitPO: only unreceived qty can move, and something must stay on the original PO. null = fine. */
export function splitProblem(po: FamilyPO, inputs: QtyInputs): string | null {
  const lines = buildLines(inputs);
  if (lines.length === 0) return 'Enter the qty to move for at least one line.';
  for (const l of lines) {
    const item = po.items.find((i) => i.po_item_sno === l.po_item_sno);
    if (!item) return 'A line is not on this PO.';
    if (r4(l.qty) > r4(item.pending_qty)) return `${item.prod_name ?? 'Line'}: only ${item.pending_qty} not yet received, so at most that can move.`;
  }
  const moved = new Map(lines.map((l) => [l.po_item_sno, l.qty]));
  const leftOver = po.items.some((i) => r4(i.ordered_qty - (moved.get(i.po_item_sno) ?? 0)) > 0);
  return leftOver ? null : 'Leave something on the original PO - a split cannot move every line completely.';
}

// ── new products on a child PO (sql/103) ─────────────────────────────────────
/** One "new product" row of the child PO dialog. Every field is text until it is checked. */
export interface NewProductDraft {
  key: number;
  prod_sno: string;
  prod_name: string;
  unit_name: string;
  qty: string;
  unit_price: string;
  /** GST %. Must be typed (0 when there is none) - a forgotten GST would understate the PO. */
  tax_pct: string;
  discount_pct: string;
}

/** What the API takes for a new product. */
export interface NewProductLine { prod_sno: number; qty: number; unit_price: number; tax_pct: number; discount_pct: number }

export const emptyNewProduct = (key: number): NewProductDraft =>
  ({ key, prod_sno: '', prod_name: '', unit_name: '', qty: '', unit_price: '', tax_pct: '', discount_pct: '' });

const isBlankDraft = (d: NewProductDraft) => !d.prod_sno && !d.qty && !d.unit_price && !d.tax_pct && !d.discount_pct;

/** Rows somebody has started on; an untouched row is ignored. */
export const filledNewProducts = (drafts: NewProductDraft[]): NewProductDraft[] => drafts.filter((d) => !isBlankDraft(d));

const numOrNaN = (s: string) => (String(s).trim() === '' ? NaN : Number(s));

/** The rows as the API wants them (call only when newProductProblem is null). */
export function buildNewLines(drafts: NewProductDraft[]): NewProductLine[] {
  return filledNewProducts(drafts).map((d) => ({
    prod_sno: Number(d.prod_sno), qty: Number(d.qty), unit_price: Number(d.unit_price),
    tax_pct: Number(d.tax_pct), discount_pct: d.discount_pct.trim() === '' ? 0 : Number(d.discount_pct),
  }));
}

/** A new product is only possible before the GRN: a GRN can receive only what a PO line lists. null = allowed. */
export function newProductBlockedReason(po: FamilyPO): string | null {
  return po.has_grn ? `${po.po_no} already has a GRN. A new product can be added only before the GRN - raise a purchase requisition for it instead.` : null;
}

/** Why the child PO cannot be received together with its parent (one gate entry + one GRN). null = it can (also after the parent's gate entry). */
export function mergeWithParentReason(po: FamilyPO): string | null {
  if (isMergedChild(po)) return `${po.po_no} is merged under ${po.merged_into_po_no ?? 'another PO'}, so the child PO will be a PO of its own.`;
  if (po.has_grn) return `The GRN of ${po.po_no} is already made, so the child PO will need its own gate entry.`;
  return null;
}

/** Mirrors sp_nt_InsertChildPO's checks on new products. null = fine (or nothing filled in). */
export function newProductProblem(po: FamilyPO, drafts: NewProductDraft[]): string | null {
  const filled = filledNewProducts(drafts);
  if (filled.length === 0) return null;
  const blocked = newProductBlockedReason(po);
  if (blocked) return blocked;
  const seen = new Set<string>();
  const onPo = new Set(po.items.map((i) => i.prod_sno).filter((x): x is number => x != null).map(String));
  for (const d of filled) {
    if (!d.prod_sno) return 'Pick the product for each new line.';
    const name = d.prod_name || 'A new product';
    if (seen.has(d.prod_sno)) return `${name} is listed twice. Combine it into one line.`;
    seen.add(d.prod_sno);
    if (onPo.has(d.prod_sno)) return `${name} is already on ${po.po_no}. Use its extra qty above instead of adding it as a new product.`;
    const qty = numOrNaN(d.qty), rate = numOrNaN(d.unit_price), gst = numOrNaN(d.tax_pct);
    const disc = d.discount_pct.trim() === '' ? 0 : Number(d.discount_pct);
    if (!(qty > 0)) return `${name}: enter the qty.`;
    if (!(rate > 0)) return `${name}: enter the rate.`;
    if (Number.isNaN(gst)) return `${name}: enter the GST % (0 if there is none).`;
    if (gst < 0 || gst > 100) return `${name}: GST must be between 0 and 100.`;
    if (!(disc >= 0 && disc < 100)) return `${name}: the discount must be below 100%.`;
  }
  return null;
}

/**
 * Mirrors sp_nt_CreateChildPO: extra qty of at least one line of the PO and / or (staff only) new products.
 * `drafts` undefined = new products are not offered (the supplier's request), so only extra qty counts.
 */
export function childProblem(po: FamilyPO, inputs: QtyInputs, drafts?: NewProductDraft[]): string | null {
  const lines = buildLines(inputs);
  const filled = drafts ? filledNewProducts(drafts) : [];
  if (lines.length === 0 && filled.length === 0) {
    return drafts ? 'Enter the extra qty of a line, or add a new product.' : 'Enter the extra qty for at least one line.';
  }
  if (lines.some((l) => !po.items.some((i) => i.po_item_sno === l.po_item_sno))) return 'A line is not on this PO.';
  return drafts ? newProductProblem(po, drafts) : null;
}

/** Value of `qty` of a line at its rate, after discount and including GST - what a split / child PO will be worth. */
export function lineValue(item: Pick<POLine, 'unit_price' | 'discount_pct' | 'tax_pct'>, qty: number): number {
  const taxable = Math.round(qty * item.unit_price * (1 - item.discount_pct / 100) * 100) / 100;
  return Math.round(taxable * (1 + item.tax_pct / 100) * 100) / 100;
}

export const receiptTone = (s?: ReceiptStatus | string | null): 'success' | 'warning' | 'neutral' =>
  s === 'Received' ? 'success' : s === 'Partially Received' ? 'warning' : 'neutral';

export const fmtQty = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 4 });
export const fmtMoney = (n: number | null | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
