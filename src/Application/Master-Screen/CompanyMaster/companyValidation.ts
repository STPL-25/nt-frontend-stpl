/**
 * Field rules for the Company master form. They mirror the server's
 * (backend-stpl/src/Masters/validation/companyRules.js - that copy is the one that
 * enforces them); this one lets the form say what is wrong before the user presses Save.
 *
 * Widths come from the live tables: company_master.com_name varchar(50), com_prefix
 * varchar(5), and every address text column varchar(50). State code and pincode are INT
 * columns, so they are plain digits here.
 */
import { GSTIN_PATTERN } from "@/Application/Kyc-Screen/gstUtils";

export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const TAN_PATTERN = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
// 21 chars: listed(L)/unlisted(U) + 5-digit industry code + state + year + ownership type + 6-digit number
export const CIN_PATTERN = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;
export const PINCODE_PATTERN = /^[1-9][0-9]{5}$/;

export const MAX_NAME = 50;
export const MAX_PREFIX = 5;
export const MAX_ADDRESS = 50;

// The 4th character of a PAN says what kind of holder it is.
export const PAN_HOLDER_TYPES: Record<string, string> = {
  P: "Individual", C: "Company", H: "Hindu Undivided Family", F: "Firm / LLP", A: "Association of Persons",
  T: "Trust", B: "Body of Individuals", L: "Local Authority", J: "Artificial Juridical Person", G: "Government",
};

export const panHolderType = (pan: string) => PAN_HOLDER_TYPES[pan.charAt(3)] ?? "";

export const isValidGstStateCode = (code: unknown) => {
  const n = Number(String(code ?? "").trim());
  return Number.isInteger(n) && ((n >= 1 && n <= 38) || n === 97 || n === 99);
};

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// The 15th character of a GSTIN is a mod-36 checksum of the first 14, so most typos are
// caught before a (billed) Cashfree lookup is spent on them.
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARSET.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36];
}

/** "" when the GSTIN is acceptable, otherwise what is wrong with it. */
export function gstinProblem(raw: string): string {
  const gstin = raw.trim().toUpperCase();
  if (!GSTIN_PATTERN.test(gstin)) return "Enter the 15-character GST number, e.g. 33AAKCS0757M1Z0";
  if (!isValidGstStateCode(gstin.slice(0, 2))) return `"${gstin.slice(0, 2)}" is not a valid GST state code`;
  if (gstinCheckChar(gstin.slice(0, 14)) !== gstin[14]) return "The last character does not match - please re-check the GST number";
  return "";
}

/** "" when the PAN is acceptable, otherwise what is wrong with it. */
export function panProblem(raw: string): string {
  const pan = raw.trim().toUpperCase();
  if (!PAN_PATTERN.test(pan)) return "Enter the 10-character PAN, e.g. ABCDE1234F";
  if (!panHolderType(pan)) return `The 4th character "${pan.charAt(3)}" is not a valid PAN holder type`;
  return "";
}

/* ---------- text helpers ---------- */

const squash = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ");

// Same rule as the server's normalizeTextCase: names / streets / cities / states are stored in Title Case.
export const titleCase = (value: unknown) =>
  squash(value).toLowerCase().replace(/(^|[\s\-/(&.,])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());

// Where a line that is too long can be cut at or before `max`. A comma is the natural break between
// parts of an address ("Tower B, Unit 1204"), so the last comma wins - unless it sits so early that
// it would throw most of the line away, in which case the last space is used.
const cutPoint = (text: string, max: number) => {
  const limit = Math.min(max, text.length - 1);
  for (let i = limit; i >= Math.floor(max * 0.6); i--) {
    if (text[i] === ",") return i;
  }
  for (let i = limit; i > 0; i--) {
    if (text[i] === " " || text[i] === ",") return i;
  }
  return max;
};

/**
 * Fits a door-number line and a street line into the 50 characters each column holds. A door
 * line that is too long spills its tail onto the front of the street line (that is where a
 * building name usually belongs); a street line that is still too long is cut at a word and
 * `trimmed` is set so the form can ask the user to review it.
 */
export function fitAddressLines(doorRaw: string, streetRaw: string): { door_no: string; street: string; trimmed: boolean } {
  let door = squash(doorRaw);
  let street = squash(streetRaw);
  let trimmed = false;
  if (door.length > MAX_ADDRESS) {
    const cut = cutPoint(door, MAX_ADDRESS);
    const tail = door.slice(cut).replace(/^[,\s]+/, "");
    door = door.slice(0, cut).replace(/[,\s]+$/, "");
    street = [tail, street].filter(Boolean).join(", ");
  }
  if (street.length > MAX_ADDRESS) {
    street = street.slice(0, cutPoint(street, MAX_ADDRESS)).replace(/[,\s]+$/, "");
    trimmed = true;
  }
  return { door_no: door, street, trimmed };
}

/* ---------- form model ---------- */

export type CompanyFormValues = {
  com_name: string;
  com_prefix: string;
  add_pan: string;
  is_gst_applicable: "Y" | "N";
  add_gst: string;
  add_tan: string;
  add_cin: string;
  add_door_no: string;
  add_street: string;
  add_city: string;
  add_state: string;
  add_state_code: string;
  add_pin_code: string;
  add_reg_door_no: string;
  add_reg_street: string;
  add_reg_city: string;
  add_reg_state: string;
  add_reg_pincode: string;
};

export const EMPTY_COMPANY: CompanyFormValues = {
  com_name: "", com_prefix: "", add_pan: "", is_gst_applicable: "Y", add_gst: "", add_tan: "", add_cin: "",
  add_door_no: "", add_street: "", add_city: "", add_state: "", add_state_code: "", add_pin_code: "",
  add_reg_door_no: "", add_reg_street: "", add_reg_city: "", add_reg_state: "", add_reg_pincode: "",
};

// The address pairs that "Address and Registered address are the same" keeps equal.
export const ADDRESS_PAIRS: [keyof CompanyFormValues, keyof CompanyFormValues][] = [
  ["add_door_no", "add_reg_door_no"],
  ["add_street", "add_reg_street"],
  ["add_city", "add_reg_city"],
  ["add_state", "add_reg_state"],
  ["add_pin_code", "add_reg_pincode"],
];

// A stored 0 (an old row that never had a state code / pincode) means "empty".
const digits = (value: unknown) => {
  const text = String(value ?? "").trim();
  return text === "0" ? "" : text;
};

/** Turns a stored company row into form values (nulls and zeros become empty text). */
export function companyToFormValues(row: Record<string, unknown> | null | undefined): CompanyFormValues {
  if (!row) return { ...EMPTY_COMPANY };
  const text = (key: keyof CompanyFormValues) => String(row[key] ?? "").trim();
  return {
    com_name: text("com_name"),
    com_prefix: text("com_prefix"),
    add_pan: text("add_pan").toUpperCase(),
    is_gst_applicable: String(row.is_gst_applicable ?? "").toUpperCase() === "N" ? "N" : "Y",
    add_gst: text("add_gst").toUpperCase(),
    add_tan: text("add_tan").toUpperCase().replace(/\s+/g, ""),
    add_cin: text("add_cin").toUpperCase().replace(/\s+/g, ""),
    add_door_no: text("add_door_no"),
    add_street: text("add_street"),
    add_city: text("add_city"),
    add_state: text("add_state"),
    add_state_code: digits(row.add_state_code),
    add_pin_code: digits(row.add_pin_code),
    add_reg_door_no: text("add_reg_door_no"),
    add_reg_street: text("add_reg_street"),
    add_reg_city: text("add_reg_city"),
    add_reg_state: text("add_reg_state"),
    add_reg_pincode: digits(row.add_reg_pincode),
  };
}

const sameText = (a: string, b: string) => squash(a).toLowerCase() === squash(b).toLowerCase();

/** True when every address field equals its registered-address twin (an empty row counts as the same). */
export const isSameAddress = (v: CompanyFormValues) => ADDRESS_PAIRS.every(([a, r]) => sameText(v[a], v[r]));

/** Copies the address block onto the registered block (the "same address" mode). */
export function mirrorAddress(v: CompanyFormValues): CompanyFormValues {
  const next = { ...v };
  for (const [a, r] of ADDRESS_PAIRS) next[r] = v[a] as never;
  return next;
}

export const hasRegisteredAddress = (v: CompanyFormValues) => ADDRESS_PAIRS.some(([, r]) => squash(v[r]) !== "");

/* ---------- validation ---------- */

export type ExistingCompany = {
  com_sno?: unknown;
  com_name?: unknown;
  com_prefix?: unknown;
  add_gst?: unknown;
};

export type ValidationContext = {
  sameAddress: boolean;
  /** GST state name -> its numeric code, from the GST State Code master ("" when unknown). */
  stateCodeOf: (stateName: string) => string;
  /** Set when a Cashfree lookup of the CURRENT GST number says it is not active. */
  gstStatusProblem?: string;
  /** Set when a Cashfree lookup of the CURRENT PAN says it is not valid. */
  panStatusProblem?: string;
  existing?: ExistingCompany[];
  /** com_sno of the company being edited, so it does not clash with itself. */
  ownSno?: unknown;
};

export type FieldErrors = Partial<Record<keyof CompanyFormValues, string>>;

const lengthMessage = (limit: number, actual: number) => `At most ${limit} characters (it has ${actual})`;

type AddressBlock = Record<"door" | "street" | "city" | "state" | "pin", keyof CompanyFormValues>;
export const ADDRESS_BLOCK: AddressBlock = { door: "add_door_no", street: "add_street", city: "add_city", state: "add_state", pin: "add_pin_code" };
export const REGISTERED_BLOCK: AddressBlock = { door: "add_reg_door_no", street: "add_reg_street", city: "add_reg_city", state: "add_reg_state", pin: "add_reg_pincode" };

/** Every problem with the form as { field: message }. Empty object = good to save. */
export function validateCompanyForm(values: CompanyFormValues, ctx: ValidationContext): FieldErrors {
  const errors: FieldErrors = {};
  const set = (field: keyof CompanyFormValues, message: string) => {
    if (!errors[field]) errors[field] = message;
  };
  const v = {
    ...values,
    add_pan: values.add_pan.trim().toUpperCase(),
    add_gst: values.add_gst.trim().toUpperCase(),
    add_tan: values.add_tan.trim().toUpperCase(),
    add_cin: values.add_cin.trim().toUpperCase(),
  };
  const gstApplies = v.is_gst_applicable === "Y";

  // Company
  const name = squash(v.com_name);
  if (!name) set("com_name", "Enter the company name");
  else if (name.length > MAX_NAME) set("com_name", lengthMessage(MAX_NAME, name.length));
  if (v.com_prefix) {
    if (v.com_prefix.length > MAX_PREFIX) set("com_prefix", `At most ${MAX_PREFIX} characters`);
    else if (!/^[A-Za-z0-9]+$/.test(v.com_prefix)) set("com_prefix", "Letters and digits only");
  }

  // Tax identity
  const panIssue = v.add_pan ? panProblem(v.add_pan) : "Enter the PAN";
  if (panIssue) set("add_pan", panIssue);
  else if (ctx.panStatusProblem) set("add_pan", ctx.panStatusProblem);

  if (gstApplies) {
    if (!v.add_gst) set("add_gst", "Enter the GST number (or set GST Applicable to No)");
    else {
      const gstIssue = gstinProblem(v.add_gst);
      if (gstIssue) set("add_gst", gstIssue);
      else if (ctx.gstStatusProblem) set("add_gst", ctx.gstStatusProblem);
      else if (!panIssue && v.add_gst.slice(2, 12) !== v.add_pan) {
        set("add_gst", `This GST number belongs to PAN ${v.add_gst.slice(2, 12)}, not ${v.add_pan}`);
      }
    }
    if (!v.add_tan) set("add_tan", "Enter the TAN");
    if (!v.add_cin) set("add_cin", "Enter the CIN");
  }
  if (v.add_tan && !TAN_PATTERN.test(v.add_tan)) set("add_tan", "10 characters like CHEC12345A");
  if (v.add_cin && !CIN_PATTERN.test(v.add_cin)) set("add_cin", "21 characters like U17111TZ2006PTC012949");

  // Address blocks. With "same address" there is ONE block on screen (the add_ fields) and it is held to the
  // registered-address rules; otherwise the registered block (door + street required) and the address block
  // (door + street optional) are each checked. Errors are reported on the fields the user can see.
  const checkBlock = (b: AddressBlock, lineRequired: boolean) => {
    for (const [field, label] of [[b.door, "door number"], [b.street, "street"]] as [keyof CompanyFormValues, string][]) {
      const value = squash(v[field]);
      if (value.length > MAX_ADDRESS) set(field, lengthMessage(MAX_ADDRESS, value.length));
      else if (lineRequired && !value) set(field, `Enter the ${label}`);
    }
    for (const [field, message] of [[b.city, "Enter the city"], [b.state, "Select the state"]] as [keyof CompanyFormValues, string][]) {
      const value = squash(v[field]);
      if (!value) set(field, message);
      else if (value.length > MAX_ADDRESS) set(field, lengthMessage(MAX_ADDRESS, value.length));
    }
    const pin = v[b.pin].trim();
    if (!pin) set(b.pin, "Enter the 6-digit pincode");
    else if (!PINCODE_PATTERN.test(pin)) set(b.pin, "6 digits, not starting with 0");
  };
  if (ctx.sameAddress) checkBlock(ADDRESS_BLOCK, true);
  else {
    checkBlock(REGISTERED_BLOCK, true);
    checkBlock(ADDRESS_BLOCK, false);
  }
  // The state code (stored with the Address block) comes from the state picked there.
  if (!v.add_state_code.trim()) set("add_state_code", "Select the state to fill the state code");
  else if (!isValidGstStateCode(v.add_state_code)) set("add_state_code", "Not a valid GST state code");

  // A GST number is registered in one state, so the registered address has to be in that state.
  if (gstApplies && !gstinProblem(v.add_gst)) {
    const gstPrefix = v.add_gst.slice(0, 2);
    const regBlock = ctx.sameAddress ? ADDRESS_BLOCK : REGISTERED_BLOCK;
    const regStateName = squash(v[regBlock.state]);
    const regStateCode = regStateName ? Number(ctx.stateCodeOf(regStateName) || NaN) : NaN;
    if (Number.isFinite(regStateCode) && regStateCode !== Number(gstPrefix)) {
      set(regBlock.state, `The GST number is registered in state ${gstPrefix}, but this state has code ${regStateCode}`);
    }
    if (ctx.sameAddress && v.add_state_code && Number(v.add_state_code) !== Number(gstPrefix)) {
      set("add_state_code", `Must be ${gstPrefix} to match the GST number`);
    }
  }

  // GST number / name / prefix each identify one company.
  const others = (ctx.existing ?? []).filter((c) => ctx.ownSno == null || String(c.com_sno) !== String(ctx.ownSno));
  if (v.add_gst) {
    const hit = others.find((c) => String(c.add_gst ?? "").trim().toUpperCase() === v.add_gst);
    if (hit) set("add_gst", `Already registered for "${String(hit.com_name ?? "")}"`);
  }
  if (name) {
    const hit = others.find((c) => sameText(String(c.com_name ?? ""), name));
    if (hit) set("com_name", "A company with this name already exists");
  }
  if (v.com_prefix) {
    const hit = others.find((c) => String(c.com_prefix ?? "").trim().toUpperCase() === v.com_prefix.toUpperCase());
    if (hit) set("com_prefix", `Already used by "${String(hit.com_name ?? "")}"`);
  }

  return errors;
}

/** What is sent to the server: cleaned text, GST cleared when it does not apply, registered = address when "same". */
export function buildCompanyPayload(values: CompanyFormValues, sameAddress: boolean): CompanyFormValues {
  const cleaned: CompanyFormValues = { ...values };
  (Object.keys(cleaned) as (keyof CompanyFormValues)[]).forEach((key) => {
    (cleaned as Record<string, string>)[key] = squash(cleaned[key]);
  });
  cleaned.add_pan = cleaned.add_pan.toUpperCase();
  cleaned.add_gst = cleaned.is_gst_applicable === "Y" ? cleaned.add_gst.toUpperCase() : "";
  cleaned.add_tan = cleaned.add_tan.toUpperCase().replace(/\s+/g, "");
  cleaned.add_cin = cleaned.add_cin.toUpperCase().replace(/\s+/g, "");
  cleaned.com_prefix = cleaned.com_prefix.toUpperCase();
  return sameAddress ? mirrorAddress(cleaned) : cleaned;
}
