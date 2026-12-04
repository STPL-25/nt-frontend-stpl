import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { ArrowRightCircle, Check, ChevronRight, ClipboardCheck, FileText, Hourglass, Info, Landmark, Loader2, Percent, RefreshCw, Undo2, Wallet, X, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import SidebarDetailLayout from '@/LayoutComponent/SidebarDetailLayout';
import ApprovalActionDialog from '@/LayoutComponent/ApprovalLayout/ApprovalActionDialog';
import { ApprovalPath } from '@/LayoutComponent/ApprovalLayout/PrApprovalPath';
import { ForwardTargetPicker, SendBackTargetPicker } from '@/LayoutComponent/ApprovalLayout/PrApprovalActionForm';
import {
  ApprovalActivity, Callout, DetailEmptyState, DetailHero, Fact, FactGrid, FilterChips, Panel, SearchInput, SelectableCard, StatusPill,
} from '@/CustomComponent/ServiceComponents/ServiceParts';
import { TONE, type Tone } from '@/CustomComponent/ServiceComponents/serviceUtils';
import { formatWhen, personLabel } from '@/Application/PR/prApprovalContext';
import { usePermissions } from '@/globalState/hooks/usePermissions';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import {
  payNetApprove, payNetCancel, payNetEntries, payNetEntryDetail, payNetRevise,
  type PaymentApprovalAction, type PaymentDecision, type PaymentDetail, type PaymentEntry, type PaymentStatus, type PaymentUpdatedEvent,
} from '@/Services/GrnService/paymentNetApi';
import { socket, SOCKET_CONNECT, SOCKET_JOIN_PAYMENT, SOCKET_LEAVE_PAYMENT, SOCKET_PAYMENT_UPDATED } from '@/Services/Socket';
import {
  decisionBody, decisionFlags, decisionMessage, defaultTarget, nextStageAfterApprove, paymentApprovalContext, remarksProblem, targetProblem,
} from './paymentApprovalModel';
import { msmeNote, rupees } from './paymentRunModel';
import { leftLine, parseAmount, reduceProblem } from './partPaymentModel';
import { enteredLine } from './tdsRateModel';
import { kindLabel, lineEffect, lineSign } from './paymentLinesModel';
import PaymentAgreementDetails from './PaymentAgreementDetails';
import { SpaceLogoLoader } from '@/CustomComponent/LoadingComponents/Loading';

const SCREEN = 'PaymentApprovalScreen';

const STATUS_META: Record<PaymentStatus, { label: string; tone: Tone }> = {
  'Pending Approval': { label: 'Pending approval', tone: 'warning' },
  Approved: { label: 'Approved · awaiting payment', tone: 'info' },
  Processed: { label: 'Paid', tone: 'success' },
  Rejected: { label: 'Rejected', tone: 'danger' },
  Cancelled: { label: 'Cancelled', tone: 'neutral' },
};
type Tab = 'mine' | 'all';
type StatusFilter = 'ALL' | PaymentStatus;

const ymd = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : '');
const showDate = (d: string | null | undefined) => {
  const s = ymd(d);
  if (!s) return '—';
  const p = new Date(`${s}T00:00:00`);
  return Number.isNaN(p.getTime()) ? s : p.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const maskAccount = (n: string | null) => (n ? `••••${String(n).slice(-4)}` : '—');
const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const ADJ_LABEL: Record<string, string> = { TDS: 'TDS', ADVANCE: 'Advance adjusted', DEBIT_NOTE: 'Debit note', CREDIT_NOTE: 'Credit note' };
// ApprovalActivity knows APPROVED / REJECTED / SUBMITTED; the others are passed as the label they should show
const HISTORY_LABEL: Record<string, string> = {
  AUTO_APPROVED: 'Auto-approved', CANCELLED: 'Cancelled', PAID: 'Paid', REVISED: 'Paying less now',
  // the bank's reverse file (grn-service sql/83)
  BANK_PAID: 'Paid by the bank', BANK_FAILED: 'Not paid by the bank', MODE_CHANGED: 'Mode changed',
};

/** Saved payments: the ones waiting on the signed-in approver, and every payment with where it stands. */
const PaymentApprovalPage: React.FC = () => {
  const { canEdit } = usePermissions();
  const canWithdraw = canEdit(SCREEN);

  const [tab, setTab] = useState<Tab>('mine');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [mine, setMine] = useState<PaymentEntry[]>([]);
  const [all, setAll] = useState<PaymentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<PaymentDetail | null>(null);
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  // Forward / Send back are decided in a dialog (which stage, and why); Approve / Reject use the remarks box in the panel.
  const [dialog, setDialog] = useState<'forward' | 'send_back' | null>(null);
  const [dialogRemarks, setDialogRemarks] = useState('');
  const [target, setTarget] = useState('');
  // "Pay less now": the approver cuts the amount of one or more invoices; the rest stays on the invoice for another payment
  const [reduceOpen, setReduceOpen] = useState(false);
  const [reduceAmt, setReduceAmt] = useState<Record<number, string>>({});   // invoice_sno -> typed amount (only the ones edited)
  const [reduceReason, setReduceReason] = useState('');

  const fetchAll = useCallback(async () => {
    try {
      const [m, a] = await Promise.all([
        axios.get(payNetEntries, { params: { view: 'mine', with_lines: 0 } }),
        axios.get(payNetEntries, { params: { view: 'all', with_lines: 0 } }),
      ]);
      setMine(m.data?.data?.entries ?? []);
      setAll(a.data?.data?.entries ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load payments'));
    } finally {
      setLoading(false);
    }
  }, []);
  const load = useCallback(() => { setLoading(true); return fetchAll(); }, [fetchAll]);
  useEffect(() => { fetchAll(); }, [fetchAll]);

  const loadDetail = useCallback(async (id: number) => {
    try {
      const res = await axios.get(payNetEntryDetail(id));
      setDetail(res.data?.data ?? null);
    } catch (err) {
      setDetail(null);
      toast.error(getErrorMessage(err, 'Failed to load the payment'));
    }
  }, []);
  const selectPayment = useCallback((id: number | null) => {
    setSelectedId(id);
    setComments('');
    setDialog(null);
    setDetail(null);
    setReduceOpen(false); setReduceAmt({}); setReduceReason('');
    if (id != null) loadDetail(id);
  }, [loadDetail]);

  // Live: a payment saved / approved / paid elsewhere changes these lists (and maybe the open payment).
  const live = useRef({ load, loadDetail, selectedId });
  useEffect(() => { live.current = { load, loadDetail, selectedId }; });
  useEffect(() => {
    const join = () => socket.emit(SOCKET_JOIN_PAYMENT);
    join();
    socket.on(SOCKET_CONNECT, join);   // rooms belong to one connection: join again after a reconnect
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onUpdated = (ev: PaymentUpdatedEvent) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        live.current.load();
        const id = live.current.selectedId;
        if (id != null && (ev.payment_sno === id || ev.payment_snos?.includes(id))) live.current.loadDetail(id);
      }, 400);
    };
    socket.on(SOCKET_PAYMENT_UPDATED, onUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      socket.off(SOCKET_CONNECT, join);
      socket.off(SOCKET_PAYMENT_UPDATED, onUpdated);
      socket.emit(SOCKET_LEAVE_PAYMENT);
    };
  }, []);

  const rows = useMemo(() => {
    const base = tab === 'mine' ? mine : all.filter((e) => statusFilter === 'ALL' || e.status === statusFilter);
    const q = search.trim().toLowerCase();
    return q ? base.filter((e) => [e.payment_no, e.vendor_name, e.supp_code, e.po_nos, e.invoice_nos, e.supplier_invoice_nos].some((v) => String(v ?? '').toLowerCase().includes(q))) : base;
  }, [tab, mine, all, statusFilter, search]);

  const countBy = (s: PaymentStatus) => all.filter((e) => e.status === s).length;
  const waitingOnMe = detail != null && mine.some((m) => m.payment_sno === detail.entry.payment_sno);
  // The database's view of this payment's approval (stage chain, what the user may do, where Forward / Send back can go)
  const approvalCtx = useMemo(() => paymentApprovalContext(detail), [detail]);
  const flags = decisionFlags(approvalCtx, waitingOnMe);
  const canAct = flags.approve || flags.reject;

  const decide = async (action: PaymentApprovalAction, remarks: string, targetValue = '') => {
    if (!detail) return;
    const e = detail.entry;
    setBusy(true);
    try {
      const res = await axios.post(payNetApprove, decisionBody(e.payment_sno, action, remarks, targetValue));
      toast.success(decisionMessage(res.data?.data as PaymentDecision, detail.stages));
      setComments('');
      setDialog(null);
      await Promise.all([load(), loadDetail(e.payment_sno)]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to record the decision'));
    } finally {
      setBusy(false);
    }
  };

  // Payments saved together for several suppliers of one company / division / branch share a group (sql/74): the approver can
  // approve every one of them that is waiting on them in one go. Each is still decided (and checked) on its own by the server.
  const groupMates = useMemo(() => {
    const me = detail ? mine.find((m) => m.payment_sno === detail.entry.payment_sno) : null;
    return me?.group_sno ? mine.filter((m) => m.group_sno === me.group_sno) : [];
  }, [detail, mine]);

  const approveGroup = async () => {
    if (groupMates.length < 2) return;
    setBusy(true);
    const done: string[] = [];
    const failed: string[] = [];
    for (const m of groupMates) {
      try {
        await axios.post(payNetApprove, decisionBody(m.payment_sno, 'approve', comments, ''));
        done.push(m.payment_no);
      } catch (err) {
        failed.push(`${m.payment_no}: ${getErrorMessage(err, 'failed')}`);
      }
    }
    if (failed.length === 0) toast.success(`${done.length} payments of ${groupMates[0].group_no} approved`);
    else toast.error(`${done.length} approved, ${failed.length} not: ${failed.join(' | ')}`);
    setComments('');
    await Promise.all([load(), detail ? loadDetail(detail.entry.payment_sno) : Promise.resolve()]);
    setBusy(false);
  };

  const openDialog = (action: 'forward' | 'send_back') => {
    setTarget(defaultTarget(action, approvalCtx));
    setDialogRemarks(comments);
    setDialog(action);
  };

  const reducePayment = async () => {
    if (!detail?.invoices?.length) return;
    const e = detail.entry;
    setBusy(true);
    try {
      const allocations = detail.invoices.map((f) => ({
        invoice_sno: f.invoice_sno,
        amount: reduceAmt[f.invoice_sno] === undefined ? Number(f.this_amount) : parseAmount(reduceAmt[f.invoice_sno]),
      }));
      await axios.post(payNetRevise, { payment_sno: e.payment_sno, reason: reduceReason.trim(), allocations });
      toast.success(`${e.payment_no} reduced - the rest stays on the invoice. It is still with you for approval.`);
      setReduceOpen(false); setReduceAmt({}); setReduceReason('');
      await Promise.all([load(), loadDetail(e.payment_sno)]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not reduce the payment'));
    } finally {
      setBusy(false);
    }
  };

  const cancelPayment = async () => {
    if (!detail) return;
    const e = detail.entry;
    setBusy(true);
    try {
      await axios.post(payNetCancel, { payment_sno: e.payment_sno, reason: cancelReason.trim() });
      toast.success(`${e.payment_no} cancelled - its invoices can be paid again`);
      setCancelOpen(false);
      setCancelReason('');
      await Promise.all([load(), loadDetail(e.payment_sno)]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not cancel the payment'));
    } finally {
      setBusy(false);
    }
  };

  const detailContent = detail ? (() => {
    const e = detail.entry;
    const meta = STATUS_META[e.status];
    // note_adjusted also carries the extra lines typed on the Payment page (less lines count in, added lines count out) - sql/104, so this can come out negative
    const deductions = Number(e.tds_amount || 0) + Number(e.advance_adjusted || 0) + Number(e.note_adjusted || 0);
    const isAdvance = e.payment_type === 'ADVANCE';
    // (sql/106) the amount saved differs from what the agreement / PO said was due
    const advanceChanged = isAdvance && e.advance_agreed_amount != null && Math.abs(Number(e.advance_agreed_amount) - Number(e.gross_amount ?? 0)) > 0.005;
    const extra = detail.extraLines ?? [];
    const msme = msmeNote(e, 45);
    const history = detail.history.map((h) => ({
      action_type: HISTORY_LABEL[h.action_type] ?? h.action_type, status_by: h.status_by ?? undefined, comment: h.comment ?? undefined, created_at: h.created_at,
    }));
    const waiting = e.status === 'Pending Approval';
    const next = nextStageAfterApprove(approvalCtx);
    const afterApprove = !approvalCtx
      ? "Once the last approver approves, the payment waits in Payment Run to be paid against the day's fund."
      : next
        ? `Approving sends it to ${personLabel(next.approver_name, next.approver_ecno)} for ${next.stage_name}.`
        : "This is the last approval needed - once you approve, the payment waits in Payment Run to be paid against the day's fund.";
    return (
      <div className="space-y-4 px-3 py-4 sm:px-5">
        <DetailHero
          icon={ClipboardCheck}
          eyebrow={isAdvance ? 'Advance payment' : 'Payment'}
          title={e.payment_no}
          subtitle={`${e.vendor_name ?? '—'}${e.supp_code ? ` · ${e.supp_code}` : ''}`}
          badges={(
            <>
              <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
              {msme && <span title={msme.hint} className={cn('inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium', TONE.violet)}>{msme.label}</span>}
              <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium', TONE.neutral)}>{e.mode}</span>
              {e.batch_no && <span className={cn('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium', TONE.neutral)}>Run {e.batch_no}</span>}
            </>
          )}
          metrics={[
            { label: isAdvance ? 'Advance' : 'Invoices', value: rupees(e.gross_amount), valueClassName: 'text-base @md:text-lg' },
            deductions < -0.005
              ? { label: isAdvance ? 'TDS, lines' : 'TDS, advance, notes, lines', value: `+ ${rupees(-deductions)}`, valueClassName: 'text-base @md:text-lg text-emerald-700 dark:text-emerald-300' }
              : { label: isAdvance ? 'TDS, lines' : 'TDS, advance, notes, lines', value: `- ${rupees(deductions)}`, valueClassName: 'text-base @md:text-lg text-red-600 dark:text-red-400' },
            { label: 'Net to pay supplier', value: rupees(e.net_paid), valueClassName: 'text-emerald-700 dark:text-emerald-300' },
          ]}
        />

        {isAdvance && advanceChanged && (
          <Callout tone="warning" icon={Info}>
            <span data-testid="advance-changed-note">
              <b>The advance amount was changed on the Payment page.</b> The {e.agreement_sno ? 'agreement' : 'PO'} says {rupees(e.advance_agreed_amount)}; this payment is for {rupees(e.gross_amount)}
              {' '}({rupees(Math.abs(Number(e.advance_agreed_amount) - Number(e.gross_amount)))} {Number(e.gross_amount) < Number(e.advance_agreed_amount) ? 'less' : 'more'}).{' '}
              {e.advance_change_reason
                ? <>Reason given by {e.created_by ?? 'the person who saved it'}: <b>{e.advance_change_reason}</b></>
                : 'No reason is on record (it was saved before a reason was required).'}
            </span>
          </Callout>
        )}

        {isAdvance && (
          <Panel icon={Wallet} title="Advance to the supplier" description="Paid before any invoice - recorded as the supplier's advance once it is paid in Payment Run">
            <FactGrid>
              <Fact label="For">{e.agreement_sno ? `Service Agreement ${e.agreement_no ?? e.agreement_sno}` : `PO ${e.po_nos ?? e.po_basic_sno ?? '—'}${e.adv_stage_no ? ` · advance ${e.adv_stage_no}` : ''}`}</Fact>
              {e.advance_agreed_amount != null && <Fact label={`Advance on the ${e.agreement_sno ? 'agreement' : 'PO'}`}>{rupees(e.advance_agreed_amount)}</Fact>}
              <Fact label={advanceChanged ? 'Advance amount (changed)' : 'Advance amount'}>{rupees(e.gross_amount)}</Fact>
              {advanceChanged && <Fact label="Reason for the change">{e.advance_change_reason || 'Not recorded'}</Fact>}
              <Fact label="TDS held back">{Number(e.tds_amount || 0) > 0
                ? `- ${rupees(e.tds_amount)}${detail.adjustments.find((a) => a.adj_type === 'TDS')?.ref_no ? ` · ${detail.adjustments.find((a) => a.adj_type === 'TDS')?.ref_no}` : ''}`
                : 'No TDS'}</Fact>
              <Fact label="Added by lines">{rupees(extra.filter((l) => lineSign(l.line_kind) > 0).reduce((t, l) => t + Number(l.amount || 0), 0))}</Fact>
              <Fact label="Taken off by lines">{rupees(extra.filter((l) => lineSign(l.line_kind) < 0).reduce((t, l) => t + Number(l.amount || 0), 0))}</Fact>
              <Fact label="Net to pay supplier">{rupees(e.net_paid)}</Fact>
              <Fact label="Saved by">{e.created_by ?? '—'}</Fact>
            </FactGrid>
          </Panel>
        )}

        {!isAdvance && (
        <Panel icon={FileText} title={`Invoices in this payment (${detail.lines.length})`} description="With when the goods came in and when each is due" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className={th}>Supplier invoice</th><th className={th}>PO</th><th className={th}>Gate entry</th>
                  <th className={th}>GRN</th><th className={th}>Due</th><th className={cn(th, 'text-right')}>Paying</th>
                </tr>
              </thead>
              <tbody>
                {detail.lines.map((l) => (
                  <tr key={l.invoice_sno} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{l.supplier_invoice_no || <span className="font-normal text-muted-foreground">Not entered</span>}<span className="block text-xs font-normal text-muted-foreground">{showDate(l.invoice_date)}</span></td>
                    <td className="px-3 py-2">{l.po_no ?? '—'}</td>
                    <td className="px-3 py-2">{showDate(l.gate_entry_date)}<span className="block text-xs text-muted-foreground">{l.gate_entry_nos ?? ''}</span></td>
                    <td className="px-3 py-2">{showDate(l.grn_date)}<span className="block text-xs text-muted-foreground">{l.grn_nos ?? ''}</span></td>
                    <td className="px-3 py-2">{showDate(l.due_date)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">
                      {rupees(l.amount)}
                      {(() => {
                        const fg = detail.invoices?.find((x) => x.invoice_sno === l.invoice_sno);
                        if (!fg || (fg.balance_after <= 0.005 && fg.paid_other <= 0.005)) return null;
                        return (
                          <span className="block text-xs font-normal text-blue-700 dark:text-blue-400">
                            Part payment{fg.paid_other > 0.005 ? ` · ${rupees(fg.paid_other)} paid / held before` : ''} · {leftLine(fg.balance_after, fg.on_hold_2b, fg.hold_2b)}
                          </span>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        )}

        {(detail.invoices?.length ?? 0) > 0 && (() => {
          const inv = detail.invoices ?? [];
          const waiting2b = inv.filter((f) => f.gstr2b_status === 'Not in GSTR-2B' && Number(f.hold_2b) > 0.005);
          const notIn2b = inv.filter((f) => f.gstr2b_status === 'Not in GSTR-2B' && Number(f.hold_2b) <= 0.005 && Number(f.gst_amount) > 0.005);
          const tone2b = (s?: string): Tone => (s === 'In GSTR-2B' ? 'success' : s === 'Not in GSTR-2B' ? 'danger' : s === 'Hold released by Accounts' ? 'info' : 'neutral');
          return (
            <Panel icon={FileText} title="Invoice details" description="Everything on each invoice: as uploaded at GRN, its GST, GSTR-2B status and the TDS taken" bodyClassName="p-0">
              {waiting2b.length > 0 && (
                <div className="p-3 pb-0">
                  <Callout tone="warning" icon={Info}>
                    {waiting2b.map((f) => f.supplier_invoice_no || 'Invoice (no. not entered)').join(', ')} {waiting2b.length > 1 ? 'are' : 'is'} not in GSTR-2B. This payment covers the taxable value only; the GST ({rupees(waiting2b.reduce((s, f) => s + Number(f.hold_2b), 0))}) stays unpaid
                    {' '}on the <b>Unpaid GST</b> screen and moves to Payment Run on its own once a GSTR-2B upload has the invoice.
                  </Callout>
                </div>
              )}
              {notIn2b.length > 0 && (
                <div className="p-3 pb-0">
                  <Callout tone="info" icon={Info}>
                    {notIn2b.map((f) => f.supplier_invoice_no || 'Invoice (no. not entered)').join(', ')} {notIn2b.length > 1 ? 'are' : 'is'} not in GSTR-2B yet. Approve for the full amount: GSTR-2B is checked when the payment reaches
                    {' '}<b>Payment Run</b>; if the invoice is still missing then, only the taxable value is paid and the GST ({rupees(notIn2b.reduce((t, f) => t + Number(f.gst_amount), 0))}) waits on the <b>Unpaid GST</b> screen.
                  </Callout>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/40">
                    <tr>
                      <th className={th}>Invoice</th><th className={th}>Dates</th><th className={cn(th, 'text-right')}>Amount</th>
                      <th className={th}>GSTR-2B</th><th className={th}>TDS on this payment</th><th className={th}>Uploaded at GRN</th><th className={th}>File</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inv.map((f) => (
                      <tr key={f.invoice_sno} className="border-b align-top last:border-0">
                        <td className="px-3 py-2 font-medium">{f.supplier_invoice_no || <span className="font-normal text-muted-foreground">Invoice no. not entered</span>}
                          <span className="block text-xs font-normal text-muted-foreground">{f.po_no ?? 'No PO'}{f.supplier_gstin ? ` · ${f.supplier_gstin}` : ''}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">Invoice {showDate(f.invoice_date)}<span className="block text-muted-foreground">Due {showDate(f.due_date)}</span></td>
                        <td className="px-3 py-2 text-right text-xs tabular-nums">
                          <span className="block text-sm font-semibold">{rupees(f.invoice_amount)}</span>
                          {f.taxable_value != null
                            ? <span className="block text-muted-foreground">Taxable {rupees(f.taxable_value)} · GST {rupees(f.gst_amount)}</span>
                            : <span className="block text-muted-foreground">No invoice amount</span>}
                          <span className="block text-muted-foreground">This payment {rupees(f.this_amount)}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <StatusPill tone={tone2b(f.gstr2b_status)}>{f.gstr2b_status ?? '—'}</StatusPill>
                          {f.gstr2b_period && <span className="block text-muted-foreground">Period {f.gstr2b_period}</span>}
                          {Number(f.hold_2b) > 0.005 && <span className="block text-amber-700 dark:text-amber-400">GST {rupees(f.hold_2b)} unpaid until 2B</span>}
                        </td>
                        <td className="px-3 py-2 text-xs tabular-nums">
                          {f.tds_section
                            ? <>{f.tds_section} @ {Number(f.tds_rate_pct ?? 0)}%<span className="block font-semibold text-red-600 dark:text-red-400">- {rupees(f.tds_this_payment)}</span><span className="block text-muted-foreground">on {rupees(f.tds_base)}</span>
                              {(f.tds_rate_entered_by || (f.tds_section_rate_pct != null && Number(f.tds_section_rate_pct) !== Number(f.tds_rate_pct))) && (
                                <span className="block text-muted-foreground" title="The rate was typed on the Payment screen instead of using the section's own rate">
                                  Rate typed{f.tds_section_rate_pct != null ? ` (section ${Number(f.tds_section_rate_pct)}%)` : ''} · entered by {enteredLine(f.tds_rate_entered_by, f.tds_rate_entered_at)}
                                </span>
                              )}</>
                            : <span className="text-muted-foreground">No TDS</span>}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {f.grn_label
                            ? <>{f.grn_label}<span className="block text-muted-foreground">Inv {f.grn_invoice_no ?? '—'} · {showDate(f.grn_invoice_date)}</span><span className="block text-muted-foreground tabular-nums">{rupees(f.grn_invoice_amount)}{f.grn_taxable_value != null ? ` · taxable ${rupees(f.grn_taxable_value)}` : ''}</span></>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {(f.grn_invoice_doc_url || f.invoice_file_url)
                            ? <a href={(f.grn_invoice_doc_url || f.invoice_file_url) as string} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 underline"><FileText className="h-3 w-3" />View invoice</a>
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          );
        })()}

        {/* (sql/107) the whole Service Agreement behind this payment - an agreement advance, or a bill on a PO that an agreement raised */}
        <PaymentAgreementDetails agreements={detail.agreements} paymentSno={e.payment_sno} isAdvancePayment={isAdvance} decisionOpen={e.status === 'Pending Approval' || e.status === 'Approved'} />

        <Panel
          icon={Percent}
          title={isAdvance ? 'TDS and extra lines' : 'TDS, advances, notes and lines'}
          description={isAdvance ? 'The TDS held back, and values added or taken off, and debit / credit notes, typed on the Payment page' : 'What was taken off (or added to) the invoices to arrive at the net amount'}
        >
          {detail.adjustments.length === 0 && extra.length === 0 ? (
            <p className="text-sm text-muted-foreground">{isAdvance ? 'No TDS or extra lines - the net amount is the advance amount' : 'Nothing was deducted - the net amount is the invoice amount'}{e.status === 'Rejected' || e.status === 'Cancelled' ? ' (the adjustments were released when this payment ended)' : ''}.</p>
          ) : (
            <ul className="divide-y text-sm">
              {extra.map((l) => (
                <li key={`line-${l.line_no}`} className="flex items-center justify-between gap-3 py-2">
                  <span>{kindLabel(l.line_kind)} · {l.description}</span>
                  <span className={cn('font-semibold tabular-nums', lineSign(l.line_kind) > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400')}>
                    {lineEffect(l).sign} {rupees(l.amount)}
                  </span>
                </li>
              ))}
              {detail.adjustments.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span>{ADJ_LABEL[a.adj_type] ?? a.adj_type}{a.ref_no ? ` · ${a.ref_no}` : ''}{(() => { const s = detail.lines.find((x) => x.invoice_sno === a.invoice_sno)?.supplier_invoice_no; return s ? ` · ${s}` : ''; })()}</span>
                  <span className={cn('font-semibold tabular-nums', a.adj_type === 'CREDIT_NOTE' ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400')}>
                    {a.adj_type === 'CREDIT_NOTE' ? '+' : '-'} {rupees(a.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel icon={Landmark} title="Supplier and payment details">
          <FactGrid>
            <Fact label="Supplier">{e.vendor_name ?? '—'}</Fact>
            <Fact label="MSME">{e.msme_label ? `${e.msme_label}${e.msme_no ? ` · ${e.msme_no}` : ''}` : 'Not an MSME'}</Fact>
            <Fact label="Company">{e.com_name ?? '—'}</Fact>
            <Fact label="Payment date">{showDate(e.payment_date)}</Fact>
            <Fact label="Mode">{e.mode}</Fact>
            <Fact label="Debit account">{e.debit_account || '—'}</Fact>
            <Fact label="Supplier bank">{e.bank_name ? `${e.bank_name} · ${maskAccount(e.ac_number)}` : e.pay_via_portal ? `Portal${e.payment_portal_name ? ` · ${e.payment_portal_name}` : ''}` : 'Not on file'}</Fact>
            <Fact label="IFSC">{e.ifsc ?? '—'}</Fact>
            <Fact label="Reference no">{e.reference_no || '—'}</Fact>
            <Fact label="Entered by">{e.created_by ?? '—'}</Fact>
            <Fact label="Entered on">{showDate(e.created_at)}</Fact>
            {e.remarks && <Fact label="Remarks" className="col-span-2 @xl:col-span-3">{e.remarks}</Fact>}
          </FactGrid>
        </Panel>

        {approvalCtx && <ApprovalPath context={approvalCtx} noun="payment" basis="amount" amountLabel="net payable" />}
        {history.length > 0 && <ApprovalActivity history={history} />}

        {waiting && approvalCtx?.summary?.my_role === 'ALTERNATE_WAITING' && (
          <Callout tone="neutral" icon={Hourglass}>
            You are the alternate approver for this stage. You can act from {formatWhen(approvalCtx.summary.alternate_available_at)}, if it is still waiting.
          </Callout>
        )}

        {waiting && canAct && (
          <Panel icon={ClipboardCheck} title="Your decision" description={afterApprove}>
            {approvalCtx?.summary?.my_role === 'ALTERNATE' && (
              <Callout tone="info" icon={Hourglass} className="mb-3">You are acting as an alternate approver - this has waited past the stage's escalation time.</Callout>
            )}
            {flags.approve && (detail.invoices?.length ?? 0) > 0 && (
              <div className="mb-4 rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">
                    <span className="font-semibold">Pay all of it in one go, or part now?</span>
                    <span className="block text-xs text-muted-foreground">Approving as it stands pays the full amount once. To pay less now, reduce an invoice - the rest stays open for another payment.</span>
                  </p>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setReduceOpen((o) => !o)}>
                    {reduceOpen ? 'Keep the full amount' : 'Pay less now…'}
                  </Button>
                </div>
                {reduceOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="overflow-x-auto rounded-md border bg-background">
                      <table className="w-full text-sm">
                        <thead className="border-b bg-muted/40">
                          <tr><th className={th}>Invoice</th><th className={cn(th, 'text-right')}>Payable in all</th><th className={cn(th, 'text-right')}>Paid / held elsewhere</th><th className={cn(th, 'text-right')}>Saved for</th><th className={cn(th, 'text-right')}>Pay now</th><th className={th}>Then</th></tr>
                        </thead>
                        <tbody>
                          {(detail.invoices ?? []).map((f) => {
                            const typed = reduceAmt[f.invoice_sno];
                            const now = typed === undefined ? Number(f.this_amount) : parseAmount(typed);
                            const valid = Number.isFinite(now) && now >= 0 && now <= Number(f.this_amount) + 0.005;
                            const left = valid ? Number(f.balance_after) + (Number(f.this_amount) - now) : NaN;
                            return (
                              <tr key={f.invoice_sno} className="border-b last:border-0">
                                <td className="px-3 py-2 font-medium">{f.supplier_invoice_no || <span className="font-normal text-muted-foreground">Not entered</span>}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{rupees(f.payable_total)}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{Number(f.paid_other) > 0.005 ? rupees(f.paid_other) : '—'}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{rupees(f.this_amount)}</td>
                                <td className="px-3 py-2 text-right">
                                  <Input
                                    className={cn('ml-auto h-8 w-28 text-right tabular-nums', !valid && 'border-red-500')}
                                    inputMode="decimal" aria-label={`Pay now on ${f.supplier_invoice_no || 'this invoice'}`}
                                    value={typed ?? Number(f.this_amount).toFixed(2)}
                                    onChange={(ev) => setReduceAmt((p) => ({ ...p, [f.invoice_sno]: ev.target.value.replace(/[^\d.]/g, '') }))}
                                  />
                                </td>
                                <td className="px-3 py-2 text-xs text-muted-foreground">
                                  {!valid ? 'Between 0 and the saved amount' : now <= 0.005 ? 'Left out of this payment' : Number.isFinite(left) ? leftLine(left, f.on_hold_2b, f.hold_2b) : ''}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Textarea placeholder="Why is this being paid in part? (required)" value={reduceReason} onChange={(ev) => setReduceReason(ev.target.value)} className="min-h-[56px] text-sm" />
                    {(() => {
                      const problem = reduceProblem(detail.invoices ?? [], reduceAmt);
                      return (
                        <div className="flex flex-wrap items-center gap-3">
                          <Button type="button" size="sm" disabled={busy || !!problem || !reduceReason.trim()} onClick={reducePayment}>
                            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />}Reduce this payment
                          </Button>
                          <span className="text-xs text-muted-foreground">{problem || (!reduceReason.trim() ? 'Give the reason first' : 'TDS is worked out again on the new amounts; you then approve it as usual.')}</span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
            <Textarea placeholder={`Remarks (required to reject${flags.sendBack ? ' or send back' : ''})`} value={comments} onChange={(ev) => setComments(ev.target.value)} className="min-h-[72px] text-sm" />
            <div className="mt-3 flex flex-wrap gap-2">
              {flags.approve && (
                <Button className="bg-green-600 hover:bg-green-700" disabled={busy} onClick={() => decide('approve', comments)}>
                  {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />} Approve
                </Button>
              )}
              {flags.approve && groupMates.length > 1 && (
                <Button className="bg-green-700 hover:bg-green-800" disabled={busy} onClick={approveGroup}
                  title={`Approves every payment of ${groupMates[0].group_no} that is waiting on you`}>
                  <Check className="mr-1 h-4 w-4" /> Approve all {groupMates.length} in {groupMates[0].group_no}
                </Button>
              )}
              {flags.forward && (
                <Button variant="outline" disabled={busy} onClick={() => openDialog('forward')}>
                  <ArrowRightCircle className="mr-1 h-4 w-4" /> Forward
                </Button>
              )}
              {flags.sendBack && (
                <Button variant="outline" disabled={busy} onClick={() => openDialog('send_back')}>
                  <Undo2 className="mr-1 h-4 w-4" /> Send back
                </Button>
              )}
              {flags.reject && (
                <Button variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" disabled={busy || !!remarksProblem('reject', comments)} onClick={() => decide('reject', comments)}>
                  <X className="mr-1 h-4 w-4" /> Reject
                </Button>
              )}
            </div>
          </Panel>
        )}

        {!canAct && (e.status === 'Pending Approval' || e.status === 'Approved') && canWithdraw && (
          <Panel icon={Undo2} title="Withdraw this payment" description="It has not been paid yet - cancelling frees its invoices, advances and notes so the payment can be entered again.">
            {waiting && e.current_approver_id && <Callout tone="info" icon={Info} className="mb-3">Waiting on {e.current_approver_id}.</Callout>}
            <Button variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={() => { setCancelReason(''); setCancelOpen(true); }}>
              <XCircle className="mr-1.5 h-4 w-4" />Cancel payment
            </Button>
          </Panel>
        )}
      </div>
    );
  })() : null;

  const cardTotal = (r: PaymentEntry) => rupees(r.net_paid);

  return (
    <>
      <SidebarDetailLayout
        sidebarTitle="Payment Approvals"
        sidebarCount={rows.length}
        sidebarCountLabel="payment"
        sidebarCountQualifier={tab === 'mine' ? 'pending' : 'saved'}
        listItems={(closeSheet) => (
          <>
            <div className="sticky top-0 z-10 -mx-2 -mt-2 space-y-2 bg-card/95 px-2 pb-2 pt-2 backdrop-blur sm:-mx-3 sm:-mt-3 sm:px-3 sm:pt-3">
              <FilterChips<Tab>
                value={tab}
                onChange={(t) => { setTab(t); selectPayment(null); }}
                options={[{ value: 'mine', label: 'Awaiting me', count: mine.length }, { value: 'all', label: 'All payments', count: all.length }]}
              />
              {tab === 'all' && (
                <FilterChips<StatusFilter>
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: 'ALL', label: 'All' },
                    { value: 'Pending Approval', label: 'Pending', count: countBy('Pending Approval') },
                    { value: 'Approved', label: 'Approved', count: countBy('Approved') },
                    { value: 'Processed', label: 'Paid', count: countBy('Processed') },
                    { value: 'Rejected', label: 'Rejected', count: countBy('Rejected') },
                    { value: 'Cancelled', label: 'Cancelled', count: countBy('Cancelled') },
                  ]}
                />
              )}
              <div className="flex items-center gap-2">
                <SearchInput value={search} onChange={setSearch} placeholder="Search payment, supplier, PO, invoice…" className="min-w-0 flex-1" />
                <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={load} disabled={loading} aria-label="Refresh list">
                  <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
                </Button>
              </div>
            </div>
            {loading && rows.length === 0 ? (
              <SpaceLogoLoader size="md" text="Loading payment approvals…" className="h-40 py-0" />
            ) : rows.length === 0 ? (
              <div className="m-3 flex flex-col items-center rounded-2xl border border-dashed border-primary/20 bg-gradient-to-b from-primary/[0.07] to-card px-4 py-8 text-center">
                {search ? (
                  <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
                    <ClipboardCheck className="h-5 w-5" />
                  </span>
                ) : (
                  <SpaceLogoLoader size="lg" text="" className="mb-2 py-0" />
                )}
                <p className="text-sm font-semibold text-foreground">
                  {search ? 'No matches found' : tab === 'mine' ? 'You are all caught up' : 'No payments yet'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {search ? 'Try a different payment number, supplier, PO, or invoice.' : tab === 'mine' ? 'New payments will appear here when they need your approval.' : 'Approved payment requests will appear here.'}
                </p>
              </div>
            ) : rows.map((r) => {
              const active = r.payment_sno === selectedId;
              const meta = STATUS_META[r.status];
              return (
                <SelectableCard key={r.payment_sno} selected={active} onClick={() => { selectPayment(r.payment_sno); closeSheet(); }}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="block min-w-0">
                      <span className="block truncate text-sm font-semibold">{r.payment_no}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{r.vendor_name ?? '—'}</span>
                    </span>
                    <ChevronRight className={cn('mt-0.5 h-4 w-4 shrink-0 transition-transform', active ? 'translate-x-0.5 text-primary' : 'text-muted-foreground/60')} />
                  </span>
                  <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <StatusPill tone={meta.tone}>{meta.label}</StatusPill>
                    {r.msme_label && <span className={cn('inline-flex items-center rounded-md border px-1.5 py-px text-[11px] font-medium', TONE.violet)}>{r.msme_label}</span>}
                    {r.group_no && <span className={cn('inline-flex items-center rounded-md border px-1.5 py-px text-[11px] font-medium', TONE.info)} title={`Saved together with ${(r.group_size ?? 1) - 1} other payment(s)`}>{r.group_no}</span>}
                  </span>
                  <span className="mt-3 block space-y-1 text-xs">
                    <span className="flex justify-between gap-3"><span className="text-muted-foreground">Net payable</span><span className="font-semibold tabular-nums">{cardTotal(r)}</span></span>
                    <span className="flex justify-between gap-3"><span className="text-muted-foreground">PO</span><span className="truncate font-medium">{r.po_nos ?? '—'}</span></span>
                    <span className="flex justify-between gap-3"><span className="text-muted-foreground">Entered</span><span className="font-medium">{showDate(r.created_at)}</span></span>
                    {r.status === 'Pending Approval' && r.current_approver_id && (
                      <span className="flex justify-between gap-3"><span className="text-muted-foreground">With</span><span className="truncate font-medium">{r.current_approver_id}</span></span>
                    )}
                  </span>
                </SelectableCard>
              );
            })}
          </>
        )}
        hasSelection={!!detail}
        detailContent={detailContent}
        emptyContent={(
          <DetailEmptyState
            branded
            title={selectedId != null ? 'Loading payment…' : 'Select a payment'}
            description="Choose a payment from the list to review its invoices, deductions and approval path, then approve, forward, send back or reject it. Approved payments are paid from Payment Run."
          />
        )}
        mobileListLabel="Payments"
        mobileSelectionTitle={detail?.entry.payment_no}
      />

      <Dialog open={cancelOpen} onOpenChange={(o) => { if (!busy) setCancelOpen(o); }}>
        <DialogContent className="w-[calc(100%-1rem)] gap-4 sm:w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel {detail?.entry.payment_no}?</DialogTitle>
            <DialogDescription>{detail?.entry.vendor_name} · {rupees(detail?.entry.net_paid)}. Its invoices, advances and notes are freed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason" className="text-xs">Reason <span className="text-destructive">*</span></Label>
            <Textarea id="cancel-reason" rows={3} value={cancelReason} onChange={(ev) => setCancelReason(ev.target.value)} placeholder="Why is this payment being cancelled?" className="resize-none text-sm" />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setCancelOpen(false)}>Keep payment</Button>
            <Button type="button" variant="destructive" disabled={busy || !cancelReason.trim()} onClick={cancelPayment}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <XCircle className="mr-2 h-4 w-4" />}Cancel payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ApprovalActionDialog
        open={dialog != null}
        onOpenChange={(o) => { if (!busy && !o) setDialog(null); }}
        tone="warning"
        icon={dialog === 'send_back' ? Undo2 : ArrowRightCircle}
        title={dialog === 'send_back' ? 'Send back payment' : 'Forward payment'}
        description={dialog === 'send_back'
          ? 'Return it to someone who already handled it, with your reason.'
          : 'Pass this payment to a later stage for their decision - including one its amount does not require.'}
        summary={detail ? [
          { label: 'Payment', value: detail.entry.payment_no },
          { label: 'Supplier', value: detail.entry.vendor_name ?? '—' },
          { label: 'Net payable', value: <span className="text-primary">{rupees(detail.entry.net_paid)}</span> },
        ] : undefined}
        commentsLabel={dialog === 'send_back' ? 'Reason' : 'Remarks'}
        commentsRequired={dialog === 'send_back'}
        commentsPlaceholder={dialog === 'send_back' ? 'What needs to be checked or corrected…' : 'Anything the next approver should know…'}
        comments={dialogRemarks}
        setComments={setDialogRemarks}
        blockedReason={dialog ? targetProblem(dialog, target, approvalCtx) : null}
        loading={busy}
        disabled={!dialog || !!targetProblem(dialog, target, approvalCtx) || !!remarksProblem(dialog, dialogRemarks)}
        onSubmit={() => { if (dialog) decide(dialog, dialogRemarks, target); }}
        confirmLabel={dialog === 'send_back' ? 'Confirm send back' : 'Confirm forward'}
        confirmIcon={dialog === 'send_back' ? Undo2 : ArrowRightCircle}
      >
        {dialog === 'forward' && <ForwardTargetPicker targets={approvalCtx?.forwardTargets ?? []} value={target} onChange={setTarget} noun="payment" />}
        {dialog === 'send_back' && (
          <SendBackTargetPicker targets={approvalCtx?.sendBackTargets ?? []} value={target} onChange={setTarget} hint="When they approve it again it comes straight back to you." />
        )}
      </ApprovalActionDialog>
    </>
  );
};

export default PaymentApprovalPage;
