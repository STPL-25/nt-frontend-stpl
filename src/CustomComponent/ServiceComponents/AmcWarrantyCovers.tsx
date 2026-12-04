import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Eye, Package, RefreshCw, SearchX, ShieldCheck, Wrench } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { EmptyState } from '@/CustomComponent/PageComponents';
import { Callout, Fact, FilterChips, Panel, SearchInput, StatusPill } from '@/CustomComponent/ServiceComponents/ServiceParts';
import { TONE, formatDate, type Tone } from '@/CustomComponent/ServiceComponents/serviceUtils';
import { cn } from '@/lib/utils';

// Service Agreement > "AMC / Warranty" tab (sql/175, sp_nt_GetAmcWarrantyCovers).
// A supplier's quotation line can offer Warranty / AMC / Others cover. Once the goods are received on a GRN and
// that GRN is approved, each cover is listed here — what it covers, from when until when, at what cost, on what terms.

export type AmcCoverType = 'Warranty' | 'AMC' | 'Other';
export type AmcCoverStatus = 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'NO_PERIOD';

export interface AmcWarrantyCover {
  cover_key: string;
  cover_type: AmcCoverType;
  /** "Warranty" / "AMC", or the supplier's own name for an Others cover (e.g. "Installation"). */
  cover_name: string;
  period_years: number | null;
  cost_type: 'Free' | 'Paid' | 'Semi-paid' | null;
  terms: string | null;
  po_basic_sno: number;
  po_no: string | null;
  po_item_sno: number;
  product_name: string | null;
  specification: string | null;
  vendor_name: string | null;
  com_name: string | null;
  brn_name: string | null;
  dept_name: string | null;
  grn_basic_sno: number;
  grn_no: string;
  /** How many approved GRNs received this line (the period starts at the first). */
  grn_count: number;
  received_qty: number | null;
  unit_name: string | null;
  /** yyyy-mm-dd — received date of the first approved GRN. */
  start_date: string;
  end_date: string | null;
  grn_approved_date: string | null;
  days_left: number | null;
  cover_status: AmcCoverStatus;
}

const TYPE_META: Record<AmcCoverType, { label: string; Icon: LucideIcon; tone: Tone }> = {
  Warranty: { label: 'Warranty', Icon: ShieldCheck, tone: 'info' },
  AMC: { label: 'AMC', Icon: Wrench, tone: 'violet' },
  Other: { label: 'Others', Icon: Package, tone: 'neutral' },
};

const STATUS_META: Record<AmcCoverStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  EXPIRING: { label: 'Expiring soon', tone: 'warning' },
  EXPIRED: { label: 'Expired', tone: 'danger' },
  NO_PERIOD: { label: 'No period', tone: 'neutral' },
};

const COST_TONE: Record<string, Tone> = { Free: 'success', Paid: 'warning', 'Semi-paid': 'info' };

type TypeFilter = 'ALL' | AmcCoverType;
type StatusFilter = 'ALL' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED';

function formatPeriod(years: number | null | undefined): string {
  const y = Number(years);
  if (!Number.isFinite(y) || y <= 0) return '—';
  if (y < 1) {
    const months = Math.max(1, Math.round(y * 12));
    return `${months} month${months === 1 ? '' : 's'}`;
  }
  return `${Number(y.toFixed(2))} ${y === 1 ? 'yr' : 'yrs'}`;
}

function remainingText(days: number | null | undefined): string {
  if (days == null) return '';
  if (days < 0) return `Ended ${-days} day${-days === 1 ? '' : 's'} ago`;
  if (days === 0) return 'Ends today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

function CoverBadge({ row }: { row: AmcWarrantyCover }) {
  const { Icon, tone } = TYPE_META[row.cover_type] ?? TYPE_META.Other;
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium', TONE[tone])}>
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{row.cover_name}</span>
    </span>
  );
}

function CostPill({ cost }: { cost: AmcWarrantyCover['cost_type'] }) {
  if (!cost) return <span className="text-muted-foreground">—</span>;
  return <StatusPill tone={COST_TONE[cost] ?? 'neutral'}>{cost}</StatusPill>;
}

function StatusCell({ row }: { row: AmcWarrantyCover }) {
  const meta = STATUS_META[row.cover_status] ?? STATUS_META.NO_PERIOD;
  const left = remainingText(row.days_left);
  return (
    <div className="space-y-0.5">
      <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
      {left && <p className="text-[11px] text-muted-foreground">{left}</p>}
    </div>
  );
}

function CoverDetails({ row, onClose }: { row: AmcWarrantyCover; onClose: () => void }) {
  const status = STATUS_META[row.cover_status] ?? STATUS_META.NO_PERIOD;
  const qty = row.received_qty != null ? `${Number(row.received_qty)}${row.unit_name ? ` ${row.unit_name}` : ''}` : '—';
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-2xl">
        <DialogHeader className="border-b px-4 py-4 pr-12 text-left sm:px-6">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <CoverBadge row={row} />
            <span className="min-w-0 break-words">{row.product_name ?? 'Item'}</span>
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </DialogTitle>
          <DialogDescription>
            {row.cover_type === 'Other' ? 'Extra cover' : row.cover_type} offered in the supplier&rsquo;s quotation, running from the day the goods were received.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto bg-muted/30 px-4 py-4 sm:px-6">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
            <Fact label="Product">{row.product_name ?? '—'}</Fact>
            <Fact label="Supplier">{row.vendor_name ?? '—'}</Fact>
            <Fact label="Purchase order">{row.po_no ?? `PO #${row.po_basic_sno}`}</Fact>
            <Fact label="GRN">{row.grn_no}{row.grn_count > 1 ? <span className="ml-1 text-xs font-normal text-muted-foreground">+{row.grn_count - 1} more</span> : null}</Fact>
            <Fact label="Received">{qty}</Fact>
            <Fact label="Department">{[row.dept_name, row.brn_name].filter(Boolean).join(' · ') || '—'}</Fact>
            <Fact label="Cover period">{formatPeriod(row.period_years)}</Fact>
            <Fact label="Cost"><CostPill cost={row.cost_type} /></Fact>
            <Fact label="Starts (goods received)">{formatDate(row.start_date)}</Fact>
            <Fact label="Ends">{row.end_date ? formatDate(row.end_date) : '—'}{remainingText(row.days_left) && <span className="ml-1 text-xs font-normal text-muted-foreground">· {remainingText(row.days_left)}</span>}</Fact>
            {row.specification && <Fact label="Specification" className="sm:col-span-2">{row.specification}</Fact>}
          </dl>

          <section className="rounded-xl border bg-card">
            <h4 className="border-b px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Terms &amp; conditions</h4>
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed">
              {row.terms?.trim() ? row.terms : <span className="text-muted-foreground">The supplier gave no terms for this cover.</span>}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AmcWarrantyCovers({ rows, loading, error, onRefresh }: {
  rows: AmcWarrantyCover[];
  loading: boolean;
  error?: string | null;
  onRefresh: () => void;
}) {
  const [type, setType] = useState<TypeFilter>('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AmcWarrantyCover | null>(null);

  const count = (pred: (r: AmcWarrantyCover) => boolean) => rows.filter(pred).length;
  const typeChips = [
    { value: 'ALL' as const, label: 'All types', count: rows.length },
    { value: 'Warranty' as const, label: 'Warranty', count: count((r) => r.cover_type === 'Warranty') },
    { value: 'AMC' as const, label: 'AMC', count: count((r) => r.cover_type === 'AMC') },
    { value: 'Other' as const, label: 'Others', count: count((r) => r.cover_type === 'Other') },
  ];
  const statusChips = [
    { value: 'ALL' as const, label: 'Any status' },
    { value: 'ACTIVE' as const, label: 'Active', count: count((r) => r.cover_status === 'ACTIVE') },
    { value: 'EXPIRING' as const, label: 'Expiring soon', count: count((r) => r.cover_status === 'EXPIRING') },
    { value: 'EXPIRED' as const, label: 'Expired', count: count((r) => r.cover_status === 'EXPIRED') },
  ];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (type !== 'ALL' && r.cover_type !== type) return false;
      if (status !== 'ALL' && r.cover_status !== status) return false;
      if (!q) return true;
      return [r.cover_name, r.product_name, r.specification, r.vendor_name, r.po_no, r.grn_no, r.dept_name, r.brn_name]
        .some((v) => v?.toLowerCase().includes(q));
    });
  }, [rows, type, status, search]);

  const isFiltering = type !== 'ALL' || status !== 'ALL' || search.trim() !== '';
  const clearFilters = () => { setType('ALL'); setStatus('ALL'); setSearch(''); };

  const body = () => {
    if (loading) {
      return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>;
    }
    if (error) {
      return (
        <Callout tone="danger">
          <p>Couldn&rsquo;t load the covers: {error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={onRefresh}>Try again</Button>
        </Callout>
      );
    }
    if (filtered.length === 0) {
      return (
        <EmptyState
          icon={isFiltering ? SearchX : ShieldCheck}
          message={isFiltering ? 'No covers match your filters' : 'No AMC or warranty covers yet'}
          description={isFiltering
            ? 'Try a different type, status or search term.'
            : 'When a supplier’s quotation includes Warranty, AMC or Others and the goods are received on a GRN that gets approved, the cover is listed here.'}
          action={isFiltering ? <Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      );
    }
    // The page sits beside the app sidebar, so the layout switch follows the width of THIS panel (container
    // query), not the viewport: a 1280px screen leaves the panel only ~1000px.
    return (
      <div className="@container">
        {/* Wide panel: table */}
        <div className="hidden overflow-hidden rounded-lg border @3xl:block">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Cover</TableHead>
                <TableHead>Product / Supplier</TableHead>
                <TableHead>PO / GRN</TableHead>
                <TableHead>Period</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.cover_key} className={cn(row.cover_status === 'EXPIRED' && 'bg-muted/30')}>
                  <TableCell className="max-w-[8.5rem]"><CoverBadge row={row} /></TableCell>
                  <TableCell className="max-w-[14rem]">
                    <div className="truncate font-medium" title={row.product_name ?? undefined}>{row.product_name ?? '—'}</div>
                    <div className="truncate text-xs text-muted-foreground" title={row.vendor_name ?? undefined}>{row.vendor_name ?? '—'}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    <div className="font-medium">{row.po_no ?? `PO #${row.po_basic_sno}`}</div>
                    <div className="text-muted-foreground">{row.grn_no}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium">{formatPeriod(row.period_years)}</span>
                      <CostPill cost={row.cost_type} />
                    </div>
                    <div className="mt-0.5 text-muted-foreground">{formatDate(row.start_date)} – {row.end_date ? formatDate(row.end_date) : '—'}</div>
                  </TableCell>
                  <TableCell><StatusCell row={row} /></TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => setSelected(row)}><Eye size={14} /> View</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Narrow panel: cards */}
        <ul className="space-y-3 @3xl:hidden">
          {filtered.map((row) => (
            <li key={row.cover_key} className="rounded-xl border bg-card p-3.5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <CoverBadge row={row} />
                  <p className="truncate text-sm font-semibold">{row.product_name ?? '—'}</p>
                  <p className="truncate text-xs text-muted-foreground">{row.vendor_name ?? '—'}</p>
                </div>
                <StatusCell row={row} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 text-xs">
                <div>
                  <dt className="text-muted-foreground">PO / GRN</dt>
                  <dd className="mt-0.5 break-words font-medium">{row.po_no ?? `PO #${row.po_basic_sno}`}<span className="block font-normal text-muted-foreground">{row.grn_no}</span></dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Cost</dt>
                  <dd className="mt-0.5"><CostPill cost={row.cost_type} /></dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Period · {formatPeriod(row.period_years)}</dt>
                  <dd className="mt-0.5 font-medium">{formatDate(row.start_date)} – {row.end_date ? formatDate(row.end_date) : '—'}</dd>
                </div>
              </dl>
              <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => setSelected(row)}><Eye size={14} /> View terms &amp; details</Button>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <>
      <Panel
        icon={ShieldCheck}
        title="AMC / Warranty / Others"
        description="Covers from supplier quotations, listed once the goods are received on an approved GRN"
        action={
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={cn(loading && 'animate-spin')} /> <span className="hidden sm:inline">Refresh</span>
          </Button>
        }
        bodyClassName="space-y-4"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <FilterChips options={typeChips} value={type} onChange={setType} />
            <SearchInput value={search} onChange={setSearch} placeholder="Search product, supplier, PO or GRN" className="w-full md:w-80" />
          </div>
          <FilterChips options={statusChips} value={status} onChange={setStatus} />
        </div>
        {body()}
      </Panel>
      {selected && <CoverDetails row={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
