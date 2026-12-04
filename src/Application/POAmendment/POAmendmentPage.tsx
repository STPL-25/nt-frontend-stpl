import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { ChevronRight, GitBranch, Layers, Link2, Loader2, RefreshCw, Scissors, Undo2, Check, X, Inbox, ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SidebarDetailLayout from '@/LayoutComponent/SidebarDetailLayout';
import {
  Callout, DetailEmptyState, DetailHero, FilterChips, Panel, SearchInput, SelectableCard, StatusPill,
} from '@/CustomComponent/ServiceComponents/ServiceParts';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/errors';
import { useAppState } from '@/globalState/hooks/useAppState';
import { usePermissions } from '@/globalState/hooks/usePermissions';
import {
  poFamilyChildRequests, poFamilyCreateChild, poFamilyDecideChildRequest, poFamilyGet, poFamilyList,
  poFamilyMerge, poFamilySplit, poFamilyUnmerge,
} from '@/Services/GrnService/poFamilyApi';
import { socket, SOCKET_JOIN_GRN, SOCKET_LEAVE_GRN, SOCKET_PO_FAMILY_CHANGED } from '@/Services/Socket';
import { FamilyPanelBody, LinesDialog, MergeDialog, type ChildExtras } from './POFamilyDialogs';
import {
  cannotMergeReason, cannotSplitReason, fmtMoney, fmtQty, hasMergedChildren, isMergedChild, mergeCandidates, normalisePOs,
  normaliseRequests, receiptTone, unmergeable,
  type ChildPORequest, type FamilyLogEntry, type FamilyMember, type FamilyPO,
} from './poFamilyModel';

type Filter = 'ALL' | 'LINKED' | 'TO_DELIVER';
type Dialog = 'merge' | 'split' | 'child' | null;

const th = 'h-9 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const formatDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** How a PO is linked to others, as short pills for the list card and the hero. */
function linkPills(po: FamilyPO): { label: string; tone: 'info' | 'violet' | 'primary' }[] {
  const out: { label: string; tone: 'info' | 'violet' | 'primary' }[] = [];
  if (isMergedChild(po)) out.push({ label: `Merged under ${po.merged_into_po_no ?? '…'}`, tone: 'info' });
  if (hasMergedChildren(po)) out.push({ label: `Main PO + ${po.merged_children.length} merged`, tone: 'info' });
  if (po.parent_po_sno != null) out.push({ label: `${po.child_kind === 'SPLIT' ? 'Split from' : 'Child of'} ${po.parent_po_no ?? '…'}`, tone: 'violet' });
  if (po.children.length > 0) out.push({ label: `${po.children.length} split / child PO${po.children.length === 1 ? '' : 's'}`, tone: 'violet' });
  return out;
}

/** Child POs asked for by suppliers, waiting for THIS user to approve or decline. */
const ChildRequestsPanel: React.FC<{
  requests: ChildPORequest[]; busyId: number | null; onDecide: (r: ChildPORequest, action: 'APPROVE' | 'REJECT', remarks: string) => void;
}> = ({ requests, busyId, onDecide }) => {
  const [remarks, setRemarks] = useState<Record<number, string>>({});
  if (requests.length === 0) return null;
  return (
    <Panel icon={Inbox} title="Child PO requests from suppliers" description="Waiting for your decision. Approving creates the child PO at the same rate and GST.">
      <div className="space-y-3">
        {requests.map((r) => (
          <div key={r.request_sno} className="space-y-2 rounded-lg border bg-background p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium">{r.vendor_name ?? 'Supplier'} · against {r.po_no}</p>
                <p className="text-xs text-muted-foreground">{formatDate(r.requested_at)}{r.remarks ? ` · “${r.remarks}”` : ''}</p>
              </div>
              <StatusPill tone="warning">Pending</StatusPill>
            </div>
            <ul className="text-sm">
              {r.lines.map((l) => (
                <li key={l.po_item_sno} className="flex justify-between gap-3">
                  <span>{l.prod_name ?? '—'}</span>
                  <span className="tabular-nums text-muted-foreground">+{fmtQty(l.extra_qty)} {l.unit_name} <span className="text-xs">(ordered {fmtQty(l.ordered_qty)})</span></span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder="Remarks (required to decline)" value={remarks[r.request_sno] ?? ''}
                onChange={(e) => setRemarks((p) => ({ ...p, [r.request_sno]: e.target.value }))} className="h-8 max-w-xs text-xs"
              />
              <Button size="sm" className="h-8 bg-green-600 text-xs hover:bg-green-700" disabled={busyId === r.request_sno} onClick={() => onDecide(r, 'APPROVE', remarks[r.request_sno] ?? '')}>
                <Check className="mr-1 h-3.5 w-3.5" />Approve
              </Button>
              <Button size="sm" variant="outline" className="h-8 border-red-200 text-xs text-red-700 hover:bg-red-50"
                disabled={busyId === r.request_sno || !(remarks[r.request_sno] ?? '').trim()} onClick={() => onDecide(r, 'REJECT', remarks[r.request_sno] ?? '')}>
                <X className="mr-1 h-3.5 w-3.5" />Decline
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
};

/**
 * PO Amendment: merge POs of one supplier under a main PO, split a PO into parts, or create a child PO against it.
 * Works on approved POs until their GRN is made - also AFTER the gate entry, when the invoice shows what really arrived (sql/108).
 * This is the only place these actions live: the Gate Entry form and the supplier portal no longer offer them.
 */
const POAmendmentPage: React.FC = () => {
  useAppState(); // auth context
  const { canCreate, canEdit } = usePermissions();
  const canAct = canCreate('POAmendmentPage') || canEdit('POAmendmentPage');

  const [pos, setPOs] = useState<FamilyPO[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [family, setFamily] = useState<{ members: FamilyMember[]; log: FamilyLogEntry[] }>({ members: [], log: [] });
  const [requests, setRequests] = useState<ChildPORequest[]>([]);
  const [requestBusy, setRequestBusy] = useState<number | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');

  const fetchPOs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(poFamilyList());
      setPOs(normalisePOs(res.data?.data));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load purchase orders'));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRequests = useCallback(async () => {
    try {
      const res = await axios.get(poFamilyChildRequests({ mine: true, status: 'Pending' }));
      setRequests(normaliseRequests(res.data?.data));
    } catch { /* only the approver has anything here */ }
  }, []);

  const fetchFamily = useCallback(async (sno: number) => {
    try {
      const res = await axios.get(poFamilyGet(sno));
      setFamily({ members: res.data?.data?.members ?? [], log: res.data?.data?.log ?? [] });
    } catch { setFamily({ members: [], log: [] }); }
  }, []);

  const refreshAll = useCallback(() => {
    fetchPOs(); fetchRequests();
    if (selected != null) fetchFamily(selected);
  }, [fetchPOs, fetchRequests, fetchFamily, selected]);

  useEffect(() => { fetchPOs(); fetchRequests(); }, [fetchPOs, fetchRequests]);
  useEffect(() => { if (selected != null) fetchFamily(selected); else setFamily({ members: [], log: [] }); }, [selected, fetchFamily]);

  // a merge / split / child PO made by anyone (staff or the supplier) shows up without a manual refresh
  useEffect(() => {
    if (!socket) return;
    socket.emit(SOCKET_JOIN_GRN);
    socket.on(SOCKET_PO_FAMILY_CHANGED, refreshAll);
    return () => { socket.emit(SOCKET_LEAVE_GRN); socket.off(SOCKET_PO_FAMILY_CHANGED, refreshAll); };
  }, [refreshAll]);

  const po = useMemo(() => pos.find((p) => p.po_basic_sno === selected) ?? null, [pos, selected]);

  const counts = useMemo(() => ({
    ALL: pos.length,
    LINKED: pos.filter((p) => isMergedChild(p) || hasMergedChildren(p) || p.parent_po_sno != null || p.children.length > 0).length,
    TO_DELIVER: pos.filter((p) => p.receipt_status !== 'Received').length,
  }), [pos]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pos.filter((p) => {
      if (filter === 'LINKED' && !(isMergedChild(p) || hasMergedChildren(p) || p.parent_po_sno != null || p.children.length > 0)) return false;
      if (filter === 'TO_DELIVER' && p.receipt_status === 'Received') return false;
      return !q || [p.po_no, p.vendor_name, p.com_name, p.dept_name].some((v) => String(v ?? '').toLowerCase().includes(q));
    });
  }, [pos, filter, search]);

  // ── actions ────────────────────────────────────────────────────────────────
  const run = async (fn: () => Promise<{ data?: { message?: string } }>, fallback: string) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data?.message ?? 'Done');
      setDialog(null);
      refreshAll();
    } catch (err) {
      toast.error(getErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const handleMerge = (childSnos: number[], remarks: string) =>
    run(() => axios.post(poFamilyMerge, { main_po_sno: po!.po_basic_sno, child_po_snos: childSnos, remarks }), 'Could not merge the POs');
  const handleSplit = (lines: { po_item_sno: number; qty: number }[], remarks: string) =>
    run(() => axios.post(poFamilySplit, { po_basic_sno: po!.po_basic_sno, lines, remarks }), 'Could not split the PO');
  const handleChild = (lines: { po_item_sno: number; qty: number }[], remarks: string, extras?: ChildExtras) =>
    run(() => axios.post(poFamilyCreateChild, {
      parent_po_sno: po!.po_basic_sno, lines, remarks,
      // products that are not on the PO yet (sql/103) and whether the one gate entry / GRN of this PO should receive them too
      ...(extras?.newLines.length ? { new_lines: extras.newLines, merge_with_parent: extras.mergeWithParent } : {}),
    }), 'Could not create the child PO');
  const handleUnmerge = () =>
    run(() => axios.post(poFamilyUnmerge, { po_basic_sno: po!.po_basic_sno }), 'Could not take the PO out of the merge');

  const handleDecide = async (r: ChildPORequest, action: 'APPROVE' | 'REJECT', remarks: string) => {
    setRequestBusy(r.request_sno);
    try {
      const res = await axios.post(poFamilyDecideChildRequest, { request_sno: r.request_sno, action, remarks });
      toast.success(action === 'APPROVE' ? `Approved: PO ${res.data?.data?.child_po_no ?? ''} created` : 'Request declined');
      refreshAll();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to record the decision'));
    } finally {
      setRequestBusy(null);
    }
  };

  // ── detail ─────────────────────────────────────────────────────────────────
  const mergeReason = po ? cannotMergeReason(po) : null;
  const splitReason = po ? cannotSplitReason(po) : null;
  const candidates = po ? mergeCandidates(po, pos) : [];
  const pendingQty = po ? po.items.reduce((s, i) => s + i.pending_qty, 0) : 0;

  const detail = (
    <div className="@container space-y-4 px-3 py-4 sm:px-5 lg:px-6">
      <ChildRequestsPanel requests={requests} busyId={requestBusy} onDecide={handleDecide} />

      {po && (
        <>
          <DetailHero
            icon={Layers}
            eyebrow="Purchase order"
            title={po.po_no}
            subtitle={`${po.vendor_name ?? '—'} · ${po.com_name ?? '—'}`}
            badges={(
              <>
                <StatusPill tone={receiptTone(po.receipt_status)}>{po.receipt_status}</StatusPill>
                <StatusPill tone={po.supplier_ack_status === 'Accepted' ? 'success' : 'info'}>
                  {po.supplier_ack_status === 'Accepted' ? 'Accepted by supplier' : 'Sent to supplier'}
                </StatusPill>
                {po.has_gate_entry && !po.has_grn && <StatusPill tone="info">Gate entry made · GRN pending</StatusPill>}
                {linkPills(po).map((p) => <StatusPill key={p.label} tone={p.tone}>{p.label}</StatusPill>)}
              </>
            )}
            metrics={[
              { label: 'Order value', value: fmtMoney(po.po_value), accent: true },
              { label: 'Items', value: po.items.length },
              { label: 'Not yet received', value: fmtQty(pendingQty) },
            ]}
          />

          <Panel icon={ListChecks} title="What would you like to do with this PO?" description="Allowed until the GRN is made, also after the gate entry. The supplier is told about every change.">
            {!canAct ? (
              <Callout tone="warning">You have view access only on this screen.</Callout>
            ) : (
              <div className="grid gap-3 @2xl:grid-cols-3">
                <div className="space-y-1.5 rounded-lg border p-3">
                  <Button className="w-full" variant="outline" disabled={mergeReason != null} onClick={() => setDialog('merge')}>
                    <Layers className="mr-1.5 h-4 w-4" />Merge POs…
                  </Button>
                  <p className="text-xs text-muted-foreground">{mergeReason ?? `${candidates.length} other PO${candidates.length === 1 ? '' : 's'} of this supplier can be merged under it.`}</p>
                </div>
                <div className="space-y-1.5 rounded-lg border p-3">
                  <Button className="w-full" variant="outline" disabled={splitReason != null} onClick={() => setDialog('split')}>
                    <Scissors className="mr-1.5 h-4 w-4" />Split PO…
                  </Button>
                  <p className="text-xs text-muted-foreground">{splitReason ?? 'Move part of what is still to be delivered into a new PO.'}</p>
                </div>
                <div className="space-y-1.5 rounded-lg border p-3">
                  <Button className="w-full" variant="outline" onClick={() => setDialog('child')}>
                    <GitBranch className="mr-1.5 h-4 w-4" />Create child PO…
                  </Button>
                  <p className="text-xs text-muted-foreground">Order extra qty of these items, or a product that is not on this PO yet, as a new PO against this one.</p>
                </div>
              </div>
            )}
            {canAct && unmergeable(po, pos) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2.5">
                <p className="text-sm text-muted-foreground">Merged under {po.merged_into_po_no}. You can take it out again until the GRN is made.</p>
                <Button size="sm" variant="outline" disabled={busy} onClick={handleUnmerge}><Undo2 className="mr-1.5 h-4 w-4" />Take out of the merge</Button>
              </div>
            )}
          </Panel>

          <Panel icon={ListChecks} title={`Lines (${po.items.length})`} bodyClassName="p-0 sm:p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className={th}>Item</TableHead>
                    <TableHead className={`text-right ${th}`}>Ordered</TableHead>
                    <TableHead className={`text-right ${th}`}>Received</TableHead>
                    <TableHead className={`text-right ${th}`}>Pending</TableHead>
                    <TableHead className={`text-right ${th}`}>Rate</TableHead>
                    <TableHead className={`text-right ${th}`}>GST</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {po.items.map((i) => (
                    <TableRow key={i.po_item_sno}>
                      <TableCell>
                        <p className="font-medium">{i.prod_name ?? '—'}</p>
                        {i.specification && <p className="text-xs text-muted-foreground">{i.specification}</p>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(i.ordered_qty)} <span className="text-xs text-muted-foreground">{i.unit_name}</span></TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(i.received_qty)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(i.pending_qty)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtMoney(i.unit_price)}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.tax_pct}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel icon={Link2} title="Linked POs and history">
            <FamilyPanelBody members={family.members} log={family.log} onOpen={(id) => { if (pos.some((p) => p.po_basic_sno === id)) setSelected(id); }} />
          </Panel>

          <MergeDialog open={dialog === 'merge'} onOpenChange={(o) => !o && setDialog(null)} po={po} candidates={candidates} busy={busy} who="staff" onSubmit={handleMerge} />
          <LinesDialog mode="split" open={dialog === 'split'} onOpenChange={(o) => !o && setDialog(null)} po={po} busy={busy} who="staff" onSubmit={handleSplit} />
          <LinesDialog mode="child" open={dialog === 'child'} onOpenChange={(o) => !o && setDialog(null)} po={po} busy={busy} who="staff" onSubmit={handleChild} />
        </>
      )}
    </div>
  );

  return (
    <SidebarDetailLayout
      sidebarTitle="PO Amendment"
      sidebarCount={rows.length}
      sidebarCountLabel="purchase order"
      sidebarCountQualifier="approved"
      mobileListLabel="POs"
      mobileSelectionTitle={po?.po_no}
      hasSelection={selected != null || requests.length > 0}
      listItems={(closeSheet) => (
        <>
          <div className="sticky top-0 z-10 -mx-2 -mt-2 space-y-2 bg-white px-2 pb-2 pt-2 sm:-mx-3 sm:-mt-3 sm:px-3 sm:pt-3 dark:bg-slate-950">
            <FilterChips<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'ALL', label: 'All', count: counts.ALL },
                { value: 'TO_DELIVER', label: 'To deliver', count: counts.TO_DELIVER },
                { value: 'LINKED', label: 'Linked', count: counts.LINKED },
              ]}
            />
            <div className="flex items-center gap-2">
              <SearchInput value={search} onChange={setSearch} placeholder="Search PO, supplier, department…" className="min-w-0 flex-1" />
              <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={refreshAll} disabled={loading} aria-label="Refresh list">
                <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              </Button>
            </div>
          </div>
          {loading && pos.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{pos.length === 0 ? 'No approved purchase orders.' : 'No matches found'}</p>
          ) : rows.map((p) => {
            const active = p.po_basic_sno === selected;
            return (
              <SelectableCard key={p.po_basic_sno} selected={active} onClick={() => { setSelected(p.po_basic_sno); closeSheet(); }}>
                <span className="flex items-start justify-between gap-2">
                  <span className="block min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.po_no}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{p.vendor_name ?? '—'}</span>
                  </span>
                  <ChevronRight className={cn('mt-0.5 h-4 w-4 shrink-0 transition-transform', active ? 'translate-x-0.5 text-primary' : 'text-muted-foreground/60')} />
                </span>
                <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <StatusPill tone={receiptTone(p.receipt_status)}>{p.receipt_status}</StatusPill>
                  {linkPills(p).map((l) => <StatusPill key={l.label} tone={l.tone}>{l.label}</StatusPill>)}
                </span>
                <span className="mt-3 block space-y-1 text-xs">
                  <span className="flex justify-between gap-3"><span className="text-muted-foreground">Department</span><span className="truncate font-medium">{p.dept_name ?? '—'}</span></span>
                  <span className="flex justify-between gap-3"><span className="text-muted-foreground">Value</span><span className="font-medium tabular-nums">{fmtMoney(p.po_value)}</span></span>
                </span>
              </SelectableCard>
            );
          })}
        </>
      )}
      detailContent={detail}
      emptyContent={(
        <DetailEmptyState
          icon={Layers}
          title="Select a purchase order"
          description="Choose an approved PO to merge it with other POs of the same supplier, split it for separate deliveries, or create a child PO against it. This works until the GRN is made, also after the gate entry."
        />
      )}
    />
  );
};

export default POAmendmentPage;
