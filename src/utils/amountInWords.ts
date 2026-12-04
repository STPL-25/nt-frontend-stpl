// Total amount in words for the Purchase Order, Indian style: thousand, lakh, crore (not million / billion).
//   224500.64 -> "Indian Rupees Two Lakh Twenty-Four Thousand Five Hundred and Sixty-Four Paise Only"
//   1500      -> "Indian Rupees One Thousand Five Hundred Only"

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

/** 1-99: "Seven", "Nineteen", "Twenty-Four". */
function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

/** 1-999: "Five Hundred Sixty-Four". */
function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? belowHundred(rest) : ''].filter(Boolean).join(' ');
}

/** Whole number in Indian grouping. The crore part may itself be 100 or more (150 crore), so it is spelt recursively. */
function integerInWords(value: number): string {
  if (value === 0) return 'Zero';
  let n = value;
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${integerInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

/**
 * An amount in words. The amount is rounded to paise first, so the words always describe the figure that is printed
 * next to them. Returns '' for a value that is not a number.
 */
export function amountInWords(amount: number, currency = 'Indian Rupees'): string {
  if (!Number.isFinite(amount)) return '';
  const totalPaise = Math.round(Math.abs(amount) * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const spoken = `${currency} ${integerInWords(rupees)}${paise ? ` and ${belowHundred(paise)} Paise` : ''} Only`;
  return amount < 0 && totalPaise > 0 ? `Minus ${spoken}` : spoken;
}
