import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  ClipboardCheck, Scissors, AlertTriangle,
} from 'lucide-react';
import SidebarDetailLayout from '@/LayoutComponent/SidebarDetailLayout';
import { DetailEmptyState, DetailHero, StatusPill } from '@/CustomComponent/ServiceComponents/ServiceParts';
import {
  purchaseTeamGetApprovedPRs,
  purchaseTeamGetVendors,
  purchaseTeamCreateQuotation,
  purchaseTeamUpdateQuotation,
  purchaseTeamGetQuotations,
  purchaseTeamSelectQuotation,
  purchaseTeamCreatePO,
  purchaseTeamGetPOConfirmation,
  purchaseTeamSaveSplitGroup,
  purchaseTeamGetSplitGroups,
  purchaseTeamCreateRfq,
  purchaseTeamGetRfqs,
  purchaseTeamGetRfqSupplierContacts,
} from '@/Services/Api';
import { getErrorMessage } from '@/lib/errors';
import { useAppState } from '@/globalState/hooks/useAppState';
import { usePermissions } from '@/globalState/hooks/usePermissions';
import { encryptFormMeta } from '@/Services/apiCrypto';
import {
  socket,
  SOCKET_JOIN_PURCHASE_TEAM,
  SOCKET_LEAVE_PURCHASE_TEAM,
  SOCKET_PT_SPLIT_UPDATED,
} from '@/Services/Socket';
import useFetch from '@/hooks/useFetchHook';
import usePost from '@/hooks/usePostHook';

import type {
  PRRecord, PRItem, Vendor, Quotation, QuotationItem,
  QuotationFormState, POFormState, POGroup, POConfirmationData, POConfirmItem,
  Rfq, RfqSupplier, RfqSupplierContact, RfqEmailResult,
} from './PurchaseTeam/types';
import {
  normalisePRRows, extractQuotationItems, getPRDisplayNo, warrantyAmcIssue,
} from './PurchaseTeam/helpers';

import PRListSidebar from './PurchaseTeam/PRListSidebar';
import POConfirmStep from './PurchaseTeam/POConfirmStep';
import QuotationsTab from './PurchaseTeam/QuotationsTab';
import SplitPRTab from './PurchaseTeam/SplitPRTab';
import SpecialAgreementPanel from './PurchaseTeam/SpecialAgreementPanel';
import QuotationDialog from './PurchaseTeam/QuotationDialog';
import CompareDialog from './PurchaseTeam/CompareDialog';
import CreatePODialog from './PurchaseTeam/CreatePODialog';
import RfqSendDialog, { type RfqSendBody } from './PurchaseTeam/RfqSendDialog';
import RfqPanel from './PurchaseTeam/RfqPanel';
import RfqResponseDialog from './PurchaseTeam/RfqResponseDialog';
import { usePoWorkflowCheck } from './PurchaseTeam/usePoWorkflowCheck';

// A confirmed PO-confirmation line as an (unpriced) quotation / RFQ line.
const confirmItemToQuotationItem = (it: POConfirmItem): QuotationItem => ({
  pr_item_sno: it.pr_item_sno,
  prod_sno: it.prod_sno,
  prod_name: it.prod_name,
  specification: it.specification,
  pr_no: it.pr_no,
  qty: it.qty,
  unit: it.unit,
  unit_name: it.unit_name,
  unit_price: 0, discount_pct: 0, tax_pct: 0,
  total_amount: 0, delivery_days: 0, remarks: '',
});

// ── Component ────────────────────────────────────────────────────────────────

const PurchaseTeamPage: React.FC = () => {
  useAppState(); // auth context + hierarchy prefetch side-effect
  const { canCreate, canEdit } = usePermissions();

  // Live split-group count per PR (pr_basic_sno → number of split POs). Kept in
  // sync by calling the (uncached) getSplitGroups API on every split.
  const [splitInfo, setSplitInfo] = useState<Record<number, number>>({});

  // Pull the authoritative split-group count for a PR from the server. The GET
  // route is intentionally uncached so this always reflects the latest save.
  const refreshSplitInfo = useCallback(async (prSno?: number) => {
    if (!prSno) return;
    try {
      const res = await axios.get(purchaseTeamGetSplitGroups(prSno), { withCredentials: true });
      const rows: any[] = res.data?.decrypted?.data ?? res.data?.data ?? [];
      if (!Array.isArray(rows) || rows.length === 0) return; // keep optimistic value
      const groups = new Set<number>();
      rows.forEach((r) => {
        const g = Number(r.group_no ?? r.split_group ?? r.groupNo ?? 0);
        if (g > 0) groups.add(g);
      });
      setSplitInfo((prev) => ({ ...prev, [prSno]: groups.size }));
    } catch {
      /* network/SP error — leave the optimistic badge in place */
    }
  }, []);

  // ── Refresh keys ──────────────────────────────────────────────────────────
  const [prRefreshKey, setPrRefreshKey] = useState(0);
  const [vendorRefreshKey, setVendorRefreshKey] = useState(0);
  const [quotationsRefreshKey, setQuotationsRefreshKey] = useState(0);

  // ── State ──────────────────────────────────────────────────────────────────

  const [selectedPR, setSelectedPR] = useState<PRRecord | null>(null);
  const selectedPRRef = useRef<PRRecord | null>(null);
  useEffect(() => { selectedPRRef.current = selectedPR; }, [selectedPR]);

  // Step 1 — PO Confirmation
  const [confirmedData, setConfirmedData] = useState<POConfirmationData | null>(null);
  const [editingConfirm, setEditingConfirm] = useState(false);

  // Quotation dialog
  const [showQuotationDialog, setShowQuotationDialog] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [quotationItems, setQuotationItems] = useState<QuotationItem[]>([]);
  const [quotationSplitGroup, setQuotationSplitGroup] = useState<number | undefined>(undefined);
  const [defaultQuotationRefNo, setDefaultQuotationRefNo] = useState('');
  // Set while the quotation dialog is editing a saved (still pending) quotation.
  const [editingQuotation, setEditingQuotation] = useState<Quotation | null>(null);

  // Request For Quotation (RFQ): suppliers ticked in the list -> send dialog; status panel; response review dialog
  const [rfqRefreshKey, setRfqRefreshKey] = useState(0);
  const [rfqDialog, setRfqDialog] = useState<{ vendors: Vendor[]; items: QuotationItem[]; splitGroup?: number } | null>(null);
  const [rfqResponseTarget, setRfqResponseTarget] = useState<{ rfq: Rfq; supplier: RfqSupplier } | null>(null);
  const [rfqs, setRfqs] = useState<Rfq[]>([]);

  // Compare dialog
  const [showCompareDialog, setShowCompareDialog] = useState(false);

  // Create PO dialog
  const [showPOConfirm, setShowPOConfirm] = useState(false);
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null);

  // Split section state — poGroups retained for the legacy multi-PO create path
  const [poGroups, setPOGroups] = useState<POGroup[]>([]);

  // ── Fetch hooks ────────────────────────────────────────────────────────────

  const { data: prRaw, loading: loadingPR } = useFetch(
    purchaseTeamGetApprovedPRs, '', null, prRefreshKey,
  );

  const { data: vendorsRaw, loading: loadingVendors } = useFetch(
    purchaseTeamGetVendors, '', null, vendorRefreshKey,
  );

  console.log('Selected PR for quotations:', selectedPR);
  const quotationsUrl = selectedPR?.pr_basic_sno
    ? purchaseTeamGetQuotations(selectedPR.pr_basic_sno, btoa(selectedPR.pr_no ?? ""))
    : null;
  const { data: quotationsRaw, loading: loadingQuotations } = useFetch(
    quotationsUrl, '', null, quotationsRefreshKey,
  );

  const poConfirmUrl = selectedPR?.pr_basic_sno
    ? purchaseTeamGetPOConfirmation(selectedPR.pr_basic_sno)
    : null;
  const { data: poConfirmRaw } = useFetch(poConfirmUrl);

  // RFQs of the selected PR (the PR number is the one the RFQ was saved with) + who can log in to the supplier portal
  const rfqsUrl = selectedPR?.pr_basic_sno
    ? purchaseTeamGetRfqs(selectedPR.pr_basic_sno, btoa(getPRDisplayNo(selectedPR)))
    : null;
  const { data: rfqsRaw, loading: loadingRfqs } = useFetch(rfqsUrl, '', null, rfqRefreshKey);
  const { data: rfqContactsRaw } = useFetch(purchaseTeamGetRfqSupplierContacts, '', null, vendorRefreshKey);

  // ── Post hooks ────────────────────────────────────────────────────────────

  const { loading: savingConfirm } = usePost();
  const { postData: postSplitGroup } = usePost();
  const { postData: postQuotation } = usePost();
  const { postData: postSelectQuotation } = usePost();
  const { postData: postCreatePO } = usePost();
  const { postData: postCreateRfq } = usePost();

  // ── Derived data ───────────────────────────────────────────────────────────

  // The list is kept in state (not read straight off the fetch) so a background refresh - useFetch blanks its data while
  // reloading - does not flash the panel empty. A different PR clears it.
  useEffect(() => { setRfqs([]); }, [selectedPR?.pr_basic_sno, selectedPR?.pr_no]);
  useEffect(() => {
    if (!rfqsRaw) return;
    const rows: Rfq[] = (rfqsRaw as any)?.decrypted?.data ?? (rfqsRaw as any)?.data ?? [];
    setRfqs(Array.isArray(rows) ? rows : []);
  }, [rfqsRaw]);

  // A PR whose quotation is already submitted skips Step 1 and opens on Step 2.
  const quotationAlreadySubmitted =
    ['1', 'true', 'y'].includes(String(selectedPR?.isQuotationSubmitted ?? '').toLowerCase());
  const isStep2Unlocked = quotationAlreadySubmitted || (!!confirmedData && !editingConfirm);

  const rfqContacts = useMemo<Record<number, RfqSupplierContact>>(() => {
    const rows: RfqSupplierContact[] = (rfqContactsRaw as any)?.decrypted?.data ?? (rfqContactsRaw as any)?.data ?? [];
    return Object.fromEntries((Array.isArray(rows) ? rows : []).map(r => [r.vendor_sno, r]));
  }, [rfqContactsRaw]);

  // A supplier may answer while this tab is in the background: refresh the RFQ list when the buyer comes back to it.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') setRfqRefreshKey(k => k + 1); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // PR list is held in state (not a plain useMemo) so the real-time
  // `pt:split:updated` socket event can replace it live with the fresh
  // approvedPRs list the backend pushes after a split is saved.
  const [prList, setPrList] = useState<PRRecord[]>([]);

  useEffect(() => {
    const rows: PRRecord[] = (prRaw as any)?.decrypted?.data ?? (prRaw as any)?.data ?? [];
    const normalised = normalisePRRows(rows);
    setPrList(normalised);
    const current = selectedPRRef.current;
    if (current?.pr_basic_sno) {
      const updated = normalised.find(p => p.pr_basic_sno === current.pr_basic_sno);
      setSelectedPR(updated ?? null);
    }
  }, [prRaw]);

  const vendors = useMemo<Vendor[]>(() => {
    return (vendorsRaw as any)?.decrypted?.data ?? (vendorsRaw as any)?.data ?? [];
  }, [vendorsRaw]);

  const existingQuotations = useMemo<Quotation[]>(() => {
    const raw: any[] = (quotationsRaw as any)?.decrypted?.data ?? (quotationsRaw as any)?.data ?? [];
    return raw.map((row: any) => {
      let parsedItems: QuotationItem[] = [];
      if (row.sq_items) {
        try {
          const sqItems: any[] = typeof row.sq_items === 'string' ? JSON.parse(row.sq_items) : row.sq_items;
          parsedItems = sqItems.map((it: any) => ({
            pr_item_sno: it.pr_item_sno,
            prod_sno: it.prod_sno,
            prod_name: it.prod_name ?? it.item_name ?? '',
            specification: it.specification ?? '',
            qty: Number(it.qty ?? it.unit ?? it.quantity ?? it.req_qty ?? 0),
            unit: it.uom_sno ?? it.unit_sno ?? 0,
            unit_name: it.unit_name ?? it.uom_name ?? it.uom_code ?? '',
            unit_price: Number(it.unit_price ?? 0),
            discount_pct: Number(it.discount_pct ?? 0),
            tax_pct: Number(it.tax_pct ?? 0),
            total_amount: Number(it.total_amount ?? 0),
            delivery_days: Number(it.delivery_days ?? 0),
            remarks: it.remarks ?? '',
            additional: Array.isArray(it.additional) ? it.additional : [],
          }));
        } catch { /* ignore parse errors */ }
      }
      return {
        sq_basic_sno: row.sq_basic_sno,
        pr_basic_sno: row.pr_basic_sno,
        vendor_sno: row.vendor_sno,
        vendor_name: row.vendor_name ?? row.company_name ?? '',
        company_name: row.company_name ?? '',
        quotation_ref_no: row.quotation_ref_no ?? '',
        quotation_date: row.quotation_date ?? '',
        valid_upto: row.valid_upto ?? '',
        currency_code: row.currency_code ?? 'INR',
        payment_terms: row.payment_terms ?? '',
        delivery_days: row.delivery_days ?? 0,
        remarks: row.remarks ?? '',
        is_selected: row.is_selected ?? 'N',
        status: row.status ?? 'P',
        items: parsedItems,
        sq_quotation_file: row.sq_quotation_file,
        split_group: row.split_group ?? undefined,
        advance_payment_required: row.advance_payment_required ?? false,
        advance_payment_pct: Number(row.advance_payment_pct ?? 0),
        buyback_available: row.buyback_available ?? false,
        buyback_value: Number(row.buyback_value ?? 0),
        supplier_advance: row.supplier_advance,
        freight_charges: Number(row.freight_charges ?? 0),
        other_charges: Number(row.other_charges ?? 0),
        freight_gst_pct: Number(row.freight_gst_pct ?? 0),
        other_charges_gst_pct: Number(row.other_charges_gst_pct ?? 0),
        freight_type: String(row.freight_type ?? '').toUpperCase() === 'TO_PAY' ? 'TO_PAY' : 'PAY',
        is_msme: row.is_msme ?? null,
        msme_type: row.msme_type ?? null,
        is_intrastate: row.is_intrastate ?? null,
        rfq_sno: row.rfq_sno ?? null,
        rfq_response_sno: row.rfq_response_sno ?? null,
        // the org it was raised (and its approval workflow looked up) under
        com_sno: row.com_sno ?? undefined,
        div_sno: row.div_sno ?? undefined,
        brn_sno: row.brn_sno ?? undefined,
        dept_sno: row.dept_sno ?? undefined,
      } as Quotation;
    });
  }, [quotationsRaw]);

  // The org a quotation / RFQ for this PR is raised under - and so whose Purchase Order approval workflow applies:
  //  1. the billing org confirmed in Step 1 (it can differ from the PR's own);
  //  2. else, the org this PR's existing quotations were already raised under. Step 1's choice lives in page memory
  //     only, so after a reload (or on a later visit, when Step 1 is skipped) it is recovered from them - otherwise a
  //     second quotation would fall back to the PR's original org and be approved under a different workflow;
  //  3. else the PR's own org.
  const quotedScope = useMemo(() => {
    const q = existingQuotations.find(x => x.com_sno && x.div_sno && x.brn_sno && x.dept_sno);
    return q ? { com_sno: q.com_sno, div_sno: q.div_sno, brn_sno: q.brn_sno, dept_sno: q.dept_sno } : null;
  }, [existingQuotations]);

  const billingFor = (pr?: PRRecord | null) => {
    if (confirmedData?.billing_com_sno) {
      return {
        com_sno: confirmedData.billing_com_sno,
        div_sno: confirmedData.billing_div_sno ?? pr?.div_sno,
        brn_sno: confirmedData.billing_brn_sno ?? pr?.brn_sno,
        dept_sno: confirmedData.billing_dept_sno ?? pr?.dept_sno,
      };
    }
    return quotedScope ?? { com_sno: pr?.com_sno, div_sno: pr?.div_sno, brn_sno: pr?.brn_sno, dept_sno: pr?.dept_sno };
  };

  // Purchase Order approval workflow for that scope. Without one the quotation can never be saved
  // (sp_nt_CreateSupplierQuotation, error 52112) and an RFQ can never be taken as final. status null = unknown
  // (loading, or the check could not run) - that never blocks; the server enforces the rule too.
  // Only checked once Step 2 (where Quote / RFQ live) is open: before that, Step 1's own Confirm & Save button runs the
  // same check on the billing org being picked - see POConfirmStep - so it is not asked twice. Until the quotations have
  // arrived we do not know their org yet, so nothing is checked (and nothing flashes).
  const { status: poWorkflow, setStatus: setPoWorkflow } = usePoWorkflowCheck(
    selectedPR && isStep2Unlocked && (!!confirmedData || quotationsRaw != null) ? billingFor(selectedPR) : null,
  );

  // Sync PO confirmation data from fetch result
  useEffect(() => {
    if (!poConfirmRaw) return;
    const data = (poConfirmRaw as any)?.decrypted?.data ?? (poConfirmRaw as any)?.data ?? null;
    if (data?.pr_basic_sno) {
      setConfirmedData(data);
      setEditingConfirm(false);
    } else {
      setConfirmedData(null);
    }
  }, [poConfirmRaw]);

  // ── Real-time: PR split updates on the sidebar ─────────────────────────────
  // Join the purchase-team room and update the per-PR split badge live whenever
  // anyone (this user or a teammate) creates a split group.
  useEffect(() => {
    socket.emit(SOCKET_JOIN_PURCHASE_TEAM);

    // The broadcast payload is the approved-PR list queried WITHOUT any user's
    // org scope, which the scoped procedure turns into an empty list — applying
    // it blanked the sidebar until a manual refresh. Treat the event as a signal
    // only and re-fetch this user's own scoped list instead.
    const onSplitUpdated = () => {
      setPrRefreshKey(k => k + 1);
    };

    socket.on(SOCKET_PT_SPLIT_UPDATED, onSplitUpdated);

    return () => {
      socket.emit(SOCKET_LEAVE_PURCHASE_TEAM);
      socket.off(SOCKET_PT_SPLIT_UPDATED, onSplitUpdated);
    };
  }, []);

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleSelectPR = (pr: PRRecord) => {
    console.log('Selected PR:', pr);
    setSelectedPR(pr);
    setPOGroups([]);
    setConfirmedData(null);
    setEditingConfirm(false);
  };

  // ── Step 1: PO Confirmation ────────────────────────────────────────────────

  const handlePOConfirmed = (data: POConfirmationData) => {
    console.log(data)
    setConfirmedData(data);
    setEditingConfirm(false);
    toast.success('PO details confirmed. You can now select a supplier and add quotations.');
  };

  // ── Split group created immediately when user clicks "Create Split Group" ──

  const handleSplitGroupCreated = async (groupNo: number, items: POConfirmItem[]) => {
    if (!selectedPR?.pr_basic_sno) return;

    // Optimistic sidebar badge for the user performing the split (the socket
    // echo confirms it; this avoids waiting on the round-trip).
    const prSno = selectedPR.pr_basic_sno;
    setSplitInfo(prev => ({ ...prev, [prSno]: Math.max(prev[prSno] ?? 0, groupNo) }));

    try {
      await postSplitGroup(purchaseTeamSaveSplitGroup, {
        pr_basic_sno: selectedPR.pr_basic_sno,
        com_sno: selectedPR.com_sno,
        div_sno: selectedPR.div_sno,
        brn_sno: selectedPR.brn_sno,
        dept_sno: selectedPR.dept_sno,
        pr_no: selectedPR.pr_no,
        group_no: groupNo,
        items: items.map(i => ({
          pr_item_sno: i.pr_item_sno,
          prod_sno: i.prod_sno,
          prod_name: i.prod_name,
          qty: i.qty,
          unit: i.unit,
          unit_name: i.unit_name,
   
        })),
      }, { withCredentials: true });
      toast.success(`Split Group ${groupNo} saved`);
      // Call the (uncached) API to confirm the split count from the server.
      refreshSplitInfo(prSno);
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? 'Failed to save split group';
      if (msg.toLowerCase().includes('database error')) {
        toast.warning(`Group ${groupNo} recorded locally. SP may not be deployed yet.`);
      } else {
        toast.error(msg);
      }
    }
  };

  // ── Split ──────────────────────────────────────────────────────────────────

  // New checkbox-split flow updates confirmedData.items' split_group flags.
  // This drives `confirmedSplitGroups` → per-PO supplier/quotation panels below.
  const handleSplitChange = (updatedItems: POConfirmItem[]) => {
    setConfirmedData(prev => (prev ? { ...prev, items: updatedItems } : prev));
  };

  // ── Quotation handlers ────────────────────────────────────────────────────

  // True (and tells the buyer why) when no PO approval workflow exists for this scope: both "Add quotation" and "Send RFQ"
  // would otherwise lead nowhere.
  const blockedByMissingPoWorkflow = (): boolean => {
    if (!poWorkflow || poWorkflow.configured) return false;
    toast.error(poWorkflow.message ?? 'No Purchase Order approval workflow is configured for this PR.', { duration: 10000 });
    return true;
  };

  // splitGroup: undefined = main/all items, 0 = ungrouped items only, N = specific group N
  const handleOpenQuotation = (vendor: Vendor, splitGroup?: number) => {
    if (!selectedPR && poGroups.length === 0) { toast.error('Select a PR first'); return; }
    if (blockedByMissingPoWorkflow()) return;
    setEditingQuotation(null);
    setSelectedVendor(vendor);
    setQuotationSplitGroup(splitGroup);

    const prDisplayNo = selectedPR ? getPRDisplayNo(selectedPR) : '';
    const filteredCount = splitGroup !== undefined
      ? existingQuotations.filter(q => q.split_group === splitGroup).length
      : existingQuotations.length;
    setDefaultQuotationRefNo(`${prDisplayNo}-${filteredCount + 1}`);

    const toQuotItem = (it: POConfirmItem): QuotationItem => ({
      pr_item_sno: it.pr_item_sno,
      prod_sno: it.prod_sno,
      prod_name: it.prod_name,
      specification: it.specification,
      pr_no:it.pr_no,
      qty: it.qty,
      unit: it.unit,
      unit_name: it.unit_name,
      unit_price: 0, discount_pct: 0, tax_pct: 0,
      total_amount: 0, delivery_days: 0, remarks: '',
    });

    if (splitGroup !== undefined && confirmedData?.items?.length) {
      const groupItems = splitGroup === 0
        ? confirmedData.items.filter(it => !it.split_group)
        : confirmedData.items.filter(it => it.split_group === splitGroup);
      setQuotationItems(groupItems.map(toQuotItem));
    } else if (poGroups.length > 0) {
      const targetGroup = poGroups.find(
        g => g.vendorSno === (vendor.kyc_basic_info_sno ?? vendor.vendor_sno)
      ) ?? poGroups[0];
      setQuotationItems(targetGroup.items.map(it => ({
        pr_item_sno: it.pr_item_sno, prod_sno: it.prod_sno,
        prod_name: it.prod_name, specification: it.specification,
        qty: it.qty, unit: it.unit, unit_name: it.unit_name,
        unit_price: 0, discount_pct: 0, tax_pct: 0,
        total_amount: 0, delivery_days: 0, remarks: '',
      })));
    } else if (selectedPR) {
      if (confirmedData?.items?.length) {
        setQuotationItems(confirmedData.items.map(toQuotItem));
      } else {
        setQuotationItems(extractQuotationItems(selectedPR));
      }
    }

    setShowQuotationDialog(true);
  };

  const handleEditQuotation = (q: Quotation) => {
    const vendor = vendors.find(v => (v.kyc_basic_info_sno ?? v.vendor_sno) === q.vendor_sno)
      ?? ({ vendor_sno: q.vendor_sno, kyc_basic_info_sno: q.vendor_sno, company_name: q.vendor_name || q.company_name } as Vendor);
    setEditingQuotation(q);
    setSelectedVendor(vendor);
    setQuotationSplitGroup(q.split_group);
    setQuotationItems(q.items);
    setShowQuotationDialog(true);
  };

  // ── Request For Quotation ─────────────────────────────────────────────────

  // The lines the suppliers are asked to price: the whole confirmed PO, or one split group of it (same rule as "Quote").
  const rfqItemsFor = (splitGroup?: number): QuotationItem[] => {
    if (!selectedPR) return [];
    if (confirmedData?.items?.length) {
      if (splitGroup === undefined) return confirmedData.items.map(confirmItemToQuotationItem);
      const groupItems = splitGroup === 0
        ? confirmedData.items.filter(it => !it.split_group)
        : confirmedData.items.filter(it => it.split_group === splitGroup);
      return groupItems.map(confirmItemToQuotationItem);
    }
    return extractQuotationItems(selectedPR);
  };

  const handleOpenRfq = (picked: Vendor[], splitGroup?: number) => {
    if (!selectedPR) { toast.error('Select a PR first'); return; }
    if (picked.length === 0) { toast.error('Tick at least one supplier'); return; }
    if (blockedByMissingPoWorkflow()) return;
    const items = rfqItemsFor(splitGroup);
    if (items.length === 0) { toast.error('There are no items to request a quotation for'); return; }
    setRfqDialog({ vendors: picked, items, splitGroup });
  };

  const handleSendRfq = async (body: RfqSendBody): Promise<{ rfq_no: string; emails: RfqEmailResult[] }> => {
    if (!selectedPR?.pr_basic_sno) throw new Error('Select a PR first');
    const res: any = await postCreateRfq(purchaseTeamCreateRfq, {
      pr_basic_sno: selectedPR.pr_basic_sno,
      pr_no: getPRDisplayNo(selectedPR),
      ...(rfqDialog?.splitGroup !== undefined && { split_group: rfqDialog.splitGroup }),
      ...billingFor(selectedPR), // com / div / brn / dept the RFQ (and the quotation taken from it) is raised under
      response_due_date: body.response_due_date,
      notes: body.notes,
      vendor_snos: body.vendor_snos,
      items: body.items.map(i => ({
        pr_item_sno: i.pr_item_sno, prod_sno: i.prod_sno, specification: i.specification, qty: i.qty, unit: i.unit,
      })),
    }, { withCredentials: true });
    const data = res?.decrypted?.data ?? res?.data;
    setRfqRefreshKey(k => k + 1);
    return { rfq_no: data?.rfq_no, emails: data?.emails ?? [] };
  };

  const handleRfqTaken = () => {
    setQuotationsRefreshKey(k => k + 1);
    setRfqRefreshKey(k => k + 1);
  };

  // Resolves true once the quotation is saved, false when it was NOT (validation, or the server refused). The dialog
  // stays open on false so what the buyer typed is not lost and a failure cannot be mistaken for a success.
  const handleSubmitQuotation = async (form: QuotationFormState, items: QuotationItem[], file: File | null): Promise<boolean> => {
    if (!selectedPR && poGroups.length === 0) return false;
    if (!selectedVendor) return false;
    if (!form.quotation_ref_no.trim()) { toast.error('Quotation reference number required'); return false; }
    if (!form.valid_upto) { toast.error('Valid upto date required'); return false; }
    if (items.length === 0) { toast.error('Select at least one item for this quotation'); return false; }
    if (items.some(it => it.unit_price <= 0)) { toast.error('Enter unit price for all selected items'); return false; }
    const warrantyAmcError = items.map(warrantyAmcIssue).find(Boolean);
    if (warrantyAmcError) { toast.error(warrantyAmcError); return false; }
    if (Number(form.freight_charges) < 0 || Number(form.other_charges) < 0) { toast.error('Freight / other charges cannot be negative'); return false; }
    if ([form.freight_gst_pct, form.other_charges_gst_pct].some(p => Number(p) < 0 || Number(p) > 100)) { toast.error('Charges GST % must be between 0 and 100'); return false; }

    const prBasicSno = selectedPR?.pr_basic_sno ?? poGroups[0]?.sourcePRs[0];
    if (!prBasicSno) return false;

    const payload = {
      pr_basic_sno: prBasicSno,
      pr_no: selectedPR ? getPRDisplayNo(selectedPR) : undefined,
      vendor_sno: selectedVendor.kyc_basic_info_sno ?? selectedVendor.vendor_sno,
      ...billingFor(selectedPR), // com / div / brn / dept: the PO approval workflow is looked up for THIS org
      ...form,
      items,
      ...(quotationSplitGroup !== undefined && { split_group: quotationSplitGroup }),
      ...(poGroups.length > 0 && {
        source_pr_basic_snos: poGroups.flatMap(g => g.sourcePRs),
        po_group_id: poGroups[0]?.id,
      }),
    };

    const isEdit = !!editingQuotation?.sq_basic_sno;
    const url = isEdit ? purchaseTeamUpdateQuotation : purchaseTeamCreateQuotation;
    const body = isEdit ? { ...payload, sq_basic_sno: editingQuotation!.sq_basic_sno } : payload;

    try {
      if (file) {
        // Multipart: encrypted metadata in `_ep`, binary file appended raw.
        const fd = new FormData();
        fd.append('_ep', await encryptFormMeta(body));
        fd.append('quotation_file', file);
        await postQuotation(url, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
          withCredentials: true,
        });
      } else {
        await postQuotation(url, body, { withCredentials: true });
      }

      toast.success(isEdit ? 'Supplier quotation updated' : 'Supplier quotation created');
      setShowQuotationDialog(false);
      setQuotationsRefreshKey(k => k + 1);
      return true;
    } catch (err: any) {
      // Show what actually went wrong. (This used to turn any "Database error" into a "Quotation data recorded"
      // warning, which was untrue - nothing had been saved.)
      const msg = getErrorMessage(err, isEdit ? 'Failed to update quotation' : 'Failed to create quotation');
      toast.error(msg, { duration: 10000 });
      // The pre-flight could not tell us up front: show the same banner now.
      if (err?.response?.data?.code === 'NO_PO_WORKFLOW') setPoWorkflow({ configured: false, message: msg });
      return false;
    }
  };

  // QUOTATION-SELECTION: selecting a quotation moved to PO Approvals (stage flag can_select_quotation).
  // Kept for re-enabling the Purchase-side Select button later.
  // const handleSelectQuotation = async (q: Quotation) => {
  //   if (!q.sq_basic_sno) return;
  //   try {
  //     q.pr_no = selectedPR?.pr_no ?? q.pr_no; // ensure pr_no is sent for legacy quotations created without a PR context
  // 
  //     await postSelectQuotation(purchaseTeamSelectQuotation, { selectedQuotation: q }, { withCredentials: true });
  //     toast.success('Quotation selected');
  //     setQuotationsRefreshKey(k => k + 1);
  //   } catch (err: any) {
  //     toast.error(err?.response?.data?.error ?? 'Failed to select quotation');
  //   }
  // };

  const handleOpenCreatePO = async (q: Quotation) => {
    if (!q.sq_basic_sno) {
      toast.error('Save the quotation before generating a PO');
      return;
    }

    try {
      if (q.is_selected !== 'Y') {
        q.pr_no = selectedPR?.pr_no ?? q.pr_no; // ensure pr_no is sent for legacy quotations created without a PR context
        await postSelectQuotation(purchaseTeamSelectQuotation, { selectedQuotation: q }, { withCredentials: true });
        setQuotationsRefreshKey(k => k + 1);
      }
      setSelectedQuotation({ ...q, is_selected: 'Y' });
      setShowPOConfirm(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error ?? 'Failed to select quotation for PO');
    }
  };

  const handleClosePODialog = (open: boolean) => {
    setShowPOConfirm(open);
    if (!open) {
      setSelectedQuotation(null);
      setPOGroups([]);
    }
  };

  const handleCreatePO = async (poForm: POFormState) => {
    if (!selectedQuotation) throw new Error('No quotation selected');
    if (!poForm.required_date) { toast.error('Required date is needed'); throw new Error('Required date is needed'); }

    const basePR = selectedPR ?? (poGroups.length > 0
      ? prList.find(p => p.pr_basic_sno === poGroups[0].sourcePRs[0])
      : null);
    if (!basePR) { toast.error('No PR context found'); throw new Error('No PR context found'); }

    const billing = billingFor(basePR);
    const billingComSno = billing.com_sno;
    const billingDivSno = billing.div_sno;
    const billingBrnSno = billing.brn_sno;
    // The PO is saved under the billing org like the quotation was approved under it - department included. With no
    // billing org known (neither confirmed nor recovered from quotations) each PR keeps its own department.
    const billingDeptSno = confirmedData?.billing_com_sno || quotedScope ? billing.dept_sno : undefined;

    try {
      let createdPOResponse: unknown = null;

      if (poGroups.length > 1) {
        const splitResponses: unknown[] = [];
        let splitIdx = 1;
        for (const group of poGroups) {
          const groupPR = prList.find(p => p.pr_basic_sno === group.sourcePRs[0]) ?? basePR;
          const response = await postCreatePO(purchaseTeamCreatePO, {
            pr_basic_sno: groupPR.pr_basic_sno,
            sq_basic_sno: selectedQuotation.sq_basic_sno,
            vendor_sno: group.vendorSno ?? selectedQuotation.vendor_sno,
            com_sno: billingComSno,
            div_sno: billingDivSno,
            brn_sno: billingBrnSno,
            dept_sno: billingDeptSno ?? groupPR.dept_sno,
            budget_sno: groupPR.budget_sno,
            budget_code: groupPR.budget_code,
            priority_sno: groupPR.priority_sno,
            ...poForm,
            split_pr_no: `${getPRDisplayNo(groupPR)}/${splitIdx}`,
            items: selectedQuotation.items.filter(qi =>
              group.items.some(gi => gi.pr_item_sno === qi.pr_item_sno || gi.prod_name === qi.prod_name)
            ),
          }, { withCredentials: true });
          splitResponses.push(response);
          splitIdx++;
        }
        createdPOResponse = splitResponses;
        toast.success(`${poGroups.length} PO(s) created from split groups!`);
      } else {
        createdPOResponse = await postCreatePO(purchaseTeamCreatePO, {
          pr_basic_sno: basePR.pr_basic_sno,
          sq_basic_sno: selectedQuotation.sq_basic_sno,
          vendor_sno: selectedQuotation.vendor_sno,
          com_sno: billingComSno,
          div_sno: billingDivSno,
          brn_sno: billingBrnSno,
          dept_sno: billingDeptSno ?? basePR.dept_sno,
          budget_sno: basePR.budget_sno,
          budget_code: basePR.budget_code,
          priority_sno: basePR.priority_sno,
          ...poForm,
          items: selectedQuotation.items,
        }, { withCredentials: true });
        toast.success('Purchase Order created successfully!');
      }

      // Keep dialog open so user can download the PDF; refresh PR list in background
      setPrRefreshKey(k => k + 1);
      return createdPOResponse;
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? 'Failed to create PO';
      if (msg.toLowerCase().includes('database error')) {
        toast.warning('PO data prepared. SP may not be deployed yet.');
      } else {
        toast.error(msg);
      }
      throw err;
    }
  };

  // ── Confirmed split groups (derived from confirmedData items) ────────────
  const confirmedSplitGroups = useMemo(() => {
    if (!confirmedData?.items?.length) return [];
    const map = new Map<number, POConfirmItem[]>();
    confirmedData.items.forEach(item => {
      if (item.split_group) {
        if (!map.has(item.split_group)) map.set(item.split_group, []);
        map.get(item.split_group)!.push(item);
      }
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([groupNum, items]) => ({ groupNum, items }));
  }, [confirmedData]);

  // Seed the sidebar split badge for the active PR from its persisted groups so
  // the count survives a reload (the real-time event keeps it fresh after that).
  useEffect(() => {
    if (!selectedPR?.pr_basic_sno || confirmedSplitGroups.length === 0) return;
    const prSno = selectedPR.pr_basic_sno;
    const maxGroup = confirmedSplitGroups[confirmedSplitGroups.length - 1].groupNum;
    setSplitInfo(prev => (
      (prev[prSno] ?? 0) >= maxGroup ? prev : { ...prev, [prSno]: maxGroup }
    ));
  }, [confirmedSplitGroups, selectedPR]);

  // ── Whether Step 2 (supplier/quotation) is unlocked ───────────────────────
  // (quotationAlreadySubmitted / isStep2Unlocked are defined above, next to the PO workflow check that uses them.)

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════

  return (
    <>
    <SidebarDetailLayout
      sidebarTitle="Purchase Team"
      sidebarCount={prList.length}
      sidebarCountLabel="PR"
      sidebarCountQualifier="approved"
      listItems={(closeSheet) => (
        <PRListSidebar
          prList={prList}
          loading={loadingPR}
          selectedPR={selectedPR}
          onSelectPR={(pr) => { handleSelectPR(pr); closeSheet(); }}
          onRefresh={() => { setPrRefreshKey(k => k + 1); setVendorRefreshKey(k => k + 1); }}
          splitInfo={splitInfo}
        />
      )}
      hasSelection={!!selectedPR}
      emptyContent={
        <DetailEmptyState
          icon={ClipboardCheck}
          title="Select a purchase requisition"
          description="Choose a PR from the list to confirm PO details, assign suppliers and manage quotations."
        />
      }
      mobileListLabel="PR list"
      mobileSelectionTitle={selectedPR ? getPRDisplayNo(selectedPR) : undefined}
      detailContent={selectedPR ? (
            <div className="@container px-3 py-4 space-y-4 sm:px-5 lg:px-6">

              <DetailHero
                icon={ClipboardCheck}
                eyebrow="Purchase team"
                title={getPRDisplayNo(selectedPR)}
                subtitle={selectedPR.purpose || selectedPR.com_name}
                badges={
                  <>
                    <StatusPill tone="success">Approved</StatusPill>
                    {selectedPR.dept_name && <StatusPill tone="neutral">{selectedPR.dept_name}</StatusPill>}
                    {isStep2Unlocked && <StatusPill tone="info">Step 2 · Supplier &amp; quotation</StatusPill>}
                  </>
                }
              />

              {/* ── Step indicator ───────────────────────────────────────── */}
              <div className="flex items-center gap-3 text-xs">
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-medium
                  ${isStep2Unlocked
                    ? 'bg-green-50 border-green-200 text-green-700'
                    : 'bg-primary/10 border-primary/20 text-primary'
                  }`}>
                  <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold
                    ${isStep2Unlocked ? 'bg-green-500 text-white' : 'bg-primary text-primary-foreground'}`}>
                    {isStep2Unlocked ? '✓' : '1'}
                  </span>
                  Confirm PO Details
                </div>
                <div className="h-px w-6 bg-border" />
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-medium
                  ${isStep2Unlocked
                    ? 'bg-primary/10 border-primary/20 text-primary'
                    : 'bg-muted/40 border-border text-muted-foreground/70'
                  }`}>
                  <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold
                    ${isStep2Unlocked ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                    2
                  </span>
                  Supplier &amp; Quotation
                </div>
              </div>

              {/* ── No PO approval workflow for this scope: quotations / RFQs cannot be raised ── */}
              {/* Before step 1 is confirmed, its Confirm & Save button carries the same message. */}
              {isStep2Unlocked && poWorkflow && !poWorkflow.configured && (
                <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0 text-destructive" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-destructive">Quotations and RFQs are blocked for this PR</p>
                    <p className="text-muted-foreground">{poWorkflow.message}</p>
                  </div>
                </div>
              )}

              {/* ── Special Agreement suppliers (only for lines an approved agreement covers) ── */}
              {!quotationAlreadySubmitted && canCreate("PurchaseTeamPage") && (
                <SpecialAgreementPanel
                  key={`sa-${selectedPR.pr_basic_sno}-${selectedPR.pr_no ?? ''}`}
                  selectedPR={selectedPR}
                  onApplied={() => { setSelectedPR(null); setConfirmedData(null); setPrRefreshKey(k => k + 1); }}
                />
              )}

              {/* ── Section 1: PO Confirmation ───────────────────────────── */}
              {/* Once a quotation is submitted, Step 1 is locked: show only the
                  read-only summary (when available) and jump straight to Step 2. */}
              {(!quotationAlreadySubmitted || !!confirmedData) && (
                <POConfirmStep
                  key={`${selectedPR.pr_basic_sno}-${selectedPR.pr_no ?? selectedPR.pr_id ?? ''}`}
                  selectedPR={selectedPR}
                  onConfirmed={handlePOConfirmed}
                  onSplitGroupCreated={handleSplitGroupCreated}
                  saving={savingConfirm}
                  confirmedData={editingConfirm && !quotationAlreadySubmitted ? null : confirmedData}
                  onEditConfirm={quotationAlreadySubmitted ? undefined : () => setEditingConfirm(true)}
                />
              )}

              {/* ── Sections below are locked until Step 1 is saved ──────── */}
              {!isStep2Unlocked && (
                <div className="rounded-lg border border-dashed border-border bg-muted/40/60 p-6 text-center text-sm text-muted-foreground/70">
                  Complete Step 1 to unlock supplier selection and quotation management.
                </div>
              )}

              {isStep2Unlocked && (
                <>
                  {/* ── Section 2: Split PR ───────────────────────────────── */}
                  {/* <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Scissors size={16} className="text-primary" />
                        Split PR into Multiple POs
                        <span className="text-xs font-normal text-muted-foreground/70">(optional)</span>
                        {confirmedSplitGroups.length > 0 && (
                          <Badge className="text-xs bg-green-100 text-green-700 border-green-200 ml-1">
                            {confirmedSplitGroups.length} split PO(s)
                          </Badge>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <SplitPRTab
                        prNo={getPRDisplayNo(selectedPR)}
                        items={confirmedData?.items ?? []}
                        onItemsChange={handleSplitChange}
                        onGroupPersist={handleSplitGroupCreated}
                      />
                    </CardContent>
                  </Card> */}

                  {/* ── Section 3: Supplier & Quotation ───────────────────── */}
                  <QuotationsTab
                    selectedPR={selectedPR}
                    vendors={vendors}
                    loadingVendors={loadingVendors}
                    existingQuotations={existingQuotations}
                    loadingQuotations={loadingQuotations}
                    onOpenQuotation={canCreate("PurchaseTeamPage") ? handleOpenQuotation : undefined}
                    onEditQuotation={canEdit("PurchaseTeamPage") || canCreate("PurchaseTeamPage") ? handleEditQuotation : undefined}
                    /* QUOTATION-SELECTION (now done at PO Approvals via the stage's can_select_quotation flag):
                        re-enable to let Purchase pick the quotation again.
                    onSelectQuotation={handleSelectQuotation}
                    */
                    onCreatePO={canCreate("PurchaseTeamPage") || canEdit("PurchaseTeamPage") ? handleOpenCreatePO : undefined}
                    onCompare={() => setShowCompareDialog(true)}
                    onRefreshQuotations={() => setQuotationsRefreshKey(k => k + 1)}
                    poGroups={poGroups}
                    confirmedSplitGroups={confirmedSplitGroups}
                    mainPOItems={(confirmedData?.items ?? []).filter(i => !i.split_group)}
                    onSendRfq={canCreate("PurchaseTeamPage") ? handleOpenRfq : undefined}
                    rfqContacts={rfqContacts}
                    rfqPanel={(rfqs.length > 0 || loadingRfqs || canCreate("PurchaseTeamPage")) ? (
                      <RfqPanel
                        rfqs={rfqs}
                        loading={loadingRfqs}
                        onRefresh={() => setRfqRefreshKey(k => k + 1)}
                        canAct={canCreate("PurchaseTeamPage") || canEdit("PurchaseTeamPage")}
                        onViewResponses={(rfq, supplier) => setRfqResponseTarget({ rfq, supplier })}
                      />
                    ) : undefined}
                  />
                </>
              )}

            </div>
      ) : null}
    />

      {/* Dialogs rendered outside layout so they aren't clipped */}
      <QuotationDialog
        open={showQuotationDialog}
        onOpenChange={setShowQuotationDialog}
        quotationItems={quotationItems}
        defaultQuotationRefNo={defaultQuotationRefNo}
        vendor={selectedVendor}
        editing={editingQuotation}
        comSno={billingFor(selectedPR).com_sno}
        onSubmit={handleSubmitQuotation}
      />

      <RfqSendDialog
        open={!!rfqDialog}
        onOpenChange={(o) => { if (!o) setRfqDialog(null); }}
        prLabel={selectedPR ? getPRDisplayNo(selectedPR) : ''}
        groupLabel={rfqDialog?.splitGroup === undefined ? undefined : rfqDialog.splitGroup === 0 ? 'Main PO' : `Group ${rfqDialog.splitGroup}`}
        vendors={rfqDialog?.vendors ?? []}
        contacts={rfqContacts}
        items={rfqDialog?.items ?? []}
        onSend={handleSendRfq}
      />

      <RfqResponseDialog
        open={!!rfqResponseTarget}
        onOpenChange={(o) => { if (!o) setRfqResponseTarget(null); }}
        rfq={rfqResponseTarget?.rfq ?? null}
        supplier={rfqResponseTarget?.supplier ?? null}
        canTake={canCreate("PurchaseTeamPage")}
        onTaken={handleRfqTaken}
      />

      <CompareDialog
        open={showCompareDialog}
        onOpenChange={setShowCompareDialog}
        quotations={existingQuotations}
        selectedPR={selectedPR}
        /* QUOTATION-SELECTION (see above): onSelectQuotation={handleSelectQuotation} */
      />

      <CreatePODialog
        open={showPOConfirm}
        onOpenChange={handleClosePODialog}
        selectedPR={selectedPR}
        selectedQuotation={selectedQuotation}
        onCreatePO={handleCreatePO}
        poScope={billingFor(selectedPR)}
      />
    </>
  );
};

export default PurchaseTeamPage;
