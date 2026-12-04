import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom has no ResizeObserver / scrollIntoView; cmdk and Radix Popover/Dialog need them.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as any;
(Element.prototype as any).scrollIntoView = vi.fn();

const calls = vi.hoisted(() => ({ post: vi.fn(), update: vi.fn() }));

vi.mock('@/globalState/hooks/useAppState', () => ({
  useAppState: () => ({ userData: [{ ecno: 'E1' }], setFormData: vi.fn() }),
}));
vi.mock('@/hooks/usePostHook', () => ({ default: () => ({ postData: calls.post, loading: false }) }));
vi.mock('@/hooks/useUpdateHook', () => ({ default: () => ({ updateData: calls.update, loading: false }) }));
vi.mock('@/hooks/useDeleteHook', () => ({ default: () => ({ deleteData: vi.fn(), loading: false }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import DynamicTable from '@/LayoutComponent/DynamicTable';

// the server's labels have two spaces before the rate; the DOM collapses them, so compare normalised text
const norm = (s: string) => s.replace(/\s+/g, ' ');
const motors = { label: '8501 - ELECTRIC MOTORS AND GENERATORS  [18%]', value: '8501' };
const hsnItems = [
  motors,
  { label: '85011011 - MICRO MOTOR  [18%]', value: '85011011' },
];

// the same shape the Product master's field list gives DynamicTable (see useProductFieldsMaster)
const makeHeaders = (remoteSearch: any) => [
  { field: 'prod_sno', label: 'Product ID', view: false, type: 'text', input: false },
  { field: 'prod_name', label: 'Product Name', require: true, view: true, type: 'text', input: true },
  { field: 'hsn_code', label: 'HSN Code', view: true, type: 'search-select', input: true, remoteSearch, labelField: 'hsn_label' },
  { field: 'hsn_gst_rate', label: 'HSN GST %', view: true, type: 'number', input: false },
];

const row = { prod_sno: 3, prod_name: 'Motor', hsn_code: '8501', hsn_gst_rate: 18, hsn_label: motors.label };

const renderTable = (search: any) =>
  render(
    <DynamicTable
      headers={makeHeaders(search) as any}
      data={[row]}
      title="Product"
      master="ProductMaster"
      canCreate
      canEdit
      canDelete
    />,
  );

describe('DynamicTable - remote search-select field (the Product form HSN picker)', () => {
  beforeEach(() => {
    calls.post.mockReset();
    calls.update.mockReset();
  });

  it('lists the saved HSN code and its GST rate in the table', () => {
    renderTable(vi.fn());
    const tr = screen.getByText('Motor').closest('tr')!;
    expect(within(tr).getByText('8501')).toBeInTheDocument();
    expect(within(tr).getByText('18')).toBeInTheDocument();
  });

  it('a long description stays on one fixed-width line (full text on hover) and spans the form in Edit', async () => {
    const long = 'Hats and other headgear, knitted or crocheted, or made up from lace, felt or other textile fabric, in the piece (but not in strips)'.repeat(2);
    const user = userEvent.setup();
    render(
      <DynamicTable
        headers={[
          { field: 'hsn_sno', label: 'S.No', view: false, input: false },
          { field: 'hsn_code', label: 'HSN Code', view: true, type: 'text', input: true },
          { field: 'hsn_description', label: 'Description', view: true, type: 'textarea', input: true, truncate: true, fullWidth: true },
        ] as any}
        data={[{ hsn_sno: 1, hsn_code: '650500', hsn_description: long }]}
        title="HSN Master"
        master="HsnMaster"
        canEdit
      />,
    );

    const cell = screen.getByTitle(long);              // the whole text is there on hover ...
    expect(cell).toHaveClass('truncate', 'max-w-[24rem]'); // ... but the cell cannot widen the table

    await user.click(within(cell.closest('tr')!).getAllByRole('button')[0]);
    const dialog = await screen.findByRole('dialog');
    const box = dialog.querySelector('textarea[name="hsn_description"]') as HTMLTextAreaElement;
    expect(box).toHaveValue(long);                      // Edit shows all of it
    expect(box.closest('.md\\:col-span-2')).not.toBeNull(); // across both columns
    const code = dialog.querySelector('input[name="hsn_code"]') as HTMLInputElement;
    expect(code.closest('.md\\:col-span-2')).toBeNull(); // short fields stay in a column
  });

  it('Edit: shows the saved HSN label (not the raw code), searches on demand, and saves the picked code', async () => {
    const search = vi.fn(async (q: string) => ({ items: q === '' ? hsnItems : [hsnItems[1]], total: q === '' ? 21598 : 1 }));
    calls.update.mockResolvedValue({ success: true, data: [{ ...row, hsn_code: '85011011' }] });
    const user = userEvent.setup();
    renderTable(search);

    expect(search).not.toHaveBeenCalled(); // nothing is downloaded when the table is shown

    const tr = screen.getByText('Motor').closest('tr')!;
    await user.click(within(tr).getAllByRole('button')[0]); // pencil
    const dialog = await screen.findByRole('dialog');
    const box = within(dialog).getByRole('combobox');
    expect(box).toHaveTextContent(norm(motors.label)); // the label of the saved code, not "Select HSN Code"
    expect(search).not.toHaveBeenCalled();       // opening Edit does not search either

    await user.click(box);
    await waitFor(() => expect(search).toHaveBeenCalledWith('', expect.anything()));
    expect(await screen.findByText(/Showing 2 of 21598/)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/search hsn code/i), 'micro motor');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('micro motor', expect.anything()), { timeout: 2000 });
    await user.click(await screen.findByText(norm(hsnItems[1].label)));

    expect(within(dialog).getByRole('combobox')).toHaveTextContent(norm(hsnItems[1].label));
    await user.click(within(dialog).getByRole('button', { name: /update/i }));

    await waitFor(() => expect(calls.update).toHaveBeenCalledTimes(1));
    const [url, , payload] = calls.update.mock.calls[0];
    expect(url).toMatch(/ProductMaster\/3$/);
    expect(payload.hsn_code).toBe('85011011'); // the code is what is saved
    expect(payload.prod_name).toBe('Motor');
  });

  it('Add: the HSN box starts empty, and the picked code goes into the create request', async () => {
    const search = vi.fn(async () => ({ items: hsnItems, total: 2 }));
    calls.post.mockResolvedValue({ success: true, data: [{ prod_sno: 9, prod_name: 'New product', hsn_code: '8501' }] });
    const user = userEvent.setup();
    renderTable(search);

    await user.click(screen.getByRole('button', { name: /add/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox')).toHaveTextContent(/select hsn code/i);

    await user.type(within(dialog).getByRole('textbox'), 'New product');
    await user.click(within(dialog).getByRole('combobox'));
    await user.click(await screen.findByText(norm(motors.label)));
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(calls.post).toHaveBeenCalledTimes(1));
    const [url, payload] = calls.post.mock.calls[0];
    expect(url).toMatch(/ProductMaster$/);
    expect(payload).toMatchObject({ prod_name: 'New product', hsn_code: '8501' });
  });
});
