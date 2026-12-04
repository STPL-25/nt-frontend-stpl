import type { PaymentExtraLine, PaymentExtraLineRow, PaymentLineKind } from '@/Services/GrnService/paymentNetApi';

// Pure helpers behind the "add line" editor of the Payment page (grn-service sql/104). A line is one extra figure on a payment:
// a value added, a value taken off, a debit note (taken off) or a credit note (added). The server decides what is allowed -
// these only keep the screen from sending a line it already knows will be refused, and work the same net the server will.

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface LineKindInfo {
  kind: PaymentLineKind;
  label: string;
  /** +1 raises what is paid, -1 lowers it */
  sign: 1 | -1;
  /** what a line of this kind is for, in the description box's placeholder */
  hint: string;
}

export const LINE_KINDS: LineKindInfo[] = [
  { kind: 'ADD', label: 'Add value', sign: 1, hint: 'e.g. freight, rounding, extra charge' },
  { kind: 'LESS', label: 'Subtract value', sign: -1, hint: 'e.g. discount, penalty, short supply' },
  { kind: 'DEBIT', label: 'Debit note', sign: -1, hint: 'debit note no. / reason' },
  { kind: 'CREDIT', label: 'Credit note', sign: 1, hint: 'credit note no. / reason' },
];

export const kindInfo = (kind: PaymentLineKind): LineKindInfo => LINE_KINDS.find((k) => k.kind === kind) ?? LINE_KINDS[0];
export const lineSign = (kind: PaymentLineKind): 1 | -1 => kindInfo(kind).sign;
export const kindLabel = (kind: PaymentLineKind): string => kindInfo(kind).label;

/** A line as it is typed (the amount is text until it is worked out). `id` only keys the row on the screen. */
export interface LineDraft { id: number; kind: PaymentLineKind; description: string; amount: string }

export const newLine = (id: number, kind: PaymentLineKind = 'ADD'): LineDraft => ({ id, kind, description: '', amount: '' });

/** Text typed into an amount box -> number (NaN when it is not a number). */
const parseAmount = (raw: string): number => (raw.trim() === '' ? NaN : Number(raw.replace(/,/g, '')));

/** Why a typed line cannot be saved (empty = fine). */
export const lineProblem = (l: LineDraft): string => {
  if (!l.description.trim()) return 'Say what this line is for';
  const n = parseAmount(l.amount);
  if (!Number.isFinite(n) || n <= 0) return 'Enter an amount above zero';
  if (n >= 1e10) return 'Amount is too large';
  return '';
};

/** One message per line that cannot be saved, with its row number - a line left completely empty is simply ignored. */
export const lineProblems = (lines: LineDraft[]): string[] =>
  lines
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.description.trim() !== '' || l.amount.trim() !== '')
    .map(({ l, i }) => ({ i, p: lineProblem(l) }))
    .filter(({ p }) => p !== '')
    .map(({ i, p }) => `Line ${i + 1}: ${p}`);

/** The lines that go to the server: empty rows dropped, description trimmed, amount rounded to paise. */
export const cleanLines = (lines: LineDraft[]): PaymentExtraLine[] =>
  lines
    .filter((l) => l.description.trim() !== '' || l.amount.trim() !== '')
    .map((l) => ({ kind: l.kind, description: l.description.trim().slice(0, 200), amount: round2(parseAmount(l.amount)) }))
    .filter((l) => Number.isFinite(l.amount));

/** What the lines add to the payment and what they take off. Lines that cannot be read yet count as zero. */
export const lineTotals = (lines: Array<{ kind: PaymentLineKind; amount: number | string }>): { add: number; less: number } => {
  let add = 0;
  let less = 0;
  for (const l of lines) {
    const n = typeof l.amount === 'number' ? l.amount : parseAmount(String(l.amount));
    if (!Number.isFinite(n) || n <= 0) continue;
    if (lineSign(l.kind) > 0) add += n; else less += n;
  }
  return { add: round2(add), less: round2(less) };
};

/** An advance's net payment: the amount, less the TDS held back (grn-service sql/105), plus the added lines, less the lines taken off. */
export const advanceNet = (amount: number, lines: Array<{ kind: PaymentLineKind; amount: number | string }>, tds = 0): number => {
  const t = lineTotals(lines);
  return round2((Number.isFinite(amount) ? amount : 0) - (Number.isFinite(tds) ? tds : 0) + t.add - t.less);
};

/** Why an advance cannot be saved as typed (empty = fine). `tds` = the TDS the server worked out for it (0 when none). */
export const advanceProblem = (amountText: string, lines: LineDraft[], tds = 0): string => {
  const amount = parseAmount(amountText);
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter the advance amount - it must be more than zero';
  const bad = lineProblems(lines);
  if (bad.length > 0) return bad[0];
  if (advanceNet(amount, cleanLines(lines), tds) <= 0) return tds > 0 ? 'After TDS and the lines nothing is left to pay' : 'After the lines nothing is left to pay';
  return '';
};

/** A saved line as the approval screen shows it: "+ ₹500.00" / "- ₹200.00" with its label. */
export const savedLineSigned = (l: Pick<PaymentExtraLineRow, 'line_kind' | 'amount'>): number => lineSign(l.line_kind) * (Number(l.amount) || 0);

/** The figure a line contributes to the approval screen's "TDS, advances and notes" list (negative = taken off). */
export const lineEffect = (l: Pick<PaymentExtraLineRow, 'line_kind' | 'amount'>): { sign: '+' | '-'; amount: number } => ({
  sign: lineSign(l.line_kind) > 0 ? '+' : '-',
  amount: round2(Number(l.amount) || 0),
});
