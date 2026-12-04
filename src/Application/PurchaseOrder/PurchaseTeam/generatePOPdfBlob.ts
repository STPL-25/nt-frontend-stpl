import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import type { PRRecord, Quotation, POFormState } from './types';
import { formatDate, getPRDisplayNo, calcQuotationTotals, calcChargesTotal, getFreightKind, getQuotationBuyback, getQuotationPayable } from './helpers';
import { amountInWords } from '@/utils/amountInWords';

export interface POPdfInput {
  pr: PRRecord;
  quotation: Quotation;
  form: POFormState;
  poNo: string;
}

// jsPDF's built-in Helvetica has no rupee sign: "₹" printed as a stray glyph that spaced out every figure and clipped the
// Grand Total. Print "INR 1,23,456.00" instead, as the approved-PO PDF does.
const money = (amount: number): string =>
  `INR ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Renders the PO as a PDF Blob (client-side) so it can be uploaded to the backend and emailed to the supplier. */
export function buildPOPdfBlob({ pr, quotation, form, poNo }: POPdfInput): Blob {
  const totals = calcQuotationTotals(quotation.items);
  const { subtotal, discount, tax } = totals;
  const charges = calcChargesTotal(quotation);
  // Buyback (trade-in credit for the old asset) is taken off what is payable.
  const buyback = getQuotationBuyback(quotation);
  const grandTotal = getQuotationPayable(quotation);
  const freightKind = getFreightKind(quotation);
  const paymentType = [
    (quotation.payment_terms ?? '').trim(),
    quotation.advance_payment_required ? `(advance${Number(quotation.advance_payment_pct) > 0 ? ` ${quotation.advance_payment_pct}%` : ' required'})` : '',
  ].filter(Boolean).join(' ');
  const vendorName = quotation.vendor_name ?? quotation.company_name ?? '-';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `Purchase Order - ${poNo}`, subject: 'Purchase Order', creator: 'Non-Trade Purchase Order System' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(79, 70, 229);
  doc.text('PURCHASE ORDER', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 30, 30);
  doc.text(`PO Number: ${poNo}`, 14, 26);
  doc.text(`Date: ${formatDate(form.po_date)}`, 14, 32);

  doc.setFont('helvetica', 'bold');
  doc.text('Vendor', 14, 42);
  doc.setFont('helvetica', 'normal');
  doc.text(vendorName, 14, 48);

  doc.setFont('helvetica', 'bold');
  doc.text('PR Number', 110, 42);
  doc.setFont('helvetica', 'normal');
  doc.text(getPRDisplayNo(pr), 110, 48);

  doc.setFont('helvetica', 'bold');
  doc.text('Required By', 14, 58);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDate(form.required_date), 14, 64);

  doc.setFont('helvetica', 'bold');
  doc.text('Purpose', 110, 58);
  doc.setFont('helvetica', 'normal');
  const purposeLines = doc.splitTextToSize(form.purpose || '-', 85) as string[];
  doc.text(purposeLines, 110, 64);

  // Payment type (the quotation's Payment Terms) and freight (PAID / TO PAY) - only what the quotation says.
  let tableStartY = 74;
  if (paymentType || freightKind) {
    if (paymentType) {
      doc.setFont('helvetica', 'bold');
      doc.text('Payment Type', 14, 74);
      doc.setFont('helvetica', 'normal');
      doc.text(doc.splitTextToSize(paymentType, 85) as string[], 14, 80);
    }
    if (freightKind) {
      doc.setFont('helvetica', 'bold');
      doc.text('Freight', 110, 74);
      doc.setFont('helvetica', 'normal');
      const freightText = freightKind === 'TO_PAY'
        ? 'TO PAY - paid by the receiver to the transporter on delivery'
        : 'PAID - billed by the supplier, included in the total';
      doc.text(doc.splitTextToSize(freightText, 85) as string[], 110, 80);
    }
    tableStartY = 92;
  }

  const rows = quotation.items.map((item, idx) => [
    String(idx + 1),
    item.prod_name,
    String(item.qty),
    item.unit_name || '-',
    money(item.unit_price),
    `${item.discount_pct}%`,
    `${item.tax_pct}%`,
    money(item.total_amount || item.qty * item.unit_price),
  ]);

  autoTable(doc, {
    startY: tableStartY,
    head: [['#', 'Item', 'Qty', 'Unit', 'Rate', 'Disc%', 'GST%', 'Amount']],
    body: rows,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      2: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
  });

  const tableDoc = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let y = (tableDoc.lastAutoTable?.finalY ?? 80) + 8;

  const totalsX = 130;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 30, 30);
  doc.text('Subtotal', totalsX, y);
  doc.text(money(subtotal), 196, y, { align: 'right' });
  y += 6;
  doc.text('Discount', totalsX, y);
  doc.text(`- ${money(discount)}`, 196, y, { align: 'right' });
  y += 6;
  doc.text('GST', totalsX, y);
  doc.text(`+ ${money(tax)}`, 196, y, { align: 'right' });
  if (charges.freight > 0) {
    y += 6;
    doc.text('Transportation / Freight', totalsX, y);
    doc.text(`+ ${money(charges.freight)}`, 196, y, { align: 'right' });
  }
  if (charges.freightToPay) {
    // The receiver pays the transporter, so nothing is billed and nothing is added to the total.
    y += 6;
    doc.text('Transportation / Freight', totalsX, y);
    doc.text('To Pay (not billed)', 196, y, { align: 'right' });
  }
  if (charges.other > 0) {
    y += 6;
    doc.text('Other Charges', totalsX, y);
    doc.text(`+ ${money(charges.other)}`, 196, y, { align: 'right' });
  }
  if (charges.gst > 0) {
    y += 6;
    doc.text('GST on Freight / Other Charges', totalsX, y);
    doc.text(`+ ${money(charges.gst)}`, 196, y, { align: 'right' });
  }
  if (buyback > 0) {
    y += 6;
    doc.text('Buyback', totalsX, y);
    doc.text(`- ${money(buyback)}`, 196, y, { align: 'right' });
  }
  y += 8;
  doc.setFillColor(79, 70, 229);
  doc.rect(totalsX - 2, y - 5, 68, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('Grand Total', totalsX, y);
  doc.text(money(grandTotal), 196, y, { align: 'right' });
  doc.setTextColor(30, 30, 30);

  y += 12;
  const pageH = doc.internal.pageSize.getHeight();
  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 15) { doc.addPage(); y = 18; }
  };
  const sectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(238, 242, 255);
    doc.rect(14, y - 5, 182, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(79, 70, 229);
    doc.text(title, 16, y);
    doc.setTextColor(30, 30, 30);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
  };

  // Total amount in words, for exactly the Grand Total printed above.
  const wordLines = doc.splitTextToSize(amountInWords(grandTotal), 182) as string[];
  ensureSpace(10 + wordLines.length * 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Total amount in words', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.text(wordLines, 14, y + 5);
  y += 5 + wordLines.length * 4.5 + 8;

  if (form.delivery_address) {
    sectionTitle('Billing and Delivery Address');
    const addrParts = form.delivery_address.split(/\r?\n|,\s*/).map((l) => l.trim()).filter(Boolean);
    addrParts.forEach((part) => {
      ensureSpace(5);
      doc.text(part, 16, y);
      y += 4.5;
    });
    y += 5;
  }
  if (form.terms_conditions) {
    sectionTitle('Terms & Conditions');
    const terms = form.terms_conditions
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim())
      .filter(Boolean);
    terms.forEach((term, i) => {
      const wrapped = doc.splitTextToSize(term, 170) as string[];
      ensureSpace(wrapped.length * 4.5 + 1);
      doc.text(`${i + 1}.`, 16, y);
      doc.text(wrapped, 23, y);
      y += wrapped.length * 4.5 + 1.5;
    });
  }

  return doc.output('blob');
}
