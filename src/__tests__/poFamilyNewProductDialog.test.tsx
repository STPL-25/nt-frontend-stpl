// "Create a child PO" can put a product on the PO that is not on it yet (grn-service sql/103): the dialog's new-product rows,
// the "receive it together with the PO" tick and what is sent. The supplier's request dialog must stay extra-qty only.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom has no ResizeObserver / scrollIntoView; cmdk and Radix Popover need them.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as any;
(Element.prototype as any).scrollIntoView = vi.fn();
(Element.prototype as any).hasPointerCapture ??= () => false;
(Element.prototype as any).releasePointerCapture ??= () => {};

import axios from 'axios';
import { apiSearchProductOptions } from '@/Services/Api';
import { LinesDialog } from '@/Application/POAmendment/POFamilyDialogs';
import { __resetKnownProducts } from '@/utils/productSearch';
import type { FamilyPO } from '@/Application/POAmendment/poFamilyModel';

vi.mock('axios', () => ({ default: { post: vi.fn(), get: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: {} } }));

const post = axios.post as unknown as ReturnType<typeof vi.fn>;

const board = { label: 'Acrylic Board', value: 54, prod_code: 'ACR-1', uom_sno: 13, uom_name: 'Piece', prod_uom_con_uom_sno: null };
const thread = { label: 'Thread', value: 4, prod_code: 'THR-1', uom_sno: 13, uom_name: 'Piece', prod_uom_con_uom_sno: null };

const po = (o: Partial<FamilyPO> = {}): FamilyPO => ({
  po_basic_sno: 1, po_no: 'PO-1', vendor_sno: 9, vendor_name: 'Supplier', com_sno: 1, div_sno: 1, brn_sno: 1, dept_sno: 1, status: 'A', receipt_status: 'Open',
  merged_into_po_sno: null, parent_po_sno: null, child_kind: null, has_gate_entry: false, has_grn: false, po_value: 1050, merged_children: [], children: [],
  items: [{ po_item_sno: 11, prod_sno: 4, prod_name: 'Thread', unit_name: 'Piece', ordered_qty: 100, received_qty: 0, pending_qty: 100, unit_price: 10, discount_pct: 0, tax_pct: 5 }],
  ...o,
});

beforeEach(() => {
  __resetKnownProducts();
  post.mockReset();
  post.mockImplementation(async (url: string) => {
    if (url === apiSearchProductOptions) return { data: { data: { items: [board, thread], total: 2 } } };
    return { data: {} };
  });
});

const open = (p: FamilyPO, who: 'staff' | 'supplier' = 'staff') => {
  const onSubmit = vi.fn();
  render(<LinesDialog mode="child" open onOpenChange={() => {}} po={p} busy={false} who={who} onSubmit={onSubmit} />);
  return onSubmit;
};

const pickProduct = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole('combobox', { name: 'Product' }));
  // the table of the PO may show the same name, so pick it inside the open list
  await user.click(within(await screen.findByRole("listbox")).getByText(name));
};

describe('child PO dialog: new products', () => {
  it('staff add a new product with qty, rate and GST and it is sent as new_lines data, merged with the parent by default', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po());

    const create = screen.getByRole('button', { name: /create child po/i });
    expect(create).toBeDisabled();                                      // nothing chosen yet
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Acrylic Board');
    expect(screen.getByRole('combobox', { name: 'Product' })).toHaveTextContent('Acrylic Board');
    expect(screen.getByText(/Qty \(Piece\)/)).toBeInTheDocument();       // the product's own unit is shown

    await user.type(screen.getByLabelText(/Qty of Acrylic Board/), '7');
    await user.type(screen.getByLabelText(/Rate of Acrylic Board/), '125.5');
    expect(create).toBeDisabled();                                       // GST has to be typed
    await user.type(screen.getByLabelText(/GST percent of Acrylic Board/), '18');
    await user.type(screen.getByLabelText(/Discount percent of Acrylic Board/), '2');
    expect(screen.getAllByText('₹1,015.90').length).toBeGreaterThan(0);  // the line value (also in the total), same as the database stores
    expect(screen.getByText(/The new PO will have 1 line, worth/)).toBeInTheDocument();

    const tick = screen.getByRole('checkbox', { name: /receive it together with PO-1/i });
    expect(tick).toBeChecked();
    expect(create).toBeEnabled();
    await user.click(create);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [lines, remarks, extras] = onSubmit.mock.calls[0];
    expect(lines).toEqual([]);
    expect(remarks).toBe('');
    expect(extras).toEqual({ newLines: [{ prod_sno: 54, qty: 7, unit_price: 125.5, tax_pct: 18, discount_pct: 2 }], mergeWithParent: true });
  });

  it('the tick can be turned off, and extra qty of an existing line goes together with the new product', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po());
    await user.type(screen.getByLabelText(/Extra qty for Thread/), '5');
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Acrylic Board');
    await user.type(screen.getByLabelText(/Qty of Acrylic Board/), '2');
    await user.type(screen.getByLabelText(/Rate of Acrylic Board/), '10');
    await user.type(screen.getByLabelText(/GST percent of Acrylic Board/), '0');
    await user.click(screen.getByRole('checkbox', { name: /receive it together with PO-1/i }));
    await user.click(screen.getByRole('button', { name: /create child po/i }));
    const [lines, , extras] = onSubmit.mock.calls[0];
    expect(lines).toEqual([{ po_item_sno: 11, qty: 5 }]);
    expect(extras).toEqual({ newLines: [{ prod_sno: 54, qty: 2, unit_price: 10, tax_pct: 0, discount_pct: 0 }], mergeWithParent: false });
  });

  it('a product that is already on the PO is refused before anything is sent', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po());
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Thread');
    await user.type(screen.getByLabelText(/Qty of Thread/), '1');
    await user.type(screen.getByLabelText(/Rate of Thread/), '10');
    await user.type(screen.getByLabelText(/GST percent of Thread/), '5');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Thread is already on PO-1/);
    expect(screen.getByRole('button', { name: /create child po/i })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a row can be removed again', async () => {
    const user = userEvent.setup();
    open(po());
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Acrylic Board');
    await user.click(screen.getByRole('button', { name: /remove acrylic board/i }));
    expect(screen.queryByRole('combobox', { name: 'Product' })).not.toBeInTheDocument();
  });

  it('after the GRN the button is off and says why', () => {
    open(po({ has_grn: true, has_gate_entry: true }));
    expect(screen.getByRole('button', { name: /add a new product/i })).toBeDisabled();
    expect(screen.getByText(/already has a GRN. A new product can be added only before the GRN/)).toBeInTheDocument();
  });

  it('after the gate entry (no GRN yet) the tick is still offered: the existing gate entry + GRN receive the new product (sql/108)', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po({ has_gate_entry: true }));
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Acrylic Board');
    await user.type(screen.getByLabelText(/Qty of Acrylic Board/), '3');
    await user.type(screen.getByLabelText(/Rate of Acrylic Board/), '10');
    await user.type(screen.getByLabelText(/GST percent of Acrylic Board/), '12');
    expect(screen.getByRole('checkbox', { name: /receive it together with PO-1/i })).toBeChecked();
    expect(screen.queryByText(/will need its own gate entry/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create child po/i }));
    expect(onSubmit.mock.calls[0][2]).toMatchObject({ mergeWithParent: true, newLines: [{ prod_sno: 54 }] });
  });

  it('a PO that is itself merged under another PO gets no tick: the child PO is a PO of its own', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po({ merged_into_po_sno: 9, merged_into_po_no: 'PO-9' }));
    await user.click(screen.getByRole('button', { name: /add a new product/i }));
    await pickProduct(user, 'Acrylic Board');
    await user.type(screen.getByLabelText(/Qty of Acrylic Board/), '3');
    await user.type(screen.getByLabelText(/Rate of Acrylic Board/), '10');
    await user.type(screen.getByLabelText(/GST percent of Acrylic Board/), '12');
    expect(screen.queryByRole('checkbox', { name: /receive it together/i })).not.toBeInTheDocument();
    expect(screen.getByText(/PO-1 is merged under PO-9, so the child PO will be a PO of its own/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create child po/i }));
    expect(onSubmit.mock.calls[0][2]).toMatchObject({ mergeWithParent: false });
  });

  it('the supplier\'s request dialog has no new-product section: extra qty of existing lines only', async () => {
    const user = userEvent.setup();
    const onSubmit = open(po(), 'supplier');
    expect(screen.queryByRole('button', { name: /add a new product/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Extra qty for Thread/), '5');
    await user.click(screen.getByRole('button', { name: /send request/i }));
    expect(onSubmit).toHaveBeenCalledWith([{ po_item_sno: 11, qty: 5 }], '', undefined);
  });

  it('split has no new-product section either', () => {
    render(<LinesDialog mode="split" open onOpenChange={() => {}} po={po()} busy={false} who="staff" onSubmit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /add a new product/i })).not.toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText(/Split PO-1/)).toBeInTheDocument();
  });
});
