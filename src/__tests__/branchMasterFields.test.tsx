import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

// Data.tsx pulls in the whole app (redux state, API hooks); the Branch form's field list only needs the org dropdown lists.
vi.mock('@/globalState/hooks/useAppState', () => ({
  useAppState: () => ({ companyDetails: [], filteredDivDetails: [], filteredBranchDetails: [] }),
}));
vi.mock('@/hooks/ReUsableHook/useMasterOptions', () => ({ useMasterOptions: () => ({ options: {}, loading: false }) }));
vi.mock('@/hooks/usePostHook', () => ({ default: () => ({ postData: vi.fn(), loading: false }) }));
vi.mock('@/Services/Api', () => ({ apiGetSignEmployee: '/x' }));
vi.mock('@/utils/hsnSearch', () => ({ searchHsn: vi.fn() }));

import { useBranchMasterFields } from '@/FieldDatas/Data';

// Branch master (sql/170): the contact printed in the PO's "Billing and Delivery Address" box is entered here.
describe('Branch master form fields', () => {
  const fields = () => renderHook(() => useBranchMasterFields()).result.current;

  it('offers an optional Phone and Email, both on the form and in the list', () => {
    const mobile = fields().find((f) => f.field === 'brn_mobile');
    const email = fields().find((f) => f.field === 'brn_email');
    expect(mobile).toMatchObject({ label: 'Phone', type: 'text', input: true, view: true, require: false });
    expect(email).toMatchObject({ label: 'Email', type: 'email', input: true, view: true, require: false });
  });

  it('keeps the contact next to the branch name / prefix, ahead of the address fields', () => {
    const order = fields().map((f) => f.field);
    expect(order.indexOf('brn_prefix')).toBeLessThan(order.indexOf('brn_mobile'));
    expect(order.indexOf('brn_email')).toBeLessThan(order.indexOf('add_door_no'));
  });

  it('did not change which fields are required', () => {
    expect(fields().filter((f) => f.require).map((f) => f.field)).toEqual([
      'com_sno', 'div_sno', 'com_name', 'div_name', 'brn_name', 'brn_prefix', 'add_city', 'add_state', 'add_state_code', 'add_pin_code',
    ]);
  });
});
