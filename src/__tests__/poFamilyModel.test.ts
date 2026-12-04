// Merge / split / child POs (grn-service sql/102): the dialogs warn before sending, using the same rules the database enforces.
import { describe, it, expect } from 'vitest';
import {
  buildLines, buildNewLines, cannotMergeReason, cannotSplitReason, childProblem, emptyNewProduct, lineValue, mergeCandidates,
  mergeWithParentReason, newProductBlockedReason, newProductProblem, normalisePOs, normaliseRequests, parseJsonArray, sameScope,
  splitProblem, unmergeable, type FamilyPO, type NewProductDraft, type POLine,
} from '@/Application/POAmendment/poFamilyModel';

const line = (o: Partial<POLine> = {}): POLine => ({
  po_item_sno: 1, prod_name: 'Cotton', unit_name: 'Kg', ordered_qty: 100, received_qty: 0, pending_qty: 100, unit_price: 10, discount_pct: 0, tax_pct: 5, ...o,
});
const po = (o: Partial<FamilyPO> = {}): FamilyPO => ({
  po_basic_sno: 1, po_no: 'PO-1', vendor_sno: 9, com_sno: 1, div_sno: 1, brn_sno: 1, dept_sno: 1, status: 'A', receipt_status: 'Open',
  merged_into_po_sno: null, parent_po_sno: null, child_kind: null, has_gate_entry: false, has_grn: false, po_value: 1050,
  merged_children: [], children: [], items: [line({ po_item_sno: 11 }), line({ po_item_sno: 12, prod_name: 'Thread', ordered_qty: 60, pending_qty: 60 })], ...o,
});

describe('normalisation', () => {
  it('parses the FOR JSON columns and turns numbers and flags into real ones', () => {
    const [p] = normalisePOs([{
      po_basic_sno: 1, po_no: 'PO-1', has_gate_entry: 1, has_grn: 0, po_value: '1050.50',
      merged_children: '[{"po_basic_sno":2,"po_no":"PO-2"}]', children: null,
      items: '[{"po_item_sno":11,"ordered_qty":"100","received_qty":"30","pending_qty":"70","unit_price":"10","discount_pct":null,"tax_pct":"5"}]',
    }]);
    expect(p.has_gate_entry).toBe(true);
    expect(p.has_grn).toBe(false);
    expect(p.po_value).toBe(1050.5);
    expect(p.merged_children).toEqual([{ po_basic_sno: 2, po_no: 'PO-2' }]);
    expect(p.children).toEqual([]);
    expect(p.items[0]).toMatchObject({ ordered_qty: 100, received_qty: 30, pending_qty: 70, unit_price: 10, discount_pct: 0, tax_pct: 5 });
  });

  it('survives junk', () => {
    expect(normalisePOs(null)).toEqual([]);
    expect(parseJsonArray('not json')).toEqual([]);
    expect(parseJsonArray('{"a":1}')).toEqual([]);
    expect(parseJsonArray(undefined)).toEqual([]);
  });

  it('request lines come through as numbers', () => {
    const [r] = normaliseRequests([{ request_sno: 1, lines: '[{"po_item_sno":5,"prod_name":"A","extra_qty":"5.0000","ordered_qty":"100.000","unit_price":"10.00"}]' }]);
    expect(r.lines[0]).toMatchObject({ extra_qty: 5, ordered_qty: 100, unit_price: 10 });
  });
});

describe('merge', () => {
  it('only the same supplier and the same company / division / branch / department are in one scope', () => {
    expect(sameScope(po(), po({ po_basic_sno: 2 }))).toBe(true);
    expect(sameScope(po(), po({ vendor_sno: 8 }))).toBe(false);
    expect(sameScope(po(), po({ dept_sno: 2 }))).toBe(false);
    expect(sameScope(po({ vendor_sno: null }), po({ vendor_sno: null }))).toBe(false);
  });

  it('candidates: same scope, no gate entry / GRN of their own, not already part of a merge', () => {
    const main = po();
    const all = [
      main,
      po({ po_basic_sno: 2, po_no: 'ok' }),
      po({ po_basic_sno: 3, po_no: 'other supplier', vendor_sno: 8 }),
      po({ po_basic_sno: 4, po_no: 'gate entry', has_gate_entry: true }),
      po({ po_basic_sno: 5, po_no: 'grn', has_grn: true }),
      po({ po_basic_sno: 6, po_no: 'merged child', merged_into_po_sno: 99 }),
      po({ po_basic_sno: 7, po_no: 'is a main PO', merged_children: [{ po_basic_sno: 20, po_no: 'x' }] }),
      po({ po_basic_sno: 8, po_no: 'other dept', dept_sno: 3 }),
    ];
    expect(mergeCandidates(main, all).map((p) => p.po_no)).toEqual(['ok']);
  });

  it('says why a PO cannot be a main PO', () => {
    expect(cannotMergeReason(po())).toBeNull();
    expect(cannotMergeReason(po({ merged_into_po_sno: 5, merged_into_po_no: 'PO-5' }))).toMatch(/Already merged under PO-5/);
    // after the gate entry, before the GRN: still the main PO of a merge (sql/108)
    expect(cannotMergeReason(po({ has_gate_entry: true }))).toBeNull();
    expect(cannotMergeReason(po({ has_grn: true }))).toMatch(/GRN is already made/i);
  });

  it('a merged child can be taken out until the main PO has its GRN - also after its gate entry', () => {
    const child = po({ po_basic_sno: 2, merged_into_po_sno: 1 });
    expect(unmergeable(child, [po(), child])).toBe(true);
    expect(unmergeable(child, [po({ has_gate_entry: true }), child])).toBe(true);
    expect(unmergeable(child, [po({ has_gate_entry: true, has_grn: true }), child])).toBe(false);
    expect(unmergeable(child, [child])).toBe(true);          // main not in the list: the server decides
    expect(unmergeable(po(), [po()])).toBe(false);           // not a child at all
  });
});

describe('split', () => {
  it('moves only what is not received, and must leave something', () => {
    const p = po({ items: [line({ po_item_sno: 11, ordered_qty: 100, received_qty: 30, pending_qty: 70 }), line({ po_item_sno: 12, ordered_qty: 60, pending_qty: 60 })] });
    expect(splitProblem(p, {})).toMatch(/at least one line/);
    expect(splitProblem(p, { 11: '0', 12: '' })).toMatch(/at least one line/);
    expect(splitProblem(p, { 11: '40' })).toBeNull();
    expect(splitProblem(p, { 11: '70.5' })).toMatch(/only 70 not yet received/);
    expect(splitProblem(p, { 99: '1' })).toMatch(/not on this PO/);
    // moving all pending of both lines still leaves the 30 already received on line 1
    expect(splitProblem(p, { 11: '70', 12: '60' })).toBeNull();
  });

  it('a split that moves every line completely is refused', () => {
    const p = po();
    expect(splitProblem(p, { 11: '100', 12: '60' })).toMatch(/Leave something/);
    expect(splitProblem(p, { 11: '100', 12: '59' })).toBeNull();
  });

  it('who can split at all', () => {
    expect(cannotSplitReason(po())).toBeNull();
    expect(cannotSplitReason(po({ merged_into_po_sno: 3, merged_into_po_no: 'PO-3' }))).toMatch(/take it out of the merge first/);
    expect(cannotSplitReason(po({ items: [line({ pending_qty: 0, received_qty: 100 })] }))).toMatch(/already received/);
  });
});

describe('child PO', () => {
  it('needs extra qty on at least one line of the PO, with no upper limit', () => {
    const p = po();
    expect(childProblem(p, {})).toMatch(/at least one line/);
    expect(childProblem(p, { 11: '5' })).toBeNull();
    expect(childProblem(p, { 11: '5000' })).toBeNull();
    expect(childProblem(p, { 99: '1' })).toMatch(/not on this PO/);
  });
});

// A new product on a child PO (grn-service sql/103): the dialog warns with the same rules sp_nt_InsertChildPO enforces.
describe('child PO: new products', () => {
  const draft = (o: Partial<NewProductDraft> = {}): NewProductDraft => ({
    ...emptyNewProduct(1), prod_sno: '54', prod_name: 'Acrylic Board', unit_name: 'Piece', qty: '7', unit_price: '125.5', tax_pct: '18', discount_pct: '2', ...o,
  });
  const p = () => po({ items: [line({ po_item_sno: 11, prod_sno: 1, prod_name: 'Cotton' }), line({ po_item_sno: 12, prod_sno: 4, prod_name: 'Thread', ordered_qty: 60, pending_qty: 60 })] });

  it('a new product alone is enough for a child PO (no extra qty needed), but the supplier request still needs extra qty', () => {
    expect(childProblem(p(), {}, [draft()])).toBeNull();
    expect(childProblem(p(), {}, [])).toMatch(/extra qty of a line, or add a new product/);
    expect(childProblem(p(), {})).toMatch(/at least one line/);             // supplier: new products are not offered
    expect(childProblem(p(), { 11: '5' }, [draft()])).toBeNull();           // both together
  });

  it('an untouched row is ignored, a half-filled one is not', () => {
    expect(childProblem(p(), { 11: '5' }, [emptyNewProduct(1)])).toBeNull();
    expect(newProductProblem(p(), [draft({ prod_sno: '', prod_name: '' })])).toMatch(/Pick the product/);
    expect(buildNewLines([emptyNewProduct(1), draft()])).toHaveLength(1);
  });

  it('qty and rate above zero, GST typed (0 allowed), GST 0-100, discount below 100', () => {
    expect(newProductProblem(p(), [draft({ qty: '' })])).toMatch(/Acrylic Board: enter the qty/);
    expect(newProductProblem(p(), [draft({ qty: '0' })])).toMatch(/enter the qty/);
    expect(newProductProblem(p(), [draft({ unit_price: '0' })])).toMatch(/enter the rate/);
    expect(newProductProblem(p(), [draft({ tax_pct: '' })])).toMatch(/enter the GST % \(0 if there is none\)/);
    expect(newProductProblem(p(), [draft({ tax_pct: '0' })])).toBeNull();
    expect(newProductProblem(p(), [draft({ tax_pct: '101' })])).toMatch(/between 0 and 100/);
    expect(newProductProblem(p(), [draft({ tax_pct: '-1' })])).toMatch(/between 0 and 100/);
    expect(newProductProblem(p(), [draft({ discount_pct: '' })])).toBeNull();      // blank discount = 0
    expect(newProductProblem(p(), [draft({ discount_pct: '100' })])).toMatch(/below 100/);
  });

  it('the same product twice, or one that is already on the PO, is refused', () => {
    expect(newProductProblem(p(), [draft({ key: 1 }), draft({ key: 2, qty: '2' })])).toMatch(/listed twice/);
    expect(newProductProblem(p(), [draft({ prod_sno: '4', prod_name: 'Thread' })])).toMatch(/Thread is already on PO-1. Use its extra qty/);
    expect(newProductProblem(p(), [draft({ key: 1 }), draft({ key: 2, prod_sno: '55', prod_name: 'Other' })])).toBeNull();
  });

  it('only before the GRN', () => {
    expect(newProductBlockedReason(p())).toBeNull();
    expect(newProductBlockedReason({ ...p(), has_grn: true })).toMatch(/PO-1 already has a GRN/);
    expect(newProductProblem({ ...p(), has_grn: true }, [draft()])).toMatch(/only before the GRN/);
    // a gate entry alone does not block it (the GRN is what counts)
    expect(newProductProblem({ ...p(), has_gate_entry: true }, [draft()])).toBeNull();
  });

  it('receiving it together with the parent is possible until the GRN (also after the gate entry) and while the PO is not itself merged', () => {
    expect(mergeWithParentReason(p())).toBeNull();
    expect(mergeWithParentReason({ ...p(), has_gate_entry: true })).toBeNull();
    expect(mergeWithParentReason({ ...p(), has_grn: true })).toMatch(/own gate entry/);
    expect(mergeWithParentReason({ ...p(), merged_into_po_sno: 9, merged_into_po_no: 'PO-9' })).toMatch(/merged under PO-9/);
  });

  it('buildNewLines turns the text boxes into numbers', () => {
    expect(buildNewLines([draft({ discount_pct: '' })])).toEqual([{ prod_sno: 54, qty: 7, unit_price: 125.5, tax_pct: 18, discount_pct: 0 }]);
  });

  it('a new line is worth what the database will store: 7 x 125.50, 2% off, 18% GST = 1015.90', () => {
    expect(lineValue({ unit_price: 125.5, discount_pct: 2, tax_pct: 18 }, 7)).toBe(1015.9);
  });
});

describe('helpers', () => {
  it('buildLines keeps positive numbers only', () => {
    expect(buildLines({ 1: '2.5', 2: '0', 3: '', 4: 'abc', 5: '-1', 6: '7' })).toEqual([{ po_item_sno: 1, qty: 2.5 }, { po_item_sno: 6, qty: 7 }]);
  });

  it('lineValue: qty x rate after discount, plus GST, to the paisa (matches the cost the database gives the new PO)', () => {
    expect(lineValue(line({ unit_price: 10, tax_pct: 5 }), 40)).toBe(420);                           // 400 + 5%
    expect(lineValue(line({ unit_price: 20, tax_pct: 12 }), 10)).toBe(224);                          // 200 + 12%
    expect(lineValue(line({ unit_price: 100, discount_pct: 10, tax_pct: 18 }), 3)).toBe(318.6);      // 270 + 18%
    expect(lineValue(line({ unit_price: 0.1, tax_pct: 0 }), 3)).toBe(0.3);
  });
});
