import { describe, expect, it } from "vitest";
import {
  buildCompanyPayload,
  companyToFormValues,
  fitAddressLines,
  gstinProblem,
  isSameAddress,
  mirrorAddress,
  panProblem,
  titleCase,
  validateCompanyForm,
  type CompanyFormValues,
} from "@/Application/Master-Screen/CompanyMaster/companyValidation";

const valid = (): CompanyFormValues => ({
  com_name: "Space Textiles Private Limited",
  com_prefix: "STPL",
  add_pan: "AAKCS0757M",
  is_gst_applicable: "Y",
  add_gst: "33AAKCS0757M1Z0",
  add_tan: "CHES12345A",
  add_cin: "U17111TZ2006PTC012949",
  add_door_no: "12",
  add_street: "Cross Cut Road",
  add_city: "Coimbatore",
  add_state: "Tamil Nadu",
  add_state_code: "33",
  add_pin_code: "641012",
  add_reg_door_no: "12",
  add_reg_street: "Cross Cut Road",
  add_reg_city: "Coimbatore",
  add_reg_state: "Tamil Nadu",
  add_reg_pincode: "641012",
});

const stateCodeOf = (name: string) => ({ "tamil nadu": "33", karnataka: "29" } as Record<string, string>)[name.toLowerCase()] ?? "";
const ctx = (over: Partial<Parameters<typeof validateCompanyForm>[1]> = {}) => ({ sameAddress: true, stateCodeOf, ...over });

describe("gstinProblem / panProblem", () => {
  it("accepts real GSTINs and PANs", () => {
    expect(gstinProblem("33AAKCS0757M1Z0")).toBe("");
    expect(gstinProblem("33aabcg8863d1zp")).toBe("");
    expect(panProblem("AAKCS0757M")).toBe("");
  });
  it("rejects bad format, bad state, bad check character", () => {
    expect(gstinProblem("33AAKCS0757M1")).toMatch(/15-character/);
    expect(gstinProblem("00AAKCS0757M1Z0")).toMatch(/not a valid GST state/);
    expect(gstinProblem("33AAKCS0757M1Z1")).toMatch(/does not match/);
    expect(panProblem("AAKXS0757M")).toMatch(/4th character "X"/);
    expect(panProblem("TEST01111")).toMatch(/10-character/);
  });
});

describe("validateCompanyForm", () => {
  it("passes a complete company (same address)", () => {
    expect(validateCompanyForm(valid(), ctx())).toEqual({});
  });

  it("passes with different registered address (state of the Address block is free)", () => {
    const v = { ...valid(), add_state: "Karnataka", add_state_code: "29", add_pin_code: "560001" };
    expect(validateCompanyForm(v, ctx({ sameAddress: false }))).toEqual({});
  });

  it("requires the registered address when addresses differ, and reports errors on the visible fields", () => {
    const v = { ...valid(), add_reg_door_no: "", add_reg_city: "", add_reg_pincode: "12" };
    const errors = validateCompanyForm(v, ctx({ sameAddress: false }));
    expect(Object.keys(errors).sort()).toEqual(["add_reg_city", "add_reg_door_no", "add_reg_pincode"]);
    // with "same address" the single block is the add_ one - errors never land on hidden add_reg_ fields
    const same = validateCompanyForm({ ...valid(), add_door_no: "", add_city: "" }, ctx());
    expect(Object.keys(same).sort()).toEqual(["add_city", "add_door_no"]);
  });

  it("GST must match the PAN, and the registered state must be the GST state", () => {
    expect(validateCompanyForm({ ...valid(), add_gst: "33AABCG8863D1ZP" }, ctx()).add_gst).toMatch(/belongs to PAN AABCG8863D/);
    const errors = validateCompanyForm({ ...valid(), add_state: "Karnataka", add_state_code: "29" }, ctx());
    expect(errors.add_state).toMatch(/registered in state 33/);
    expect(errors.add_state_code).toMatch(/Must be 33/);
  });

  it("GST / TAN / CIN are optional only when GST does not apply", () => {
    const blank = { ...valid(), add_gst: "", add_tan: "", add_cin: "" };
    expect(Object.keys(validateCompanyForm(blank, ctx())).sort()).toEqual(["add_cin", "add_gst", "add_tan"]);
    expect(validateCompanyForm({ ...blank, is_gst_applicable: "N" }, ctx())).toEqual({});
    // ...but anything typed is still checked
    expect(validateCompanyForm({ ...blank, is_gst_applicable: "N", add_tan: "12345667" }, ctx()).add_tan).toMatch(/10 characters/);
  });

  it("reports the Cashfree results for the current numbers", () => {
    expect(validateCompanyForm(valid(), ctx({ gstStatusProblem: "This GST number is Cancelled" })).add_gst).toMatch(/Cancelled/);
    expect(validateCompanyForm(valid(), ctx({ panStatusProblem: "Invalid PAN" })).add_pan).toBe("Invalid PAN");
  });

  it("enforces the column widths", () => {
    const long = "x".repeat(51);
    const errors = validateCompanyForm({ ...valid(), com_name: long, add_street: long, com_prefix: "ABCDEF" }, ctx());
    expect(errors.com_name).toMatch(/At most 50/);
    expect(errors.add_street).toMatch(/At most 50/);
    expect(errors.com_prefix).toMatch(/At most 5/);
  });

  it("catches duplicates, but not the company against itself", () => {
    const existing = [{ com_sno: 1, com_name: "space textiles private limited", com_prefix: "stpl", add_gst: "33AAKCS0757M1Z0" }];
    expect(Object.keys(validateCompanyForm(valid(), ctx({ existing }))).sort()).toEqual(["add_gst", "com_name", "com_prefix"]);
    expect(validateCompanyForm(valid(), ctx({ existing, ownSno: 1 }))).toEqual({});
  });
});

describe("saved rows <-> form values", () => {
  it("turns nulls / zeros / stray spaces of an old row into clean form values", () => {
    const v = companyToFormValues({
      com_name: "Garsons (P) Ltd", add_tan: " U00095KA1", add_cin: " U00095KA1980PTC00389", add_state_code: 0, add_pin_code: 0,
      add_reg_pincode: null, is_gst_applicable: "Y", add_gst: null,
    });
    expect(v).toMatchObject({ add_tan: "U00095KA1", add_cin: "U00095KA1980PTC00389", add_state_code: "", add_pin_code: "", add_reg_pincode: "", add_gst: "" });
  });

  it("detects whether the two addresses are the same (ignoring case and spacing)", () => {
    expect(isSameAddress(valid())).toBe(true);
    expect(isSameAddress({ ...valid(), add_reg_street: "cross  cut road " })).toBe(true);
    expect(isSameAddress({ ...valid(), add_reg_street: "Another Road" })).toBe(false);
  });

  it("mirrors the address onto the registered address, and the payload does it when 'same'", () => {
    const v = { ...valid(), add_reg_city: "Old", add_reg_pincode: "600001" };
    expect(mirrorAddress(v).add_reg_city).toBe("Coimbatore");
    expect(buildCompanyPayload(v, true).add_reg_pincode).toBe("641012");
    expect(buildCompanyPayload(v, false).add_reg_pincode).toBe("600001");
  });

  it("payload upper-cases identifiers and clears GST when it does not apply", () => {
    const p = buildCompanyPayload({ ...valid(), add_gst: "33aakcs0757m1z0", add_pan: " aakcs0757m ", add_tan: "ches 12345a" }, true);
    expect(p).toMatchObject({ add_gst: "33AAKCS0757M1Z0", add_pan: "AAKCS0757M", add_tan: "CHES12345A" });
    expect(buildCompanyPayload({ ...valid(), is_gst_applicable: "N" }, true).add_gst).toBe("");
  });
});

describe("address text helpers", () => {
  it("title-cases like the server does", () => {
    expect(titleCase("SPACE TEXTILES PRIVATE LIMITED")).toBe("Space Textiles Private Limited");
    expect(titleCase("  sipcot   industrial complex ")).toBe("Sipcot Industrial Complex");
  });

  it("keeps short lines as they are", () => {
    expect(fitAddressLines("12", "Cross Cut Road")).toEqual({ door_no: "12", street: "Cross Cut Road", trimmed: false });
  });

  it("spills a long door line onto the street, then cuts at a word and says so", () => {
    const door = "Sri Nachammal Vidyavani CBSE School, SF No: 56/1, Block A Wing 2";
    const fit = fitAddressLines(door, "Devarayampalayam, By Pass Road, Avinashi");
    expect(fit.door_no.length).toBeLessThanOrEqual(50);
    expect(fit.street.length).toBeLessThanOrEqual(50);
    expect(fit.trimmed).toBe(true);
    expect(fit.door_no).toBe("Sri Nachammal Vidyavani CBSE School, SF No: 56/1");
    expect(fit.street.startsWith("Block A Wing 2, Devarayampalayam")).toBe(true);
  });

  it("cuts at a comma rather than splitting 'Unit 1204' in half", () => {
    const fit = fitAddressLines("Prestige Tech Park Tower B Block 4 Level 12, Unit 1204", "Outer Ring Road");
    expect(fit.door_no).toBe("Prestige Tech Park Tower B Block 4 Level 12");
    expect(fit.street).toBe("Unit 1204, Outer Ring Road");
    expect(fit.trimmed).toBe(false);
  });

  it("falls back to a space when the only comma is too early to be a sensible cut", () => {
    const fit = fitAddressLines("A, " + "word ".repeat(14).trim(), "");
    expect(fit.door_no.length).toBeLessThanOrEqual(50);
    expect(fit.door_no.length).toBeGreaterThan(40);
  });
});
