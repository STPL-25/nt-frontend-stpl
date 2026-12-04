// One supplier invoice covering several POs: the gate entry's main PO carries the lines of the POs merged into it
// (grn-service sql/100). These pin what the GRN screen reads from that.
import { describe, it, expect } from 'vitest';
import { buildGRNItems, getMergedPOs, normalisePORows } from '@/Application/GRN/GRN/helpers';
import type { PORecord } from '@/Application/GRN/GRN/types';

const mergedRow = {
  po_basic_sno: 10,
  po_no: 'PO-MAIN',
  gate_entry_no: 'GE-2026-000065',
  merged_pos: JSON.stringify([{ po_basic_sno: 11, po_no: 'PO-CHILD', receipt_status: 'Open' }]),
  items: JSON.stringify([
    { po_item_sno: 100, prod_name: 'Cotton', ordered_qty: 100, received_qty: 0, pending_qty: 100, unit_name: 'Kg', unit_price: 10, source_po_basic_sno: 10, source_po_no: 'PO-MAIN' },
    { po_item_sno: 200, prod_name: 'Thread', ordered_qty: 50, received_qty: 20, pending_qty: 30, unit_name: 'Nos', unit_price: 20, source_po_basic_sno: 11, source_po_no: 'PO-CHILD' },
  ]),
};

describe('merged POs on the GRN screen', () => {
  it('parses the merged POs the procedure returns as a JSON string', () => {
    const [po] = normalisePORows([mergedRow]);
    expect(getMergedPOs(po)).toEqual([{ po_basic_sno: 11, po_no: 'PO-CHILD', receipt_status: 'Open' }]);
  });

  it('an ordinary single-PO gate entry has none', () => {
    const [po] = normalisePORows([{ po_basic_sno: 1, po_no: 'PO-1', items: '[]' }]);
    expect(getMergedPOs(po)).toEqual([]);
    expect(getMergedPOs({} as PORecord)).toEqual([]);
    expect(getMergedPOs({ merged_pos: 'not json' } as PORecord)).toEqual([]);
    expect(getMergedPOs({ merged_pos: '{"a":1}' } as PORecord)).toEqual([]);
  });

  it('keeps an already-parsed array', () => {
    const [po] = normalisePORows([{ ...mergedRow, merged_pos: [{ po_basic_sno: 12, po_no: 'PO-X' }] }]);
    expect(getMergedPOs(po)).toEqual([{ po_basic_sno: 12, po_no: 'PO-X' }]);
  });

  it('builds one GRN line per PO line, each remembering its own PO and its own pending qty', () => {
    const [po] = normalisePORows([mergedRow]);
    const lines = buildGRNItems(po);
    expect(lines.map(l => [l.po_item_sno, l.source_po_no, l.pending_qty])).toEqual([
      [100, 'PO-MAIN', 100],
      [200, 'PO-CHILD', 30],
    ]);
    // pre-filled with what is still pending, and a line with nothing pending is not pre-selected
    expect(lines.map(l => l.received_qty)).toEqual([100, 30]);
    expect(lines.every(l => l.selected)).toBe(true);
  });
});
