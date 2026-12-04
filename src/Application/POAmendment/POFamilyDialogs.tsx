import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Layers, Package, Plus, Scissors, GitBranch, History as HistoryIcon, Link2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StatusPill } from '@/CustomComponent/ServiceComponents/ServiceParts';
import { SearchSelectList } from '@/CustomComponent/InputComponents/SearchSelectList';
import { searchProducts, type ProductOption } from '@/utils/productSearch';
import { cn } from '@/lib/utils';
import {
  ACTION_LABEL, buildLines, buildNewLines, childProblem, emptyNewProduct, filledNewProducts, fmtMoney, fmtQty, lineValue,
  mergeWithParentReason, newProductBlockedReason, receiptTone, splitProblem,
  type FamilyLogEntry, type FamilyMember, type FamilyPO, type NewProductDraft, type NewProductLine, type QtyInputs,
} from './poFamilyModel';

type Who = 'staff' | 'supplier';

/** What a child PO adds besides extra qty of existing lines (staff only). */
export interface ChildExtras { newLines: NewProductLine[]; mergeWithParent: boolean }

const th = 'h-9 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';

// ── Merge ────────────────────────────────────────────────────────────────────
export function MergeDialog({ open, onOpenChange, po, candidates, busy, onSubmit, who }: {
  open: boolean; onOpenChange: (o: boolean) => void; po: FamilyPO; candidates: FamilyPO[]; busy: boolean; who: Who;
  onSubmit: (childSnos: number[], remarks: string) => void;
}) {
  const [picked, setPicked] = useState<number[]>([]);
  const [remarks, setRemarks] = useState('');
  useEffect(() => { if (open) { setPicked([]); setRemarks(''); } }, [open]);
  const toggle = (id: number, on: boolean) => setPicked((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="h-4 w-4 text-primary" />Merge POs under {po.po_no}</DialogTitle>
          <DialogDescription>
            {po.po_no} becomes the main PO and the POs you tick become its child POs. One gate entry and one GRN then cover all of them.
            Only POs of the same supplier, company, branch and department can be merged. {po.po_no} may already have its gate entry (not its GRN);
            the POs you tick must have no gate entry or GRN of their own.
          </DialogDescription>
        </DialogHeader>

        {candidates.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            There is no other PO of {po.vendor_name ?? 'this supplier'} for the same company / branch / department that is still waiting for its gate entry.
          </p>
        ) : (
          <div className="space-y-2">
            {candidates.map((c) => {
              const checked = picked.includes(c.po_basic_sno);
              const qty = c.items.reduce((s, i) => s + i.ordered_qty, 0);
              return (
                <label key={c.po_basic_sno} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border bg-card p-3 text-sm hover:bg-muted/40 ${checked ? 'border-primary/60' : ''}`}>
                  <Checkbox checked={checked} onCheckedChange={(v) => toggle(c.po_basic_sno, Boolean(v))} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{c.po_no}</span>
                    <span className="text-muted-foreground"> · {c.items.length} item{c.items.length === 1 ? '' : 's'} · qty {fmtQty(qty)} · {fmtMoney(c.po_value)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{c.items.map((i) => i.prod_name).filter(Boolean).slice(0, 3).join(', ')}{c.items.length > 3 ? '…' : ''}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Remarks (optional)</Label>
          <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={who === 'supplier' ? 'e.g. one invoice for both orders' : 'Why these POs are merged'} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy || picked.length === 0} onClick={() => onSubmit(picked, remarks)}>
            {busy ? 'Merging…' : picked.length ? `Merge ${picked.length} PO${picked.length === 1 ? '' : 's'}` : 'Merge'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── New product rows of a child PO (staff) ───────────────────────────────────
/** Product search box: asks the server for the products matching what is typed (never downloads the whole catalogue). */
function ProductPicker({ label, onPick }: { label: string; onPick: (p: ProductOption) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label="Product" className="h-9 w-full justify-between font-normal">
          <span className={cn('truncate', !label && 'text-muted-foreground')}>{label || 'Search product…'}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[18rem] max-w-[calc(100vw-2rem)] p-0" align="start">
        <SearchSelectList
          label="Product" options={[]} remoteSearch={searchProducts}
          onSelect={(_v, option) => { onPick(option as ProductOption); setOpen(false); }}
        />
      </PopoverContent>
    </Popover>
  );
}

function NewProductsSection({ po, drafts, onChange }: { po: FamilyPO; drafts: NewProductDraft[]; onChange: (next: NewProductDraft[]) => void }) {
  const blocked = newProductBlockedReason(po);
  const patch = (key: number, p: Partial<NewProductDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...p } : d)));
  const nextKey = () => drafts.reduce((m, d) => Math.max(m, d.key), 0) + 1;
  const field = 'h-9 text-right';
  return (
    <div className="space-y-2.5 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium"><Package className="h-4 w-4 text-primary" />New products</p>
          <p className="text-xs text-muted-foreground">
            A product that is not on {po.po_no}: it goes on the child PO at the rate and GST you enter. Add it before the GRN, so the GRN can receive it.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={blocked != null} onClick={() => onChange([...drafts, emptyNewProduct(nextKey())])}>
          <Plus className="mr-1 h-3.5 w-3.5" />Add a new product
        </Button>
      </div>
      {blocked && <p className="text-xs text-destructive">{blocked}</p>}
      {drafts.map((d) => {
        const value = Number(d.qty) > 0 && Number(d.unit_price) > 0 && d.tax_pct.trim() !== ''
          ? lineValue({ unit_price: Number(d.unit_price), discount_pct: Number(d.discount_pct) || 0, tax_pct: Number(d.tax_pct) || 0 }, Number(d.qty)) : null;
        return (
          // Phone: product on its own row, then qty / rate, GST / discount, then the value and the remove button.
          // From sm up: product + value / remove on the first row, qty / rate / GST / discount (equal widths) below it.
          <div key={d.key} className="grid grid-cols-2 gap-2 rounded-md border bg-muted/20 p-2.5 sm:grid-cols-12">
            <div className="col-span-2 space-y-1 sm:col-span-8 sm:row-start-1">
              <Label className="text-xs text-muted-foreground">Product</Label>
              <ProductPicker label={d.prod_name} onPick={(p) => patch(d.key, { prod_sno: String(p.value), prod_name: p.label, unit_name: p.uom_name ?? '' })} />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs text-muted-foreground">Qty{d.unit_name ? ` (${d.unit_name})` : ''}</Label>
              <Input type="number" min={0} step="any" inputMode="decimal" value={d.qty} className={field} aria-label={`Qty of ${d.prod_name || 'the new product'}`}
                onChange={(e) => patch(d.key, { qty: e.target.value })} />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs text-muted-foreground">Rate (₹)</Label>
              <Input type="number" min={0} step="any" inputMode="decimal" value={d.unit_price} className={field} aria-label={`Rate of ${d.prod_name || 'the new product'}`}
                onChange={(e) => patch(d.key, { unit_price: e.target.value })} />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs text-muted-foreground">GST %</Label>
              <Input type="number" min={0} max={100} step="any" inputMode="decimal" value={d.tax_pct} className={field} aria-label={`GST percent of ${d.prod_name || 'the new product'}`}
                onChange={(e) => patch(d.key, { tax_pct: e.target.value })} />
            </div>
            <div className="space-y-1 sm:col-span-3">
              <Label className="text-xs text-muted-foreground">Disc. %</Label>
              <Input type="number" min={0} max={99.99} step="any" inputMode="decimal" value={d.discount_pct} className={field} aria-label={`Discount percent of ${d.prod_name || 'the new product'}`}
                onChange={(e) => patch(d.key, { discount_pct: e.target.value })} />
            </div>
            <div className="col-span-2 flex items-end justify-between gap-2 sm:col-span-4 sm:col-start-9 sm:row-start-1">
              <p className="pb-2 text-xs tabular-nums text-muted-foreground">{value != null ? <>Line <span className="font-semibold text-foreground">{fmtMoney(value)}</span></> : 'Line value incl. GST'}</p>
              <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Remove ${d.prod_name || 'this new product'}`}
                onClick={() => onChange(drafts.filter((x) => x.key !== d.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Split / child PO: qty per line ───────────────────────────────────────────
export function LinesDialog({ mode, open, onOpenChange, po, busy, who, onSubmit }: {
  mode: 'split' | 'child'; open: boolean; onOpenChange: (o: boolean) => void; po: FamilyPO; busy: boolean; who: Who;
  /** `extras` is given only for a staff child PO (new products + whether to receive it together with the parent). */
  onSubmit: (lines: { po_item_sno: number; qty: number }[], remarks: string, extras?: ChildExtras) => void;
}) {
  const [inputs, setInputs] = useState<QtyInputs>({});
  const [remarks, setRemarks] = useState('');
  const [touched, setTouched] = useState(false);
  const [drafts, setDrafts] = useState<NewProductDraft[]>([]);
  const [mergeWithParent, setMergeWithParent] = useState(true);
  useEffect(() => { if (open) { setInputs({}); setRemarks(''); setTouched(false); setDrafts([]); setMergeWithParent(true); } }, [open]);

  const isSplit = mode === 'split';
  // only staff can put a product on a child PO that is not on the parent (the supplier's request stays extra qty of existing lines)
  const withNew = !isSplit && who === 'staff';
  const problem = isSplit ? splitProblem(po, inputs) : childProblem(po, inputs, withNew ? drafts : undefined);
  const lines = buildLines(inputs);
  const newRows = withNew ? filledNewProducts(drafts) : [];
  const mergeBlocked = mergeWithParentReason(po);
  const value = useMemo(() => {
    const extra = lines.reduce((s, l) => {
      const item = po.items.find((i) => i.po_item_sno === l.po_item_sno);
      return s + (item ? lineValue(item, l.qty) : 0);
    }, 0);
    const added = newRows.reduce((s, d) => (
      s + (Number(d.qty) > 0 && Number(d.unit_price) > 0 ? lineValue({ unit_price: Number(d.unit_price), discount_pct: Number(d.discount_pct) || 0, tax_pct: Number(d.tax_pct) || 0 }, Number(d.qty)) : 0)
    ), 0);
    return extra + added;
  }, [lines, newRows, po.items]);
  const lineCount = lines.length + newRows.length;

  const title = isSplit ? `Split ${po.po_no}` : who === 'supplier' ? `Request a child PO against ${po.po_no}` : `Create a child PO against ${po.po_no}`;
  const description = isSplit
    ? 'Move part of the qty that is not yet received into a new PO (same supplier, rate and GST). What you leave stays on this PO. Use it to deliver in parts: the new PO gets its own gate entry, GRN and invoice.'
    : who === 'supplier'
      ? 'Ask for extra qty of these items as a new PO at the same rate. It becomes a PO only after our approver agrees.'
      : 'Order extra qty of these items at the same rate and GST, and / or add a product that is not on this PO yet. It is issued to the supplier straight away.';
  const submitLabel = isSplit ? 'Split PO' : who === 'supplier' ? 'Send request' : 'Create child PO';
  const submit = () => onSubmit(
    lines, remarks,
    withNew ? { newLines: buildNewLines(drafts), mergeWithParent: newRows.length > 0 && mergeBlocked == null && mergeWithParent } : undefined,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isSplit ? <Scissors className="h-4 w-4 text-primary" /> : <GitBranch className="h-4 w-4 text-primary" />}{title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className={th}>Item</TableHead>
                <TableHead className={`text-right ${th}`}>Ordered</TableHead>
                <TableHead className={`text-right ${th}`}>Received</TableHead>
                {isSplit && <TableHead className={`text-right ${th}`}>Can move</TableHead>}
                <TableHead className={`w-32 text-right ${th}`}>{isSplit ? 'Move to new PO' : 'Extra qty'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {po.items.map((i) => {
                const locked = isSplit && i.pending_qty <= 0;
                return (
                  <TableRow key={i.po_item_sno}>
                    <TableCell>
                      <p className="font-medium">{i.prod_name ?? '—'}</p>
                      {i.specification && <p className="text-xs text-muted-foreground">{i.specification}</p>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtQty(i.ordered_qty)} <span className="text-xs text-muted-foreground">{i.unit_name}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{fmtQty(i.received_qty)}</TableCell>
                    {isSplit && <TableCell className="text-right tabular-nums">{fmtQty(i.pending_qty)}</TableCell>}
                    <TableCell className="text-right">
                      <Input
                        type="number" min={0} step="any" inputMode="decimal" disabled={locked}
                        max={isSplit ? i.pending_qty : undefined}
                        value={inputs[i.po_item_sno] ?? ''}
                        onChange={(e) => { setTouched(true); setInputs((p) => ({ ...p, [i.po_item_sno]: e.target.value })); }}
                        className="ml-auto h-8 w-28 text-right"
                        aria-label={`${isSplit ? 'Qty to move' : 'Extra qty'} for ${i.prod_name ?? 'item'}`}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* an empty row just added is not an error yet: the message waits until something is typed or picked */}
        {withNew && <NewProductsSection po={po} drafts={drafts} onChange={(next) => { setTouched((t) => t || filledNewProducts(next).length > 0); setDrafts(next); }} />}

        {withNew && newRows.length > 0 && (
          mergeBlocked ? (
            <p className="text-xs text-muted-foreground">{mergeBlocked}</p>
          ) : (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-card p-3 text-sm hover:bg-muted/40">
              <Checkbox checked={mergeWithParent} onCheckedChange={(v) => setMergeWithParent(Boolean(v))} className="mt-0.5" />
              <span className="min-w-0">
                <span className="font-medium">Receive it together with {po.po_no}</span>
                <span className="block text-xs text-muted-foreground">
                  One gate entry and one GRN then cover the new product as well. Untick it to give the child PO its own gate entry; you can still merge it later until the GRN is made.
                </span>
              </span>
            </label>
          )
        )}

        {lineCount > 0 && (
          <p className="text-sm text-muted-foreground">
            The new PO will have {lineCount} line{lineCount === 1 ? '' : 's'}, worth <span className="font-semibold text-foreground">{fmtMoney(value)}</span> including GST.
          </p>
        )}
        {touched && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Remarks (optional)</Label>
          <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy || problem != null} onClick={submit}>{busy ? 'Saving…' : submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Family: how this PO is linked to others, and what happened ───────────────
export function FamilyPanelBody({ members, log, onOpen }: {
  members: FamilyMember[]; log: FamilyLogEntry[]; onOpen?: (po_basic_sno: number) => void;
}) {
  const others = members.filter((m) => m.relation !== 'This PO');
  return (
    <div className="space-y-4">
      {others.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Link2 className="h-4 w-4" />Not linked to any other PO.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {others.map((m) => (
            <li key={m.po_basic_sno} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="text-xs text-muted-foreground">{m.relation}</span>
                <span className="block font-medium">
                  {onOpen ? <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => onOpen(m.po_basic_sno)}>{m.po_no}</button> : m.po_no}
                  {m.is_active !== 'Y' && <span className="ml-2 text-xs font-normal text-destructive">cancelled</span>}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs tabular-nums text-muted-foreground">qty {fmtQty(m.total_qty)}</span>
                <StatusPill tone={receiptTone(m.receipt_status)}>{m.receipt_status}</StatusPill>
              </span>
            </li>
          ))}
        </ul>
      )}

      {log.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><HistoryIcon className="h-3.5 w-3.5" />History</p>
          <ol className="space-y-2.5 border-l pl-4">
            {log.map((l) => (
              <li key={l.log_sno} className="relative text-sm">
                <span aria-hidden className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary/60" />
                <p>
                  <span className="font-medium">{ACTION_LABEL[l.action] ?? l.action}</span>
                  {l.related_po_nos && <span className="text-muted-foreground"> · {l.po_no ? `${l.po_no} → ` : ''}{l.related_po_nos}</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {l.actor_type === 'SUPPLIER' ? 'by the supplier' : `by ${l.actor_id ?? 'staff'}`} · {l.created_at}
                  {l.remarks ? ` · “${l.remarks}”` : ''}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
