import type { PORecord, POItem, GRNItemEntry, GRNItem, DebitNoteItemEntry, MergedPO } from './types';

export const today = () => new Date().toISOString().slice(0, 10);

export const formatDate = (val?: string | null): string => {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return val;
  }
};

export const formatINR = (val?: number | null): string => {
  if (val == null || isNaN(val)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val);
};

export const getPODisplayNo = (po: PORecord): string =>
  po.po_no ?? String(po.po_basic_sno ?? '—');

export const getPOItems = (po: PORecord): POItem[] => {
  if (!po) return [];
  if (Array.isArray(po.items)) return po.items;
  if (typeof po.items === 'string') {
    try { return JSON.parse(po.items); } catch { /* ignore */ }
  }
  // flat single-item PO
  if (po.prod_name) {
    return [{
      prod_name: po.prod_name,
      unit_name: po.unit_name,
    }];
  }
  return [];
};

/** POs merged under this (main) PO — the proc returns them as a JSON string. */
export const getMergedPOs = (po: PORecord): MergedPO[] => {
  const m = po?.merged_pos;
  if (Array.isArray(m)) return m;
  if (typeof m === 'string') {
    try { const p = JSON.parse(m); return Array.isArray(p) ? p : []; } catch { /* ignore */ }
  }
  return [];
};

export const normalisePORows = (rows: any[]): PORecord[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map(row => ({
    ...row,
    merged_pos: (() => {
      if (Array.isArray(row.merged_pos)) return row.merged_pos;
      if (typeof row.merged_pos === 'string') {
        try { return JSON.parse(row.merged_pos); } catch { return []; }
      }
      return [];
    })(),
    items: (() => {
      if (Array.isArray(row.items)) return row.items;
      if (Array.isArray(row.po_item_details)) return row.po_item_details;
      if (typeof row.items === 'string') {
        try { return JSON.parse(row.items); } catch { return []; }
      }
      if (typeof row.po_item_details === 'string') {
        try { return JSON.parse(row.po_item_details); } catch { return []; }
      }
      return [];
    })(),
  }));
};

export const normaliseGRNRows = (rows: any[]): any[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map(row => ({
    ...row,
    items: (() => {
      if (Array.isArray(row.items)) return row.items;
      if (typeof row.items === 'string') {
        try { return JSON.parse(row.items); } catch { return []; }
      }
      return [];
    })(),
  }));
};

export const buildGRNItems = (po: PORecord): GRNItemEntry[] => {
  return getPOItems(po).map(item => {
    const ordered = Number(item.ordered_qty ?? item.qty ?? 0);
    const alreadyReceived = Number(item.received_qty ?? 0);
    const pending = Math.max(0, ordered - alreadyReceived);
    return {
      po_item_sno: item.po_item_sno,
      prod_sno: item.prod_sno,
      prod_name: item.prod_name ?? item.item_name ?? '',
      specification: item.specification ?? '',
      ordered_qty: ordered,
      pending_qty: pending,
      unit_name: item.unit_name ?? item.uom_name ?? '',
      unit_price: Number(item.unit_price ?? 0),
      received_qty: pending,
      rejected_qty: 0,
      condition: 'Good',
      hsn_code: '',
      remarks: '',
      selected: pending > 0,
      warehouse_location_sno: undefined,
      invoice_qty: '',
      invoice_uom: item.unit_name ?? item.uom_name ?? '',
      source_po_no: item.source_po_no,
    };
  });
};

/** Shortage / excess of a line against its supplier invoice. Only comparable
 *  when the invoice UOM matches the received UOM; `aboveOrdered` is the part of
 *  the accepted qty beyond what the PO still allows (needs approval). */
export const lineVariance = (it: GRNItemEntry) => {
  const inv = it.invoice_qty === '' ? null : Number(it.invoice_qty);
  const sameUom = !it.invoice_uom || !it.unit_name
    || it.invoice_uom.trim().toLowerCase() === it.unit_name.trim().toLowerCase();
  const shortage = inv != null && sameUom ? Math.max(inv - it.received_qty, 0) : 0;
  const excess = inv != null && sameUom ? Math.max(it.received_qty - inv, 0) : 0;
  const aboveOrdered = Math.max((it.received_qty - (it.rejected_qty || 0)) - it.pending_qty, 0);
  return { inv, sameUom, shortage, excess, aboveOrdered };
};

export const normaliseDebitNoteRows = (rows: any[]): any[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map(row => ({
    ...row,
    items: (() => {
      if (Array.isArray(row.items)) return row.items;
      if (typeof row.items === 'string') {
        try { return JSON.parse(row.items); } catch { return []; }
      }
      return [];
    })(),
  }));
};

/** A submitted GRN line qualifies for a debit note if it was rejected/damaged
 *  or received short of what was ordered. */
export const hasGRNDiscrepancy = (items: GRNItem[]): boolean =>
  items.some(it => (it.rejected_qty ?? 0) > 0 || it.condition === 'Damaged' || (it.received_qty ?? 0) < (it.ordered_qty ?? 0));

export const buildDebitNoteItems = (rows: any[]): DebitNoteItemEntry[] => {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter(r => Number(r.remaining_qty) > 0)
    .map(r => ({
      grn_item_sno: r.grn_item_sno,
      po_item_sno: r.po_item_sno,
      prod_sno: r.prod_sno,
      prod_name: r.prod_name,
      specification: r.specification,
      unit_name: r.unit_name,
      reason_type: r.suggested_reason_type ?? 'Damage',
      qty: Number(r.remaining_qty),
      max_qty: Number(r.remaining_qty),
      unit_price: Number(r.unit_price ?? 0),
      remarks: '',
      selected: true,
    }));
};

export const getGRNStatus = (po: PORecord): { label: string; color: string } => {
  const status = (po.grn_status ?? po.status ?? '').toLowerCase();
  if (status.includes('receiv') && !status.includes('partial')) return { label: 'Received', color: 'green' };
  if (status.includes('partial')) return { label: 'Partial', color: 'amber' };
  return { label: 'Pending', color: 'red' };
};
