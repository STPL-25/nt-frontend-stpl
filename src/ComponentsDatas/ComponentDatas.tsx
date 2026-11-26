import { lazy, LazyExoticComponent, ComponentType } from "react";


 // Dashboard - screens.comp 'OrgDashboard' (sql/152); display_order 0, so it is the first sidebar item and the landing screen.
 export const OrgDashboard = lazy(() => import("../Application/OrgDashboard/DashboardHome"));
 export const MasterComponents = lazy(() => import(".././Application/Master-Screen/MasterPageScreen"));

 export const KYCEntry = lazy(() => import("../Application/Kyc-Screen/KycEntry"));
 export const SupplierKYCEntry = lazy(() => import("../Application/Kyc-Screen/SupplierKYCEntry"));
 export const RoleApproval = lazy(() => import("../Application/RoleApproval/UserRoleApprovalScreen"));
 export const KYCDataView = lazy(() => import("../Application/Kyc-Screen/KYCDataView"));
 export const KYCApprovalScreen = lazy(() => import("../Application/Kyc-Screen/KYCApprovalScreen")); export const PurchaseRequisitionPage = lazy(() => import("../Application/PR/PurchaseRequisitionPage"));
 export const RoutineRequisitionPage = lazy(() => import("../Application/PR/RoutineRequisitionPage"));
 export const ApprovalWorkflowPage = lazy(() => import("../Application/RoleApproval/ApprovalWorkflowManager"));
 export const PRApprovalScreen = lazy(() => import("../Application/PR/PRApprovalScreen"));
 export const StoreRequisition = lazy(() => import("../Application/Store/StoreRequisition"));
 export const StoreIssuePage = lazy(() => import("../Application/Store/StoreIssuePage"));
export const StoreInchargeApprovalPage = lazy(() => import("../Application/Store/StoreInchargeApprovalPage"));
 export const StorePOGeneratePage = lazy(() => import("../Application/Store/StorePOGeneratePage"));
 export const PurchaseOrder = lazy(() => import("../Application/PurchaseOrder/PurchaseOrder"));
 export const PurchaseTeamPage = lazy(() => import("../Application/PurchaseOrder/PurchaseTeamPage"));
 export const POApprovalScreen = lazy(() => import("../Application/PurchaseOrder/POApprovalScreen"));
//  export const PurchaseTeamPRView = lazy(() => import("../Application/PurchaseOrder/PurchaseTeamPRView"));
 export const PurchaseRequisitionReview = lazy(() => import("../Application/PR/PurchaseRequisitionReview"));
 export const GateEntryPage = lazy(() => import("../Application/GateEntry/GateEntryPage"));
 export const GRNPage = lazy(() => import("../Application/GRN/GRNPage"));
 export const GRNApprovalScreen = lazy(() => import("../Application/GRN/GRNApprovalScreen"));
 export const GRNAssetTagsPage = lazy(() => import("../Application/GRN/GRNAssetTagsPage"));
 export const POAmendmentPage = lazy(() => import("../Application/POAmendment/POAmendmentPage"));
 export const InventoryPage = lazy(() => import("../Application/Inventory/InventoryPage"));
 export const AssetManagementPage = lazy(() => import("../Application/AssetManagement/AssetManagementPage"));
 export const JournalsPage = lazy(() => import("../Application/Journals/JournalsPage"));
 export const Gstr2bPage = lazy(() => import("../Application/Gstr2b/Gstr2bPage"));
 export const StockRequestPage = lazy(() => import("../Application/StockRequest/StockRequestPage"));
 export const StockIssuePage = lazy(() => import("../Application/StockRequest/StockIssuePage"));
//  export const AccountEntryPage = lazy(() => import("../Application/AccountEntry/AccountEntryPage"));
//  export const AccountsBillPage = lazy(() => import("../Application/Accounts/AccountsBillPage"));
 export const PaymentPage = lazy(() => import("../Application/Payment/PaymentPage"));
 export const PaymentApprovalScreen = lazy(() => import("../Application/Payment/PaymentApprovalPage"));
 export const PaymentRunPage = lazy(() => import("../Application/Payment/PaymentRunPage"));
 export const StatutoryPaymentPage = lazy(() => import("../Application/Payment/StatutoryPaymentPage"));
 export const UnpaidGstPage = lazy(() => import("../Application/Payment/UnpaidGstPage"));
 export const VendorBillPage = lazy(() => import("../Application/VendorBill/VendorBillPage"));
 export const InvoiceAllocationPage = lazy(() => import("../Application/Invoice/InvoicePage"));
 export const PRTrackingPage = lazy(() => import("../Application/PRTracking/PRTrackingPage"));
 export const SupplierStatusPage = lazy(() => import("../Application/SupplierStatus/SupplierStatusPage"));
 export const SupplierOnboardingLinkPage = lazy(() => import("../Application/SupplierOnboarding/SupplierOnboardingLinkPage"));
 export const DebitNoteForm = lazy(() => import("../Application/GRN/GRN/DebitNoteForm"));
 export const NonStaffUserManagement = lazy(() => import("../Application/NonStaffPortal/NonStaffUserManagement"));
 export const ServiceAgreementPage = lazy(() => import("../Application/ServiceAgreement/ServiceAgreementPage"));
 export const ServiceAgreementApprovalScreen = lazy(() => import("../Application/ServiceAgreement/ServiceAgreementApprovalScreen"));
 export const SpecialAgreementPage = lazy(() => import("../Application/SpecialAgreement/SpecialAgreementPage"));
 export const SpecialAgreementApprovalScreen = lazy(() => import("../Application/SpecialAgreement/SpecialAgreementApprovalScreen"));
 export const ServiceGrnPage = lazy(() => import("../Application/ServiceAgreement/ServiceGrnPage"));
 export const ServicePoPage = lazy(() => import("../Application/ServiceAgreement/ServicePoPage"));
 export const ServicePoApprovalScreen = lazy(() => import("../Application/ServiceAgreement/ServicePoApprovalScreen"));
 export const ApprovalRoutingPage = lazy(() => import("../Application/RoleApproval/ApprovalRoutingPage"));
 export const UserHomeOrgPage = lazy(() => import("../Application/RoleApproval/UserHomeOrgPage"));
 export const ServiceVendorKycPage = lazy(() => import("../Application/ServiceVendorKyc/ServiceVendorKycPage"));
 export const ServiceVendorKycApprovalScreen = lazy(() => import("../Application/ServiceVendorKyc/ServiceVendorKycApprovalScreen"));
 export const NotificationSchedulesPage = lazy(() => import("../Application/NotificationSchedules/NotificationSchedulesPage"));
// Interface for the component map
export interface SectionComponentsMap {
  [key: string]: LazyExoticComponent<ComponentType<any>>;
}

// Strongly typed map
export const sectionComponents: SectionComponentsMap = {
  OrgDashboard,
  masters: MasterComponents,
  RoleApproval: RoleApproval,
  KYCEntry,
  SupplierKYCEntry,
  KYCDataView,
  KYCApprovalScreen,
  PurchaseRequisitionPage,
  RoutineRequisitionPage,
  ApprovalWorkflowPage,
  PRApprovalScreen,
  StoreRequisition,
  StoreIssuePage,
  StoreInchargeApprovalPage,
  StorePOGeneratePage,
  PurchaseOrder,
  PurchaseTeamPage,
  POApprovalScreen,
  // PurchaseTeamPRView,
  PurchaseRequisitionReview,
  GateEntryPage,
  GRNPage,
  GRNApprovalScreen,
  GRNAssetTagsPage,
  POAmendmentPage,
  InventoryPage,
  AssetManagementPage,
  JournalsPage,
  Gstr2bPage,
  StockRequestPage,
  StockIssuePage,
  // AccountEntryPage,
  // AccountsBillPage,
  PaymentPage,
  PaymentApprovalScreen,
  PaymentRunPage,
  StatutoryPaymentPage,
  UnpaidGstPage,
  VendorBillPage,
  InvoiceAllocationPage,
  PRTrackingPage,
  SupplierStatusPage,
  SupplierOnboardingLinkPage,
  NonStaffUserManagement,
  ServiceAgreementPage,
  ServiceAgreementApprovalScreen,
  SpecialAgreementPage,
  SpecialAgreementApprovalScreen,
  ServiceGrnPage,
  ServicePoPage,
  ServicePoApprovalScreen,
  ApprovalRoutingPage,
  UserHomeOrgPage,
  ServiceVendorKycPage,
  ServiceVendorKycApprovalScreen,
  NotificationSchedulesPage,
};
