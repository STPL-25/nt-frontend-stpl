import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import { getErrorMessage } from "@/lib/errors";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/CustomComponent/PageComponents";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Layers,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useApprovalFlowHierarchy, CascadeOption } from "@/FieldDatas/ApprovalWorkFlow";
import { toast } from "sonner";
import usePost from "@/hooks/usePostHook";
import useUpdate from "@/hooks/useUpdateHook";
import useDelete from "@/hooks/useDeleteHook";
import useFetch from "@/hooks/useFetchHook";
import {
  apiSaveFullWorkflow,
  apiGetSignEmployee,
  apiGetWorkflows,
  apiGetConditionFields,
  apiGetWorkflowTypes,
  apiUpdateWorkflow,
  apiUpdateWorkflowType,
  apiUpdateWorkflowStage,
  apiSaveWorkflowType,
  apiSaveWorkflowStage,
  apiDeleteWorkflow,
  apiDeleteWorkflowType,
  apiNonStaffList,
} from "@/Services/Api";
import { CustomInputField } from "@/CustomComponent/InputComponents/CustomInputField";
import {
  WorkflowFormData,
  WorkflowType,
  WorkflowTypeExtended,
  WorkflowMasterRow,
  StageOrderItem,
} from "./types/ApprovalWorkflowManagerTypes";
import {
  buildWorkflowLabels,
  buildWorkflowOptionParts,
  departmentsHeldBy,
  departmentsOfferedForWorkflow,
  describeDepartmentClashes,
  findClaimedDepartments,
  planTypeRowSync,
  serializeStages,
  validateStageRouting,
} from "./workflowUtils";
import { StageConditionEditor } from "./StageConditionEditor";
import { describeCondition, normalizeCondition, type ConditionFieldDef, type ConditionLookups } from "./approvalConditions";
import { useMasterOptions } from "@/hooks/ReUsableHook/useMasterOptions";
import { usePermissions } from "@/globalState/hooks/usePermissions";

// ─── Types ────────────────────────────────────────────────────────────────────

type PanelMode = "idle" | "loading" | "create" | "edit";

/** What a pending confirm dialog is about to delete. */
type PendingDelete =
  | { kind: "workflow"; label: string }
  | { kind: "type"; index: number; label: string }
  | null;

type WorkflowApiStageRow = {
  stage_order_json?: StageOrderItem[] | string;
};

type WorkflowApiTypeRow = {
  workflow_types_id?: number;
  workflow_types_name?: string;
  workflow_types_description?: string;
  com_sno?: string | number;
  div_sno?: string | number;
  brn_sno?: string | number;
  dept_sno?: string | number;
  is_active?: string;
  stage_order_json?: StageOrderItem[] | string;
  stages?: WorkflowApiStageRow[];
};

type WorkflowApiRow = {
  workflow_id?: number;
  workflow_name?: string;
  workflow_code?: string;
  entity_type?: string;
  description?: string;
  is_active?: string;
  workflow_types?: WorkflowApiTypeRow[];
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const emptyStage = (): StageOrderItem => ({
  approver_ecno: "",
  stage: "",
  required_approvals: "1",
  is_mandatory: "Y",
  escalation_hours: "24",
  approver_condition: "",
  next_approver_ecno: "",
  can_forward: "Y",
  can_backward: "N",
  can_edit_data: "N",
});

const emptyType = (): WorkflowTypeExtended => ({
  workflow_types_name: "",
  workflow_types_description: "",
  com_snos: [],
  div_snos: [],
  brn_snos: [],
  dept_snos: [],
  is_active: true,
  stages: [emptyStage()],
  _typeIds: [],
  _rows: [],
});

const emptyWorkflow = (): WorkflowFormData => ({
  workflow_name: "",
  workflow_code: "",
  entity_type: "",
  description: "",
  is_active: true,
});

const YN_OPTIONS = [
  { label: "Yes", value: "Y" },
  { label: "No", value: "N" },
];

type WorkflowPickerOption = {
  label: string;
  sublabel?: string;
  value: string;
};

/** A roomy, searchable picker for workflow names that also carry a scope line. */
function WorkflowPicker({
  options,
  value,
  onChange,
  loading,
}: {
  options: WorkflowPickerOption[];
  value: string;
  onChange: (value: string) => void;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === String(value));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label="Select workflow"
          aria-expanded={open}
          disabled={loading}
          className="h-auto min-h-14 w-full justify-start gap-3 rounded-lg bg-background px-3 py-2.5 text-left font-normal shadow-sm hover:bg-muted/50"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className={selected ? "block truncate text-sm font-medium text-foreground" : "block text-sm text-muted-foreground"}>
              {loading ? "Loading workflows…" : selected?.label ?? "Choose a workflow"}
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {selected?.sublabel ?? (loading ? "Please wait" : "Search by type, division, or branch")}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-lg p-0 shadow-lg"
      >
        <Command>
          <CommandInput placeholder="Search workflows…" />
          <CommandList className="max-h-[22rem] p-1.5">
            <CommandEmpty>No matching workflow found.</CommandEmpty>
            <CommandGroup className="p-0">
              {options.map((option) => {
                const isSelected = option.value === String(value);
                return (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.sublabel ?? ""} ${option.value}`}
                    onSelect={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                    className="mb-1 min-h-14 items-start gap-3 rounded-md px-3 py-2.5 last:mb-0"
                  >
                    <span
                      className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md ${
                        isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <Layers className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block text-sm font-medium leading-5 text-foreground">
                        {option.label}
                      </span>
                      {option.sublabel && (
                        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                          {option.sublabel}
                        </span>
                      )}
                    </span>
                    <Check className={`mt-1 size-4 shrink-0 text-primary ${isSelected ? "opacity-100" : "opacity-0"}`} />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const JSON_RESULT_KEY = "JSON_F52E2B61-18A1-11d1-B105-00805F49916B";

const parseJsonSafely = <T,>(value: unknown, fallback: T): T => {
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

const normalizeStage = (stage: Partial<StageOrderItem> | null | undefined): StageOrderItem => ({
  ...emptyStage(),
  ...stage,
  approver_ecno: String(stage?.approver_ecno ?? ""),
  stage: String(stage?.stage ?? ""),
  required_approvals: String(stage?.required_approvals ?? "1"),
  is_mandatory: stage?.is_mandatory === "N" ? "N" : "Y",
  escalation_hours: String(stage?.escalation_hours ?? "24"),
  approver_condition: String(stage?.approver_condition ?? ""),
  next_approver_ecno: String(stage?.next_approver_ecno ?? ""),
  can_forward: stage?.can_forward === "N" ? "N" : "Y",
  can_backward: stage?.can_backward === "Y" ? "Y" : "N",
  can_edit_data: stage?.can_edit_data === "Y" ? "Y" : "N",
});

const parseStageOrder = (value: unknown): StageOrderItem[] => {
  const rawStages = Array.isArray(value)
    ? value
    : parseJsonSafely<Partial<StageOrderItem>[]>(value, []);

  if (!Array.isArray(rawStages)) return [];

  return rawStages.map((stage) => normalizeStage(stage));
};

const extractWorkflowPayload = (
  responseData: any,
  workflowId: number
): { workflow: WorkflowApiRow | null; workflowTypes: WorkflowApiTypeRow[] } => {
  const dataRows = Array.isArray(responseData?.decrypted?.data)
    ? responseData.decrypted.data
    : Array.isArray(responseData?.data)
      ? responseData.data
      : ([] as Array<Record<string, any>>);

  const jsonPayload = dataRows
    .map((row: Record<string, any>) => row?.[JSON_RESULT_KEY])
    .find((value: unknown) => typeof value === "string");

  const parsedPayload = jsonPayload
    ? parseJsonSafely<{ workflows?: WorkflowApiRow[] }>(jsonPayload, {})
    : responseData?.workflows
      ? responseData
      : null;

  const payloadWorkflows = Array.isArray(parsedPayload?.workflows)
    ? parsedPayload.workflows
    : Array.isArray(dataRows?.[0]?.workflows)
      ? dataRows[0].workflows
      : [];

  const payloadWorkflow =
    payloadWorkflows.find((row: WorkflowApiRow) => String(row.workflow_id) === String(workflowId)) ??
    payloadWorkflows[0] ??
    null;

  if (payloadWorkflow) {
    return {
      workflow: payloadWorkflow,
      workflowTypes: Array.isArray(payloadWorkflow.workflow_types)
        ? payloadWorkflow.workflow_types
        : [],
    };
  }

  const directTypeRows = dataRows.filter(
    (row: Record<string, any>): row is WorkflowApiTypeRow =>
      row &&
      typeof row === "object" &&
      (row.workflow_types_id != null || row.workflow_types_name != null)
  );

  return {
    workflow: null,
    workflowTypes: directTypeRows,
  };
};

// ─── WorkflowTypeCard ─────────────────────────────────────────────────────────

const WorkflowTypeCard: React.FC<{
  type: WorkflowType;
  typeIndex: number;
  employeeOptions: { label: string; value: string }[];
  allDepartments: CascadeOption[];
  /**
   * Departments already held by ANOTHER workflow of this entity type (dept_sno → that workflow's
   * label). The Department picker leaves them out — a department has one workflow per entity type —
   * unless this type already has them selected.
   */
  claimedDepts: ReadonlyMap<string, string>;
  /**
   * What a stage condition can test for this kind of workflow, from the field registry.
   * null = not known yet (loading / failed) · [] = this kind of workflow has no conditions.
   */
  conditionFields: ConditionFieldDef[] | null;
  entityType?: string;
  lookups: ConditionLookups;
  onChange: (i: number, field: keyof WorkflowType, value: any) => void;
  onStageChange: (
    ti: number,
    si: number,
    field: keyof StageOrderItem,
    value: any
  ) => void;
  onAddStage: (ti: number) => void;
  onRemoveStage: (ti: number, si: number) => void;
  onMoveStage: (ti: number, si: number, dir: "up" | "down") => void;
  onRemove: (i: number) => void;
  removable?: boolean;
}> = React.memo(
  ({
    type,
    typeIndex,
    employeeOptions,
    allDepartments,
    claimedDepts,
    conditionFields,
    entityType,
    lookups,
    onChange,
    onStageChange,
    onAddStage,
    onRemoveStage,
    onMoveStage,
    onRemove,
    removable = true,
  }) => {
    const [stagesOpen, setStagesOpen] = useState(true);
    const routing = !!conditionFields && conditionFields.length > 0;
    const isPurchaseOrder = entityType === "PurchaseOrder";
    const { workflowTypeFields: rawTypeFields } = useApprovalFlowHierarchy(
      type.com_snos.map(Number),
      type.div_snos.map(Number),
      type.brn_snos.map(Number)
    );
    // The type's saved selections are strings (see handleSelectById) but the master
    // options carry raw numeric ids, and the multi-select matches with ===. Without
    // this, a saved department shows no chip or tick, and clicking it adds a second
    // copy instead of deselecting it — so departments couldn't be removed on edit.
    // The Department picker offers a department that has no workflow yet for this entity type (e.g. one
    // just added) or is already in this workflow; ones another workflow of the type holds are left out.
    // Branch access needs no extra check here: the branch options come from the user's own hierarchy and
    // the department list is scoped to it by the backend.
    const workflowTypeFields = useMemo(
      () =>
        rawTypeFields.map((f) => {
          if (!f.options) return f;
          const options = f.options.map((o) => ({ ...o, value: String(o.value) }));
          return {
            ...f,
            options: f.field === "dept_snos" ? departmentsOfferedForWorkflow(options, claimedDepts, type.dept_snos) : options,
          };
        }),
      [rawTypeFields, claimedDepts, type.dept_snos]
    );
    // Departments of the chosen branches that are not offered, and which workflow holds them.
    const hiddenDepts = useMemo(() => {
      if (claimedDepts.size === 0) return [];
      const offered = new Set(
        (workflowTypeFields.find((f) => f.field === "dept_snos")?.options ?? []).map((o) => String(o.value))
      );
      return (rawTypeFields.find((f) => f.field === "dept_snos")?.options ?? [])
        .filter((o) => claimedDepts.has(String(o.value)) && !offered.has(String(o.value)))
        .map((o) => ({ name: o.label, workflow: claimedDepts.get(String(o.value)) ?? "another workflow" }));
    }, [claimedDepts, rawTypeFields, workflowTypeFields]);

    const handleTypeField = useCallback(
      (field: string, v: any) => {
        if (field === "com_snos") {
          onChange(typeIndex, "com_snos", v);
          onChange(typeIndex, "div_snos", []);
          onChange(typeIndex, "brn_snos", []);
          onChange(typeIndex, "dept_snos", []);
        } else if (field === "div_snos") {
          onChange(typeIndex, "div_snos", v);
          onChange(typeIndex, "brn_snos", []);
          onChange(typeIndex, "dept_snos", []);
        } else if (field === "brn_snos") {
          onChange(typeIndex, "brn_snos", v);
          // Drop any already-selected departments that no longer belong to one of
          // the newly-selected branches, so a stale dept can't survive into save.
          const validBrn = new Set((v as string[]).map(String));
          const stillValid = type.dept_snos.filter((deptSno) => {
            const dept = allDepartments.find((d) => String(d.value) === String(deptSno));
            return dept?.brn_sno != null && validBrn.has(String(dept.brn_sno));
          });
          onChange(typeIndex, "dept_snos", stillValid);
        } else {
          onChange(typeIndex, field as keyof WorkflowType, v);
        }
      },
      [typeIndex, onChange, allDepartments, type.dept_snos]
    );

    return (
      <Card className="border-2">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="secondary" className="text-xs">
                Type {typeIndex + 1}
              </Badge>
              <span className="font-medium text-sm">
                {type.workflow_types_name || "Unnamed Type"}
              </span>
              {!type.is_active && (
                <Badge variant="destructive" className="text-xs">
                  Inactive
                </Badge>
              )}
              {type.brn_snos.length > 0 && (
                <Badge variant="outline" className="text-xs">
                  {type.brn_snos.length} Branch{type.brn_snos.length > 1 ? "es" : ""}
                </Badge>
              )}
              {type.dept_snos.length > 0 && (
                <Badge variant="outline" className="text-xs">
                  {type.dept_snos.length} Dept{type.dept_snos.length > 1 ? "s" : ""}
                </Badge>
              )}
              <Badge variant="outline" className="text-xs">
                {type.stages.length} Stage{type.stages.length !== 1 ? "s" : ""}
              </Badge>
            </div>
            {removable && (
              <Button
                onClick={() => onRemove(typeIndex)}
                variant="ghost"
                size="icon"
                className="text-red-500 hover:text-red-600 h-8 w-8 shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <CustomInputField
            {...workflowTypeFields[0]}
            value={type.workflow_types_name}
            onChange={(v) => onChange(typeIndex, "workflow_types_name", v)}
          />
          <CustomInputField
            {...workflowTypeFields[1]}
            value={type.workflow_types_description}
            onChange={(v) => onChange(typeIndex, "workflow_types_description", v)}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {workflowTypeFields.slice(2, 6).map((fc) => (
              <CustomInputField
                key={fc.field}
                {...fc}
                value={type[fc.field as keyof WorkflowType] as string[]}
                onChange={(v) => handleTypeField(fc.field, v)}
              />
            ))}
          </div>
          {hiddenDepts.length > 0 && (
            <p className="text-[11px] text-muted-foreground" data-testid="hidden-departments">
              {hiddenDepts.length} department{hiddenDepts.length > 1 ? "s" : ""} not listed — already in another
              workflow of this entity type:{" "}
              {hiddenDepts.slice(0, 3).map((d) => `${d.name} (${d.workflow})`).join(", ")}
              {hiddenDepts.length > 3 ? ` +${hiddenDepts.length - 3} more` : ""}.
            </p>
          )}
          <CustomInputField
            {...workflowTypeFields[6]}
            value={type.is_active}
            onChange={(v) => onChange(typeIndex, "is_active", v)}
          />

          {/* Stages */}
          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide hover:text-foreground transition-colors"
                onClick={() => setStagesOpen((o) => !o)}
              >
                {stagesOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                Stages ({type.stages.length})
              </button>
              {stagesOpen && (
                <Button onClick={() => onAddStage(typeIndex)} size="sm" variant="outline">
                  <Plus className="w-3 h-3 mr-1" /> Add Stage
                </Button>
              )}
            </div>

            {stagesOpen && (
              <div className="space-y-3">
                {type.stages.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No stages yet. Click "Add Stage" to begin.
                  </p>
                )}
                {type.stages.map((stage, si) => (
                  <Card key={si} className="border bg-muted/20">
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col gap-1 pt-1">
                          <Button onClick={() => onMoveStage(typeIndex, si, "up")} disabled={si === 0} variant="outline" size="icon" className="h-6 w-6">
                            <ArrowUp className="w-3 h-3" />
                          </Button>
                          <Badge variant="secondary" className="justify-center text-xs px-1">{si + 1}</Badge>
                          <Button onClick={() => onMoveStage(typeIndex, si, "down")} disabled={si === type.stages.length - 1} variant="outline" size="icon" className="h-6 w-6">
                            <ArrowDown className="w-3 h-3" />
                          </Button>
                        </div>

                        <div className="flex-1 space-y-3">
                          <div className="grid grid-cols-2 gap-3">
                            <CustomInputField field="stage" label="Stage Name" type="text" placeholder="e.g., Manager Review" require={true} input={true} view={true} value={stage.stage} onChange={(v) => onStageChange(typeIndex, si, "stage", v)} />
                            <CustomInputField field="approver_ecno" label="Approver" type="select" placeholder="Select approver" require={true} input={true} view={true} options={employeeOptions} value={stage.approver_ecno} onChange={(v) => onStageChange(typeIndex, si, "approver_ecno", v)} />
                          </div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <CustomInputField field="required_approvals" label="Required Approvals" type="number" min="1" input={true} view={true} value={stage.required_approvals} onChange={(v) => onStageChange(typeIndex, si, "required_approvals", v)} />
                            <CustomInputField field="is_mandatory" label="Is Mandatory" type="select" input={true} view={true} options={YN_OPTIONS} value={stage.is_mandatory} onChange={(v) => onStageChange(typeIndex, si, "is_mandatory", v)} />
                            <CustomInputField field="escalation_hours" label={routing ? "Alternate can act after (hours)" : "Escalation Hours"} type="number" min="1" input={true} view={true} value={stage.escalation_hours} onChange={(v) => onStageChange(typeIndex, si, "escalation_hours", v)} />
                            <CustomInputField field="next_approver_ecno" label="Next Approver" type="select" placeholder="Select (optional)" input={true} view={true} options={[{ label: "None", value: "0" }, ...employeeOptions]} value={stage.next_approver_ecno} onChange={(v) => onStageChange(typeIndex, si, "next_approver_ecno", v)} />
                          </div>
                          <div className={`grid grid-cols-2 gap-3 ${routing ? (isPurchaseOrder ? "sm:grid-cols-4" : "sm:grid-cols-3") : (isPurchaseOrder ? "sm:grid-cols-5" : "sm:grid-cols-4")}`}>
                            {!routing && (
                              <CustomInputField field="approver_condition" label="Approver Condition" type="text" placeholder="e.g., amount > 50000" input={true} view={true} value={stage.approver_condition} onChange={(v) => onStageChange(typeIndex, si, "approver_condition", v)} />
                            )}
                            <CustomInputField field="can_forward" label="Can Forward" type="select" input={true} view={true} options={YN_OPTIONS} value={stage.can_forward} onChange={(v) => onStageChange(typeIndex, si, "can_forward", v)} />
                            <CustomInputField field="can_backward" label="Can Backward" type="select" input={true} view={true} options={YN_OPTIONS} value={stage.can_backward} onChange={(v) => onStageChange(typeIndex, si, "can_backward", v)} />
                            <CustomInputField field="can_edit_data" label="Can Edit Data" type="select" input={true} view={true} options={YN_OPTIONS} value={stage.can_edit_data} onChange={(v) => onStageChange(typeIndex, si, "can_edit_data", v)} />
                            {isPurchaseOrder && (
                              <CustomInputField field="can_select_quotation" label="Quotation Selection" type="select" input={true} view={true} options={YN_OPTIONS} value={stage.can_select_quotation === "Y" ? "Y" : "N"} onChange={(v) => onStageChange(typeIndex, si, "can_select_quotation", v)} />
                            )}
                          </div>
                          {routing && (
                            <div className="space-y-3 border-t pt-3" data-testid="stage-routing">
                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  When is this stage required?
                                </p>
                                {si === 0 ? (
                                  <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                                    <span className="font-medium text-foreground">Always required.</span> The first stage is
                                    where every requisition starts, so it cannot have a condition.
                                    {normalizeCondition(stage.condition) && (
                                      <span className="ml-1 text-red-600">
                                        This stage still has one ({describeCondition(stage.condition, conditionFields, lookups)}) — remove it below.
                                      </span>
                                    )}
                                  </p>
                                ) : null}
                                {(si > 0 || normalizeCondition(stage.condition)) && (
                                  <StageConditionEditor
                                    value={stage.condition}
                                    fields={conditionFields ?? []}
                                    lookups={lookups}
                                    onChange={(next) => onStageChange(typeIndex, si, "condition", next)}
                                  />
                                )}
                              </div>
                              <div className="space-y-1.5">
                                <CustomInputField
                                  field="alternates"
                                  label="Alternate approvers (optional)"
                                  type="multi-select"
                                  placeholder="None — only the approver above can act"
                                  input={true}
                                  view={true}
                                  options={employeeOptions.filter((o) => o.value !== stage.approver_ecno)}
                                  value={stage.alternates ?? []}
                                  onChange={(v: string[]) => onStageChange(typeIndex, si, "alternates", v ?? [])}
                                />
                                <p className="text-[11px] text-muted-foreground">
                                  An alternate sees this request and can act on it once it has waited here longer than the
                                  hours set above.
                                </p>
                              </div>
                            </div>
                          )}
                          {!routing && (normalizeCondition(stage.condition) || (stage.alternates ?? []).length > 0) && (
                            <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-200" data-testid="routing-notice">
                              {conditionFields === null
                                ? "This stage has a condition or alternates. They are kept as they are, but cannot be shown or changed until the condition fields for this workflow have loaded."
                                : "This kind of workflow does not support conditions or alternates, so the ones saved on this stage will be removed when you save."}
                            </p>
                          )}
                        </div>

                        <Button onClick={() => onRemoveStage(typeIndex, si)} variant="ghost" size="icon" className="text-red-500 hover:text-red-600 h-8 w-8">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }
);

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ApprovalFlowDynamic() {
  const { canCreate, canEdit, canDelete } = usePermissions();
  const canSave = canCreate("ApprovalWorkflowPage") || canEdit("ApprovalWorkflowPage");
  const canRemove = canDelete("ApprovalWorkflowPage");

  // ── List ──────────────────────────────────────────────────────────────────
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const { data: listData, loading: listLoading } = useFetch<{ data: WorkflowMasterRow[] }>(
    apiGetWorkflows, "", null, listRefreshKey
  );
  const workflows: WorkflowMasterRow[] = useMemo(
    () => (Array.isArray(listData?.data) ? listData!.data : []),
    [listData]
  );
  // ── Panel / selection state ───────────────────────────────────────────────
  const [mode, setMode] = useState<PanelMode>("idle");
  const [selectedId, setSelectedId] = useState<string>("");       // drives the select dropdown
  const [selectedRow, setSelectedRow] = useState<WorkflowMasterRow | null>(null);

  // ── Employees ─────────────────────────────────────────────────────────────
  const [employeeOptions, setEmployeeOptions] = useState<{ label: string; value: string }[]>([]);
  // Non-staff designation users (Executive Director, Managing Director,
  // IA-CBE3, ...) — approver_ecno is opaque free text stored in
  // workflow_stage.stage_order_json (no FK to any staff table), so their
  // login_id works as an approver identity exactly like a staff ecno, with
  // no backend change. Merged into the same dropdown as employeeOptions.
  const [nonStaffOptions, setNonStaffOptions] = useState<{ label: string; value: string }[]>([]);
  const approverOptions = useMemo(
    () => [...employeeOptions, ...nonStaffOptions],
    [employeeOptions, nonStaffOptions]
  );

  // ── Create state ──────────────────────────────────────────────────────────
  const [createWorkflow, setCreateWorkflow] = useState<WorkflowFormData>(emptyWorkflow);
  const [createTypes, setCreateTypes] = useState<WorkflowTypeExtended[]>([emptyType()]);
  const [createSaving, setCreateSaving] = useState(false);
  const [savedWorkflowId, setSavedWorkflowId] = useState<number | null>(null);

  // ── Edit state ────────────────────────────────────────────────────────────
  const [editWorkflow, setEditWorkflow] = useState<WorkflowFormData>(emptyWorkflow);
  const [editTypes, setEditTypes] = useState<WorkflowTypeExtended[]>([]);
  const [editSaving, setEditSaving] = useState(false);

  // ── Delete state ──────────────────────────────────────────────────────────
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null);
  const [deleting, setDeleting] = useState(false);

  const { postData } = usePost<any>();
  const { updateData } = useUpdate<any>();
  const { deleteData } = useDelete<any>();
  const { workflowFields, entityTypeCount, hierarchyData, allDepartments } = useApprovalFlowHierarchy();
  const isSaving = createSaving || editSaving;

  // What a stage condition can test depends on the kind of workflow (what "amount" means for a PR is not
  // what it means for a payment): load the field registry for the entity the workflow being created /
  // edited is for. null = not known (nothing chosen yet, loading, or the request failed) — never "none".
  const activeEntityType = (mode === "create" ? createWorkflow.entity_type : editWorkflow.entity_type) || "";
  const { data: conditionFieldsResp, loading: conditionFieldsLoading, error: conditionFieldsError } =
    useFetch<{ data: ConditionFieldDef[] }>(
      activeEntityType ? apiGetConditionFields : null,
      "",
      activeEntityType ? { entity_type: activeEntityType } : null
    );
  const conditionFields: ConditionFieldDef[] | null = useMemo(() => {
    if (!activeEntityType || conditionFieldsLoading || conditionFieldsError || !conditionFieldsResp) return null;
    return Array.isArray(conditionFieldsResp.data) ? conditionFieldsResp.data : [];
  }, [activeEntityType, conditionFieldsLoading, conditionFieldsError, conditionFieldsResp]);
  // The masters that supply the choices of list fields (categories, priorities, suppliers, ...).
  const conditionSources = useMemo(
    () => [...new Set((conditionFields ?? []).map((f) => f.option_source).filter((src): src is string => !!src))],
    [conditionFields]
  );
  const { options: conditionMasters } = useMasterOptions(conditionSources);
  const conditionLookups: ConditionLookups = conditionMasters ?? {};

  useEffect(() => {
    postData(apiGetSignEmployee, {})
      .then((res: any) => {
        const list: any[] = Array.isArray(res?.data) ? res.data : [];
        setEmployeeOptions(list.map((e) => ({ label: `${e.ename} (${e.ecno})`, value: e.ecno })));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    axios.get(apiNonStaffList)
      .then((res: any) => {
        const list: any[] = Array.isArray(res?.data?.data) ? res.data.data : [];
        setNonStaffOptions(
          list.map((u) => ({ label: `${u.full_name} — ${u.designation_name} (${u.login_id})`, value: u.login_id }))
        );
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Dropdown options ──────────────────────────────────────────────────────
  // Short "PR · TCS · TCS-Coimbatore" labels (just "KYC" for KYC) instead of the
  // full "<name> (<code>)" — the full name and code stay in the details card.
  const workflowLabels = useMemo(() => buildWorkflowLabels(workflows), [workflows]);
  const workflowOptionParts = useMemo(() => buildWorkflowOptionParts(workflows), [workflows]);
  const workflowOptions = useMemo(
    () => workflows.map((wf) => {
      const parts = workflowOptionParts.get(wf.workflow_id);
      return {
        label: parts?.title ?? workflowLabels.get(wf.workflow_id) ?? wf.workflow_name,
        sublabel: parts?.scope ? `(${parts.scope})` : undefined,
        value: String(wf.workflow_id),
      };
    }),
    [workflows, workflowLabels, workflowOptionParts]
  );

  // ── Departments already held by another workflow of this entity type ──────
  // A department has one workflow per entity type, so each type's Department picker leaves out the
  // ones the OTHER workflows of this entity type hold, and offers the rest: departments with no
  // workflow yet (e.g. newly added) plus the ones already in the workflow being edited.
  const editingWorkflowId = mode === "create" ? undefined : selectedRow?.workflow_id;
  const siblingWorkflowIds = useMemo(
    () =>
      activeEntityType
        ? workflows
            .filter((w) => w.entity_type === activeEntityType && w.workflow_id !== editingWorkflowId)
            .map((w) => w.workflow_id)
        : [],
    [workflows, activeEntityType, editingWorkflowId]
  );
  const [claimedByWorkflow, setClaimedByWorkflow] = useState<Map<string, number>>(() => new Map());
  useEffect(() => {
    if (siblingWorkflowIds.length === 0) {
      setClaimedByWorkflow(new Map());
      return;
    }
    let cancelled = false;
    Promise.all(
      siblingWorkflowIds.map(async (id) => {
        try {
          const res = await axios.get(apiGetWorkflowTypes(id));
          const { workflowTypes } = extractWorkflowPayload(res.data, id);
          return departmentsHeldBy(workflowTypes).map((dept) => [dept, id] as [string, number]);
        } catch {
          // If one workflow can't be read, don't hide anything on its account.
          return [] as [string, number][];
        }
      })
    ).then((held) => {
      if (!cancelled) setClaimedByWorkflow(new Map(held.flat()));
    });
    return () => {
      cancelled = true;
    };
  }, [siblingWorkflowIds]);
  const claimedDepts = useMemo(() => {
    const out = new Map<string, string>();
    for (const [dept, id] of claimedByWorkflow) out.set(dept, workflowLabels.get(id) ?? `Workflow #${id}`);
    return out;
  }, [claimedByWorkflow, workflowLabels]);

  // ── Branch parent lookup ──────────────────────────────────────────────────
  const buildBranchParent = useCallback((): Record<string, { div_sno: string; com_sno: string }> => {
    const map: Record<string, { div_sno: string; com_sno: string }> = {};
    for (const com of hierarchyData?.companies ?? []) {
      for (const div of com.divisions ?? []) {
        for (const brn of div.branches ?? []) {
          map[String(brn.brn_sno)] = { div_sno: String(div.div_sno), com_sno: String(com.com_sno) };
        }
      }
    }
    return map;
  }, [hierarchyData]);

  // ── Department parent lookup ────────────────────────────────────────────
  // Each department master row already carries its own real com_sno/div_sno/brn_sno
  // (see backend CommonMasterRepo fieldMappings for DeptMaster). Using this instead of
  // pairing every selected branch with every selected department avoids producing
  // nonsensical combinations when a workflow type spans multiple branches/departments
  // that don't actually belong together (e.g. same-named departments under different
  // companies/branches).
  // The department's branch comes from the department master, but company/division come from that
  // branch's real parent in the hierarchy. dept_master.div_sno can disagree with the branch's division
  // (e.g. dept says SKJ, branch sits under SKTM); saving the dept's value wrote rows that PR routing
  // (exact com/div/brn/dept match) never found, and that the list label showed under the wrong division.
  const buildDeptParent = useCallback((): Record<string, { com_sno: string; div_sno: string; brn_sno: string }> => {
    const bp = buildBranchParent();
    const map: Record<string, { com_sno: string; div_sno: string; brn_sno: string }> = {};
    for (const d of allDepartments) {
      const brn = String(d.brn_sno ?? "");
      map[String(d.value)] = {
        com_sno: bp[brn]?.com_sno ?? String(d.com_sno ?? ""),
        div_sno: bp[brn]?.div_sno ?? String(d.div_sno ?? ""),
        brn_sno: brn,
      };
    }
    return map;
  }, [allDepartments, buildBranchParent]);

  // ── Type/stage handlers factory ───────────────────────────────────────────
  const makeHandlers = (
    setter: React.Dispatch<React.SetStateAction<WorkflowTypeExtended[]>>,
    getTypes: () => WorkflowTypeExtended[]
  ) => ({
    updateType: (index: number, field: keyof WorkflowType, value: any) =>
      setter((prev) => prev.map((t, i) => (i === index ? { ...t, [field]: value } : t))),
    removeType: (index: number) => {
      const t = getTypes()[index];
      if (t._typeIds.length > 0) {
        // Saved type — deleting it touches the database, so confirm first.
        setPendingDelete({
          kind: "type",
          index,
          label: t.workflow_types_name || `Type ${index + 1}`,
        });
      } else {
        setter((prev) => prev.filter((_, i) => i !== index));
      }
    },
    addStage: (ti: number) =>
      setter((prev) => prev.map((t, i) => (i === ti ? { ...t, stages: [...t.stages, emptyStage()] } : t))),
    updateStage: (ti: number, si: number, field: keyof StageOrderItem, value: any) =>
      setter((prev) =>
        prev.map((t, i) =>
          i === ti ? { ...t, stages: t.stages.map((s, j) => (j === si ? { ...s, [field]: value } : s)) } : t
        )
      ),
    removeStage: (ti: number, si: number) =>
      setter((prev) => prev.map((t, i) => (i === ti ? { ...t, stages: t.stages.filter((_, j) => j !== si) } : t))),
    moveStage: (ti: number, si: number, dir: "up" | "down") =>
      setter((prev) =>
        prev.map((t, i) => {
          if (i !== ti) return t;
          const arr = [...t.stages];
          const target = dir === "up" ? si - 1 : si + 1;
          if (target < 0 || target >= arr.length) return t;
          [arr[si], arr[target]] = [arr[target], arr[si]];
          return { ...t, stages: arr };
        })
      ),
  });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ch = useMemo(() => makeHandlers(setCreateTypes, () => createTypes), [createTypes]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eh = useMemo(() => makeHandlers(setEditTypes, () => editTypes), [editTypes]);

  // ── Select workflow from dropdown ─────────────────────────────────────────
  const handleSelectById = useCallback(
    async (id: string) => {
      setSelectedId(id);
      if (!id) { setMode("idle"); setSelectedRow(null); return; }

      const wf = workflows.find((w) => String(w.workflow_id) === id);
      if (!wf) return;

      setSelectedRow(wf);
      setMode("loading");
      try {
        const typesRes = await axios.get(apiGetWorkflowTypes(wf.workflow_id));
        const { workflow: payloadWorkflow, workflowTypes: workflowTypeRows } =
          extractWorkflowPayload(typesRes.data, wf.workflow_id);

        const bp = buildBranchParent();
        const groups: Record<string, WorkflowTypeExtended> = {};

        for (const row of workflowTypeRows) {
          const name = String(row.workflow_types_name ?? "").trim();
          const stages = parseStageOrder(
            row.stage_order_json ?? row.stages?.[0]?.stage_order_json
          );
          const groupKey = `${name}__${row.is_active ?? "Y"}__${JSON.stringify(stages)}`;

          if (!groups[groupKey]) {
            groups[groupKey] = {
              workflow_types_name: name,
              workflow_types_description: String(row.workflow_types_description ?? ""),
              com_snos: [],
              div_snos: [],
              brn_snos: [],
              dept_snos: [],
              is_active: row.is_active === "Y",
              stages,
              _typeIds: [],
              _rows: [],
            };
          }
          const g = groups[groupKey];
          const brn = String(row.brn_sno ?? "");
          const dept = String(row.dept_sno ?? "");
          if (brn && !g.brn_snos.includes(brn)) g.brn_snos.push(brn);
          if (dept && !g.dept_snos.includes(dept)) g.dept_snos.push(dept);
          if (bp[brn]) {
            if (!g.com_snos.includes(bp[brn].com_sno)) g.com_snos.push(bp[brn].com_sno);
            if (!g.div_snos.includes(bp[brn].div_sno)) g.div_snos.push(bp[brn].div_sno);
          }
          if (row.workflow_types_id != null) {
            g._typeIds.push(row.workflow_types_id);
            g._rows.push({ id: row.workflow_types_id, dept_sno: dept, brn_sno: brn });
          }
        }

        setEditWorkflow({
          workflow_name: payloadWorkflow?.workflow_name ?? wf.workflow_name,
          workflow_code: payloadWorkflow?.workflow_code ?? wf.workflow_code,
          entity_type: payloadWorkflow?.entity_type ?? wf.entity_type,
          description: payloadWorkflow?.description ?? wf.description ?? "",
          is_active: (payloadWorkflow?.is_active ?? wf.is_active) === "Y",
        });
        setEditTypes(Object.values(groups));
        setMode("edit");
      } catch (error) {
        toast.error(getErrorMessage(error, "Failed to load workflow details"));
        setMode("idle");
        setSelectedRow(null);
        setSelectedId("");
      }
    },
    [workflows, buildBranchParent]
  );
  const handleNewWorkflow = useCallback(() => {
    setSelectedId("");
    setSelectedRow(null);
    setCreateWorkflow(emptyWorkflow());
    setCreateTypes([emptyType()]);
    setSavedWorkflowId(null);
    setMode("create");
  }, []);

  const handleReset = useCallback(() => {
    setSelectedId("");
    setSelectedRow(null);
    setMode("idle");
    setCreateWorkflow(emptyWorkflow());
    setCreateTypes([emptyType()]);
    setSavedWorkflowId(null);
  }, []);

  const handleDiscard = useCallback(() => {
    if (mode === "create") {
      setCreateWorkflow(emptyWorkflow());
      setCreateTypes([emptyType()]);
      setSavedWorkflowId(null);
    } else if (mode === "edit" && selectedId) {
      handleSelectById(selectedId);
    }
  }, [mode, selectedId, handleSelectById]);

  // ── Create submit ─────────────────────────────────────────────────────────
  const validateCreate = useCallback((): boolean => {
    if (!createWorkflow.workflow_name || !createWorkflow.entity_type) {
      toast.error("Workflow name and entity type are required"); return false;
    }
    for (const [i, t] of createTypes.entries()) {
      if (!t.workflow_types_name?.trim()) { toast.error(`Type ${i + 1} must have a name`); return false; }
      if (!t.brn_snos.length || !t.dept_snos.length) {
        toast.error(`"${t.workflow_types_name}" needs at least one branch and department`); return false;
      }
      if (!t.stages.length || t.stages.some((s) => !s.stage || !s.approver_ecno)) {
        toast.error(`"${t.workflow_types_name}" — each stage needs a name and approver`); return false;
      }
      const routingProblem = validateStageRouting(t.stages, conditionFields);
      if (routingProblem) { toast.error(`"${t.workflow_types_name}" — ${routingProblem}`); return false; }
    }
    return true;
  }, [createWorkflow, createTypes, conditionFields]);

  const handleCreateSubmit = useCallback(async () => {
    if (!validateCreate()) return;
    setCreateSaving(true);
    const count = entityTypeCount[createWorkflow.entity_type] || 0;
    const autoCode = `WF_${createWorkflow.entity_type}_${String(count + 1).padStart(3, "0")}`;
    const dp = buildDeptParent();
    // One row per selected department, using that department's own real com/div/brn —
    // never a branch × department cross-join (a department not belonging to a selected
    // branch is silently dropped rather than paired with the wrong branch).
    const expandedTypes = createTypes.flatMap((t) =>
      t.dept_snos
        .filter((dept) => dp[String(dept)] && t.brn_snos.map(String).includes(dp[String(dept)].brn_sno))
        .map((dept) => ({
          workflow_types_name: t.workflow_types_name,
          workflow_types_description: t.workflow_types_description,
          com_sno: dp[String(dept)].com_sno,
          div_sno: dp[String(dept)].div_sno,
          brn_sno: dp[String(dept)].brn_sno,
          dept_sno: dept,
          is_active: t.is_active ? "Y" : "N",
          stage_order_json: serializeStages(t.stages, conditionFields),
        }))
    );
    // The stored procedure rejects an empty workflow_types array. A type/branch/department
    // combination can pass validateCreate() but still expand to zero rows if none of the
    // selected departments actually belong to one of the selected branches — catch that
    // here instead of sending a request the backend will reject with a 500.
    if (expandedTypes.length === 0) {
      toast.error("No department belongs to the selected branch(es) for any type — check branch/department selection");
      setCreateSaving(false);
      return;
    }

    // A company/division/branch/department can be in only ONE workflow per approval type (the
    // database refuses it too, sql/162). Say so before sending: a department ticked in two type
    // cards of this new workflow, or one another workflow of this entity type already holds.
    const deptLabel = (dept: string) =>
      allDepartments.find((d) => String(d.value) === String(dept))?.label ?? `#${dept}`;
    const seenDepts = new Set<string>();
    for (const row of expandedTypes) {
      const dept = String(row.dept_sno);
      if (seenDepts.has(dept)) {
        toast.error(`${deptLabel(dept)} is selected in more than one type — a department can only be in one type of a workflow`);
        setCreateSaving(false);
        return;
      }
      seenDepts.add(dept);
    }
    const clashes = findClaimedDepartments(expandedTypes.map((row) => row.dept_sno), claimedDepts);
    if (clashes.length > 0) {
      toast.error(describeDepartmentClashes(clashes.map((c) => ({ name: deptLabel(c.dept), workflow: c.workflow }))));
      setCreateSaving(false);
      return;
    }
    try {

      const data = await postData(apiSaveFullWorkflow, {
        workflow_name: createWorkflow.workflow_name,
        workflow_code: autoCode,
        entity_type: createWorkflow.entity_type,
        description: createWorkflow.description,
        is_active: createWorkflow.is_active ? "Y" : "N",
        workflow_types: expandedTypes,
      });
      setSavedWorkflowId(data?.data?.[0]?.workflow_id ?? null);
      toast.success(`Workflow saved! Code: ${autoCode}`);
      setListRefreshKey((k) => k + 1);
      setCreateWorkflow(emptyWorkflow());
      setCreateTypes([emptyType()]);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save workflow"));
    } finally {
      setCreateSaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validateCreate, createWorkflow, createTypes, entityTypeCount, buildDeptParent, conditionFields, allDepartments, claimedDepts]);

  // ── Edit submit ───────────────────────────────────────────────────────────
  const handleUpdateSubmit = useCallback(async () => {
    if (!selectedRow) return;
    if (!editWorkflow.workflow_name) { toast.error("Workflow name is required"); return; }

    const dp = buildDeptParent();
    const deptLabel = (dept: string) =>
      allDepartments.find((d) => String(d.value) === String(dept))?.label ?? `#${dept}`;
    const typeLabel = (t: WorkflowTypeExtended, i: number) => t.workflow_types_name || `Type ${i + 1}`;

    // A type card is one workflow_types row per department. Work out every change
    // up front — added departments, removed departments, new cards — and reject a
    // bad edit before the first write, so nothing is ever half-saved.
    const plans = editTypes
      .map((type, index) => ({ type, index, sync: planTypeRowSync(type._rows, type.dept_snos, type.brn_snos) }))
      // a card added with "Add Type" that was never filled in is just ignored
      .filter(({ type }) => type._rows.length > 0 || type.workflow_types_name || type.brn_snos.length || type.dept_snos.length);

    const claimedBy = new Map<string, number>();
    for (const { type, index } of plans) {
      for (const dept of new Set(type.dept_snos.map(String))) {
        const other = claimedBy.get(dept);
        if (other !== undefined) {
          toast.error(`${deptLabel(dept)} is selected in both "${typeLabel(editTypes[other], other)}" and "${typeLabel(type, index)}" — a department can only be in one type`);
          return;
        }
        claimedBy.set(dept, index);
      }
    }

    // ...and not one another workflow of this approval type already holds (the database refuses it
    // too, sql/162). Only departments being ADDED are checked: a department this workflow already
    // has stays editable even if an old duplicate exists, so the duplicate can be removed here.
    const clashes = findClaimedDepartments(plans.flatMap(({ sync }) => sync.addDepts), claimedDepts);
    if (clashes.length > 0) {
      toast.error(describeDepartmentClashes(clashes.map((c) => ({ name: deptLabel(c.dept), workflow: c.workflow }))));
      return;
    }

    for (const { type, index } of plans) {
      const routingProblem = validateStageRouting(type.stages, conditionFields);
      if (routingProblem) {
        toast.error(`"${typeLabel(type, index)}" — ${routingProblem}`);
        return;
      }
    }

    for (const { type, index, sync } of plans) {
      const isNew = type._rows.length === 0;
      if (isNew && (!type.workflow_types_name?.trim() || !type.brn_snos.length || !type.dept_snos.length)) {
        toast.error(`"${typeLabel(type, index)}" needs a name, at least one branch and one department`);
        return;
      }
      const stray = sync.addDepts.find(
        (dept) => !dp[dept] || !type.brn_snos.map(String).includes(dp[dept].brn_sno)
      );
      if (stray) {
        toast.error(`${deptLabel(stray)} doesn't belong to the branch(es) selected on "${typeLabel(type, index)}"`);
        return;
      }
      if (sync.keep.length + sync.addDepts.length === 0) {
        toast.error(`"${typeLabel(type, index)}" must keep at least one branch and department — use the delete button to remove the whole type`);
        return;
      }
    }
    if (!canRemove && plans.some(({ sync }) => sync.remove.length > 0)) {
      toast.error("You don't have permission to remove departments from a workflow type");
      return;
    }

    setEditSaving(true);
    let added = 0;
    let removed = 0;
    try {
      await updateData(apiUpdateWorkflow, null, {
        workflow_id: selectedRow.workflow_id,
        workflow_name: editWorkflow.workflow_name,
        description: editWorkflow.description,
        is_active: editWorkflow.is_active ? "Y" : "N",
      });

      for (const { type, sync } of plans) {
        // rows that stay: re-save name / description / active flag / stages
        for (const row of sync.keep) {
          await updateData(apiUpdateWorkflowType, null, {
            workflow_types_id: row.id,
            workflow_types_name: type.workflow_types_name,
            workflow_types_description: type.workflow_types_description,
            is_active: type.is_active ? "Y" : "N",
          });
          await updateData(apiUpdateWorkflowStage, null, {
            workflow_types_id: row.id,
            stage_order_json: serializeStages(type.stages, conditionFields),
          });
        }

        // newly selected departments: one row each, scoped to that department's own
        // com/div/brn (same rule as create — no branch × department cross-join).
        // Added before anything is removed so a failure midway never loses coverage.
        for (const dept of sync.addDepts) {
          const res = await postData(apiSaveWorkflowType, {
            workflow_id: selectedRow.workflow_id,
            workflow_types_name: type.workflow_types_name,
            workflow_types_description: type.workflow_types_description,
            com_sno: dp[dept].com_sno,
            div_sno: dp[dept].div_sno,
            brn_sno: dp[dept].brn_sno,
            dept_sno: dept,
            is_active: type.is_active ? "Y" : "N",
          });
          const newTypeId = res?.data?.[0]?.workflow_types_id;
          if (!newTypeId) throw new Error(`Could not add ${deptLabel(dept)} to "${type.workflow_types_name}"`);
          await postData(apiSaveWorkflowStage, {
            workflow_types_id: newTypeId,
            stage_order_json: serializeStages(type.stages, conditionFields),
          });
          added++;
        }

        // departments deselected on the card: retire their rows (soft delete)
        for (const row of sync.remove) {
          await deleteData(apiDeleteWorkflowType, {
            workflow_types_id: row.id,
            workflow_id: selectedRow.workflow_id,
          });
          removed++;
        }
      }

      const changes = [
        added ? `${added} department${added > 1 ? "s" : ""} added` : "",
        removed ? `${removed} removed` : "",
      ].filter(Boolean);
      toast.success(changes.length ? `Workflow updated — ${changes.join(", ")}` : "Workflow updated successfully!");
      setListRefreshKey((k) => k + 1);

      if (!editWorkflow.is_active) {
        // an inactive workflow drops out of the list and the detail API, so there
        // is nothing left to reload — go back to the picker
        handleReset();
      } else {
        // Reload from the database so the cards carry the ids of the rows just
        // created — otherwise a second Save would add the same departments again.
        await handleSelectById(String(selectedRow.workflow_id));
        setSelectedRow((prev) => prev
          ? { ...prev, workflow_name: editWorkflow.workflow_name, description: editWorkflow.description, is_active: "Y" }
          : prev
        );
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update workflow"));
      if (added + removed > 0) {
        // some departments were already added/removed before the failure — reload so
        // the cards show what is really saved instead of offering to re-add them
        setListRefreshKey((k) => k + 1);
        await handleSelectById(String(selectedRow.workflow_id));
      }
    } finally {
      setEditSaving(false);
    }
  }, [
    selectedRow, editWorkflow, editTypes, buildDeptParent, allDepartments, canRemove, conditionFields, claimedDepts,
    updateData, postData, deleteData, handleReset, handleSelectById,
  ]);

  // ── Delete ────────────────────────────────────────────────────────────────
  // Soft delete: the row's is_active flips to 'N' and it stops appearing, but
  // approvals already routed through it keep their history.
  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (pendingDelete.kind === "workflow") {
        if (!selectedRow) return;
        await deleteData(apiDeleteWorkflow, { workflow_id: selectedRow.workflow_id });
        toast.success(`"${selectedRow.workflow_name}" deleted`);
        setListRefreshKey((k) => k + 1);
        setSelectedId("");
        setSelectedRow(null);
        setMode("idle");
      } else {
        const type = editTypes[pendingDelete.index];
        for (const typeId of type._typeIds) {
          await deleteData(apiDeleteWorkflowType, {
            workflow_types_id: typeId,
            workflow_id: selectedRow?.workflow_id,
          });
        }
        setEditTypes((prev) => prev.filter((_, i) => i !== pendingDelete.index));
        toast.success(`"${pendingDelete.label}" deleted`);
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.error || "Delete failed");
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }, [pendingDelete, selectedRow, editTypes, deleteData]);

  const activeTypes  = (mode === "create" ? createTypes : editTypes);
  const activeWf     = mode === "create" ? createWorkflow : editWorkflow;
  const hasFormOpen  = mode === "create" || mode === "edit";

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-full lg:h-full bg-muted/30">

      {/* ── Page header ─────────────────────────────────────────────────── */}
      <PageHeader
        icon={Layers}
        title="Approval Workflows"
        description="Configure multi-stage approval chains per entity and branch"
      />

      {/* ── Body ────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden" style={{ minHeight: 0 }}>

        {/* ── LEFT PANEL ──────────────────────────────────────────────── */}
        <div className="w-full lg:w-80 xl:w-96 flex-shrink-0 bg-background border-b lg:border-b-0 lg:border-r lg:overflow-y-auto">
          <div className="p-5 space-y-5">

            {/* Select Workflow */}
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Workflow</p>
                <p className="mt-1 text-xs leading-4 text-muted-foreground">
                  Choose an approval flow to view or configure.
                </p>
              </div>
              <WorkflowPicker
                options={workflowOptions}
                value={selectedId}
                onChange={handleSelectById}
                loading={listLoading}
              />
            </div>

            {/* Workflow summary card — shown when a workflow is selected */}
            {selectedRow && mode !== "create" && (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Workflow Details
                </p>
                <Badge
                  variant={selectedRow.is_active === "Y" ? "default" : "secondary"}
                  className="gap-1.5 px-3 py-1.5 text-sm font-normal w-full justify-center"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {selectedRow.is_active === "Y" ? "Active" : "Inactive"}
                </Badge>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Name</p>
                  <p className="text-xs font-medium text-foreground break-words">{selectedRow.workflow_name}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Entity Type</p>
                  <p className="text-xs font-medium text-foreground">{selectedRow.entity_type}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Code</p>
                  <p className="text-xs font-medium font-mono text-foreground">{selectedRow.workflow_code}</p>
                </div>
                {selectedRow.description && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-0.5">Description</p>
                    <p className="text-xs text-foreground line-clamp-2">{selectedRow.description}</p>
                  </div>
                )}
              </div>
            )}

            {/* "Creating new" indicator */}
            {mode === "create" && (
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  New Workflow
                </p>
                <p className="text-xs text-muted-foreground">
                  Fill in the details on the right to create a new approval workflow.
                </p>
              </div>
            )}

            {/* Loading indicator */}
            {mode === "loading" && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading workflow…
              </div>
            )}

            {/* Action buttons — shown when form is open */}
            {hasFormOpen && canSave && (
              <div className="space-y-2 pt-1">
                <Button
                  className="w-full gap-2"
                  onClick={mode === "create" ? handleCreateSubmit : handleUpdateSubmit}
                  disabled={isSaving}
                >
                  {isSaving
                    ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <Save className="h-4 w-4" />}
                  {isSaving ? "Saving…" : "Save Changes"}
                </Button>
                <Button
                  variant="outline"
                  className="w-full gap-2"
                  onClick={handleDiscard}
                  disabled={isSaving}
                >
                  <RotateCcw className="h-4 w-4" />
                  Discard Changes
                </Button>
                {mode === "edit" && selectedRow && canRemove && (
                  <Button
                    variant="outline"
                    className="w-full gap-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                    onClick={() =>
                      setPendingDelete({ kind: "workflow", label: selectedRow.workflow_name })
                    }
                    disabled={isSaving}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Workflow
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="w-full text-muted-foreground text-sm"
                  onClick={handleReset}
                  disabled={isSaving}
                >
                  Clear Selection
                </Button>
              </div>
            )}

            {/* New Workflow button — shown when no form is open */}
            {!hasFormOpen && canSave && (
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={handleNewWorkflow}
              >
                <Plus className="h-4 w-4" />
                New Workflow
              </Button>
            )}

          </div>
        </div>

        {/* ── RIGHT PANEL ─────────────────────────────────────────────── */}
        <div className="flex-1 lg:overflow-y-auto">

          {/* Idle state */}
          {mode === "idle" && (
            <div className="flex flex-col items-center justify-center h-full min-h-64 gap-4 text-muted-foreground">
              <div className="bg-muted rounded-full p-6">
                <Layers size={40} className="opacity-30" />
              </div>
              <div className="text-center">
                <p className="text-base font-medium text-foreground/60">Select a Workflow</p>
                <p className="text-sm mt-1">
                  Choose a workflow from the left panel to view and edit its configuration.
                  Which request uses which approval type is set on the Approval Routing screen.
                </p>
              </div>
            </div>
          )}

          {/* Loading */}
          {mode === "loading" && (
            <div className="flex flex-col items-center justify-center h-full min-h-64 gap-4 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm">Loading workflow details…</p>
            </div>
          )}

          {/* Form (create or edit) */}
          {hasFormOpen && (
            <div className="p-5 space-y-5">

              {/* Right panel section header — mirrors role approval's "Screen Permissions" header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {mode === "create"
                      ? "New Workflow"
                      : <>
                          Workflow Configuration
                          {selectedRow && (
                            <span className="ml-2 font-normal text-muted-foreground">
                              — {workflowLabels.get(selectedRow.workflow_id) ?? selectedRow.workflow_name}
                            </span>
                          )}
                        </>}
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {mode === "create"
                      ? "Workflow code is auto-generated on save"
                      : "Edit settings, approval types, and stage configuration"}
                  </p>
                </div>
                {mode === "edit" && selectedRow && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="font-mono text-xs">
                      {selectedRow.workflow_code}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {selectedRow.entity_type}
                    </Badge>
                  </div>
                )}
              </div>

              {/* Basic info */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Basic Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {workflowFields.slice(0, 2).map((fc) => (
                      <CustomInputField
                        key={fc.field}
                        {...fc}
                        disabled={fc.disabled || (mode === "edit" && fc.field === "entity_type")}
                        value={activeWf[fc.field as keyof WorkflowFormData]}
                        onChange={(v) => {
                          if (mode === "create") {
                            setCreateWorkflow((prev) => {
                              const next = { ...prev, [fc.field]: v };
                              // keep the suggested name in step with the entity until the user types their own
                              if (fc.field === "entity_type" && v && (!prev.workflow_name || prev.workflow_name === `${prev.entity_type} Approval Workflow`))
                                next.workflow_name = `${v} Approval Workflow`;
                              return next;
                            });
                          } else {
                            setEditWorkflow((prev) => ({ ...prev, [fc.field]: v }));
                          }
                        }}
                      />
                    ))}
                  </div>
                  <CustomInputField
                    {...workflowFields[2]}
                    value={activeWf.description}
                    onChange={(v) =>
                      mode === "create"
                        ? setCreateWorkflow((p) => ({ ...p, description: v }))
                        : setEditWorkflow((p) => ({ ...p, description: v }))
                    }
                  />
                  <CustomInputField
                    {...workflowFields[3]}
                    value={activeWf.is_active}
                    onChange={(v) =>
                      mode === "create"
                        ? setCreateWorkflow((p) => ({ ...p, is_active: v }))
                        : setEditWorkflow((p) => ({ ...p, is_active: v }))
                    }
                  />
                </CardContent>
              </Card>

              {/* Workflow Types */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Workflow Types</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Each type expands into one entry per selected department, scoped to that department's own branch
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      mode === "create"
                        ? setCreateTypes((p) => [...p, emptyType()])
                        : setEditTypes((p) => [...p, emptyType()])
                    }
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Type
                  </Button>
                </div>

                {activeTypes.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-10">
                    No types yet. Click "Add Type" to begin.
                  </p>
                )}

                {activeTypes.map((type, index) => (
                  <WorkflowTypeCard
                    key={index}
                    type={type}
                    typeIndex={index}
                    employeeOptions={approverOptions}
                    allDepartments={allDepartments}
                    claimedDepts={claimedDepts}
                    conditionFields={conditionFields}
                    entityType={activeEntityType}
                    lookups={conditionLookups}
                    onChange={mode === "create" ? ch.updateType : eh.updateType}
                    onStageChange={mode === "create" ? ch.updateStage : eh.updateStage}
                    onAddStage={mode === "create" ? ch.addStage : eh.addStage}
                    onRemoveStage={mode === "create" ? ch.removeStage : eh.removeStage}
                    onMoveStage={mode === "create" ? ch.moveStage : eh.moveStage}
                    onRemove={mode === "create" ? ch.removeType : eh.removeType}
                    removable={type._typeIds.length === 0 || canRemove}
                  />
                ))}
              </div>

              {/* Create success banner */}
              {mode === "create" && savedWorkflowId && (
                <Card className="border-green-500 bg-green-50 dark:bg-green-950">
                  <CardContent className="pt-5 pb-5">
                    <div className="flex items-center gap-3">
                      <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-green-900 dark:text-green-100">
                          Workflow Created Successfully!
                        </p>
                        <p className="text-xs text-green-700 dark:text-green-300">
                          Workflow ID: {savedWorkflowId}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

            </div>
          )}
        </div>
      </div>

      {/* ── Delete confirmation ─────────────────────────────────────────── */}
      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Delete {pendingDelete?.kind === "workflow" ? "workflow" : "workflow type"}?
            </DialogTitle>
            <DialogDescription>
              "{pendingDelete?.label}" will be deactivated along with everything under it.
              It stops appearing here, and approvals already routed through it keep their history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
