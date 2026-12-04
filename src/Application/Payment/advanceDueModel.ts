import type { AdvanceDue, TdsSection } from '@/Services/GrnService/paymentNetApi';

/** What an advance that is due is for, in words: the PO and its advance stage, or the Service Agreement (grn-service sql/104). */
export const advanceTarget = (a: Pick<AdvanceDue, 'source_type' | 'po_no' | 'adv_stage_no' | 'agreement_no'>): string =>
  a.source_type === 'AGREEMENT'
    ? `Service Agreement ${a.agreement_no ?? ''}`.trim()
    : `PO ${a.po_no ?? ''}${a.adv_stage_no ? ` · advance ${a.adv_stage_no}` : ''}`.trim();

export interface TdsOptionGroup { label: string; items: TdsSection[] }

/**
 * The TDS sections offered on an advance (grn-service sql/105), grouped like the bill's dropdown. A Service Agreement is for services, so it
 * offers the Service and Service & Product sections; a PO advance may be for goods or services, so it offers every active section.
 * A section no longer in the master (or switched off) is never offered.
 */
export const advanceTdsOptionGroups = (source: AdvanceDue['source_type'], sections: TdsSection[]): TdsOptionGroup[] => {
  const active = sections.filter((t) => t.is_active === 'Y');
  const of = (kind: string) => active.filter((t) => (t.applies_to ?? 'Both') === kind);
  const groups: TdsOptionGroup[] = [
    { label: 'Service', items: of('Service') },
    { label: 'Product', items: source === 'AGREEMENT' ? [] : of('Product') },
    { label: 'Service & Product', items: of('Both') },
  ];
  return groups.filter((g) => g.items.length > 0);
};
