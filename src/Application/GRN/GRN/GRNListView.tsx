import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ClipboardList, RefreshCw, Loader2, ChevronDown, ChevronUp, ReceiptText, FileDown, FileText } from 'lucide-react';
import { getAuthFileUrl } from '@/Services/authUrl';
import { downloadGRNPdf } from '@/utils/generateGRNPdf';
import type { GRNRecord, DebitNoteRecord, CreditNoteRecord } from './types';
import { formatDate, formatINR, hasGRNDiscrepancy } from './helpers';

interface GRNListViewProps {
  grns: GRNRecord[];
  loading: boolean;
  onRefresh: () => void;
  debitNotesByGrn?: Record<number, DebitNoteRecord[]>;
  creditNotesByGrn?: Record<number, CreditNoteRecord[]>;
  canRaiseDebitNote?: boolean;
  onRaiseDebitNote?: (grn: GRNRecord) => void;
}

const debitNoteStatusColor: Record<string, string> = {
  Raised: 'bg-red-100 text-red-700 border-red-200',
};

const conditionColor: Record<string, string> = {
  Good:    'bg-green-100 text-green-700 border-green-200',
  Damaged: 'bg-red-100   text-red-700   border-red-200',
  Partial: 'bg-amber-100 text-amber-700 border-amber-200',
};

const GRNCard: React.FC<{
  grn: GRNRecord;
  debitNotes?: DebitNoteRecord[];
  creditNotes?: CreditNoteRecord[];
  canRaiseDebitNote?: boolean;
  onRaiseDebitNote?: (grn: GRNRecord) => void;
}> = ({ grn, debitNotes = [], creditNotes = [], canRaiseDebitNote, onRaiseDebitNote }) => {
  const [expanded, setExpanded] = useState(false);
  const items = Array.isArray(grn?.items) ? grn.items : [];
  const totalReceived = items.reduce((s, it) => s + it.received_qty, 0);
  const totalRejected = items.reduce((s, it) => s + it.rejected_qty, 0);
  const discrepant = hasGRNDiscrepancy(items);

  return (
    <Card className="border-border">
      <CardContent className="pt-4">
        {/* GRN Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="text-sm font-semibold text-foreground">
                {grn.grn_no ?? `GRN #${grn.grn_basic_sno}`}
              </span>
              <Badge className="text-xs bg-green-100 text-green-700 border-green-200">
                Submitted
              </Badge>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-muted-foreground">
              <div>
                <span className="text-muted-foreground/70">Date: </span>
                <span className="font-medium">{formatDate(grn.received_date)}</span>
              </div>
              {grn.doc_ref_no && (
                <div>
                  <span className="text-muted-foreground/70">Doc Ref: </span>
                  <span className="font-medium">{grn.doc_ref_no}</span>
                </div>
              )}
              {grn.challan_no && (
                <div>
                  <span className="text-muted-foreground/70">Challan: </span>
                  <span>{grn.challan_no}</span>
                </div>
              )}
              {grn.vehicle_no && (
                <div>
                  <span className="text-muted-foreground/70">Vehicle: </span>
                  <span>{grn.vehicle_no}</span>
                </div>
              )}
              <div>
                <span className="text-muted-foreground/70">Items: </span>
                <span>{items.length}</span>
              </div>
              <div>
                <span className="text-muted-foreground/70">Received: </span>
                <span className="font-medium text-green-700">{totalReceived}</span>
              </div>
              {totalRejected > 0 && (
                <div>
                  <span className="text-muted-foreground/70">Rejected: </span>
                  <span className="font-medium text-red-600">{totalRejected}</span>
                </div>
              )}
            </div>
            {(grn.doc_ref_no || grn.invoice_date || grn.invoice_amount != null || grn.invoice_doc_url) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md border bg-muted/30 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-foreground"><FileText size={13} /> Supplier invoice</span>
                {grn.doc_ref_no && <span><span className="text-muted-foreground/70">No: </span><span className="font-medium">{grn.doc_ref_no}</span></span>}
                {grn.invoice_date && <span><span className="text-muted-foreground/70">Date: </span><span className="font-medium">{formatDate(grn.invoice_date)}</span></span>}
                {grn.invoice_amount != null && <span><span className="text-muted-foreground/70">Amount: </span><span className="font-medium">{formatINR(grn.invoice_amount)}</span></span>}
                {grn.invoice_taxable_value != null && Number(grn.invoice_taxable_value) > 0 && (
                  <span><span className="text-muted-foreground/70">Taxable: </span><span className="font-medium">{formatINR(grn.invoice_taxable_value)}</span>
                    <span className="text-muted-foreground/70"> · GST: </span><span className="font-medium">{formatINR(Number(grn.invoice_amount ?? 0) - Number(grn.invoice_taxable_value))}</span></span>
                )}
                {grn.invoice_doc_url && (
                  <a href={getAuthFileUrl(grn.invoice_doc_url)} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">
                    View uploaded invoice
                  </a>
                )}
              </div>
            )}
            {grn.remarks && (
              <p className="text-xs text-muted-foreground mt-1">Note: {grn.remarks}</p>
            )}
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            {canRaiseDebitNote && discrepant && (
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7 border-red-200 text-red-700 hover:bg-red-50"
                onClick={() => onRaiseDebitNote?.(grn)}
              >
                <ReceiptText size={13} className="mr-1" /> Raise Debit Note
              </Button>
            )}
            {(grn.status === 'Approved' || grn.status === 'Received') && grn.grn_basic_sno && grn.po_basic_sno && (
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-7"
                onClick={() => downloadGRNPdf(grn.grn_basic_sno!, grn.po_basic_sno!)}
              >
                <FileDown size={13} className="mr-1" /> PDF
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7"
              onClick={() => setExpanded(v => !v)}
            >
              {expanded
                ? <><ChevronUp size={13} className="mr-1" /> Hide Items</>
                : <><ChevronDown size={13} className="mr-1" /> View Items</>
              }
            </Button>
          </div>
        </div>

        {/* Debit notes already raised against this GRN */}
        {debitNotes.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {debitNotes.map(dn => (
              <Badge
                key={dn.debit_note_sno}
                variant="outline"
                className={`text-xs ${debitNoteStatusColor[dn.status] ?? 'bg-muted text-muted-foreground'}`}
              >
                <ReceiptText size={11} className="mr-1" />
                {dn.debit_note_no} · {formatINR(dn.total_amount)}
                {dn.vendor_invoice_no && <span className="ml-1 opacity-70">· Inv# {dn.vendor_invoice_no}</span>}
              </Badge>
            ))}
          </div>
        )}

        {creditNotes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {creditNotes.map(cn => (
              <Badge
                key={cn.credit_note_sno}
                variant="outline"
                className="text-xs bg-blue-100 text-blue-700 border-blue-200"
              >
                <ReceiptText size={11} className="mr-1" />
                {cn.credit_note_no} · {formatINR(cn.total_amount)} · excess accepted
              </Badge>
            ))}
          </div>
        )}

        {/* Item details (expandable) */}
        {expanded && items.length > 0 && (
          <div className="mt-3 border rounded overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40/80">
                  <TableHead className="text-xs">#</TableHead>
                  <TableHead className="text-xs">Item</TableHead>
                  <TableHead className="text-xs text-center">Ordered</TableHead>
                  <TableHead className="text-xs text-center">Invoice</TableHead>
                  <TableHead className="text-xs text-center">Received</TableHead>
                  <TableHead className="text-xs">Variance</TableHead>
                  <TableHead className="text-xs text-center">Rejected</TableHead>
                  <TableHead className="text-xs">Condition</TableHead>
                  <TableHead className="text-xs">Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="text-xs text-muted-foreground/70">{idx + 1}</TableCell>
                    <TableCell>
                      <p className="text-sm font-medium">{item.prod_name}</p>
                      {item.source_po_no && item.source_po_no !== grn.po_no && (
                        <p className="text-[10px] font-medium text-primary/80">from PO {item.source_po_no}</p>
                      )}
                      {item.specification && (
                        <p className="text-xs text-muted-foreground/70">{item.specification}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-center text-muted-foreground">
                      {item.ordered_qty} {item.unit_name}
                    </TableCell>
                    <TableCell className="text-xs text-center text-muted-foreground">
                      {item.invoice_qty != null ? `${item.invoice_qty} ${item.invoice_uom ?? ''}` : '—'}
                    </TableCell>
                    <TableCell className="text-xs text-center font-medium text-green-700">
                      {item.received_qty}
                    </TableCell>
                    <TableCell className="text-[11px] leading-tight space-y-0.5">
                      {Number(item.shortage_qty) > 0 && <p className="font-medium text-red-600">Short {item.shortage_qty}</p>}
                      {Number(item.excess_qty) > 0 && <p className="font-medium text-blue-600">Excess {item.excess_qty}</p>}
                      {item.excess_status === 'Pending Approval' && (
                        <p className="font-medium text-amber-700">{item.hold_qty} above PO — awaiting approval</p>
                      )}
                      {item.excess_status === 'Accepted' && (
                        <p className="text-green-700">Excess over PO accepted{item.amendment_po_no ? ` — PO ${item.amendment_po_no} raised` : ''}</p>
                      )}
                      {item.excess_status === 'Rejected' && <p className="font-medium text-red-600">Excess over PO rejected — return to supplier</p>}
                      {!Number(item.shortage_qty) && !Number(item.excess_qty) && !item.excess_status && '—'}
                    </TableCell>
                    <TableCell className="text-xs text-center font-medium text-red-600">
                      {item.rejected_qty || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge className={`text-xs ${conditionColor[item.condition] ?? 'bg-muted text-muted-foreground'}`}>
                        {item.condition}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{item.remarks || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

const GRNListView: React.FC<GRNListViewProps> = ({
  grns, loading, onRefresh, debitNotesByGrn = {}, creditNotesByGrn = {}, canRaiseDebitNote, onRaiseDebitNote,
}) => {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <ClipboardList size={16} className="text-purple-600" />
            GRN History
            <Badge variant="outline" className="text-xs ml-1">{grns.length}</Badge>
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="text-xs"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin mr-1' : 'mr-1'} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground/70 py-6 justify-center">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Loading GRN history...</span>
          </div>
        ) : grns.length === 0 ? (
          <div className="flex flex-col items-center py-6 text-muted-foreground/70 gap-2">
            <ClipboardList size={28} />
            <p className="text-sm">No GRNs submitted for this PO yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {grns.map(grn => (
              <GRNCard
                key={grn.grn_basic_sno ?? grn.grn_no}
                grn={grn}
                debitNotes={grn.grn_basic_sno ? debitNotesByGrn[grn.grn_basic_sno] : undefined}
                creditNotes={grn.grn_basic_sno ? creditNotesByGrn[grn.grn_basic_sno] : undefined}
                canRaiseDebitNote={canRaiseDebitNote}
                onRaiseDebitNote={onRaiseDebitNote}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default GRNListView;
