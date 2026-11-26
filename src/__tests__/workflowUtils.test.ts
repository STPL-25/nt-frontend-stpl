import { describe, it, expect } from "vitest";
import {
  buildWorkflowLabels,
  buildWorkflowOptionParts,
  departmentsHeldBy,
  departmentsOfferedForWorkflow,
  describeDepartmentClashes,
  findClaimedDepartments,
  planTypeRowSync,
  workflowShortLabel,
  serializeStages,
  validateStageRouting,
} from "@/Application/RoleApproval/workflowUtils";
import type { ConditionFieldDef } from "@/Application/RoleApproval/approvalConditions";
import type { WorkflowMasterRow } from "@/Application/RoleApproval/types/ApprovalWorkflowManagerTypes";

const wf = (over: Partial<WorkflowMasterRow> & { workflow_id: number }): WorkflowMasterRow => ({
  workflow_name: "PurchaseRequisition Approval Workflow",
  workflow_code: "WF_X",
  entity_type: "PurchaseRequisition",
  description: "",
  is_active: "Y",
  division_short: "",
  branch_names: "",
  ...over,
});

describe("workflowShortLabel", () => {
  it("abbreviates PR/PO and appends division short name and branch", () => {
    expect(
      workflowShortLabel(wf({ workflow_id: 3, division_short: "TCS", branch_names: "TCS-Coimbatore" }))
    ).toBe("PR · TCS · TCS-Coimbatore");
    expect(
      workflowShortLabel(wf({ workflow_id: 7, entity_type: "PurchaseOrder", division_short: "TCS", branch_names: "TCS-Coimbatore" }))
    ).toBe("PO · TCS · TCS-Coimbatore");
  });

  it("is just KYC for a KYC workflow, whatever division/branch it covers", () => {
    expect(
      workflowShortLabel(wf({ workflow_id: 4, entity_type: "KYC", division_short: "S", branch_names: "Sri Nachammal Vidyavani CBSE School" }))
    ).toBe("KYC");
  });

  it("joins several divisions with / and collapses long branch lists to +N", () => {
    const label = workflowShortLabel(
      wf({
        workflow_id: 20,
        entity_type: "PurchaseOrder",
        division_short: "SKJ|SKTM|TCS",
        branch_names: "Mettupalayam|SKTM-Coimbatore|TCS-Coimbatore",
      })
    );
    expect(label).toBe("PO · SKJ/SKTM/TCS · Mettupalayam, SKTM-Coimbatore +1");
  });

  it("un-camel-cases entities without an abbreviation", () => {
    expect(workflowShortLabel(wf({ workflow_id: 31, entity_type: "BankPaymentVoucher" }))).toBe("Bank Payment Voucher");
  });

  it("copes with a DB that predates the scope columns", () => {
    const old = wf({ workflow_id: 1 });
    delete old.division_short;
    delete old.branch_names;
    expect(workflowShortLabel(old)).toBe("PR");
  });
});

describe("buildWorkflowLabels", () => {
  it("keeps a lone KYC workflow as plain KYC", () => {
    const labels = buildWorkflowLabels([wf({ workflow_id: 2, entity_type: "KYC" })]);
    expect(labels.get(2)).toBe("KYC");
  });

  it("tells several KYC workflows apart by division/branch instead of showing KYC three times", () => {
    const labels = buildWorkflowLabels([
      wf({ workflow_id: 2, entity_type: "KYC" }),
      wf({ workflow_id: 4, entity_type: "KYC", division_short: "S", branch_names: "School" }),
      wf({ workflow_id: 10, entity_type: "KYC", division_short: "TCS", branch_names: "TCS-Coimbatore" }),
    ]);
    expect(labels.get(2)).toBe("KYC");
    expect(labels.get(4)).toBe("KYC · S · School");
    expect(labels.get(10)).toBe("KYC · TCS · TCS-Coimbatore");
  });

  it("appends the workflow id when labels are still identical", () => {
    const same = { division_short: "TCS", branch_names: "TCS-Coimbatore" };
    const labels = buildWorkflowLabels([
      wf({ workflow_id: 1, ...same }),
      wf({ workflow_id: 3, ...same }),
      wf({ workflow_id: 5, ...same }),
      wf({ workflow_id: 8, division_short: "S", branch_names: "School" }),
    ]);
    expect(labels.get(1)).toBe("PR · TCS · TCS-Coimbatore #1");
    expect(labels.get(3)).toBe("PR · TCS · TCS-Coimbatore #3");
    expect(labels.get(5)).toBe("PR · TCS · TCS-Coimbatore #5");
    expect(labels.get(8)).toBe("PR · S · School");
    expect(new Set(labels.values()).size).toBe(4);
  });
});

describe("planTypeRowSync", () => {
  // the reported case: PR type saved for Canteen (dept 1), user adds the new PACKING dept (4)
  const canteen = [{ id: 26, dept_sno: "1", brn_sno: "4" }];

  it("plans a row for a department newly selected on an existing type", () => {
    const plan = planTypeRowSync(canteen, ["1", "4"], ["4"]);
    expect(plan.addDepts).toEqual(["4"]);
    expect(plan.keep).toEqual(canteen);
    expect(plan.remove).toEqual([]);
  });

  it("does nothing when the selection matches what is saved", () => {
    const plan = planTypeRowSync(canteen, ["1"], ["4"]);
    expect(plan.addDepts).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  it("removes the row of a deselected department", () => {
    const rows = [...canteen, { id: 40, dept_sno: "4", brn_sno: "4" }];
    const plan = planTypeRowSync(rows, ["1"], ["4"]);
    expect(plan.remove).toEqual([{ id: 40, dept_sno: "4", brn_sno: "4" }]);
    expect(plan.keep).toEqual(canteen);
  });

  it("treats numeric selections the same as string ones", () => {
    const plan = planTypeRowSync(canteen, [1, 4] as unknown as string[], [4] as unknown as string[]);
    expect(plan.addDepts).toEqual(["4"]);
    expect(plan.remove).toEqual([]);
  });

  it("plans every selected department for a brand-new card with no rows", () => {
    expect(planTypeRowSync([], ["1", "4"], ["4"]).addDepts).toEqual(["1", "4"]);
  });

  it("never drops a legacy branch-only row just because no department is selected", () => {
    const legacy = [{ id: 19, dept_sno: "", brn_sno: "1" }];
    const plan = planTypeRowSync(legacy, [], ["1"]);
    expect(plan.keep).toEqual(legacy);
    expect(plan.remove).toEqual([]);
  });

  it("drops a legacy branch-only row when its branch is deselected", () => {
    const legacy = [{ id: 19, dept_sno: "", brn_sno: "1" }];
    expect(planTypeRowSync(legacy, [], ["4"]).remove).toEqual(legacy);
  });
});

describe("stage routing (conditions + alternates), driven by the field registry", () => {
  const PR_FIELDS: ConditionFieldDef[] = [
    { field_key: "amount", field_label: "Amount (PR total)", value_kind: "number", unit: "INR" },
    { field_key: "priority", field_label: "Priority", value_kind: "list", option_source: "PriorityMaster" },
  ];
  const PAYMENT_FIELDS: ConditionFieldDef[] = [
    { field_key: "amount", field_label: "Payment amount", value_kind: "number", unit: "INR" },
    { field_key: "days_overdue", field_label: "Days overdue", value_kind: "number", unit: "days" },
  ];
  const stage = (over: Record<string, unknown> = {}) => ({
    approver_ecno: "A1", stage: "Admin", required_approvals: "1", is_mandatory: "Y", escalation_hours: "24",
    approver_condition: "", next_approver_ecno: "", can_forward: "Y", can_backward: "N", can_edit_data: "N",
    ...over,
  });
  const gt = (n: number, field = "amount") => ({ match: "all" as const, rules: [{ field, op: "gt" as const, value: n }] });
  const blank = { match: "all" as const, rules: [{ field: "amount", op: "gt" as const, value: null }] };

  it("serializeStages keeps a condition and alternates when the workflow type has fields", () => {
    const out = JSON.parse(
      serializeStages([stage(), stage({ approver_ecno: "GM", stage: "GM", condition: gt(50000), alternates: ["X", "X", "Y", ""] })], PR_FIELDS)
    );
    expect(out[0]).not.toHaveProperty("condition");
    expect(out[0]).not.toHaveProperty("alternates");
    expect(out[1].condition).toEqual(gt(50000));
    expect(out[1].alternates).toEqual(["X", "Y"]);
  });

  it("serializeStages drops an empty condition and untouched stages stay byte-compatible", () => {
    const out = JSON.parse(serializeStages([stage({ condition: { match: "all", rules: [] }, alternates: [] })], PR_FIELDS));
    expect(out[0]).toEqual(stage());
  });

  it("serializeStages strips routing keys for a workflow type with NO fields (they would be silently ignored)", () => {
    const out = JSON.parse(serializeStages([stage({ condition: gt(1), alternates: ["X"] })], []));
    expect(out[0]).toEqual(stage());
  });

  it("serializeStages leaves everything exactly as loaded while the fields are not known — never strips on 'unknown'", () => {
    const stages = [stage({ condition: gt(1), alternates: ["X"] }), stage({ condition: blank })];
    expect(JSON.parse(serializeStages(stages, null))).toEqual(stages);
  });

  it("validateStageRouting: a workflow type with no fields has nothing to check", () => {
    expect(validateStageRouting([stage({ condition: gt(1) })], [])).toBeNull();
  });

  it("validateStageRouting: fields not known yet blocks a save that carries conditions or alternates, but not one that does not", () => {
    expect(validateStageRouting([stage(), stage({ condition: gt(1) })], null)).toMatch(/could not be loaded yet/);
    expect(validateStageRouting([stage({ alternates: ["B1"] })], null)).toMatch(/could not be loaded yet/);
    expect(validateStageRouting([stage(), stage({ approver_ecno: "GM", stage: "GM" })], null)).toBeNull();
  });

  it("validateStageRouting rejects a condition on the first stage", () => {
    expect(validateStageRouting([stage({ condition: gt(1) })], PR_FIELDS)).toMatch(/first stage.*always required/);
  });

  it("validateStageRouting names an incomplete rule, and the stage it is on", () => {
    expect(validateStageRouting([stage(), stage({ stage: "GM", condition: blank })], PR_FIELDS)).toMatch(/"GM": Rule 1: enter a value for amount \(pr total\)/);
  });

  it("validateStageRouting checks a rule against the fields of THIS kind of workflow", () => {
    const stages = [stage(), stage({ stage: "GM", condition: gt(5, "days_overdue") })];
    expect(validateStageRouting(stages, PAYMENT_FIELDS)).toBeNull();
    expect(validateStageRouting(stages, PR_FIELDS)).toMatch(/"GM": Rule 1: "days_overdue" is not available for this kind of workflow/);
  });

  it("validateStageRouting rejects the approver being their own alternate", () => {
    expect(validateStageRouting([stage({ alternates: ["A1"] })], PR_FIELDS)).toMatch(/alternate approver cannot be the approver/);
  });

  it("validateStageRouting passes a good chain", () => {
    expect(
      validateStageRouting([stage({ alternates: ["B1"] }), stage({ approver_ecno: "GM", stage: "GM", condition: gt(50000) })], PR_FIELDS)
    ).toBeNull();
  });
});

describe("buildWorkflowOptionParts", () => {
  it("puts the scope in its own part so the dropdown can show it below the title", () => {
    const parts = buildWorkflowOptionParts([
      wf({ workflow_id: 3, division_short: "TCS", branch_names: "TCS-Coimbatore" }),
      wf({ workflow_id: 4, entity_type: "KYC", division_short: "S", branch_names: "School" }),
    ]);
    expect(parts.get(3)).toEqual({ title: "PR", scope: "TCS · TCS-Coimbatore" });
    expect(parts.get(4)).toEqual({ title: "KYC", scope: "" });
  });

  it("only identical title+scope pairs get the id appended", () => {
    const parts = buildWorkflowOptionParts([
      wf({ workflow_id: 5, division_short: "TCS", branch_names: "A" }),
      wf({ workflow_id: 6, division_short: "TCS", branch_names: "A" }),
      wf({ workflow_id: 7, division_short: "TCS", branch_names: "B" }),
    ]);
    expect(parts.get(5)!.title).toBe("PR #5");
    expect(parts.get(7)!.title).toBe("PR");
  });
});

describe("departmentsHeldBy", () => {
  it("lists each department of the active rows once, as strings", () => {
    expect(
      departmentsHeldBy([
        { dept_sno: 4, is_active: "Y" },
        { dept_sno: "4", is_active: "Y" },
        { dept_sno: 16, is_active: "Y" },
      ]).sort()
    ).toEqual(["16", "4"]);
  });

  it("ignores inactive rows and legacy branch-only rows (no department)", () => {
    expect(
      departmentsHeldBy([
        { dept_sno: 5, is_active: "N" },
        { dept_sno: null, is_active: "Y" },
        { dept_sno: "", is_active: "Y" },
        { is_active: "Y" },
        { dept_sno: 7 },
      ])
    ).toEqual(["7"]);
  });
});

describe("departmentsOfferedForWorkflow", () => {
  const options = [
    { value: "1", label: "Stores" },
    { value: "2", label: "Canteen" },
    { value: "4", label: "Packing" }, // newly added, no workflow yet
  ];

  it("offers a department with no workflow yet and hides one another workflow holds", () => {
    const claimed = new Map([["2", "PR · TCS · TCS-Coimbatore"]]);
    expect(departmentsOfferedForWorkflow(options, claimed, []).map((o) => o.label)).toEqual(["Stores", "Packing"]);
  });

  it("keeps a department the card already has selected, even if it is in the claimed set", () => {
    const claimed = new Set(["2"]);
    expect(departmentsOfferedForWorkflow(options, claimed, ["2"]).map((o) => o.label)).toEqual([
      "Stores",
      "Canteen",
      "Packing",
    ]);
  });

  it("matches numeric option values against string ids", () => {
    const numeric = [{ value: 2, label: "Canteen" }, { value: 4, label: "Packing" }];
    expect(departmentsOfferedForWorkflow(numeric, new Set(["2"]), []).map((o) => o.label)).toEqual(["Packing"]);
  });

  it("returns the options untouched when nothing is claimed", () => {
    expect(departmentsOfferedForWorkflow(options, new Map(), [])).toBe(options);
  });
});

describe("findClaimedDepartments", () => {
  const claimed = new Map([["2", "Vendor PR · TCS · TCS-Coimbatore"], ["9", "Vendor PR · HO"]]);

  it("returns only the selected departments another workflow holds, each once, in the order given", () => {
    expect(findClaimedDepartments(["9", 1, 2, "2"], claimed)).toEqual([
      { dept: "9", workflow: "Vendor PR · HO" },
      { dept: "2", workflow: "Vendor PR · TCS · TCS-Coimbatore" },
    ]);
  });

  it("matches numeric ids against the string keys", () => {
    expect(findClaimedDepartments([2], claimed)).toEqual([{ dept: "2", workflow: "Vendor PR · TCS · TCS-Coimbatore" }]);
  });

  it("finds nothing when nothing is claimed or nothing selected clashes", () => {
    expect(findClaimedDepartments(["1", "3"], claimed)).toEqual([]);
    expect(findClaimedDepartments(["2"], new Map())).toEqual([]);
    expect(findClaimedDepartments([], claimed)).toEqual([]);
  });
});

describe("describeDepartmentClashes", () => {
  it("names the department and the workflow that holds it", () => {
    const text = describeDepartmentClashes([{ name: "Canteen", workflow: "Vendor PR · TCS · TCS-Coimbatore" }]);
    expect(text).toContain("Canteen (in Vendor PR · TCS · TCS-Coimbatore) is already in another workflow");
  });

  it("uses the plural for several and is empty for none", () => {
    expect(
      describeDepartmentClashes([{ name: "A", workflow: "W1" }, { name: "B", workflow: "W2" }])
    ).toContain("A (in W1), B (in W2) are already");
    expect(describeDepartmentClashes([])).toBe("");
  });
});
