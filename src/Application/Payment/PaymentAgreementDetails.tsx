import React, { useState } from 'react';
import { CalendarClock, ChevronDown, ExternalLink, Eye, FileSignature, FileText, HandCoins, History, Info, ScrollText, StickyNote, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Callout, Fact, FactGrid, Panel, StatusPill, SupplierSplitTable, TypeBadge } from '@/CustomComponent/ServiceComponents/ServiceParts';
import {
  AGREEMENT_STATUS, CYCLE_STATUS, HISTORY_EVENT, advanceTypeHint, advanceTypeLabel, entersAmountPerCycle, formatDate, formatINR, hasAdvance, statusMeta,
  type StatusMeta,
} from '@/CustomComponent/ServiceComponents/serviceUtils';
import { getAuthFileUrl } from '@/Services/authUrl';
import type { PaymentAgreement } from '@/Services/GrnService/paymentNetApi';
import { cn } from '@/lib/utils';
import { ADVANCE_ROW_TONE, advanceRowLabel, advanceStanding, notInForce, previewKind, rateText, versionText } from './agreementDetailsModel';
import DocumentPreviewDialog, { type PreviewDoc } from './DocumentPreviewDialog';

const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
// the agreement's trail also carries forward / send-back / rate steps that the shared map does not name
const TRAIL_EVENT: Record<string, StatusMeta> = {
  ...HISTORY_EVENT,
  FORWARDED: { label: 'Forwarded', tone: 'info' },
  SENT_BACK: { label: 'Sent back', tone: 'warning' },
  RATE_FINALIZED: { label: 'Rate finalised', tone: 'neutral' },
};

const Heading: React.FC<{ icon: React.ElementType; children: React.ReactNode; note?: React.ReactNode }> = ({ icon: Icon, children, note }) => (
  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
    <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><Icon className="h-3.5 w-3.5" />{children}</h4>
    {note && <span className="text-xs text-muted-foreground">{note}</span>}
  </div>
);

/** One document: read it here (View), or open / save it. A file the browser cannot show inline only offers Open. */
const DocRow: React.FC<{ href: string; title: string; sub?: string; fileName: string; onView: (d: PreviewDoc) => void }> = ({ href, title, sub, fileName, onView }) => {
  const url = getAuthFileUrl(href);
  const canView = previewKind(url) !== 'other';
  const small = 'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted';
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><FileText className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1 basis-40"><span className="block text-sm font-semibold">{title}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</span>
      <span className="flex shrink-0 items-center gap-2">
        {canView && <button type="button" className={cn(small, 'border-primary/40 bg-primary/5 text-primary hover:bg-primary/10')} onClick={() => onView({ url, name: fileName, sub: title })}><Eye className="h-3.5 w-3.5" />View</button>}
        <a href={url} target="_blank" rel="noreferrer" className={small} aria-label={`Open ${title} in a new tab`}><ExternalLink className="h-3.5 w-3.5" />Open</a>
      </span>
    </div>
  );
};

/** One Service Agreement, whole - everything the agreement approver saw, so the payment approver need not open another screen. */
const AgreementCard: React.FC<{ a: PaymentAgreement; paymentSno: number; isAdvancePayment: boolean; decisionOpen: boolean }> = ({ a, paymentSno, isAdvancePayment, decisionOpen }) => {
  const [open, setOpen] = useState(true);
  const [preview, setPreview] = useState<PreviewDoc | null>(null);
  const status = statusMeta(AGREEMENT_STATUS, a.status);
  const warn = decisionOpen ? notInForce(a) : '';          // only worth saying while someone is still deciding or about to pay
  const perCycle = entersAmountPerCycle(a.service_type_code ?? undefined);
  const suppliers = a.suppliers.length > 0 ? a.suppliers : (a.vendor_name ? [{ vendor_sno: a.vendor_sno, vendor_name: a.vendor_name, share_amount: null, share_pct: 100 }] : []);
  const stand = advanceStanding(a, paymentSno);
  const showAdvance = hasAdvance(a) || a.advances.length > 0;
  const org = [a.com_name, a.div_name, a.brn_name].filter(Boolean).join(' › ');

  return (
    <Panel
      icon={FileSignature}
      title={`Service Agreement ${a.agreement_no}`}
      description={a.service_name ?? undefined}
      action={(
        <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 gap-1 px-2 text-xs" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} details`} onClick={() => setOpen((v) => !v)}>
          <span className="hidden sm:inline">{open ? 'Hide' : 'Show'} details</span><ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        </Button>
      )}
    >
      <div data-testid={`agreement-${a.agreement_no}`} className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
          {org && <span className="min-w-0 text-xs text-muted-foreground">{org}</span>}
          {!open && a.agreement_doc_url && previewKind(a.agreement_doc_url) !== 'other' && (
            <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-2.5 text-xs font-medium text-primary hover:bg-primary/10"
              onClick={() => setPreview({ url: getAuthFileUrl(a.agreement_doc_url), name: `${a.agreement_no} - agreement document`, sub: 'Agreement document' })}><Eye className="h-3.5 w-3.5" />View agreement document</button>
          )}
        </div>
        <DocumentPreviewDialog doc={preview} onClose={() => setPreview(null)} />

        {warn &&<Callout tone="danger" icon={Info}><b>{warn}</b> Check before approving a payment against it.</Callout>}

        {!open && (
          <p className="text-sm text-muted-foreground">
            {a.vendor_name ?? '—'} · {rateText(a, formatINR)}{a.period_start_date ? ` · ${formatDate(a.period_start_date)} – ${formatDate(a.period_end_date)}` : ''}
            {hasAdvance(a) ? ` · ${advanceTypeLabel(a)} ${formatINR(a.advance_amount)}` : ''}
          </p>
        )}

        {open && (
          <>
            <section>
              <Heading icon={FileSignature} note={versionText(a)}>Agreement</Heading>
              <FactGrid>
                <Fact label="Agreement no.">{a.agreement_no}</Fact>
                <Fact label="Service">{a.service_name ?? '—'}</Fact>
                <Fact label="Type"><TypeBadge type={a.service_type_code ?? undefined} /></Fact>
                <Fact label="Company">{a.com_name ?? '—'}</Fact>
                <Fact label="Division">{a.div_name ?? '—'}</Fact>
                <Fact label="Branch">{a.brn_name ?? '—'}</Fact>
                <Fact label="Department">{a.dept_name ?? '—'}</Fact>
                <Fact label={perCycle ? 'Baseline rate' : 'Rate'}>{rateText(a, formatINR)}</Fact>
                <Fact label="Quantity">{a.qty ?? '—'}</Fact>
                <Fact label="Cadence">{a.cadence_name ?? '—'}</Fact>
                <Fact label="Ceiling amount">{a.ceiling_amount ? formatINR(a.ceiling_amount) : 'No ceiling'}</Fact>
                <Fact label="Submitted by">{a.created_by ?? '—'}{a.created_at ? ` · ${formatDate(a.created_at)}` : ''}</Fact>
              </FactGrid>
              {perCycle && <p className="mt-3 text-xs text-muted-foreground">Unfixed agreement: the rate and quantity are the baseline entered at creation; each billing cycle&apos;s amount is entered in Service PO.</p>}
            </section>

            {/* the documents come right after the terms: the approver reads the agreement itself before deciding */}
            <section data-testid="agreement-documents">
              <Heading icon={FileText}>Agreement document</Heading>
              {!a.agreement_doc_url && a.signed_docs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No agreement document or signed copy was uploaded for this agreement.</p>
              ) : (
                <div className="grid gap-2 @xl:grid-cols-2">
                  {a.agreement_doc_url && <DocRow href={a.agreement_doc_url} title="Agreement document" fileName={`${a.agreement_no} - agreement document`} sub="As uploaded with the agreement" onView={setPreview} />}
                  {a.signed_docs.map((d) => (
                    <DocRow key={d.signed_doc_sno} href={d.doc_url} title={`Signed copy${d.version_no ? ` · v${d.version_no}` : ''}`} fileName={`${a.agreement_no} - signed copy${d.version_no ? ` v${d.version_no}` : ''}`}
                      sub={[d.uploaded_by, d.uploaded_at ? formatDate(d.uploaded_at) : null, d.remarks].filter(Boolean).join(' · ') || undefined} onView={setPreview} />
                  ))}
                </div>
              )}
            </section>

            <section>
              <Heading icon={Users}>{suppliers.length > 1 ? `Suppliers (${suppliers.length})` : 'Supplier'}</Heading>
              {suppliers.length > 1 || suppliers.some((s) => s.share_amount != null)
                ? <SupplierSplitTable suppliers={suppliers.map((s) => ({ vendor_name: s.vendor_name, amount: Number(s.share_amount ?? 0), pct: s.share_pct }))} amountLabel="Amount per cycle" />
                : <p className="text-sm font-semibold">{suppliers[0]?.vendor_name ?? '—'}</p>}
            </section>

            <section>
              <Heading icon={CalendarClock}>Schedule</Heading>
              <FactGrid>
                <Fact label="Duration from">{formatDate(a.period_start_date)}</Fact>
                <Fact label="Duration to">{formatDate(a.period_end_date)}</Fact>
                <Fact label="PO generation day">{a.po_generation_day ?? '—'}</Fact>
                <Fact label="Notify before">{a.notify_days_before != null ? `${a.notify_days_before} day${Number(a.notify_days_before) === 1 ? '' : 's'}` : '—'}</Fact>
              </FactGrid>
            </section>

            {showAdvance && (
              <section data-testid="agreement-advance">
                <Heading icon={HandCoins} note={hasAdvance(a) ? advanceTypeHint(a) : undefined}>Advance on this agreement</Heading>
                {hasAdvance(a) ? (
                  <FactGrid>
                    <Fact label="Type">{advanceTypeLabel(a)}</Fact>
                    <Fact label="Advance on the agreement">{formatINR(a.advance_amount)}</Fact>
                    {isAdvancePayment && <Fact label="This payment">{formatINR(stand.thisPayment)}</Fact>}
                    <Fact label="Paid before">{formatINR(stand.paid)}</Fact>
                    <Fact label="Approved, awaiting payment">{formatINR(stand.approved)}</Fact>
                    <Fact label="In approval (other payments)">{formatINR(stand.pending)}</Fact>
                    {isAdvancePayment && <Fact label="Not covered by any payment">{formatINR(stand.uncovered)}</Fact>}
                  </FactGrid>
                ) : (
                  <p className="text-sm text-muted-foreground">The agreement itself carries no advance.</p>
                )}
                {isAdvancePayment && stand.alreadyPaid && (
                  <div className="mt-3"><Callout tone="warning" icon={Info}>An advance of {formatINR(stand.paid)} has already been paid on this agreement. Check this one is not a second payment of the same advance.</Callout></div>
                )}
                {a.advances.length > 0 && (
                  <div className="mt-3 overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/40">
                        <tr><th className={th}>Payment</th><th className={th}>Status</th><th className={cn(th, 'text-right')}>Amount</th><th className={th}>Saved by</th><th className={th}>Reason for a changed amount</th></tr>
                      </thead>
                      <tbody>
                        {a.advances.map((x, i) => {
                          const current = x.kind === 'PAYMENT' && x.payment_sno === paymentSno;
                          const changed = x.advance_agreed_amount != null && Math.abs(Number(x.advance_agreed_amount) - Number(x.gross_amount ?? 0)) > 0.005;
                          return (
                            <tr key={`${x.payment_sno ?? 'due'}-${i}`} className={cn('border-b align-top last:border-0', current && 'bg-primary/5')}>
                              <td className="px-3 py-2 font-medium">{x.payment_no ?? 'Not saved as a payment yet'}{current && <span className="ml-1.5 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">This payment</span>}
                                <span className="block text-xs font-normal text-muted-foreground">{x.vendor_name ?? ''}{x.created_at ? ` · ${formatDate(x.created_at)}` : ''}</span></td>
                              <td className="px-3 py-2"><StatusPill tone={ADVANCE_ROW_TONE[x.status] ?? 'neutral'}>{advanceRowLabel(x.status)}</StatusPill></td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(x.gross_amount)}
                                {changed && <span className="block text-xs font-normal text-amber-700 dark:text-amber-400">agreed {formatINR(x.advance_agreed_amount)}</span>}</td>
                              <td className="px-3 py-2 text-xs">{x.created_by ?? '—'}</td>
                              <td className="px-3 py-2 text-xs">{x.advance_change_reason ?? (changed ? <span className="text-muted-foreground">None on record</span> : '—')}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            <section data-testid="agreement-pos">
              <Heading icon={Wallet} note={a.cycle_count > 0 ? `${a.po_count} PO${a.po_count === 1 ? '' : 's'} raised · ${formatINR(a.po_total)}` : undefined}>Billing cycles and POs</Heading>
              {a.pos.length === 0 ? (
                <p className="text-sm text-muted-foreground">No billing cycle has been raised on this agreement yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40"><tr><th className={th}>Billing period</th><th className={th}>PO</th><th className={th}>Status</th><th className={cn(th, 'text-right')}>Amount</th></tr></thead>
                    <tbody>
                      {a.pos.map((p) => {
                        const st = statusMeta(CYCLE_STATUS, p.status);
                        return (
                          <tr key={p.cycle_sno} className="border-b last:border-0">
                            <td className="px-3 py-2">{formatDate(p.billing_period_start)}</td>
                            <td className="px-3 py-2">{p.po_nos ?? <span className="text-muted-foreground">No PO yet</span>}</td>
                            <td className="px-3 py-2"><StatusPill tone={st.tone}>{st.label}</StatusPill></td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(p.net_cost)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {a.cycle_count > a.pos.length && <p className="mt-1.5 text-xs text-muted-foreground">Showing the latest {a.pos.length} of {a.cycle_count} billing cycles.</p>}
            </section>

            {(a.remarks || a.terms_conditions) && (
              <section data-testid="agreement-terms">
                <Heading icon={ScrollText}>Notes &amp; terms</Heading>
                <div className="space-y-3">
                  {a.remarks && (
                    <div>
                      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><StickyNote className="h-3 w-3" />Remarks</p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{a.remarks}</p>
                    </div>
                  )}
                  {a.terms_conditions && (
                    <div>
                      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><ScrollText className="h-3 w-3" />Terms &amp; conditions</p>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{a.terms_conditions}</p>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section data-testid="agreement-trail">
              <Heading icon={History} note="Latest first">How the agreement was approved</Heading>
              {a.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No approval record.</p>
              ) : (
                <ul className="space-y-3">
                  {a.history.map((h, i) => {
                    const ev = statusMeta(TRAIL_EVENT, h.action_type);
                    return (
                      <li key={i} className="flex items-start gap-3 text-sm">
                        <StatusPill tone={ev.tone} className="mt-0.5 shrink-0">{ev.label}</StatusPill>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground/80">{h.status_by ?? '—'}</span>{h.created_at && <> · {formatDate(h.created_at)}</>}{h.version_no && h.version_no > 1 ? <> · v{h.version_no}</> : null}</p>
                          {h.comment && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{h.comment}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </Panel>
  );
};

/**
 * Payment Approval: the Service Agreement behind the payment, in full (an agreement advance, or a bill on a PO an agreement raised).
 * Renders nothing when there is none.
 */
const PaymentAgreementDetails: React.FC<{ agreements?: PaymentAgreement[]; paymentSno: number; isAdvancePayment: boolean; decisionOpen?: boolean }> = ({
  agreements, paymentSno, isAdvancePayment, decisionOpen = true,
}) => {
  if (!agreements?.length) return null;
  return <>{agreements.map((a) => <AgreementCard key={a.agreement_sno} a={a} paymentSno={paymentSno} isAdvancePayment={isAdvancePayment} decisionOpen={decisionOpen} />)}</>;
};

export default PaymentAgreementDetails;
