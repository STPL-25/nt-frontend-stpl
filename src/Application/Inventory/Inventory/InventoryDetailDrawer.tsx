import React, { useMemo, useState } from 'react';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import { StatusBadge } from '@/utils/statusUtils';
import type { InventoryGroup, InventoryItem, StockBatch, StockMovement } from './types';
import { formatINR, formatDate, getEffectiveLevels, getPackEquivalent, formatPackQty } from './helpers';
import { displayStatus } from './InventoryTable';

interface InventoryDetailDrawerProps {
  /** One product — every branch/department line of it merged (see buildInventoryGroup). */
  group: InventoryGroup | null;
  onClose: () => void;
  movements: StockMovement[];
  loadingMovements: boolean;
  /** Receipt batches (one per GRN line) of every line of the product. */
  batches: StockBatch[];
  loadingBatches: boolean;
  canAdjust: boolean;
  adjusting: boolean;
  onAdjust: (item: InventoryItem, delta: number) => void;
  canEdit: boolean;
  onEdit: (item: InventoryItem) => void;
  canDelete: boolean;
  onDelete: (item: InventoryItem) => void;
}

const Field: React.FC<{ label: string; children: React.ReactNode; strong?: boolean }> = ({ label, children, strong }) => (
  <div>
    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
    <div className={`text-sm mt-0.5 ${strong ? 'font-semibold' : ''}`}>{children}</div>
  </div>
);

const movementSign = (m: StockMovement): { sign: string; cls: string } => {
  if (m.movement_type === 'IN') return { sign: '+', cls: 'text-emerald-600 dark:text-emerald-400' };
  if (m.movement_type === 'OUT') return { sign: '−', cls: 'text-red-600 dark:text-red-400' };
  return { sign: '±', cls: 'text-muted-foreground' };
};

/** "Company · Branch · Department" — which bucket of the product a line is. */
const lineLabel = (l: InventoryItem): string =>
  [l.com_name, l.brn_name, l.dept_name].filter(Boolean).join(' · ') || l.item_code;

const qty = (n: number): string => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const InventoryDetailDrawer: React.FC<InventoryDetailDrawerProps> = ({
  group, onClose, movements, loadingMovements, batches, loadingBatches,
  canAdjust, adjusting, onAdjust,
  canEdit, onEdit, canDelete, onDelete,
}) => {
  const [adjustQty, setAdjustQty] = useState('');

  // Stock adjustment is per bucket, so it only makes sense when the product
  // sits in a single one. (The control itself is currently switched off below.)
  const singleLine = group && group.lines.length === 1 ? group.lines[0] : null;

  const applyAdjust = () => {
    if (!singleLine) return;
    const delta = parseInt(adjustQty, 10);
    if (!delta) return;
    onAdjust(singleLine, delta);
    setAdjustQty('');
  };

  // Min/Max/ROL shown here are the EFFECTIVE values (Product Stock Level
  // Master policy when configured, else the items' own fields) — the same
  // numbers that decide the Status badge above, so nothing shown here
  // contradicts it.
  const levels = group ? getEffectiveLevels(group) : null;
  // Same stock in the pack unit it is bought in (115 Liter ≈ 7.67 Tin).
  const pack = group ? getPackEquivalent(group) : null;

  // Batches still holding stock, oldest GRN first — the order they will be issued (FIFO).
  const lineBySno = useMemo(() => new Map((group?.lines ?? []).map(l => [l.item_sno, l])), [group]);
  const available = useMemo(
    () => batches
      .filter(b => Number(b.remaining_qty) > 0)
      .sort((a, b) => a.received_date.localeCompare(b.received_date) || a.batch_sno - b.batch_sno),
    [batches],
  );
  const batchedQty = available.reduce((s, b) => s + Number(b.remaining_qty), 0);
  // Stock that exists but isn't covered by a tracked batch (received before
  // batch tracking started, or added by a manual stock-in with no GRN).
  const untracked = group ? Math.round((group.current_stock - batchedQty) * 100) / 100 : 0;

  return (
    <Sheet open={!!group} onOpenChange={open => { if (!open) { setAdjustQty(''); onClose(); } }}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        {group && (
          <>
            <SheetHeader className="pb-0">
              <SheetTitle>{group.item_name}</SheetTitle>
              <SheetDescription>{group.item_code}</SheetDescription>
            </SheetHeader>

            <div className="px-4 pb-4 space-y-4">
              <StatusBadge status={displayStatus(group)} withDot />

              <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border bg-muted/40 p-4">
                <Field label="Category">{group.category}</Field>
                <Field label="Warehouse">{group.warehouse || '—'}</Field>
                <Field label="On Hand" strong>
                  {group.current_stock.toLocaleString('en-IN')} {group.uom}
                  {pack && (
                    <span className="text-muted-foreground font-normal"> · ≈ {formatPackQty(pack.qty)} {pack.unit}</span>
                  )}
                </Field>
                <Field label="Min / Max Stock">{levels!.min.toLocaleString('en-IN')} / {levels!.max.toLocaleString('en-IN')}</Field>
                <Field label="ROL (Reorder Level)">{levels!.reorder.toLocaleString('en-IN')}</Field>
                <Field label="Location">{group.location_code || group.location || '—'}</Field>
                <Field label="Unit Cost">{formatINR(group.cost_price)}</Field>
                {/* <Field label="Stock Value" strong>{formatINR(group.current_stock * group.cost_price)}</Field> */}
                {/* <Field label="Selling Price">{formatINR(group.selling_price)}</Field> */}
                <Field label="Last Updated">{formatDate(group.updated_at ?? group.created_at)}</Field>
                {group.subcat_stock_type === 'Perishable' && (
                  <Field label="Last Received">
                    {formatDate(group.last_received_date ?? undefined)}
                    {group.perishable_days != null && (
                      <span className="text-muted-foreground font-normal"> · {group.perishable_days}-day shelf life</span>
                    )}
                  </Field>
                )}
              </div>
              {group.master_match === 'PRODUCT' && (
                <p className="text-xs text-muted-foreground -mt-2">
                  Min / Max / ROL come from this product&apos;s Product Stock Level Master entry, which was set
                  for a different company / branch and is applied here by product code.
                </p>
              )}

              {/* Batches still in stock — oldest GRN first (the order they are issued, FIFO) */}
              <div>
                <div className="flex items-baseline justify-between mb-2">
                  <div className="text-sm font-semibold">Batches available</div>
                  {available.length > 0 && (
                    <div className="text-[11px] text-muted-foreground">
                      {available.length} batch{available.length === 1 ? '' : 'es'} · oldest first
                    </div>
                  )}
                </div>
                {loadingBatches ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                    <Loader2 size={14} className="animate-spin" /> Loading batches…
                  </div>
                ) : available.length === 0 && untracked <= 0 ? (
                  <div className="text-sm text-muted-foreground py-3">No batches with stock on hand.</div>
                ) : (
                  <div className="space-y-2">
                    {available.map(b => {
                      const line = lineBySno.get(b.item_sno);
                      return (
                        <div key={b.batch_sno} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{b.batch_no}</div>
                            <div className="text-[11px] text-muted-foreground">
                              GRN date {formatDate(b.received_date)}{b.grn_no ? ` · ${b.grn_no}` : ''}
                            </div>
                            {group.lines.length > 1 && line && (
                              <div className="text-[11px] text-muted-foreground truncate">{lineLabel(line)}</div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-semibold tabular-nums">
                              {qty(b.remaining_qty)} <span className="font-normal text-muted-foreground">{group.uom}</span>
                            </div>
                            {Number(b.remaining_qty) !== Number(b.received_qty) && (
                              <div className="text-[11px] text-muted-foreground tabular-nums">of {qty(b.received_qty)} received</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {untracked > 0 && (
                      <div className="flex items-center justify-between gap-3 rounded-md border border-dashed px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium">Opening / untracked stock</div>
                          <div className="text-[11px] text-muted-foreground">Not from a recorded GRN batch</div>
                        </div>
                        <div className="text-xs font-semibold tabular-nums shrink-0">
                          {qty(untracked)} <span className="font-normal text-muted-foreground">{group.uom}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Where the total is held — only worth showing when it is split */}
              {group.lines.length > 1 && (
                <div>
                  <div className="text-sm font-semibold mb-2">Stock by location</div>
                  <div className="space-y-2">
                    {group.lines.map(l => (
                      <div key={l.item_sno ?? l.item_code} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{lineLabel(l)}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {l.item_code}{l.location_name || l.location_code ? ` · ${l.location_name || l.location_code}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <div className="text-xs font-semibold tabular-nums mr-1">
                            {l.current_stock.toLocaleString('en-IN')} <span className="font-normal text-muted-foreground">{l.uom}</span>
                          </div>
                          {canEdit && l.status !== 'Discontinued' && (
                            <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit this location's item" onClick={() => onEdit(l)}>
                              <Pencil size={13} />
                            </Button>
                          )}
                          {canDelete && l.status !== 'Discontinued' && (
                            <Button
                              variant="ghost" size="icon" title="Delete this location's item"
                              className="h-7 w-7 text-red-600 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                              onClick={() => onDelete(l)}
                            >
                              <Trash2 size={13} />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* {canAdjust && singleLine && group.status !== 'Discontinued' && (
                <div>
                  <div className="text-sm font-semibold mb-2">Adjust Stock</div>
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      placeholder="Quantity ±"
                      value={adjustQty}
                      onChange={e => setAdjustQty(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') applyAdjust(); }}
                      className="h-9"
                    />
                    <Button size="sm" className="h-9" onClick={applyAdjust} disabled={adjusting || !parseInt(adjustQty, 10)}>
                      {adjusting && <Loader2 size={14} className="mr-1 animate-spin" />}
                      Apply
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5">
                    Positive to receive stock (IN), negative to issue stock (OUT). Every change is recorded as a movement.
                  </p>
                </div>
              )} */}

              <div>
                <div className="text-sm font-semibold mb-2">Recent Movements</div>
                {loadingMovements ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                    <Loader2 size={14} className="animate-spin" /> Loading movements…
                  </div>
                ) : movements.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-3">No stock movements yet.</div>
                ) : (
                  <div className="space-y-2">
                    {movements.slice(0, 10).map((m, idx) => {
                      const { sign, cls } = movementSign(m);
                      return (
                        <div key={m.movement_sno ?? idx} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{m.reason || m.movement_type}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatDate(m.created_at)}{m.reference_no ? ` · ${m.reference_no}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-xs font-semibold tabular-nums ${cls}`}>{sign}{Math.abs(m.quantity).toLocaleString('en-IN')}</div>
                            <div className="text-[11px] text-muted-foreground tabular-nums">Bal: {m.balance_after.toLocaleString('en-IN')}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* One stock location: edit/delete it here. With several, each has its own buttons above. */}
              {singleLine && (canEdit || canDelete) && singleLine.status !== 'Discontinued' && (
                <>
                  <Separator />
                  <div className="flex gap-2">
                    {canEdit && (
                      <Button variant="outline" size="sm" className="flex-1" onClick={() => onEdit(singleLine)}>
                        <Pencil size={14} className="mr-1.5" /> Edit Item
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="outline" size="sm"
                        className="flex-1 text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/20"
                        onClick={() => onDelete(singleLine)}
                      >
                        <Trash2 size={14} className="mr-1.5" /> Delete
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default InventoryDetailDrawer;
