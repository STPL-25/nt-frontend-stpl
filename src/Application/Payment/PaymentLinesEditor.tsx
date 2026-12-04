import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { PaymentLineKind } from '@/Services/GrnService/paymentNetApi';
import { LINE_KINDS, lineProblem, lineSign, newLine, type LineDraft } from './paymentLinesModel';

/**
 * "Add line" editor of a payment (grn-service sql/104): extra lines the person saving the payment types in - add a value, subtract a
 * value, add a debit note or a credit note, each with a description and an amount. Controlled: the page owns the lines and sends
 * them with the payment. Add value / credit note raise what is paid, subtract value / debit note lower it.
 */
export const PaymentLinesEditor: React.FC<{
  lines: LineDraft[];
  onChange: (next: LineDraft[]) => void;
  /** the screen's own counter for the next row key */
  nextId: () => number;
  disabled?: boolean;
  title?: string;
  className?: string;
}> = ({ lines, onChange, nextId, disabled, title = 'Extra lines', className }) => {
  const update = (id: number, patch: Partial<LineDraft>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const remove = (id: number) => onChange(lines.filter((l) => l.id !== id));
  const add = (kind: PaymentLineKind) => onChange([...lines, newLine(nextId(), kind)]);

  return (
    <div className={`space-y-2 ${className ?? ''}`} data-testid="payment-lines-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">{title}</p>
        <div className="flex flex-wrap gap-1.5">
          {LINE_KINDS.map((k) => (
            <Button
              key={k.kind} type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" disabled={disabled}
              onClick={() => add(k.kind)} aria-label={`Add line: ${k.label}`}
            >
              <Plus className="mr-1 h-3 w-3" />{k.label}
            </Button>
          ))}
        </div>
      </div>
      {lines.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No extra lines. Use the buttons to add a value, subtract a value, or add a debit / credit note to this payment.
        </p>
      )}
      {lines.map((l, i) => {
        const touched = l.description.trim() !== '' || l.amount.trim() !== '';
        const problem = touched ? lineProblem(l) : '';
        const hint = LINE_KINDS.find((k) => k.kind === l.kind)?.hint;
        return (
          <div key={l.id} className="space-y-1 rounded-md border p-2" data-testid={`payment-line-${i + 1}`}>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-8 rounded-md border bg-background px-1.5 text-xs"
                value={l.kind}
                disabled={disabled}
                aria-label={`Line ${i + 1} type`}
                onChange={(e) => update(l.id, { kind: e.target.value as PaymentLineKind })}
              >
                {LINE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
              </select>
              <Input
                className="h-8 min-w-[9rem] flex-1 text-xs" placeholder={hint} maxLength={200} value={l.description} disabled={disabled}
                aria-label={`Line ${i + 1} description`}
                onChange={(e) => update(l.id, { description: e.target.value })}
              />
              <span className={`w-3 text-center text-xs font-semibold ${lineSign(l.kind) > 0 ? 'text-green-700' : 'text-red-700'}`} aria-hidden>
                {lineSign(l.kind) > 0 ? '+' : '-'}
              </span>
              <Input
                className="h-8 w-28 text-right text-xs" inputMode="decimal" placeholder="Amount" value={l.amount} disabled={disabled}
                aria-label={`Line ${i + 1} amount`}
                onChange={(e) => update(l.id, { amount: e.target.value.replace(/[^\d.]/g, '') })}
              />
              <Button
                type="button" size="sm" variant="ghost" className="h-8 w-8 p-0 text-muted-foreground hover:text-red-600" disabled={disabled}
                onClick={() => remove(l.id)} aria-label={`Remove line ${i + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            {problem && <p className="text-[11px] text-red-600">{problem}</p>}
          </div>
        );
      })}
    </div>
  );
};

export default PaymentLinesEditor;
