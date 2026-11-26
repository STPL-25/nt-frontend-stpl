import { describe, it, expect } from "vitest";
import type { InventoryItem } from "@/Application/Inventory/Inventory/types";
import {
  buildInventoryGroup, groupInventory, getEffectiveLevels, getStockStatus,
} from "@/Application/Inventory/Inventory/helpers";

const line = (over: Partial<InventoryItem>): InventoryItem => ({
  item_sno: 1, item_code: "AUTO-1-B1", item_name: "Pressure Cooker", category: "Raw Material", uom: "Piece",
  current_stock: 0, min_stock: 0, max_stock: 0, reorder_qty: 0, warehouse: "Main Warehouse",
  cost_price: 0, selling_price: 0, status: "Active", prod_sno: 1, prod_code: "CG00001",
  ...over,
});

describe("inventory grouping — one record per product", () => {
  it("merges the lines of a product into one total under the product code", () => {
    const lines = [
      line({ item_sno: 37, item_code: "AUTO-1-B1-D1", current_stock: 579 }),
      line({ item_sno: 16, item_code: "AUTO-1-B13", current_stock: 83 }),
      line({ item_sno: 9, item_code: "AUTO-1-B1", current_stock: 100 }),
    ];
    const groups = groupInventory(lines);
    expect(groups).toHaveLength(1);
    expect(groups[0].current_stock).toBe(762);
    expect(groups[0].item_code).toBe("CG00001");
    expect(groups[0].lines).toHaveLength(3);
  });

  it("applies a Product Stock Level Master policy once, not once per line", () => {
    const master = { master_sno: 3, master_min_qty: 10, master_max_qty: 100, master_reorder_level: 30, master_match: "PRODUCT" as const };
    const g = buildInventoryGroup([
      line({ item_sno: 37, current_stock: 20, ...master }),
      line({ item_sno: 16, current_stock: 10, ...master }),
      line({ item_sno: 9, current_stock: 5, ...master }),
    ]);
    expect(getEffectiveLevels(g)).toEqual({ min: 10, max: 100, reorder: 30 });
    // total 35 is above the ROL of 30, so the product is healthy
    expect(getStockStatus(g).label).toBe("In Stock");
  });

  it("sums distinct master rows when different scopes apply to different lines", () => {
    const g = buildInventoryGroup([
      line({ item_sno: 1, current_stock: 5, master_sno: 3, master_min_qty: 10, master_max_qty: 100, master_reorder_level: 30 }),
      line({ item_sno: 2, current_stock: 5, master_sno: 4, master_min_qty: 20, master_max_qty: 200, master_reorder_level: 50 }),
    ]);
    expect(getEffectiveLevels(g)).toEqual({ min: 30, max: 300, reorder: 80 });
  });

  it("falls back to the lines' own levels (summed) when the product has no master", () => {
    const g = buildInventoryGroup([
      line({ item_sno: 1, current_stock: 4, min_stock: 10, max_stock: 100, reorder_qty: 0 }),
      line({ item_sno: 2, current_stock: 4, min_stock: 5, max_stock: 10, reorder_qty: 5 }),
    ]);
    expect(getEffectiveLevels(g)).toEqual({ min: 15, max: 110, reorder: 5 });
    expect(g.master_match).toBeNull();
  });

  it("status reflects the TOTAL, not any single line", () => {
    // each line is under the min on its own, the product total is not
    const master = { master_sno: 3, master_min_qty: 10, master_max_qty: 100, master_reorder_level: 15 };
    const g = buildInventoryGroup([
      line({ item_sno: 1, current_stock: 8, ...master }),
      line({ item_sno: 2, current_stock: 8, ...master }),
    ]);
    expect(g.current_stock).toBe(16);
    expect(getStockStatus(g).label).toBe("In Stock");
  });

  it("keeps a weighted-average cost so stock x cost equals the summed value", () => {
    const g = buildInventoryGroup([
      line({ item_sno: 1, current_stock: 10, cost_price: 100 }),
      line({ item_sno: 2, current_stock: 30, cost_price: 200 }),
    ]);
    expect(g.current_stock * g.cost_price).toBeCloseTo(10 * 100 + 30 * 200);
  });

  it("ignores discontinued lines while the product still has live ones", () => {
    const g = buildInventoryGroup([
      line({ item_sno: 1, current_stock: 10 }),
      line({ item_sno: 2, current_stock: 99, status: "Discontinued" }),
    ]);
    expect(g.current_stock).toBe(10);
    expect(g.lines).toHaveLength(1);
    expect(g.status).toBe("Active");
    expect(buildInventoryGroup([line({ status: "Discontinued" })]).status).toBe("Discontinued");
  });

  it("keeps lines with no product link as separate records", () => {
    const groups = groupInventory([
      line({ item_sno: 1, prod_sno: null, prod_code: null, item_code: "MANUAL-1" }),
      line({ item_sno: 2, prod_sno: null, prod_code: null, item_code: "MANUAL-2" }),
    ]);
    expect(groups).toHaveLength(2);
  });

  it("falls back to the base AUTO code (no branch/department suffix) when the product has no code", () => {
    const g = buildInventoryGroup([
      line({ item_sno: 1, prod_sno: 217, prod_code: null, item_code: "AUTO-217-B3-D1", current_stock: 5 }),
      line({ item_sno: 2, prod_sno: 217, prod_code: null, item_code: "AUTO-217", current_stock: 1 }),
    ]);
    expect(g.item_code).toBe("AUTO-217");
  });
});
