import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom has no ResizeObserver / scrollIntoView; cmdk and Radix Popover need them.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as any;
(Element.prototype as any).scrollIntoView = vi.fn();
(Element.prototype as any).hasPointerCapture ??= () => false;
(Element.prototype as any).releasePointerCapture ??= () => {};

import axios from 'axios';
import { apiSearchProductOptions, createPrRecord, getAllRequiredMasterForOptions } from '@/Services/Api';

vi.mock('axios', () => ({ default: { post: vi.fn(), get: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: {} } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
// jsdom quirk: Radix Select's hidden native <select> reports an empty change for the locked org boxes, which fights the
// page's home-organisation effect forever. The org boxes are not what this test is about, so Select is stubbed out.
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  const Pass = ({ children }: any) => React.createElement('div', null, children);
  return { Select: Pass, SelectTrigger: Pass, SelectValue: () => null, SelectContent: Pass, SelectItem: Pass, SelectGroup: Pass,
    SelectLabel: Pass, SelectSeparator: Pass, SelectScrollUpButton: Pass, SelectScrollDownButton: Pass };
});
vi.mock('@/Services/Socket', () => ({ SOCKET_JOIN_PR_SCOPE: 'join', SOCKET_LEAVE_PR_SCOPE: 'leave' }));
// The page re-runs effects whenever these change identity, so the mocks must hand back the SAME objects every render.
const stable = vi.hoisted(() => ({
  appState: {
    data: null, socket: null,
    userData: [{ ecno: 'E1', com_sno: 1, div_sno: 3, brn_sno: 4, dept_sno: 16, com_name: 'TCS', div_name: 'Div', brn_name: 'Brn', dept_name: 'Canteen' }],
  },
  permissions: { canCreate: () => true, canEdit: () => true },
}));
vi.mock('@/globalState/hooks/useAppState', () => ({ useAppState: () => stable.appState }));
vi.mock('@/globalState/hooks/usePermissions', () => ({ usePermissions: () => stable.permissions }));
vi.mock('@/hooks/ReUsableHook/usePrWorkflowScopes', async (orig) => ({ ...(await orig() as object), usePrWorkflowScopes: () => null }));

import PurchaseRequisitionPage from '@/Application/PR/PurchaseRequisitionPage';
import { __resetKnownProducts } from '@/utils/productSearch';

const post = axios.post as unknown as ReturnType<typeof vi.fn>;

const bolt = { label: 'Hex Bolt', value: 7, prod_code: 'ELE-001', uom_sno: 3, uom_name: 'Nos', prod_uom_con_uom_sno: null };
const rent = { label: 'SKTM-MTP rent', value: 'S1', prod_code: 'S001', uom_sno: 13, uom_name: 'Piece', prod_uom_con_uom_sno: null, item_type: 'service', service_sno: 1 };
const masters = {
  CompanyMaster: [{ value: 1, label: 'TCS' }], DivisionMaster: [{ value: 3, label: 'Div', com_sno: 1 }],
  BranchMaster: [{ value: 4, label: 'Brn', com_sno: 1, div_sno: 3 }], DeptMaster: [{ value: 16, label: 'Canteen', com_sno: 1, div_sno: 3, brn_sno: 4 }],
  PriorityMaster: [{ value: 2, label: 'Normal' }], UomMaster: [{ value: 3, label: 'Nos' }, { value: 13, label: 'Piece' }],
};

beforeEach(() => {
  __resetKnownProducts();
  post.mockReset();
  post.mockImplementation(async (url: string, body: any) => {
    if (url === getAllRequiredMasterForOptions) return { data: { data: masters } };
    if (url === apiSearchProductOptions) {
      const items = body?.ids ? [rent].filter((o) => body.ids.includes(o.value))
        : body?.includeServices ? [bolt, rent] : [bolt];
      return { data: { data: { items, total: items.length } } };
    }
    if (url === createPrRecord) return { data: { data: [{ Message: 'ok' }] } };
    return { data: {} };
  });
});

describe('PR page: services in the Product field', () => {
  it('lists services (tagged) next to products, adds one as a service line and submits it with its service id', async () => {
    const user = userEvent.setup();
    render(<PurchaseRequisitionPage />);

    // open the Product dropdown: the search asks for services too
    const productBox = (await screen.findAllByRole('combobox')).find((c) => /product/i.test(c.textContent ?? ''))!;
    await user.click(productBox);
    await screen.findByText('Hex Bolt');
    expect(await screen.findByText('SKTM-MTP rent')).toBeInTheDocument();
    const searchCall = post.mock.calls.find((c) => c[0] === apiSearchProductOptions)!;
    expect(searchCall[1].includeServices).toBe(true);
    expect(screen.getByText('Service')).toBeInTheDocument(); // the tag on the service option only

    // pick the service
    await user.click(screen.getByText('SKTM-MTP rent'));
    expect(productBox).toHaveTextContent('SKTM-MTP rent');
    const unitBox = screen.getAllByRole('combobox').find((c) => c.textContent === 'Piece');
    expect(unitBox).toBeTruthy(); // the service's default unit was filled in

    // add it: the list shows the name with a Service tag
    await user.click(screen.getByRole('button', { name: /add item/i }));
    const row = (await screen.findAllByRole('row')).find((r) => within(r).queryByText('SKTM-MTP rent'))!;
    expect(row).toBeTruthy();
    expect(within(row).getByText('Service')).toBeInTheDocument();

    // editing the saved line brings the service back into the field
    await user.click(within(row).getAllByRole('button')[0]);
    await waitFor(() => expect(screen.getAllByRole('combobox').some((c) => /SKTM-MTP rent/.test(c.textContent ?? ''))).toBe(true));
    await user.click(screen.getByRole('button', { name: /update item/i }));

    // submit: the line goes out as a service line
    await user.click(screen.getByRole('button', { name: /submit requisition/i }));
    await waitFor(() => expect(post.mock.calls.some((c) => c[0] === createPrRecord)).toBe(true));
    const sent = post.mock.calls.find((c) => c[0] === createPrRecord)![1] as FormData;
    const items = JSON.parse(String(sent.get('items')));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ prod_sno: 'S1', service_sno: 1, item_type: 'service', unit_sno: '13', prod_name: 'SKTM-MTP rent' });
  });

  it('a product line is unchanged: numeric prod_sno, item_type product, no service id', async () => {
    const user = userEvent.setup();
    render(<PurchaseRequisitionPage />);

    const productBox = (await screen.findAllByRole('combobox')).find((c) => /product/i.test(c.textContent ?? ''))!;
    await user.click(productBox);
    await user.click(await screen.findByText('Hex Bolt'));
    await user.click(screen.getByRole('button', { name: /add item/i }));
    await screen.findAllByRole('row');
    await user.click(screen.getByRole('button', { name: /submit requisition/i }));

    await waitFor(() => expect(post.mock.calls.some((c) => c[0] === createPrRecord)).toBe(true));
    const items = JSON.parse(String((post.mock.calls.find((c) => c[0] === createPrRecord)![1] as FormData).get('items')));
    // the dropdown has always handed back the id as a string; the server casts it
    expect(items[0]).toMatchObject({ prod_sno: '7', item_type: 'product', service_sno: '', unit_sno: '3' });
    expect(screen.queryByText('Service')).not.toBeInTheDocument();
  });
});
