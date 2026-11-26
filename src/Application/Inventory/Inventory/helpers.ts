import type { InventoryItem, InventoryGroup } from './types';

export const formatINR = (amount: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount);

export const formatDate = (dateStr?: string): string => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// When a Product Stock Level Master policy is configured for this item's
// product + scope (master_min_qty/max_qty/reorder_level, joined in by
// sp_nt_GetInventoryItems), it now DRIVES the stock status color — it no
// longer sits alongside the badge as reference-only. Falls back to the
// item's own independently-editable min_stock/max_stock/reorder_qty when no
// master policy applies (the normal case for a "rare"/untracked product).
// Shared by getStockStatus (below) and every place that displays Min/Max/ROL
// (InventoryTable, InventoryDetailDrawer) so the numbers shown always match
// what actually decided the status color — no separate "Configured Levels"
// reference block needed alongside them.
export const getEffectiveLevels = (item: InventoryItem): { min: number; max: number; reorder: number } => ({
  min: item.master_min_qty ?? item.min_stock,
  max: item.master_max_qty ?? item.max_stock,
  reorder: item.master_reorder_level ?? item.reorder_qty,
});

/**
 * Stock re-expressed in the product's pack unit (115 Liter -> 7.67 Tin), for
 * products bought in a pack but held in a measure unit. Null when there is no
 * pack size, or the item is already held in the pack unit (nothing to add).
 */
export const getPackEquivalent = (item: InventoryItem): { qty: number; unit: string } | null => {
  const factor = Number(item.pack_factor);
  if (!item.pack_uom_name || !(factor > 0)) return null;
  if ((item.uom ?? '').trim().toLowerCase() === item.pack_uom_name.trim().toLowerCase()) return null;
  return { qty: item.current_stock / factor, unit: item.pack_uom_name };
};

export const formatPackQty = (qty: number): string =>
  qty.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const getStockStatus = (item: InventoryItem): { label: string; color: 'green' | 'amber' | 'red' | 'purple' } => {
  const { min: effectiveMin, max: effectiveMax, reorder: effectiveReorder } = getEffectiveLevels(item);

  if (item.current_stock <= 0) return { label: 'Out of Stock', color: 'red' };
  // Perishable stock still on hand past its subcategory's shelf life
  // (server-computed in sp_nt_GetInventoryItems) — ranked above the
  // quantity-based tiers below since unconsumed, ageing food is a more
  // urgent problem than a low/high quantity reading.
  if (item.is_expiry_stock) return { label: 'Expiry Stock', color: 'purple' };
  // A threshold of 0 means "not configured" (the item/master default), not
  // "already breached" — otherwise every item without a real policy set would
  // wrongly show Overstocked the moment it has any stock at all.
  if (effectiveMin > 0 && item.current_stock <= effectiveMin) return { label: 'Low Stock', color: 'red' };
  if (effectiveReorder > 0 && item.current_stock <= effectiveReorder) return { label: 'Reorder Needed', color: 'amber' };
  if (effectiveMax > 0 && item.current_stock >= effectiveMax) return { label: 'Overstocked', color: 'amber' };
  return { label: 'In Stock', color: 'green' };
};

const sumOf = (xs: (number | null | undefined)[]): number => xs.reduce<number>((a, b) => a + (Number(b) || 0), 0);

const joinDistinct = (xs: (string | null | undefined)[]): string =>
  [...new Set(xs.map(x => (x ?? '').trim()).filter(Boolean))].join(', ');

const latest = (xs: (string | null | undefined)[]): string | undefined => {
  const sorted = xs.filter(Boolean).sort() as string[];
  return sorted[sorted.length - 1];
};

/** Stable key of a group — the product, or the lone line when it has no product link. */
export const groupKey = (g: InventoryItem): string =>
  g.prod_sno != null ? `p${g.prod_sno}` : `i${g.item_sno ?? g.item_code}`;

/**
 * Merges the inventory lines of ONE product into a single record with a single
 * total. Inventory is bucketed per company/division/branch/department (item
 * codes like AUTO-1-B1, AUTO-1-B13-D15), so a product received at several
 * places has several lines; users want one row per product, with the buckets
 * and receipt batches listed in the detail drawer instead.
 *
 * Totals (stock, value, own Min/Max/ROL) are summed. A Product Stock Level
 * Master policy is per product, so each distinct master row is counted once —
 * never once per line (three lines of Pressure Cooker all resolving the same
 * 10 / 100 / 30 policy must not read as 30 / 300 / 90).
 */
export const buildInventoryGroup = (lines: InventoryItem[]): InventoryGroup => {
  // A discontinued line drops out while the product still has live lines.
  const live = lines.filter(l => l.status !== 'Discontinued');
  const used = live.length > 0 ? live : lines;
  const primary = [...used].sort((a, b) => b.current_stock - a.current_stock)[0];

  const stock = sumOf(used.map(l => l.current_stock));
  const value = sumOf(used.map(l => l.current_stock * l.cost_price));

  const masters = new Map<string, InventoryItem>();
  used.forEach(l => {
    if (l.master_min_qty == null) return;
    masters.set(`${l.master_sno ?? ''}|${l.master_min_qty}|${l.master_max_qty}|${l.master_reorder_level}`, l);
  });
  const hasMaster = masters.size > 0;
  const m = [...masters.values()];

  return {
    ...primary,
    // The product code (CG00001), not one bucket's AUTO-1-B1-D1. A product with
    // no code set falls back to the base of the generated item code (AUTO-1).
    item_code: primary.prod_code
      ?? (used.length > 1 ? primary.item_code.match(/^AUTO-\d+/)?.[0] : undefined)
      ?? primary.item_code,
    current_stock: stock,
    // Weighted average, so current_stock × cost_price is exactly the summed value.
    cost_price: stock > 0 ? value / stock : primary.cost_price,
    min_stock: sumOf(used.map(l => l.min_stock)),
    max_stock: sumOf(used.map(l => l.max_stock)),
    reorder_qty: sumOf(used.map(l => l.reorder_qty)),
    master_min_qty: hasMaster ? sumOf(m.map(l => l.master_min_qty)) : null,
    master_max_qty: hasMaster ? sumOf(m.map(l => l.master_max_qty)) : null,
    master_reorder_level: hasMaster ? sumOf(m.map(l => l.master_reorder_level)) : null,
    master_match: hasMaster ? (m.some(l => l.master_match === 'SCOPE') ? 'SCOPE' : 'PRODUCT') : null,
    warehouse: joinDistinct(used.map(l => l.warehouse)),
    location: joinDistinct(used.map(l => l.location)),
    location_code: joinDistinct(used.map(l => l.location_code)),
    location_name: joinDistinct(used.map(l => l.location_name)),
    is_expiry_stock: used.some(l => l.is_expiry_stock),
    last_received_date: latest(used.map(l => l.last_received_date)),
    updated_at: latest(used.map(l => l.updated_at)),
    status: live.length > 0 ? primary.status : 'Discontinued',
    lines: used,
  };
};

/** One record per product (lines with no product link stay as they are). */
export const groupInventory = (lines: InventoryItem[]): InventoryGroup[] => {
  const byKey = new Map<string, InventoryItem[]>();
  lines.forEach(l => {
    const k = groupKey(l);
    const bucket = byKey.get(k);
    if (bucket) bucket.push(l); else byKey.set(k, [l]);
  });
  return [...byKey.values()].map(buildInventoryGroup);
};

export const generateItemCode = (): string => {
  const ts = Date.now().toString(36).toUpperCase();
  return `ITM-${ts}`;
};
