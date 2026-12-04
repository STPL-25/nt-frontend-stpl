/**
 * Merge / split / child POs against an approved PO - staff side (grn-service /api/grn/poFamily, sql/102).
 * The supplier portal's side is in Services/SupplierService/supplierApi.ts.
 */
import { GRN_SERVICE_BASE } from './base';

const base = `${GRN_SERVICE_BASE}/api/grn/poFamily`;

/** Approved ordinary POs with their lines (ordered / received / pending) and how they are linked; scoped to the user's org. */
export const poFamilyList = (params: { includeReceived?: boolean } = {}) =>
  `${base}/pos${params.includeReceived ? '?include_received=1' : ''}`;
export const poFamilyGet = (po_basic_sno: number) => `${base}/family/${po_basic_sno}`;
export const poFamilyMerge = `${base}/merge`;
export const poFamilyUnmerge = `${base}/unmerge`;
export const poFamilySplit = `${base}/split`;
export const poFamilyCreateChild = `${base}/child`;
/** Child POs asked for by suppliers; ?mine=1 = waiting for the logged-in approver. */
export const poFamilyChildRequests = (params: { mine?: boolean; status?: string } = {}) => {
  const q = new URLSearchParams();
  if (params.mine) q.set('mine', '1');
  if (params.status) q.set('status', params.status);
  return `${base}/childRequests?${q.toString()}`;
};
export const poFamilyDecideChildRequest = `${base}/decideChildRequest`;
