import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Package, Send, Loader2, CheckCircle2, Mail } from 'lucide-react';
import { CustomInputField } from '@/CustomComponent/InputComponents/CustomInputField';
import { usePOFormFields } from '@/FieldDatas/PurchaseTeamFieldDatas';
import usePost from '@/hooks/usePostHook';
import useFetch from '@/hooks/useFetchHook';
import { purchaseTeamSendPOEmail, apiGetTermsConditionsForScope } from '@/Services/Api';
import type { PRRecord, Quotation, POFormState } from './types';
import { formatINR, getQuotationPayable, getFreightKind, getPRDisplayNo, today } from './helpers';
import { amountInWords } from '@/utils/amountInWords';
import { buildPOPdfBlob } from './generatePOPdfBlob';

/** createPOFromQuotation's response is either a single `{data:[row]}` payload
 * or (split-group case) an array of such payloads — pull the first result row. */
function extractPOResultRow(response: unknown): { po_no?: string; vendor_sno?: number; po_basic_sno?: number } | null {
  const payload = Array.isArray(response) ? response[0] : response;
  const row = (payload as any)?.data?.[0] ?? (payload as any)?.decrypted?.data?.[0];
  return row ?? null;
}

interface CreatePODialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedPR: PRRecord | null;
  selectedQuotation: Quotation | null;
  onCreatePO: (form: POFormState) => Promise<unknown>;
  // Scope the PO is actually saved under (the billing company/division/branch/
  // department chosen in PO confirmation); T&C must be resolved for this, not the PR's own scope.
  poScope?: { com_sno?: number | string; div_sno?: number | string; brn_sno?: number | string; dept_sno?: number | string };
}

interface TcOption { tc_sno: number; tc_title: string; tc_text: string; is_default: 'Y' | 'N' }

const CreatePODialog: React.FC<CreatePODialogProps> = ({
  open, onOpenChange, selectedPR, selectedQuotation, onCreatePO, poScope,
}) => {
  const poFormFields = usePOFormFields();
  const inputFields = poFormFields.filter(f => f.input);
  const gridFields = inputFields.filter(f => f.type !== 'textarea');
  const textareaFields = inputFields.filter(f => f.type === 'textarea');

  const [form, setForm] = useState<POFormState>({
    po_date: today(),
    required_date: selectedPR?.required_date ?? selectedPR?.req_by_date ?? '',
    purpose: selectedPR?.purpose ?? '',
    terms_conditions: selectedQuotation?.payment_terms ?? '',
    delivery_address: '',
  });
  const [creating, setCreating] = useState(false);
  const [poCreated, setPOCreated] = useState(false);
  const { postData: postSendPOEmail } = usePost();

  // Terms & Conditions Master default lookup — prefills terms_conditions from
  // the PR's own Company/Division/Branch/Department scope when one is
  // configured (nt-frontend-stpl/src/Application/TermsConditions). The
  // textarea stays freely editable afterward — this only sets the starting
  // value, it doesn't lock the field.
  const scCom = poScope?.com_sno ?? selectedPR?.com_sno;
  const scDiv = poScope?.div_sno ?? selectedPR?.div_sno;
  const scBrn = poScope?.brn_sno ?? selectedPR?.brn_sno;
  const scDept = poScope?.dept_sno ?? selectedPR?.dept_sno;
  const scopeReady = open && scCom && scDiv && scBrn && scDept;
  const { data: tcListResponse } = useFetch<{ success: boolean; data: TcOption[] }>(
    scopeReady
      ? apiGetTermsConditionsForScope(scCom!, scDiv!, scBrn!, scDept!)
      : null
  );

  // True while a Master lookup for the current scope is genuinely still in
  // flight. useFetch resets defaultTcResponse to null both before the very
  // first fetch and on every dialog close (scopeReady goes false → url goes
  // null), so — unlike useFetch's own `loading` flag, which lags a render
  // behind on the exact commit `open` flips true — this is accurate in the
  // very same commit the dialog opens. That accuracy matters here: a buyer
  // who clicked "Create PO" quickly used to beat the async lookup and save
  // the quotation's raw payment_terms (e.g. the literal "Net 30" default in
  // QuotationDialog.tsx) instead of the Master's text — see project memory.
  const awaitingDefaultTc = Boolean(scopeReady) && tcListResponse === null;
  const tcOptions = tcListResponse?.data ?? [];
  const [selectedTcId, setSelectedTcId] = useState('');

  // Deliberately keyed on IDs, not the selectedPR/selectedQuotation object
  // references — PurchaseTeamPage replaces selectedPR with a fresh object on
  // every background PR-list refresh (approvedPRs refetch, the
  // pt:split:updated socket event from any teammate's action), even while
  // this dialog stays open for the same PR. Keying on the full objects would
  // let that unrelated background refresh silently reset terms_conditions.
  // terms_conditions itself is intentionally NOT set here — it's resolved by
  // the dedicated effect below once the Master lookup has actually settled.
  React.useEffect(() => {
    if (open) {
      setForm({
        po_date: today(),
        required_date: selectedPR?.required_date ?? selectedPR?.req_by_date ?? '',
        purpose: selectedPR?.purpose ?? '',
        terms_conditions: '',
        delivery_address: '',
      });
      setPOCreated(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedPR?.pr_basic_sno, selectedQuotation?.sq_basic_sno]);

  // Resolves terms_conditions once we actually know whether a Master default
  // exists for this scope — never before. Prefers the Master's text; falls
  // back to the quotation's payment_terms only once the lookup has settled
  // (or immediately if the PR has no usable scope, since no lookup will ever
  // run for it).
  React.useEffect(() => {
    if (!open || awaitingDefaultTc) return;
    // The scope's default entry is preselected; the buyer can switch to any
    // other entry configured for the same scope via the picker below.
    const initial = tcOptions.find((t) => t.is_default === 'Y') ?? tcOptions[0];
    setSelectedTcId(initial ? String(initial.tc_sno) : '');
    setForm((f) => ({ ...f, terms_conditions: initial?.tc_text || '' }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, awaitingDefaultTc, tcListResponse, selectedQuotation?.sq_basic_sno]);

  const handlePickTc = (id: string) => {
    setSelectedTcId(id);
    const picked = tcOptions.find((t) => String(t.tc_sno) === id);
    if (picked) setForm((f) => ({ ...f, terms_conditions: picked.tc_text }));
  };

  const handleCreate = async () => {
    if (!selectedPR || !selectedQuotation) return;

    const poForm = { ...form };

    setCreating(true);
    try {
      const poResponse = await onCreatePO(poForm);
      setPOCreated(true);
      await emailPOPdf(poForm, poResponse);
    } catch {
      // error already shown via toast in parent
    } finally {
      setCreating(false);
    }
  };

  // Generates the PO as a PDF in the browser and uploads it so the backend
  // can email it to the supplier — the PDF is never downloaded locally.
  const emailPOPdf = async (poForm: POFormState, poResponse: unknown) => {
    if (!selectedPR || !selectedQuotation) return;

    const resultRow = extractPOResultRow(poResponse);
    const poNo = resultRow?.po_no;
    const vendorSno = resultRow?.vendor_sno ?? selectedQuotation.vendor_sno;
    if (!poNo || !vendorSno) return;

    try {
      const pdfBlob = buildPOPdfBlob({ pr: selectedPR, quotation: selectedQuotation, form: poForm, poNo });

      const fd = new FormData();
      fd.append('vendor_sno', String(vendorSno));
      fd.append('po_no', poNo);
      fd.append('po_date', poForm.po_date);
      fd.append('required_date', poForm.required_date);
      fd.append('terms_conditions', poForm.terms_conditions ?? '');
      fd.append('delivery_address', poForm.delivery_address ?? '');
      fd.append('items', JSON.stringify(selectedQuotation.items));
      // Lets the backend store the emailed PDF so the supplier portal serves
      // that exact file instead of regenerating one.
      if (resultRow?.po_basic_sno) fd.append('po_basic_sno', String(resultRow.po_basic_sno));
      fd.append('po_pdf', pdfBlob, `${poNo}.pdf`);

      await postSendPOEmail(purchaseTeamSendPOEmail, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        withCredentials: true,
      });
    } catch {
      toast.warning('PO created, but emailing the PDF to the supplier failed.');
    }
  };

  const handleClose = () => {
    onOpenChange(false);
  };

  if (!selectedPR || !selectedQuotation) return null;

  // Same figure the PO PDF prints as its Grand Total (items incl. GST + freight / other charges - buyback).
  const total = getQuotationPayable(selectedQuotation);
  const freightKind = getFreightKind(selectedQuotation);
  const paymentTerms = (selectedQuotation.payment_terms ?? '').trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package size={18} className="text-primary" />
            Create Purchase Order
          </DialogTitle>
        </DialogHeader>

        {poCreated ? (
          /* ── Success state ── */
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
                <CheckCircle2 size={28} className="text-green-600" />
              </div>
              <div>
                <p className="text-base font-semibold text-foreground">Purchase Order Created!</p>
                <p className="text-sm text-muted-foreground mt-1">
                  PO for <span className="font-medium">{selectedQuotation.vendor_name ?? selectedQuotation.company_name}</span> has been saved successfully.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">PR</span>
                <span className="font-medium">{getPRDisplayNo(selectedPR)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Vendor</span>
                <span className="font-medium">{selectedQuotation.vendor_name ?? selectedQuotation.company_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Quotation</span>
                <span className="font-medium">{selectedQuotation.quotation_ref_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Amount</span>
                <span className="font-semibold text-green-700">{formatINR(total)}</span>
              </div>
            </div>

            <div className="rounded-lg border border-primary/20 bg-primary/10 p-3 text-sm flex items-start gap-2">
              <Mail size={15} className="text-primary mt-0.5 shrink-0" />
              <p className="text-primary">
                The Purchase Order PDF has been emailed to the supplier.
              </p>
            </div>
          </div>
        ) : (
          /* ── Form state ── */
          <div className="space-y-4">
            {/* PO Summary info */}
            <div className="bg-primary/10 border border-primary/20 rounded-lg p-3 text-sm">
              <p><span className="font-medium">PR:</span> {getPRDisplayNo(selectedPR)}</p>
              <p><span className="font-medium">Vendor:</span> {selectedQuotation.vendor_name ?? selectedQuotation.company_name}</p>
              <p><span className="font-medium">Quotation:</span> {selectedQuotation.quotation_ref_no}</p>
              <p><span className="font-medium">Items:</span> {selectedQuotation.items.length}</p>
              <p><span className="font-medium">Total:</span> {formatINR(total)}</p>
              <p><span className="font-medium">In words:</span> {amountInWords(total)}</p>
              {paymentTerms && <p><span className="font-medium">Payment type:</span> {paymentTerms}</p>}
              {freightKind && (
                <p>
                  <span className="font-medium">Freight:</span>{' '}
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${freightKind === 'TO_PAY' ? 'bg-amber-700' : 'bg-emerald-700'}`}>
                    {freightKind === 'TO_PAY' ? 'TO PAY' : 'PAID'}
                  </span>{' '}
                  {freightKind === 'TO_PAY' ? 'paid by the receiver, not billed' : 'included in the bill'}
                </p>
              )}
            </div>

            {/* PO form fields */}
            <div className="grid grid-cols-2 gap-4">
              {gridFields.map(field => (
                <CustomInputField
                  key={field.field}
                  field={field.field}
                  label={field.label}
                  type={field.type}
                  require={field.require}
                  placeholder={field.placeholder}
                  value={(form as any)[field.field] ?? ''}
                  onChange={(value) => setForm(f => ({ ...f, [field.field]: value }))}
                />
              ))}
            </div>

            {tcOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Terms & Conditions template</label>
                <select
                  value={selectedTcId}
                  onChange={(e) => handlePickTc(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {!selectedTcId && <option value="">Select a template…</option>}
                  {tcOptions.map((t) => (
                    <option key={t.tc_sno} value={t.tc_sno}>
                      {t.tc_title}{t.is_default === 'Y' ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Configured for this PR's company / division / branch / department. You can still edit the text below.
                </p>
              </div>
            )}

            {textareaFields.map(field => (
              <CustomInputField
                key={field.field}
                field={field.field}
                label={field.label}
                type={field.type}
                placeholder={field.placeholder}
                value={(form as any)[field.field] ?? ''}
                onChange={(value) => setForm(f => ({ ...f, [field.field]: value }))}
              />
            ))}
          </div>
        )}

        <DialogFooter>
          {poCreated ? (
            <Button onClick={handleClose} className="bg-primary hover:bg-primary/90">Close</Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleClose}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || awaitingDefaultTc} className="bg-primary hover:bg-primary/90">
                {creating || awaitingDefaultTc ? <Loader2 size={16} className="animate-spin mr-1" /> : <Send size={16} className="mr-1" />}
                {awaitingDefaultTc ? 'Checking terms…' : 'Create PO'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreatePODialog;
