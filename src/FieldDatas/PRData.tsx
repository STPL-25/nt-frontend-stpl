// import { useMemo } from "react";
// import { useMasterOptions } from "../hooks/ReUsableHook/useMasterOptions";
// import { FieldType } from "./fieldType/fieldType";
// import type { HierarchyResponse } from "@/globalState/features/hierarchyCompanyDetailsSlice";

// interface CascadeOption {
//   value: string | number;
//   label: string;
//   com_sno?: string | number | null;
//   div_sno?: string | number | null;
//   brn_sno?: string | number | null;
// }

// interface PRBasicInfoFieldsParams {
//   hierarchyData?: HierarchyResponse | null;
//   selectedCompany?: string;
//   selectedDivision?: string;
//   selectedBranch?: string;
// }

// export const usePRBasicInfoFields = (params?: PRBasicInfoFieldsParams): FieldType[] => {
//   const { hierarchyData, selectedCompany, selectedDivision, selectedBranch } = params || {};
//   const { options } = useMasterOptions(['CompanyMaster','DivisionMaster','BranchMaster','DeptMaster','PriorityMaster', ]);
//   const {CompanyMaster, DivisionMaster, BranchMaster} = options || {};
// console.log("Hierarchy Data in PRBasicInfoFields:", options);
//   // Company options from hierarchy
  
//   return useMemo<FieldType[]>(
//     () => [
//       {
//         field: "com_sno",
//         label: "Company",
//         require: true,
//         view: false,
//         type: "select",
//         options: CompanyMaster,
//         input: true,
//       },
//       {
//         field: "com_name",
//         label: "Company",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "div_sno",
//         label: "Division",
//         require: true,
//         view: false,
//         type: "select",
//         options: DivisionMaster,
//         input: true,
//       },
//       {
//         field: "div_name",
//         label: "Division",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "brn_sno",
//         label: "Branch",
//         require: true,
//         view: false,
//         type: "select",
//         options: BranchMaster,
//         input: true,
//       },
//       {
//         field: "brn_name",
//         label: "Branch",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "dept_sno",
//         label: "Department",
//         require: true,
//         view: false,
//         type: "select",
//         options: deptOptions,
//         input: true,
//       },
//       {
//         field: "dept_name",
//         label: "Department",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "req_date",
//         label: "Request Date",
//         require: true,
//         view: true,
//         type: "date",
//         input: true,
//       },
//       {
//         field: "required_date",
//         label: "Required Date",
//         require: true,
//         view: true,
//         type: "date",
//         input: true,
//       },
//       {
//         field: "priority_sno",
//         label: "Priority",
//         require: true,
//         view: false,
//         type: "select",
//         options: options?.PriorityMaster,
//         input: true,
//       },
//       {
//         field: "priority_name",
//         label: "Priority",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "purpose",
//         label: "Purpose",
//         require: false,
//         view: true,
//         type: "textarea",
//         input: true,
//       },
//       {
//         field: "pr_basic_sno",
//         label: "PR No.",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       {
//         field: "is_active",
//         label: "Active Status",
//         require: false,
//         view: false,
//         type: "text",
//         input: false,
//         defaultValue: true,
//       },
//     ],
//     [companyOptions, divisionOptions, branchOptions, deptOptions, options]
//   );
// };

// export type PRItemType = "product" | "service";

// interface PRItemFieldsParams {
//   itemType?: PRItemType | "";
//   allowedItemTypes?: PRItemType[];
// }

// export const usePRItemDetailsFields = (params?: PRItemFieldsParams): FieldType[] => {
//   const itemType = params?.itemType ?? "";
//   const allowedItemTypes =
//     params?.allowedItemTypes && params.allowedItemTypes.length > 0
//       ? params.allowedItemTypes
//       : (["product", "service"] as PRItemType[]);
//   const { options } = useMasterOptions(['ProductMaster', 'UomMaster']);

//   const supportsProducts = allowedItemTypes.includes("product");
//   const supportsServices = allowedItemTypes.includes("service");
//   // const isProduct = supportsProducts && (!itemType || itemType === "product");
//   const isService = supportsServices && itemType === "service";
//   const showCategory = allowedItemTypes.length > 1;
//   const itemTypeOptions = allowedItemTypes.map((type) => ({
//     value: type,
//     label: type === "product" ? "Product" : "Service",
//   }));

//   return useMemo<FieldType[]>(
//     () => [
//       {
//         field: "pr_item_sno",
//         label: "PR Item ID",
//         require: false,
//         view: false,
//         type: "text",
//         input: false,
//       },
//       // {
//       //   field: "item_type",
//       //   label: "Category",
//       //   require: true,
//       //   view: showCategory,
//       //   type: "radio",
//       //   options: itemTypeOptions,
//       //   input: showCategory,
//       // },
//       {
//         field: "prod_sno",
//         label: "Product",
//         require: false,
//         view: false,
//         type: "select",
//         options: options?.ProductMaster,
//         input: false,
//       },
//       {
//         field: "prod_name",
//         label: "Product",
//         require: false,
//         view: false,
//         type: "text",
//         input: true,
//       },
//       // {
//       //   field: "service_desc",
//       //   label: "Service Description",
//       //   require: isService,
//       //   view: isService,
//       //   type: "textarea",
//       //   input: isService,
//       // },
//       {
//         field: "qty",
//         label: "Quantity",
//         require: true,
//         view: true,
//         type: "number",
//         input: true,
//       },
//       {
//         field: "unit_sno",
//         label: "Unit",
//         require: false,
//         view: false,
//         type: "select",
//         options: options?.UomMaster,
//         input: true,
//       },
//       {
//         field: "unit_name",
//         label: "Unit",
//         require: false,
//         view: true,
//         type: "text",
//         input: false,
//       },
//       // {
//       //   field: "item_attachment",
//       //   label: "Attachment (Image / PDF)",
//       //   require: false,
//       //   view: false,
//       //   type: "file",
//       //   input: isProduct,
//       // },
//       {
//         field: "remarks",
//         label: "Remarks",
//         require: false,
//         view: false,
//         type: "textarea",
//         input: true,
//       },
//       {
//         field: "is_active",
//         label: "Active",
//         require: false,
//         view: false,
//         type: "text",
//         input: false,
//         defaultValue: true,
//       },
//     ],
//     [options,  isService, showCategory, itemTypeOptions]
//   );
// };

import { useMemo } from "react";
import { useMasterOptions } from "../hooks/ReUsableHook/useMasterOptions";
import { departmentsWithWorkflow, usePrWorkflowScopes } from "../hooks/ReUsableHook/usePrWorkflowScopes";
import { FieldType } from "./fieldType/fieldType";
import { searchProductsAndServices } from "@/utils/productSearch";
import type { HierarchyResponse } from "@/globalState/features/hierarchyCompanyDetailsSlice";

interface CascadeOption {
  value: string | number;
  label: string;
  com_sno?: string | number | null;
  div_sno?: string | number | null;
  brn_sno?: string | number | null;
}

interface PRBasicInfoFieldsParams {
  hierarchyData?: HierarchyResponse | null;
  selectedCompany?: string;
  selectedDivision?: string;
  selectedBranch?: string;
  /** Department already chosen on the form (home org / loaded draft) — stays listed even without a workflow. */
  keepDeptSno?: string | number | null;
}

export const usePRBasicInfoFields = (params?: PRBasicInfoFieldsParams): FieldType[] => {
  const {
    selectedCompany,
    selectedDivision,
    selectedBranch,
    keepDeptSno,
  } = params || {};

  // A requisition can only be raised for a department that has a PR approval workflow, so the Department
  // dropdown offers only those (null until loaded / if the lookup fails: not filtered then).
  const workflowScopes = usePrWorkflowScopes("NORMAL");

  const { options } = useMasterOptions([
    "CompanyMaster",
    "DivisionMaster",
    "BranchMaster",
    "DeptMaster",
    "PriorityMaster",
  ]);

  const { CompanyMaster, DivisionMaster, BranchMaster, DeptMaster } = options || {};

  // Division: filter by selected Company
  const divisionOptions = useMemo(() => {
    if (!DivisionMaster) return [];
    if (!selectedCompany) return DivisionMaster;
    return DivisionMaster.filter(
      (d: CascadeOption) => String(d.com_sno) === String(selectedCompany)
    );
  }, [DivisionMaster, selectedCompany]);

  // Branch: filter by selected Company + Division
  const branchOptions = useMemo(() => {
    if (!BranchMaster) return [];
    return BranchMaster.filter((b: CascadeOption) => {
      const matchCompany  = !selectedCompany  || String(b.com_sno) === String(selectedCompany);
      const matchDivision = !selectedDivision || String(b.div_sno) === String(selectedDivision);
      return matchCompany && matchDivision;
    });
  }, [BranchMaster, selectedCompany, selectedDivision]);

  // Department: filter by selected Company + Division + Branch
  const deptOptions = useMemo(() => {
    if (!DeptMaster) return [];
    const inCascade = DeptMaster.filter((d: CascadeOption) => {
      const matchCompany  = !selectedCompany  || String(d.com_sno) === String(selectedCompany);
      const matchDivision = !selectedDivision || String(d.div_sno) === String(selectedDivision);
      const matchBranch   = !selectedBranch   || String(d.brn_sno) === String(selectedBranch);
      return matchCompany && matchDivision && matchBranch;
    });
    return departmentsWithWorkflow(
      inCascade,
      workflowScopes,
      { company: selectedCompany, division: selectedDivision, branch: selectedBranch },
      keepDeptSno
    );
  }, [DeptMaster, selectedCompany, selectedDivision, selectedBranch, workflowScopes, keepDeptSno]);

  return useMemo<FieldType[]>(
    () => [
      {
        field: "com_sno",
        label: "Company",
        require: true,
        view: false,
        type: "select",
        options: CompanyMaster,
        input: true,
      },
      {
        field: "com_name",
        label: "Company",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "div_sno",
        label: "Division",
        require: true,
        view: false,
        type: "select",
        options: divisionOptions,
        input: true,
      },
      {
        field: "div_name",
        label: "Division",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "brn_sno",
        label: "Branch",
        require: true,
        view: false,
        type: "select",
        options: branchOptions,
        input: true,
      },
      {
        field: "brn_name",
        label: "Branch",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "dept_sno",
        label: "Department",
        require: true,
        view: false,
        type: "select",
        options: deptOptions,
        input: true,
      },
      {
        field: "dept_name",
        label: "Department",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "req_date",
        label: "Request Date",
        require: true,
        view: true,
        type: "date",
        input: true,
      },
      {
        field: "required_date",
        label: "Required Date",
        require: true,
        view: true,
        type: "date",
        input: true,
      },
      {
        field: "priority_sno",
        label: "Priority",
        require: true,
        view: false,
        type: "select",
        options: options?.PriorityMaster,
        input: true,
      },
      {
        field: "priority_name",
        label: "Priority",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "purpose",
        label: "Purpose",
        require: false,
        view: true,
        type: "textarea",
        input: true,
      },
      {
        field: "pr_basic_sno",
        label: "PR No.",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "is_active",
        label: "Active Status",
        require: false,
        view: false,
        type: "text",
        input: false,
        defaultValue: true,
      },
    ],
    [CompanyMaster, divisionOptions, branchOptions, deptOptions, options]
  );
};

// ─────────────────────────────────────────────────────────────────────────────

export type PRItemType = "product";

interface PRItemFieldsParams {
  itemType?: PRItemType | "";
  allowedItemTypes?: PRItemType[];
}

export const usePRItemDetailsFields = (params?: PRItemFieldsParams): FieldType[] => {
  const allowedItemTypes =
    params?.allowedItemTypes && params.allowedItemTypes.length > 0
      ? params.allowedItemTypes
      : (["product"] as PRItemType[]);

  // Products are NOT loaded here: the Product dropdown asks the server for matches as the user types
  // (remoteSearch), so the form no longer downloads every product on open. The same dropdown also lists the
  // active services (searchProductsAndServices); a service option's value is 'S<service_sno>'.
  const { options } = useMasterOptions(["UomMaster"]);

  const supportsProducts = allowedItemTypes.includes("product");
  const isProduct = supportsProducts;
  const showCategory = allowedItemTypes.length > 1;
  const itemTypeOptions = allowedItemTypes.map((type) => ({
    value: type,
    label: type === "product" ? "Product" : "Service",
  }));

  return useMemo<FieldType[]>(
    () => [
      {
        field: "pr_item_sno",
        label: "PR Item ID",
        require: false,
        view: false,
        type: "text",
        input: false,
      },
      {
        field: "item_type",
        label: "Category",
        require: showCategory,
        view: showCategory,
        type: "radio",
        options: itemTypeOptions,
        input: showCategory,
      },
      {
        field: "prod_sno",
        label: "Product",
        require: isProduct,
        view: false,
        type: "search-select",
        options: [],
        remoteSearch: searchProductsAndServices,
        input: isProduct,
      },
      {
        // Always visible (not gated on isProduct) so the saved-items table has
        // a stable "Item" column regardless of which category is currently
        // toggled in the add-item form — PurchaseRequisitionPage.tsx special-
        // cases this field to show item.prod_name || item.service_name per row.
        field: "prod_name",
        label: "Item",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "qty",
        label: "Quantity",
        require: true,
        view: true,
        type: "number",
        input: true,
      },
      {
        field: "unit_sno",
        label: "Unit",
        require: isProduct,
        view: false,
        type: "search-select",
        options: options?.UomMaster,
        input: true,
      },
      {
        field: "unit_name",
        label: "Unit",
        require: false,
        view: true,
        type: "text",
        input: false,
      },
      {
        field: "remarks",
        label: "Descriptions",
        require: false,
        view: true,
        type: "textarea",
        input: true,
      },
      {
        field: "is_active",
        require: false,
        view: false,
        type: "text",
        input: false,
        defaultValue: true,
        label: "Active",
      },
    ],
    [options, isProduct, showCategory, itemTypeOptions]
  );
};