import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Ban, Info, RefreshCw, Send, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Callout, Panel, StatusPill } from '@/CustomComponent/ServiceComponents/ServiceParts';
import { getErrorMessage } from '@/lib/errors';
import {
  payNetAdvanceDismiss, payNetAdvanceRelease,
  type AdvanceDue, type AdvanceTdsPreview, type SavedPayment, type TdsSection,
} from '@/Services/GrnService/paymentNetApi';
import { PaymentLinesEditor } from './PaymentLinesEditor';
import { advanceTarget, advanceTdsOptionGroups } from './advanceDueModel';
import { cleanRateInput, rateProblem } from './tdsRateModel';
import { advanceNet, advanceProblem, cleanLines, lineTotals, type LineDraft } from './paymentLinesModel';

const money = (n: number | null | undefined) =>
  `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateOnly = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : '—');

/**
 * One advance waiting on the Payment page (grn-service sql/104). An advance is never posted straight to Payment Run: it is saved here
 * as a payment - amount and extra lines (add / subtract a value, debit / credit note) all editable - goes through the Payment approval
 * workflow, and only an approved one reaches Payment Run. "Not needed" takes it off the list with a reason.
 * TDS (grn-service sql/105): pick a TDS section (and optionally type a rate) and the TDS is worked out by the server on the advance amount and
 * held back from what is paid - the same way as on a bill. The panel asks the server for the figure (preview) as the amount / section / rate change.
 * The parent keys this panel by the advance, so its typed values start over for another advance.
 */
export const AdvanceDuePanel: React.FC<{
  advance: AdvanceDue;
  canSubmit: boolean;
  /** called after the advance was saved or dismissed, so the page reloads its lists */
  onDone: () => void | Promise<void>;
  /** the payment that was just saved (its payment_no is the live-refresh echo to ignore) */
  onSaved?: (row: SavedPayment | undefined) => void;
  /** the TDS Section master (active ones are offered); without it the advance can only be saved with no TDS */
  tdsSections?: TdsSection[];
}> = ({ advance, canSubmit, onDone, onSaved, tdsSections = [] }) => {
  const [amountText, setAmountText] = useState(String(advance.amount ?? ''));
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [remarks, setRemarks] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [dismissing, setDismissing] = useState(false);
  const [tdsSection, setTdsSection] = useState('');          // '' = no TDS
  const [tdsRate, setTdsRate] = useState('');                  // '' = the section's own rate
  const [tdsPreview, setTdsPreview] = useState<AdvanceTdsPreview | null>(null);
  const [tdsBusy, setTdsBusy] = useState(false);
  const [tdsError, setTdsError] = useState('');
  const tdsReq = useRef(0);
  const lineId = useRef(0);
  const nextId = () => { lineId.current += 1; return lineId.current; };

  const amount = Number(amountText.replace(/,/g, ''));
  const amountOk = Number.isFinite(amount) && amount > 0;
  const agreed = Number(advance.amount) || 0;                                          // what the agreement / PO says is due
  const changed = Number.isFinite(amount) && Math.abs(amount - agreed) > 0.005;
  const sourceWord = advance.source_type === 'AGREEMENT' ? 'agreement' : 'PO';
  const rateErr = tdsSection ? rateProblem(tdsRate) : '';
  // the TDS the server worked out for the section / rate / amount now on the screen (0 until it has answered)
  const tds = tdsSection && !rateErr && tdsPreview ? Number(tdsPreview.tds_amount) || 0 : 0;
  const waitingTds = !!tdsSection && !rateErr && amountOk && (tdsBusy || !tdsPreview);
  // (grn-service sql/106) an amount different from what the agreement / PO says needs a reason - the approver sees both amounts and the reason
  const reasonMissing = changed && changeReason.trim() === '';
  const problem = advanceProblem(amountText, lines, tds) || (reasonMissing ? `Give the reason the amount differs from the ${money(agreed)} on the ${sourceWord}` : '')
    || rateErr || (tdsSection && tdsError ? tdsError : '');
  const totals = lineTotals(cleanLines(lines));
  const net = advanceNet(amount, cleanLines(lines), tds);
  const tdsGroups = advanceTdsOptionGroups(advance.source_type, tdsSections);

  // TDS is the server's to work out (the supplier's PAN / type decide the section rate, thresholds decide whether any is due): ask it, a moment
  // after the last keystroke. A newer question makes an older answer irrelevant.
  useEffect(() => {
    tdsReq.current += 1;
    const id = tdsReq.current;
    if (!tdsSection || !amountOk || rateErr) { setTdsPreview(null); setTdsBusy(false); setTdsError(''); return undefined; }
    setTdsBusy(true);
    setTdsError('');
    const timer = setTimeout(async () => {
      try {
        const res = await axios.post(payNetAdvanceRelease, {
          advance_due_sno: advance.advance_due_sno, amount, tds_section: tdsSection, ...(tdsRate.trim() !== '' ? { tds_rate: tdsRate.trim() } : {}), preview: true,
        });
        if (id !== tdsReq.current) return;
        setTdsPreview((res?.data?.data?.summary as AdvanceTdsPreview | null) ?? null);
      } catch (e) {
        if (id !== tdsReq.current) return;
        setTdsPreview(null);
        setTdsError(getErrorMessage(e, 'Could not work out the TDS. Try again.'));
      } finally {
        if (id === tdsReq.current) setTdsBusy(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [tdsSection, tdsRate, amount, amountOk, rateErr, advance.advance_due_sno]);

  const save = async () => {
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    try {
      const res = await axios.post(payNetAdvanceRelease, {
        advance_due_sno: advance.advance_due_sno,
        amount,
        lines: cleanLines(lines),
        remarks: remarks.trim() || undefined,
        ...(changed ? { change_reason: changeReason.trim() } : {}),
        ...(tdsSection ? { tds_section: tdsSection, ...(tdsRate.trim() !== '' ? { tds_rate: tdsRate.trim() } : {}) } : {}),
      });
      const row: SavedPayment | undefined = res?.data?.data;
      onSaved?.(row);
      if (!row?.payment_no) toast.success('Advance saved');
      else if (row.status === 'Pending Approval') toast.success(`Advance ${row.payment_no} saved (${money(row.net_paid)}) - sent to ${row.current_approver_id ?? 'the approver'} for approval`);
      else toast.success(`Advance ${row.payment_no} saved (${money(row.net_paid)}) and approved - no approval workflow is set for this department. It is waiting in Payment Run.`);
      await onDone();
    } catch (e) {
      toast.error(getErrorMessage(e, 'Failed to save the advance. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const dismiss = async () => {
    if (!reason.trim()) { toast.error('Give the reason this advance is not needed'); return; }
    setDismissing(true);
    try {
      await axios.post(payNetAdvanceDismiss, { advance_due_sno: advance.advance_due_sno, reason: reason.trim() });
      toast.success('Advance taken off the list');
      await onDone();
    } catch (e) {
      toast.error(getErrorMessage(e, 'Could not take the advance off the list'));
    } finally {
      setDismissing(false);
    }
  };

  return (
    <Panel
      icon={Wallet}
      title={`Advance - ${advance.vendor_name ?? 'Supplier'}`}
      description={`${advanceTarget(advance)}${advance.com_name ? ` · ${advance.com_name}` : ''}`}
      action={advance.is_overdue ? <StatusPill tone="danger">Overdue</StatusPill> : <StatusPill tone="warning">Due</StatusPill>}
    >
      <div className="space-y-5" data-testid="advance-due-panel">
        <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div><p className="text-xs text-muted-foreground">For</p><p className="font-medium">{advanceTarget(advance)}</p></div>
          <div><p className="text-xs text-muted-foreground">Advance type</p><p className="font-medium">{advance.advance_type ?? '—'}</p></div>
          <div><p className="text-xs text-muted-foreground">Due date</p><p className="font-medium">{dateOnly(advance.due_date)}</p></div>
          <div><p className="text-xs text-muted-foreground">Advance on the {advance.source_type === 'AGREEMENT' ? 'agreement' : 'PO'}</p><p className="font-semibold tabular-nums">{money(agreed)}</p></div>
        </div>
        {advance.description && <p className="text-xs text-muted-foreground">{advance.description}</p>}

        <div className="space-y-1">
          <label htmlFor="advance-amount" className="text-xs font-semibold">Advance amount to pay</label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="advance-amount" className="h-9 w-40 text-right" inputMode="decimal" value={amountText} disabled={saving}
              onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ''))}
            />
            {changed && (
              <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" disabled={saving} onClick={() => setAmountText(String(agreed))}>
                Reset to {money(agreed)}
              </Button>
            )}
          </div>
          {changed && (
            <div className="space-y-1 pt-1" data-testid="advance-change-reason">
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                Different from the {money(agreed)} on the {sourceWord} ({money(Math.abs(amount - agreed))} {amount < agreed ? 'less' : 'more'}) - the approver sees both amounts and your reason.
              </p>
              <label htmlFor="advance-change-reason" className="text-xs font-semibold">Reason for changing the amount <span className="text-red-600">*</span></label>
              <Input
                id="advance-change-reason" className={`h-9 ${reasonMissing ? 'border-amber-500' : ''}`} maxLength={500} value={changeReason} disabled={saving}
                placeholder="e.g. half now, the rest after site handover" onChange={(e) => setChangeReason(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="space-y-1" data-testid="advance-tds">
          <label htmlFor="advance-tds-section" className="text-xs font-semibold">TDS on this advance (optional)</label>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="advance-tds-section"
              className="h-9 max-w-full rounded-md border bg-background px-2 text-sm"
              value={tdsSection}
              disabled={saving}
              onChange={(e) => { setTdsSection(e.target.value); setTdsRate(''); }}   // a rate typed for one section must not carry over to another
            >
              <option value="">No TDS</option>
              {tdsGroups.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((t) => <option key={t.section_code} value={t.section_code}>{t.section_code}{t.description ? ` - ${t.description}` : ''}</option>)}
                </optgroup>
              ))}
            </select>
            {tdsSection && (
              <div className="flex items-center gap-1" title="Type the TDS rate, e.g. 3 instead of 2. Leave blank to use the section's own rate for this supplier.">
                <Input
                  className={`h-9 w-20 text-right tabular-nums ${rateErr ? 'border-red-500' : ''}`}
                  inputMode="decimal" placeholder="rate" aria-label="TDS rate in percent" disabled={saving}
                  value={tdsRate} onChange={(e) => setTdsRate(cleanRateInput(e.target.value))}
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
            )}
          </div>
          {rateErr && <p className="text-[11px] text-red-600">{rateErr}</p>}
          {tdsSection && !rateErr && tdsBusy && <p className="text-[11px] text-muted-foreground">Working out the TDS…</p>}
          {tdsSection && !rateErr && !tdsBusy && tdsError && <p role="alert" className="text-[11px] text-red-600">{tdsError}</p>}
          {tdsSection && !rateErr && !tdsBusy && tdsPreview && (
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {tdsPreview.tds_rate_entered ? `Typed ${Number(tdsPreview.tds_rate_pct ?? 0)}% (section ${Number(tdsPreview.tds_section_rate_pct ?? 0)}%)` : `Section rate ${Number(tdsPreview.tds_rate_pct ?? 0)}%`}
              {' · '}<b className="text-red-700 dark:text-red-400">TDS {money(tdsPreview.tds_amount)}</b>{tdsPreview.tds_taxable != null ? ` on ${money(tdsPreview.tds_taxable)}` : ''}
              {Number(tdsPreview.tds_amount) === 0 && !tdsPreview.tds_rate_entered && ' - nothing is due yet under this section\'s limits; type a rate to deduct anyway'}
            </p>
          )}
          {!tdsSection && <p className="text-[11px] text-muted-foreground">Pick a section to hold TDS back from this advance. The section's own rate is used unless you type one.</p>}
        </div>

        <PaymentLinesEditor lines={lines} onChange={setLines} nextId={nextId} disabled={saving} title="Extra lines (add / subtract a value, debit note, credit note)" />

        <div className="rounded-xl border bg-muted/20 p-4 text-sm">
          <div className="space-y-1">
            <div className="flex justify-between"><span>Advance amount</span><span className="tabular-nums">{money(Number.isFinite(amount) ? amount : 0)}</span></div>
            {tds > 0 && <div className="flex justify-between text-red-700" data-testid="advance-tds-line"><span>Less TDS ({tdsSection} @ {Number(tdsPreview?.tds_rate_pct ?? 0)}%)</span><span className="tabular-nums">- {money(tds)}</span></div>}
            {totals.add > 0 && <div className="flex justify-between text-green-700"><span>Add (added values and credit notes)</span><span className="tabular-nums">+ {money(totals.add)}</span></div>}
            {totals.less > 0 && <div className="flex justify-between text-red-700"><span>Less (subtracted values and debit notes)</span><span className="tabular-nums">- {money(totals.less)}</span></div>}
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Advance to pay supplier</span><span className="tabular-nums">{money(net)}</span></div>
            {tds > 0 && <p className="pt-1 text-[11px] text-muted-foreground">Recorded as the supplier's advance: {money(net + tds)} (what is paid plus the TDS held back). The TDS goes to the tax department - it shows in Statutory Payments once the advance is paid.</p>}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="advance-remarks" className="text-xs font-semibold">Remarks for the approver (optional)</label>
          <Input id="advance-remarks" className="h-9" maxLength={500} value={remarks} disabled={saving} onChange={(e) => setRemarks(e.target.value)} />
        </div>

        {dismissOpen && (
          <div className="space-y-2 rounded-md border border-red-200 bg-red-50/60 p-3 dark:border-red-900 dark:bg-red-950/20">
            <p className="text-xs font-semibold">Why is this advance not needed?</p>
            <Input className="h-9" maxLength={300} placeholder="Reason" value={reason} disabled={dismissing} onChange={(e) => setReason(e.target.value)} aria-label="Reason this advance is not needed" />
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="destructive" disabled={dismissing || !reason.trim()} onClick={dismiss}>
                {dismissing ? <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Ban className="mr-1.5 h-3.5 w-3.5" />}Take it off the list
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={dismissing} onClick={() => { setDismissOpen(false); setReason(''); }}>Keep it</Button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Callout tone="info" icon={Info} className="sm:max-w-xl">
            Saving sends this advance for approval like any payment. Once approved it waits in <b>Payment Run</b>, where it is paid and recorded
            as the supplier's advance. A rejected or cancelled advance comes back here.
          </Callout>
          {canSubmit && (
            <div className="flex shrink-0 flex-wrap gap-2">
              {!dismissOpen && (
                <Button type="button" variant="outline" className="h-9" disabled={saving} onClick={() => setDismissOpen(true)}>
                  <Ban className="mr-2 h-4 w-4" />Not needed
                </Button>
              )}
              <Button type="button" className="h-9 bg-blue-600 hover:bg-blue-700" disabled={saving || !!problem || waitingTds} title={problem || (waitingTds ? 'Working out the TDS…' : undefined)} onClick={save}>
                {saving ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Save Advance ({money(net)})
              </Button>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
};

export default AdvanceDuePanel;
