import React from 'react';
import { HandCoins, Undo2, Ban } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { Callout, Panel } from '@/CustomComponent/ServiceComponents/ServiceParts';
import {
  ADVANCE_TYPE_HINT, ADVANCE_TYPE_LABEL, formatINR, isAdvanceType, type AdvanceType,
} from '@/CustomComponent/ServiceComponents/serviceUtils';

interface Props {
  /** '' = no advance */
  type: string;
  /** the amount, as typed */
  amount: string | number;
  onChange: (next: { advance_type: string; advance_amount: string }) => void;
  /** rate × quantity - only used to say how big the advance is against one cycle's amount */
  perCycle?: number;
  error?: string;
}

const NONE = 'NONE';

const OPTIONS: { value: AdvanceType | typeof NONE; label: string; hint: string; Icon: LucideIcon }[] = [
  { value: NONE, label: 'No advance', hint: 'Nothing is paid before the service', Icon: Ban },
  { value: 'RETURNABLE', label: ADVANCE_TYPE_LABEL.RETURNABLE, hint: ADVANCE_TYPE_HINT.RETURNABLE, Icon: Undo2 },
  { value: 'NON_RETURNABLE', label: ADVANCE_TYPE_LABEL.NON_RETURNABLE, hint: ADVANCE_TYPE_HINT.NON_RETURNABLE, Icon: HandCoins },
];

/**
 * The optional advance on a Fixed / Unfixed agreement: none, Returnable, or Non-Returnable, plus the amount. Choosing "No advance"
 * clears the amount, so the form can never post an amount without a type. Once the agreement is approved the advance is copied
 * onto every Service PO raised for it (backend sql/177), so every login that sees the PO sees it.
 */
export const AdvanceEditor: React.FC<Props> = ({ type, amount, onChange, perCycle = 0, error }) => {
  const selected = isAdvanceType(type) ? type : NONE;
  const n = Number(amount);

  return (
    <Panel
      icon={HandCoins}
      title="Advance"
      description="Optional — an advance paid to the supplier. Shown on every PO raised for this agreement"
      bodyClassName="space-y-4"
    >
      <RadioGroup
        value={selected}
        onValueChange={(v) => onChange(v === NONE ? { advance_type: '', advance_amount: '' } : { advance_type: v, advance_amount: String(amount ?? '') })}
        className="grid gap-2 sm:grid-cols-3"
        aria-label="Advance type"
      >
        {OPTIONS.map(({ value, label, hint, Icon }) => {
          const on = selected === value;
          return (
            <Label
              key={value}
              htmlFor={`advance_type_${value}`}
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-left font-normal transition-colors hover:bg-muted/40',
                on && 'border-primary bg-primary/5 ring-1 ring-primary/30',
              )}
            >
              <RadioGroupItem id={`advance_type_${value}`} value={value} className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />{label}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
              </span>
            </Label>
          );
        })}
      </RadioGroup>

      {selected !== NONE && (
        <div className="grid grid-cols-1 gap-2 sm:max-w-xs" data-error={!!error}>
          <Label htmlFor="advance_amount" className="text-sm font-medium leading-none">
            Advance amount<span className="text-destructive"> *</span>
          </Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
            <Input
              id="advance_amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount ?? ''}
              onChange={(e) => onChange({ advance_type: selected, advance_amount: e.target.value })}
              placeholder="0.00"
              aria-invalid={!!error}
              className={cn('h-10 pl-7 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none', error && 'border-destructive')}
            />
          </div>
          {error
            ? <p className="text-xs font-medium text-destructive">{error}</p>
            : perCycle > 0 && n > 0 && (
              <p className="text-xs text-muted-foreground">
                {n === perCycle ? 'Equal to' : `${((n / perCycle) * 100).toFixed(n / perCycle * 100 % 1 === 0 ? 0 : 1)}% of`} one cycle’s amount ({formatINR(perCycle)}).
              </p>
            )}
        </div>
      )}

      {selected !== NONE && (
        <Callout tone="info" icon={HandCoins}>
          Shown on the agreement, its approval, and every Service PO raised for it (Service PO, approval, GRN, the PO PDF and the
          supplier&apos;s own login). As soon as the agreement is approved, the advance goes to Payment Run to be paid — once per
          supplier. With several suppliers, each supplier is paid their share of the advance.
        </Callout>
      )}
    </Panel>
  );
};
