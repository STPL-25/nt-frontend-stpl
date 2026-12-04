const baseUrl = import.meta.env.VITE_API_URL || "";

// Auth / Sign-in / Sign-up
export const apiLogUser  = baseUrl + "/api/secure/log_user";
export const apiSignUp   = baseUrl + "/api/secure/sign_up";
export const apiGetAllUsersSignUp = baseUrl + "/api/secure/get_all_users_sign_up";
export const apiUserHomeOrg       = baseUrl + "/api/secure/home_org";

// Auth / Sidebar
// DEPRECATED — replaced by the nt_user_permissions_json backed route below.
// export const apiFetchSidebarData = baseUrl + "/api/user_approval/get_user_screens_and_permisssions/";
// export const apiFetchSidebarDataByEcno = (ecno: string) =>
//   `${baseUrl}/api/user_approval/get_user_screens_and_permisssions/${ecno}`;
export const apiFetchSidebarData = baseUrl + "/api/user_approval/get_user_screens_and_permisssions_json/";
export const apiFetchSidebarDataByEcno = (ecno: string) =>
  `${baseUrl}/api/user_approval/get_user_screens_and_permisssions_json/${ecno}`;

// Dashboard (first sidebar item): organisation + who has access to it. One call, six result sets.
export const apiOrgDashboard = baseUrl + "/api/org_dashboard/overview";
// Dashboard "Business overview" tab: stock, assets, PR/PO, gate entries, GRN, payments, budget, expenses - scoped to the caller's own org access.
export const apiBusinessDashboard = baseUrl + "/api/org_dashboard/business";

// Hierarchy
export const apiGetHierarchyDetails = baseUrl + "/api/user_approval/get_hierachy_com_details";
// Every department of every company, not narrowed to the caller's own access (Role Permissions screen only).
export const apiGetAllDepartments = baseUrl + "/api/user_approval/get_all_departments";

// User Approval
export const apiGetScreensWithGroups  = baseUrl + "/api/user_approval/get_screens_with_groups";
export const apiGetPermissionDetails  = baseUrl + "/api/user_approval/get_permission_details";

// DEPRECATED — replaced by the JSON-column based endpoints below.
// export const apiSaveUserPermissions   = baseUrl + "/api/user_approval/save_user_permissions";
// export const getUserPermissions = (ecno: string) =>
//   `${baseUrl}/api/user_approval/get_user_permissions/${ecno}`;

// nt_user_permissions_json — hierarchy + screens/permissions stored as JSON columns
export const apiSaveUserPermissionsJson   = baseUrl + "/api/user_approval/save_user_permissions_json";
export const apiUpdateUserPermissionsJson = baseUrl + "/api/user_approval/update_user_permissions_json";
export const apiDeleteUserPermissionsJson = baseUrl + "/api/user_approval/delete_user_permissions_json";
export const getUserPermissionsJson = (userId: string) =>
  `${baseUrl}/api/user_approval/get_user_permissions_json/${userId}`;

// KYC
export const apiGetAllKycDatas = baseUrl + "/api/kyc/get_all_kycs";
export const apiPostKycData = baseUrl + "/api/kyc/create_kyc_records";
export const apiGetKycPendingApprovals = baseUrl + "/api/kyc/get_pending_approvals";
export const apiKycApproveAction = baseUrl + "/api/kyc/approve_kyc";
export const apiGetGSTNDetails = baseUrl + "/api/kyc/Get_GSTN_Details";
export const apiGetKycOrgMappings = (kycId: number | string) => baseUrl + `/api/kyc/get_kyc_org_mappings/${kycId}`;
// Supplier Status — every supplier with its approval status (approved / pending / rejected),
// and one supplier's full approval trail. `source` is "KYC" or "SERVICE_KYC".
export const apiGetSupplierStatusList = baseUrl + "/api/kyc/supplier_status";
export const apiGetSupplierStatusTimeline = (source: string, id: number | string) =>
  `${baseUrl}/api/kyc/supplier_status/${source}/${id}`;
// Everything entered for a supplier (addresses, banks, contacts, documents, verifications).
export const apiGetSupplierFullDetails = (source: string, id: number | string) =>
  `${baseUrl}/api/kyc/supplier_details/${source}/${id}`;

// KYC Change Approvals: a supplier's change to its own KYC (made on the /Supplier portal) waiting for the approval stages.
export const apiGetKycChangeRequests = baseUrl + "/api/kyc/change_requests";
export const apiActKycChangeRequest = baseUrl + "/api/kyc/change_requests/act";

// Public Supplier KYC — anonymous self-service submission at /supplier_kyc,
// no staff session required (see backend-stpl/src/Kyc/routes/PublicKyc.routes.js)
export const apiPublicKycMasterOptions = baseUrl + "/api/public_kyc/master_options";
export const apiPublicKycCreate        = baseUrl + "/api/public_kyc/create_kyc_records";
export const apiPublicKycGetGSTNDetails = baseUrl + "/api/public_kyc/Get_GSTN_Details";
// A rejected supplier KYC is corrected through a private e-mailed link (backend sql/155) - the token travels in the body, never in the URL.
export const apiPublicKycResubmitOpen = baseUrl + "/api/public_kyc/resubmit/open";
export const apiPublicKycResubmitSave = baseUrl + "/api/public_kyc/resubmit/save";
// Staff: send the supplier a new correction link / see the state of the last one.
export const apiKycResubmitSend = baseUrl + "/api/kyc/resubmit/send";
export const apiKycResubmitStatus = (kycId: number | string) => baseUrl + `/api/kyc/resubmit/status/${kycId}`;

// Supplier onboarding links (backend sql/164): staff choose the companies and send a supplier a private link; /supplier_onboarding opens it.
// The public call carries the link's encrypted token in the body - never in the URL.
export const apiPublicOnboardingOpen = baseUrl + "/api/public_kyc/onboarding/open";
export const apiOnboardingLinks = baseUrl + "/api/kyc/onboarding/links";
export const apiOnboardingSend = baseUrl + "/api/kyc/onboarding/send";
export const apiOnboardingResend = baseUrl + "/api/kyc/onboarding/resend";
export const apiOnboardingRevoke = baseUrl + "/api/kyc/onboarding/revoke";

// Common Masters
export const apiFetchCommonMaster = baseUrl + "/api/common_master/";
export const getAllRequiredMasterForOptions = baseUrl + "/api/common_master/getRequiredMasterForOptions";
// Keyword search for product pickers: returns only the matching products (max 50) instead of the whole list.
export const apiSearchProductOptions = baseUrl + "/api/common_master/searchProductOptions";
// Keyword search for the Product form's HSN picker (HSN master, ~21.7 thousand codes): returns only the matching codes (max 50).
export const apiSearchHsnOptions = baseUrl + "/api/common_master/searchHsnOptions";
export const apiPostCommonMaster   = (master: string) => `${baseUrl}/api/common_master/${master}`;
export const apiUpdateCommonMaster = (master: string, id: string | number) => `${baseUrl}/api/common_master/${master}/${id}`;
export const apiDeleteCommonMaster = (master: string, id: string | number) => `${baseUrl}/api/common_master/${master}/${id}`;

// Common Basic Details (hierarchy + employee)
export const apiCommonBasicDetails = baseUrl + "/api/common_basic_details";
export const apiGetEmployee = baseUrl + "/api/common_basic_details/getEmployee";
export const apiGetSignEmployee = baseUrl + "/api/common_basic_details/getSignUpEmployee";

// Non-Staff User Management (admin-side — staff JWT). Login/reset-password/
// my-approvals for the portal itself go through Services/NonStaffService,
// a dedicated axios instance mirroring SupplierService (crypto-exempt at
// the gateway, not the internal app's session-cookie auth).
export const apiNonStaffCreate = baseUrl + "/api/nonstaff/create";
export const apiNonStaffList   = baseUrl + "/api/nonstaff/list";
export const apiGetUsersInScope = baseUrl + "/api/user_approval/get_users_in_scope";

// Notifications
export const apiGetNotifications = baseUrl + "/api/notifications";
export const apiMarkNotificationRead = (id: string) => `${baseUrl}/api/notifications/${id}/read`;
export const apiMarkAllNotificationsRead = baseUrl + "/api/notifications/read-all";
export const apiRemoveNotification = (id: string) => `${baseUrl}/api/notifications/${id}`;
export const apiClearReadNotifications = baseUrl + "/api/notifications/read";
// Browser alerts (Web Push) - notification-service /api/notifications/push/*
export const apiPushPublicKey   = baseUrl + "/api/notifications/push/public-key";
export const apiPushSubscribe   = baseUrl + "/api/notifications/push/subscribe";
export const apiPushUnsubscribe = baseUrl + "/api/notifications/push/unsubscribe";
export const apiPushTest        = baseUrl + "/api/notifications/push/test";
// Scheduled notifications (Notification Schedules screen) - notification-service /api/notifications/schedules/*
export const apiNotificationSchedules       = baseUrl + "/api/notifications/schedules";
export const apiNotificationScheduleLookups = baseUrl + "/api/notifications/schedules/lookups";
export const apiNotificationSchedule        = (id: number) => `${baseUrl}/api/notifications/schedules/${id}`;
export const apiNotificationScheduleActive  = (id: number) => `${baseUrl}/api/notifications/schedules/${id}/active`;
export const apiNotificationScheduleTest    = (id: number) => `${baseUrl}/api/notifications/schedules/${id}/test`;

// Master Items (legacy)
export const apiGetMasterItems = baseUrl + "/api/MasterItems";

// Workflow Approval — approval_workflow_master
export const apiSaveFullWorkflow    = baseUrl + "/api/workflow_approval/saveFullWorkflow";
export const apiGetWorkflows        = baseUrl + "/api/workflow_approval/getWorkflows";
export const apiGetEntityTypes      = baseUrl + "/api/workflow_approval/getEntityTypes";
// Which values a stage condition can test for a kind of workflow (field registry, sql/99) — pass ?entity_type=
export const apiGetConditionFields  = baseUrl + "/api/workflow_approval/getConditionFields";
// Approval routing (sql/124): request variant -> approval type (entity_type) matrix
export const apiGetApprovalRoutes   = baseUrl + "/api/workflow_approval/getApprovalRoutes";
export const apiSaveApprovalRoute   = baseUrl + "/api/workflow_approval/saveApprovalRoute";
export const apiSaveApprovalModule  = baseUrl + "/api/workflow_approval/saveApprovalModule";
export const apiSaveApprovalVariant = baseUrl + "/api/workflow_approval/saveApprovalVariant";
export const apiCreateApprovalVariantEntity = baseUrl + "/api/workflow_approval/createApprovalVariantEntity";
export const apiUpdateWorkflow      = baseUrl + "/api/workflow_approval/updateWorkflow";
export const apiGetWorkflowByEntity = (entityType: string) =>
  `${baseUrl}/api/workflow_approval/getWorkflowByEntity/${entityType}`;

// Workflow Approval — workflow_types
export const apiSaveWorkflowType    = baseUrl + "/api/workflow_approval/saveWorkflowType";
export const apiGetWorkflowTypes    = (workflowId: number) =>
  `${baseUrl}/api/workflow_approval/getWorkflowTypes/${workflowId}`;
export const apiUpdateWorkflowType  = baseUrl + "/api/workflow_approval/updateWorkflowType";

// Workflow Approval — workflow_stage
export const apiSaveWorkflowStage   = baseUrl + "/api/workflow_approval/saveWorkflowStage";
export const apiGetWorkflowStages   = (workflowTypesId: number) =>
  `${baseUrl}/api/workflow_approval/getWorkflowStages/${workflowTypesId}`;
export const apiUpdateWorkflowStage = baseUrl + "/api/workflow_approval/updateWorkflowStage";

// Workflow Approval — soft deletes (rows go is_active='N', history is kept)
export const apiDeleteWorkflow      = baseUrl + "/api/workflow_approval/deleteWorkflow";
export const apiDeleteWorkflowType  = baseUrl + "/api/workflow_approval/deleteWorkflowType";
export const apiDeleteWorkflowStage = baseUrl + "/api/workflow_approval/deleteWorkflowStage";

// Legacy (keep for backward compat)
export const createWorkFlowApproval = apiSaveFullWorkflow;
export const getWorkflows           = apiGetWorkflows;
export const getWorkflowByEntity    = apiGetWorkflowByEntity;

// Terms & Conditions Master — scoped by Company/Division/Branch/Department,
// consumed by PO creation to prefill the terms_conditions textarea.
export const apiGetTermsConditions    = baseUrl + "/api/terms_conditions/getTermsConditions";
export const apiCreateTermsConditions = baseUrl + "/api/terms_conditions/createTermsConditions";
export const apiUpdateTermsConditions = baseUrl + "/api/terms_conditions/updateTermsConditions";
export const apiDeleteTermsConditions = baseUrl + "/api/terms_conditions/deleteTermsConditions";
export const apiGetTermsConditionsForScope = (
  com_sno: number | string, div_sno: number | string, brn_sno: number | string, dept_sno: number | string
) => `${baseUrl}/api/terms_conditions/getTermsConditionsForScope?com_sno=${com_sno}&div_sno=${div_sno}&brn_sno=${brn_sno}&dept_sno=${dept_sno}`;
export const apiGetDefaultTermsConditions = (
  com_sno: number | string, div_sno: number | string, brn_sno: number | string, dept_sno: number | string
) => `${baseUrl}/api/terms_conditions/getDefaultTermsConditions?com_sno=${com_sno}&div_sno=${div_sno}&brn_sno=${brn_sno}&dept_sno=${dept_sno}`;

// Product Stock Level Master — per-product Min Qty/Max Qty/Reorder Level
// policy, scoped by Company/Division/Branch OR by a Warehouse Location.
// Reference-only integration into the Inventory Stock page (grn-service
// already returns master_min_qty/master_max_qty/master_reorder_level on
// getItems — see grn-service/sql/29_inventory_stock_level_reference.sql).
export const apiGetProductStockLevels    = baseUrl + "/api/product_stock_level/getProductStockLevels";
export const apiCreateProductStockLevel  = baseUrl + "/api/product_stock_level/createProductStockLevel";
export const apiUpdateProductStockLevel  = baseUrl + "/api/product_stock_level/updateProductStockLevel";
export const apiDeleteProductStockLevel  = baseUrl + "/api/product_stock_level/deleteProductStockLevel";

// Purchase Requisition — DB
export const createPrRecord = baseUrl + "/api/pr/createPrRecords";
export const getPrRecords = baseUrl + "/api/pr/getPrRecords";
// Org scopes (com/div/brn/dept) a requisition can be raised for — they have an approval workflow. ?variant=NORMAL|VENDOR_DRIVEN
export const apiGetPrWorkflowDepartments = baseUrl + "/api/pr/getWorkflowDepartments";
export const prApproveAction = baseUrl + "/api/pr/approvePr";
// Conditional approval (sql/99): path, what the caller may do, forward / send-back targets, action log
export const getPrApprovalContext = baseUrl + "/api/pr/getApprovalContext";

// Purchase Order — Approval
export const getPoRecords = baseUrl + "/api/po/getPoRecords";
export const poApproveAction = baseUrl + "/api/po/approvePo";

// PR Tracking — requester-facing real-time status of the full PR journey
export const prTrackingGetMine = baseUrl + "/api/pr_tracking/getMyTracking";
export const prTrackingCanViewOrg = baseUrl + "/api/pr_tracking/canViewOrgTracking";
export const prTrackingGetOrg = baseUrl + "/api/pr_tracking/getOrgTracking";
export const prTrackingGetTimeline = (pr_no: string) =>
  `${baseUrl}/api/pr_tracking/getTimeline/${encodeURIComponent(pr_no)}`;


// Invoice — DB (grn-service)
export const createInvoice = baseUrl + "/api/invoice/createInvoice";
export const linkInvoiceToPO = baseUrl + "/api/invoice/linkInvoiceToPO";
export const verifyInvoiceDelivery = baseUrl + "/api/invoice/verifyInvoiceDelivery";
export const allocateInvoice = baseUrl + "/api/invoice/allocateInvoice";
export const matchInvoice = baseUrl + "/api/invoice/matchInvoice";
export const getInvoicesByPO = (po_basic_sno: number | string) => `${baseUrl}/api/invoice/getInvoicesByPO/${po_basic_sno}`;
export const getAllInvoices = baseUrl + "/api/invoice/getAllInvoices";
export const getPendingInvoiceMatches = baseUrl + "/api/invoice/getPendingMatches";
export const getPoItemsForAllocation = (po_basic_sno: number | string) => `${baseUrl}/api/invoice/getPoItemsForAllocation/${po_basic_sno}`;
export const getVendorDrivenBillableChildPOs = baseUrl + "/api/invoice/getVendorDrivenBillableChildPOs";
export const consolidateVendorDrivenBills = baseUrl + "/api/invoice/consolidateVendorDrivenBills";
export const getVendorBillConsolidations = baseUrl + "/api/invoice/getVendorBillConsolidations";

// Payment — DB (grn-service)
export const getPayableBills = baseUrl + "/api/payment/getPayableBills";
export const createPayment = baseUrl + "/api/payment/createPayment";
export const getPaymentHistory = baseUrl + "/api/payment/getPaymentHistory";

// Purchase Requisition — Draft (Redis, per-user)
export const prSaveDraft = baseUrl + "/api/pr/saveDraft";
export const prGetDrafts = baseUrl + "/api/pr/getDrafts";
export const prGetDraft = (draftId: string) => `${baseUrl}/api/pr/getDraft/${draftId}`;
export const prUpdateDraft = (draftId: string) => `${baseUrl}/api/pr/updateDraft/${draftId}`;
export const prDeleteDraft = (draftId: string) => `${baseUrl}/api/pr/deleteDraft/${draftId}`;
export const prSubmitDraft = (draftId: string) => `${baseUrl}/api/pr/submitDraft/${draftId}`;

// Store Purchase Order — DB-persisted POs
export const storePOCreate = baseUrl + "/api/store_po/createStorePO";
export const storePOGetAll = baseUrl + "/api/store_po/getStorePOs";

// Store Purchase Order — Drafts (Redis, per-user)
export const storePOSaveDraft = baseUrl + "/api/store_po/savePODraft";
export const storePOGetDrafts = baseUrl + "/api/store_po/getPODrafts";
export const storePOGetDraft = (draftId: string) => `${baseUrl}/api/store_po/getPODraft/${draftId}`;
export const storePOUpdateDraft = (draftId: string) => `${baseUrl}/api/store_po/updatePODraft/${draftId}`;
export const storePODeleteDraft = (draftId: string) => `${baseUrl}/api/store_po/deletePODraft/${draftId}`;
export const storePOSubmitDraft = (draftId: string) => `${baseUrl}/api/store_po/submitPODraft/${draftId}`;

// Purchase Team — PR processing, supplier quotation, PO creation
export const purchaseTeamGetApprovedPRs = baseUrl + "/api/purchase_team/getApprovedPRs";
export const purchaseTeamGetVendors = baseUrl + "/api/purchase_team/getApprovedVendors";
export const purchaseTeamCreateQuotation = baseUrl + "/api/purchase_team/createSupplierQuotation";
export const purchaseTeamUpdateQuotation = baseUrl + "/api/purchase_team/updateSupplierQuotation";
export const purchaseTeamGetQuotations = (prBasicSno: number,pr_no: string) =>
  `${baseUrl}/api/purchase_team/getSupplierQuotations/${prBasicSno}/${pr_no}`;
export const purchaseTeamGetQuotationSupplyInfo = baseUrl + "/api/purchase_team/getQuotationSupplyInfo";
// Is a Purchase Order approval workflow configured for a company/division/branch/department? (quotation + RFQ need one)
export const purchaseTeamCheckPoWorkflow = baseUrl + "/api/purchase_team/checkPoWorkflow";
export const purchaseTeamSelectQuotation = baseUrl + "/api/purchase_team/selectQuotation";
export const purchaseTeamCreatePO = baseUrl + "/api/purchase_team/createPOFromQuotation";
export const purchaseTeamSendPOEmail = baseUrl + "/api/purchase_team/sendPOEmail";
export const purchaseTeamGetVendorBankDetails = (vendorSno: number | string) =>
  baseUrl + `/api/purchase_team/getVendorBankDetails/${vendorSno}`;
export const purchaseTeamUpdateItemQty = baseUrl + "/api/purchase_team/updateItemQuantity";
export const purchaseTeamSaveQuotationDraft = baseUrl + "/api/purchase_team/saveQuotationDraft";
export const purchaseTeamGetQuotationDrafts = baseUrl + "/api/purchase_team/getQuotationDrafts";
export const purchaseTeamDeleteQuotationDraft = (draftId: string) =>
  `${baseUrl}/api/purchase_team/deleteQuotationDraft/${draftId}`;

// Split groups
export const purchaseTeamSaveSplitGroup = baseUrl + "/api/purchase_team/saveSplitGroup";
export const purchaseTeamGetSplitGroups = (prBasicSno: number) =>
  `${baseUrl}/api/purchase_team/getSplitGroups/${prBasicSno}`;
export const purchaseTeamUpdateSplitGroupOrg = baseUrl + "/api/purchase_team/updateSplitGroupOrg";

// PO Confirmation (Step 1 before quotation)
export const purchaseTeamSavePOConfirmation = baseUrl + "/api/purchase_team/savePOConfirmation";
export const purchaseTeamGetPOConfirmation = (prBasicSno: number) =>
  `${baseUrl}/api/purchase_team/getPOConfirmation/${prBasicSno}`;

// Request For Quotation: pick suppliers -> they are mailed -> they quote in the supplier portal -> buyer takes the final version
export const purchaseTeamCreateRfq = baseUrl + "/api/purchase_team/createRfq";
export const purchaseTeamGetRfqs = (prBasicSno: number, prNoB64: string) =>
  `${baseUrl}/api/purchase_team/getRfqs/${prBasicSno}/${prNoB64}`;
export const purchaseTeamGetRfqResponses = (rfqSupplierSno: number) =>
  `${baseUrl}/api/purchase_team/getRfqResponses/${rfqSupplierSno}`;
export const purchaseTeamGetRfqSupplierContacts = baseUrl + "/api/purchase_team/getRfqSupplierContacts";
export const purchaseTeamRequestRfqRevision = baseUrl + "/api/purchase_team/requestRfqRevision";
export const purchaseTeamResendRfqEmail = baseUrl + "/api/purchase_team/resendRfqEmail";
export const purchaseTeamCloseRfq = baseUrl + "/api/purchase_team/closeRfq";
export const purchaseTeamTakeRfqResponse = baseUrl + "/api/purchase_team/takeRfqResponse";

// GRN — Goods Receipt Note
export const grnGetPendingPOs = baseUrl + "/api/grn/getPendingPOs";
export const grnGetGRNsByPO = (po_basic_sno: number) =>
  `${baseUrl}/api/grn/getGRNsByPO/${po_basic_sno}`;
export const grnCreateGRN = baseUrl + "/api/grn/createGRN";
export const grnGetAllGRNs = baseUrl + "/api/grn/getAllGRNs";
export const grnSaveDraft = baseUrl + "/api/grn/saveGRNDraft";
export const grnGetDrafts = baseUrl + "/api/grn/getGRNDrafts";
export const grnGetDraft = (draftId: string) => `${baseUrl}/api/grn/getGRNDraft/${draftId}`;
export const grnUpdateDraft = (draftId: string) => `${baseUrl}/api/grn/updateGRNDraft/${draftId}`;
export const grnDeleteDraft = (draftId: string) => `${baseUrl}/api/grn/deleteGRNDraft/${draftId}`;
export const grnSubmitDraft = (draftId: string) => `${baseUrl}/api/grn/submitGRNDraft/${draftId}`;

// Purchase Requisition — Dept-scoped shared drafts (Redis, dept-level visibility)
export const prSaveDeptDraft = baseUrl + "/api/pr/saveDeptDraft";
export const prGetDeptDrafts = baseUrl + "/api/pr/getDeptDrafts";
export const prUpdateDeptDraft = (draftId: string) => `${baseUrl}/api/pr/updateDeptDraft/${draftId}`;
export const prDeleteDeptDraft = (draftId: string) => `${baseUrl}/api/pr/deleteDeptDraft/${draftId}`;
export const prSubmitDeptDraft = (draftId: string) => `${baseUrl}/api/pr/submitDeptDraft/${draftId}`;
export const prSubmitAllDeptDrafts = baseUrl + "/api/pr/submitAllDeptDrafts";

// Inventory
export const inventoryGetItems    = baseUrl + "/api/inventory/getItems";
export const inventoryCreateItem  = baseUrl + "/api/inventory/createItem";
export const inventoryUpdateItem  = (item_sno: number) => `${baseUrl}/api/inventory/updateItem/${item_sno}`;
export const inventoryDeleteItem  = (item_sno: number) => `${baseUrl}/api/inventory/deleteItem/${item_sno}`;
export const inventoryGetMovements = (item_sno: number) => `${baseUrl}/api/inventory/getMovements/${item_sno}`;
export const inventoryAdjustStock = baseUrl + "/api/inventory/adjustStock";

// A/C Double Entry — Journal Entries
// export const acGetEntries         = baseUrl + "/api/ac_entry/getEntries";
// export const acCreateEntry        = baseUrl + "/api/ac_entry/createEntry";
// export const acUpdateEntry        = (entry_sno: number) => `${baseUrl}/api/ac_entry/updateEntry/${entry_sno}`;
// export const acPostEntry          = (entry_sno: number) => `${baseUrl}/api/ac_entry/postEntry/${entry_sno}`;
// export const acReverseEntry       = (entry_sno: number) => `${baseUrl}/api/ac_entry/reverseEntry/${entry_sno}`;

// // A/C Double Entry — Chart of Accounts / Ledgers
// export const acGetLedgers         = baseUrl + "/api/ac_entry/getLedgers";
// export const acCreateLedger       = baseUrl + "/api/ac_entry/createLedger";
// export const acUpdateLedger       = (ledger_sno: number) => `${baseUrl}/api/ac_entry/updateLedger/${ledger_sno}`;

// Service Agreement
export const createServiceAgreement          = baseUrl + "/api/service_agreement/createServiceAgreement";
export const updateServiceAgreement          = baseUrl + "/api/service_agreement/updateServiceAgreement";
export const approveServiceAgreement         = baseUrl + "/api/service_agreement/approveServiceAgreement";
export const getServiceAgreements            = baseUrl + "/api/service_agreement/getServiceAgreements";
export const getServiceAgreementsForApproval = baseUrl + "/api/service_agreement/getServiceAgreementsForApproval";
export const getServiceAgreementHistory      = baseUrl + "/api/service_agreement/getServiceAgreementHistory";
export const getAmcWarrantyCovers            = baseUrl + "/api/service_agreement/getAmcWarrantyCovers";

// Special Agreement (product-based Fixed / Unfixed rate agreements)
export const createSpecialAgreement          = baseUrl + "/api/special_agreement/createSpecialAgreement";
export const updateSpecialAgreement          = baseUrl + "/api/special_agreement/updateSpecialAgreement";
export const approveSpecialAgreement         = baseUrl + "/api/special_agreement/approveSpecialAgreement";
export const getSpecialAgreements            = baseUrl + "/api/special_agreement/getSpecialAgreements";
export const getSpecialAgreementsForApproval = baseUrl + "/api/special_agreement/getSpecialAgreementsForApproval";
export const getSpecialAgreementOptionsForPR = baseUrl + "/api/special_agreement/getOptionsForPR";
export const applySpecialAgreementToPR    = baseUrl + "/api/special_agreement/applyToPR";
export const uploadSignedAgreement          = baseUrl + "/api/service_agreement/uploadSignedAgreement";

// Service GRN (Unfixed agreements only — PO reference + invoice, no stock tracking)
export const createServiceGrn         = baseUrl + "/api/service_grn/createServiceGrn";
export const getPendingServiceGrnPOs  = baseUrl + "/api/service_grn/getPendingServiceGrnPOs";
export const getServiceGrns           = baseUrl + "/api/service_grn/getServiceGrns";
export const approveServiceGrn        = baseUrl + "/api/service_grn/approveServiceGrn";

export const submitServicePoEntry        = baseUrl + "/api/service_po/submitServicePoEntry";
export const approveServicePoCycle       = baseUrl + "/api/service_po/approveServicePoCycle";
export const getServicePoCycles          = baseUrl + "/api/service_po/getServicePoCycles";
export const getServicePoCyclesForApproval = baseUrl + "/api/service_po/getServicePoCyclesForApproval";
export const uploadServicePoInvoice        = baseUrl + "/api/service_po/uploadInvoice";

// Service Vendor KYC — separate KYC intake + approval for service vendors
// (electricians, AMC contractors, Statutory lenders, ...). On final approval,
// auto-provisions a kyc_basic_info row (vendor_category='SERVICE') so it can
// be picked on a Service Agreement.
export const createServiceVendorKyc            = baseUrl + "/api/service_vendor_kyc/createServiceVendorKyc";
export const approveServiceVendorKyc           = baseUrl + "/api/service_vendor_kyc/approveServiceVendorKyc";
export const getServiceVendorKycs              = baseUrl + "/api/service_vendor_kyc/getServiceVendorKycs";
export const getApprovedServiceVendorKycs      = baseUrl + "/api/service_vendor_kyc/getApprovedServiceVendorKycs";
export const getServiceVendorKycsForApproval   = baseUrl + "/api/service_vendor_kyc/getServiceVendorKycsForApproval";
