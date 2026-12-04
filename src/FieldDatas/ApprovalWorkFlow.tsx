import { useMemo } from "react";
import { useAppSelector } from "@/globalState/hooks/useAppState";
import {
  selectCompanyHierarchy,
  selectCompanyHierarchyLoading,
  selectCompanyHierarchyError,
} from "@/globalState/features/hierarchyCompanyDetailsSlice";
import useFetch from "@/hooks/useFetchHook";
import { apiGetWorkflows, apiGetEntityTypes } from "@/Services/Api";
import { useMasterOptions } from "@/hooks/ReUsableHook/useMasterOptions";

interface Option {
  label: string;
  value: string | number;
}

interface Company {
  com_sno: string;
  com_name: string;
  divisions: Division[];
}

interface Division {
  div_sno: string;
  div_name: string;
  branches: Branch[];
}

interface Branch {
  brn_sno: string;
  brn_name: string;
}

export interface CascadeOption {
  value: string | number;
  label: string;
  brn_sno?: string | number | null;
  div_sno?: string | number | null;
  com_sno?: string | number | null;
}

interface FieldType {
  field: string;
  label: string;
  require?: boolean;
  type?: string;
  placeholder?: string;
  input?: boolean;
  options?: Option[];
  view?: boolean;
  disabled?: boolean;
  className?: string;
  rows?: number;
  min?: string | number;
}

export const useApprovalFlowHierarchy = (
  selectedCompany: number[] = [],
  selectedDivision: number[] = [],
  selectedBranch: number[] = [],
  // Optional: use this department list instead of the DeptMaster dropdown source, which is narrowed to the
  // signed-in user's own org access. Role Permissions passes the whole organisation's departments here.
  departmentsOverride?: CascadeOption[]
) => {
  const hierarchyData = useAppSelector(selectCompanyHierarchy);
  const hierarchyLoading = useAppSelector(selectCompanyHierarchyLoading);
  const hierarchyError = useAppSelector(selectCompanyHierarchyError);
  const { data: workflowsData, loading: workflowsLoading } = useFetch<any>(apiGetWorkflows);
  const { data: entityTypesData } = useFetch<any>(apiGetEntityTypes);
  const { options: masterOptions } = useMasterOptions(['DeptMaster']);

  // Full department master list, each option carrying its own real com_sno/div_sno/brn_sno —
  // used as the source of truth for which branch a department actually belongs to (never a
  // cross-join guess). Exposed separately from the filtered dropdown options below.
  const allDepartments: CascadeOption[] = useMemo(
    () => departmentsOverride ?? ((masterOptions?.DeptMaster ?? []) as CascadeOption[]),
    [departmentsOverride, masterOptions?.DeptMaster]
  );

  // Branch name lookup, used to disambiguate departments when more than one branch is selected
  // (e.g. two different companies can each have a branch/dept with the same name).
  const branchNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of (hierarchyData?.companies ?? []) as Company[]) {
      for (const d of c.divisions ?? []) {
        for (const b of d.branches ?? []) {
          map.set(String(b.brn_sno), b.brn_name);
        }
      }
    }
    return map;
  }, [hierarchyData]);

  // Filter departments to only those belonging to the selected branches, deduped by dept_sno
  const deptOptions: Option[] = useMemo(() => {
    const filtered =
      selectedBranch.length === 0
        ? allDepartments
        : allDepartments.filter((d) => d.brn_sno != null && selectedBranch.includes(Number(d.brn_sno)));
    const seen = new Set<string>();
    const unique: CascadeOption[] = [];
    for (const d of filtered) {
      const key = String(d.value);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(d);
    }
    // Same-named departments (e.g. EDP in SKTM-Coimbatore and EDP in TCS-Coimbatore) are different
    // rows; label them with their branch whenever several branches are selected OR the name repeats,
    // so they can never look like one duplicated entry. If the name still repeats inside one branch
    // (same dept under two companies), the dept id is the last tiebreaker.
    const multiBranch = selectedBranch.length > 1;
    const nameCount = new Map<string, number>();
    for (const d of unique) {
      const n = d.label.trim().toLowerCase();
      nameCount.set(n, (nameCount.get(n) ?? 0) + 1);
    }
    const branchLabel = (d: CascadeOption) =>
      d.brn_sno != null ? branchNameById.get(String(d.brn_sno)) ?? `Branch #${d.brn_sno}` : undefined;
    const withBranch = unique.map((d) => {
      const dup = (nameCount.get(d.label.trim().toLowerCase()) ?? 0) > 1;
      const brnName = branchLabel(d);
      return { d, text: (multiBranch || dup) && brnName ? `${d.label} (${brnName})` : d.label };
    });
    const textCount = new Map<string, number>();
    for (const x of withBranch) textCount.set(x.text, (textCount.get(x.text) ?? 0) + 1);
    return withBranch.map(({ d, text }) => ({
      value: d.value,
      label: (textCount.get(text) ?? 0) > 1 ? `${text} #${d.value}` : text,
    }));
  }, [allDepartments, selectedBranch, branchNameById]);

  const entityTypeOptions: Option[] = useMemo(() => {
    const list: any[] = Array.isArray(workflowsData?.data) ? workflowsData.data : [];
    const seen = new Set<string>();
    const out: Option[] = [];
    for (const w of list) {
      if (w.entity_type && !seen.has(w.entity_type)) {
        seen.add(w.entity_type);
        out.push({ label: w.entity_type, value: w.entity_type });
      }
    }
    // entity_master carries every registerable type, including ones with no
    // workflow configured yet — merged in (deduped) so a brand-new type is
    // still selectable here instead of only appearing once someone has
    // already created a workflow for it elsewhere (which was the previous
    // chicken-and-egg gap).
    const entities: any[] = Array.isArray(entityTypesData?.data) ? entityTypesData.data : [];
    for (const e of entities) {
      const code = e.entity_code;
      if (code && !seen.has(code)) {
        seen.add(code);
        out.push({ label: e.entity_name || code, value: code });
      }
    }
    return out;
  }, [workflowsData, entityTypesData]);

  const entityTypeCount: Record<string, number> = useMemo(() => {
    const list: any[] = Array.isArray(workflowsData?.data) ? workflowsData.data : [];
    return list.reduce<Record<string, number>>((acc, w) => {
      if (w.entity_type) acc[w.entity_type] = (acc[w.entity_type] || 0) + 1;
      return acc;
    }, {});
  }, [workflowsData]);

  const companyOptions: Option[] = useMemo(() => {
    if (!hierarchyData?.companies) return [];
    return hierarchyData.companies.map((c: Company) => ({
      label: c.com_name,
      value: c.com_sno,
    }));
  }, [hierarchyData]);

  const divisionOptions: Option[] = useMemo(() => {
    if (!hierarchyData?.companies || selectedCompany.length === 0) return [];
    const multiCompany = selectedCompany.length > 1;
    return hierarchyData.companies
      .filter((c: Company) => selectedCompany.includes(Number(c.com_sno)))
      .flatMap((c: Company) =>
        c.divisions.map((d: Division) => ({
          label: multiCompany ? `${d.div_name} (${c.com_name})` : d.div_name,
          value: d.div_sno,
        }))
      );
  }, [hierarchyData, selectedCompany]);

  const branchOptions: Option[] = useMemo(() => {
    if (!hierarchyData?.companies || selectedDivision.length === 0) return [];
    const multiDivision = selectedDivision.length > 1;
    return hierarchyData.companies
      .flatMap((c: Company) => c.divisions.map((d: Division) => ({ ...d, com_name: c.com_name })))
      .filter((d: Division & { com_name: string }) => selectedDivision.includes(Number(d.div_sno)))
      .flatMap((d: Division & { com_name: string }) =>
        d.branches.map((b: Branch) => ({
          label: multiDivision ? `${b.brn_name} (${d.div_name})` : b.brn_name,
          value: b.brn_sno,
        }))
      );
  }, [hierarchyData, selectedDivision]);

  // Step 1 — Basic workflow info fields (workflow_code excluded — auto-generated on save)
  const workflowFields: FieldType[] = useMemo(
    () => [
      {
        field: "entity_type",
        label: "Entity Type",
        require: true,
        type: "select",
        placeholder: "Select entity type",
        input: true,
        options: entityTypeOptions,
        view: true,
      },
      {
        field: "workflow_name",
        label: "Workflow Name",
        require: true,
        type: "text",
        placeholder: "e.g., KYC Approval Workflow",
        input: true,
        view: true,
      },
      {
        field: "description",
        label: "Description",
        require: false,
        type: "textarea",
        placeholder: "Describe the purpose of this workflow...",
        input: true,
        view: true,
        rows: 3,
      },
      {
        field: "is_active",
        label: "Active Workflow",
        require: false,
        type: "switch",
        input: true,
        view: true,
      },
    ],
    [entityTypeOptions]
  );

  // Workflow type fields — multi-select for all hierarchy levels + department
  const workflowTypeFields: FieldType[] = useMemo(
    () => [
      {
        field: "workflow_types_name",
        label: "Type Name",
        require: true,
        type: "text",
        placeholder: "e.g., Standard Approval, Fast Track",
        input: true,
        view: true,
      },
      {
        field: "workflow_types_description",
        label: "Type Description",
        require: false,
        type: "textarea",
        placeholder: "Describe the purpose of this type...",
        input: true,
        view: true,
        rows: 2,
      },
      {
        field: "com_snos",
        label: "Company",
        require: true,
        type: "multi-select",
        placeholder: "Select companies",
        input: true,
        options: companyOptions,
        view: true,
        disabled: hierarchyLoading || !!hierarchyError,
      },
      {
        field: "div_snos",
        label: "Division",
        require: true,
        type: "multi-select",
        placeholder: "Select divisions",
        input: true,
        options: divisionOptions,
        view: true,
        disabled: divisionOptions.length === 0,
      },
      {
        field: "brn_snos",
        label: "Branch",
        require: true,
        type: "multi-select",
        placeholder: "Select branches",
        input: true,
        options: branchOptions,
        view: true,
        disabled: branchOptions.length === 0,
      },
      {
        field: "dept_snos",
        label: "Department",
        require: true,
        type: "multi-select",
        placeholder: "Select departments",
        input: true,
        options: deptOptions,
        view: true,
      },
      {
        field: "is_active",
        label: "Active",
        require: false,
        type: "switch",
        input: true,
        view: true,
      },
    ],
    [companyOptions, divisionOptions, branchOptions, deptOptions, hierarchyLoading, hierarchyError]
  );

  return {
    companyOptions,
    divisionOptions,
    branchOptions,
    departmentOptions: deptOptions,
    allDepartments,
    entityTypeCount,
    workflowsLoading,
    workflowFields,
    workflowTypeFields,
    hierarchyLoading,
    hierarchyError,
    hierarchyData,
  };
};
