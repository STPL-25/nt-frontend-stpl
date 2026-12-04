
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import QRCode from 'qrcode';
import axios from 'axios';
import { purchaseTeamGetVendorBankDetails } from '@/Services/Api';
import { amountInWords } from '@/utils/amountInWords';

type AnyRecord = Record<string, unknown>;

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const PAGE_MARGIN = 12;
const CONTENT_WIDTH = PAGE_WIDTH - (PAGE_MARGIN * 2);
const NAVY: [number, number, number] = [30, 58, 95];
const ACCENT: [number, number, number] = [16, 118, 110];
const MUTED: [number, number, number] = [107, 114, 128];
const BORDER: [number, number, number] = [209, 213, 219];
const LIGHT_BG: [number, number, number] = [248, 250, 252];
const INK: [number, number, number] = [17, 24, 39];
const AMBER: [number, number, number] = [180, 83, 9];

function parseJSON<T>(raw: unknown, fallback: T): T {
  if (raw == null || raw === '') return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toNumber(value: unknown): number {
  const parsed = Number.parseFloat(String(value ?? 0));
  return Number.isFinite(parsed) ? parsed : 0;
}

function firstValue(records: AnyRecord[], keys: string[]): unknown {
  for (const record of records) {
    for (const key of keys) {
      const value = record[key];
      if (value != null && String(value).trim() !== '') return value;
    }
  }
  return '';
}

function formatAddressValue(value: unknown): string {
  if (value == null || value === '') return '';

  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return value.trim();
    }
  }

  if (Array.isArray(parsed)) {
    const addresses = parsed.filter(
      (address): address is AnyRecord => Boolean(address) && typeof address === 'object',
    );
    const primary = addresses.find((address) => {
      const type = String(address.address_type ?? '').toUpperCase();
      return type === 'PRIMARY' || type === 'BILLING' || type === 'REGISTERED';
    }) ?? addresses[0];
    return primary ? formatAddressValue(primary) : '';
  }

  if (typeof parsed !== 'object' || parsed == null) return String(parsed).trim();

  const address = parsed as AnyRecord;
  const fullAddress = firstValue([address], [
    'full_address',
    'address',
    'address_text',
    'formatted_address',
  ]);
  if (fullAddress) return formatAddressValue(fullAddress);

  const gstNo = firstValue([address], ['add_gst', 'gst_no', 'gstin']);
  const doorNo = address.door_no
    ?? address.building_no
    ?? address.add_door_no
    ?? address.add_reg_door_no;

  return [
    String(doorNo ?? '').trim() === String(gstNo ?? '').trim() ? '' : doorNo,
    address.address_line_1 ?? address.address_line1,
    address.address_line_2 ?? address.address_line2,
    address.street ?? address.add_street ?? address.add_reg_street,
    address.area ?? address.locality,
    address.city ?? address.add_city ?? address.add_reg_city,
    address.taluk ?? address.district,
    address.state ?? address.add_state ?? address.add_reg_state,
    address.country,
    address.pincode
      ?? address.pin_code
      ?? address.postal_code
      ?? address.add_pin_code
      ?? address.add_reg_pincode,
  ]
    .map((part) => String(part ?? '').trim().replace(/,+$/, '').trim())
    .filter((part) => part !== '')
    .join(', ');
}

function addressField(value: unknown, keys: string[]): unknown {
  if (value == null || value === '') return '';
  const parsed = typeof value === 'string'
    ? parseJSON<unknown>(value, value)
    : value;

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const found = addressField(item, keys);
      if (found != null && String(found).trim() !== '') return found;
    }
    return '';
  }

  if (typeof parsed !== 'object' || parsed == null) return '';
  return firstValue([parsed as AnyRecord], keys);
}

function companyAddressValue(pr: AnyRecord, poHeader: AnyRecord): unknown {
  return firstValue([poHeader, pr], [
    'com_address',
    'company_address',
    'com_full_address',
  ]);
}

function branchAddressValue(pr: AnyRecord, poHeader: AnyRecord): unknown {
  return firstValue([poHeader, pr], [
    'brn_address',
    'branch_address',
    'brn_full_address',
    'delivery_address',
  ]);
}

function formatCompanyAddress(pr: AnyRecord, poHeader: AnyRecord): string {
  const formatted = formatAddressValue(companyAddressValue(pr, poHeader));
  if (formatted) return formatted;

  return [
    poHeader.com_door_no ?? pr.com_door_no,
    poHeader.com_street ?? pr.com_street,
    poHeader.com_area ?? pr.com_area,
    poHeader.com_city ?? pr.com_city,
    poHeader.com_state ?? pr.com_state,
    poHeader.com_pincode ?? pr.com_pincode,
  ].filter(Boolean).join(', ');
}

function formatBranchAddress(pr: AnyRecord, poHeader: AnyRecord): string {
  const formatted = formatAddressValue(branchAddressValue(pr, poHeader));
  if (formatted) return formatted;

  return [
    poHeader.brn_door_no ?? poHeader.branch_door_no ?? pr.brn_door_no ?? pr.branch_door_no,
    poHeader.brn_street ?? poHeader.branch_street ?? pr.brn_street ?? pr.branch_street,
    poHeader.brn_area ?? poHeader.branch_area ?? pr.brn_area ?? pr.branch_area,
    poHeader.brn_city ?? poHeader.branch_city ?? pr.brn_city ?? pr.branch_city,
    poHeader.brn_state ?? poHeader.branch_state ?? pr.brn_state ?? pr.branch_state,
    poHeader.brn_pincode ?? poHeader.branch_pincode ?? pr.brn_pincode ?? pr.branch_pincode,
  ].filter(Boolean).join(', ');
}

function formatVendorAddress(vendor: AnyRecord, quotation: AnyRecord): string {
  return formatAddressValue(firstValue([vendor, quotation], [
    'vendor_address',
    'kyc_address',
    'address',
  ]));
}

// Internal branch/division codes that the PO should show under their trading name.
const BRANCH_DISPLAY_NAMES: Record<string, string> = {
  'SKTM-CBE': 'Sree Kumaran Thangamaligai',
};

function displayBranchName(name: string): string {
  return BRANCH_DISPLAY_NAMES[name.trim().toUpperCase()] ?? name;
}

export type VendorBankDetails = {
  ac_holder_name?: string | null;
  ac_number?: string | null;
  ifsc?: string | null;
};

function formatDate(value?: unknown): string {
  if (!value) return '-';
  const stringValue = String(value);
  const date = new Date(stringValue);
  if (Number.isNaN(date.getTime())) return stringValue;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatMoney(value: number): string {
  return `INR ${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatQuantity(value: unknown): string {
  return toNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

// ── Line maths ───────────────────────────────────────────────────────────────
// Every figure on the PO is derived from qty, unit price, discount % and GST % — never read back from the stored
// po_item_details.total_cost / net_cost. Those columns do not mean the same thing on every PO path: on a PO raised by
// final quotation approval total_cost already INCLUDES GST and net_cost is only the GST amount, so treating total_cost
// as ex-GST and adding GST on top taxed the order twice. Each amount is rounded to paise so the printed lines add up
// exactly to the printed totals.
const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

function itemUnitPrice(item: AnyRecord): number {
  return toNumber(item.agreed_unit_price ?? item.unit_price);
}

/** Qty x unit price, before discount and GST. */
function itemBase(item: AnyRecord): number {
  return round2(toNumber(item.qty ?? item.quantity) * itemUnitPrice(item));
}

function itemDiscount(item: AnyRecord): number {
  return round2(itemBase(item) * (toNumber(item.discount_pct) / 100));
}

/** Value after discount, before GST — the amount this line's GST is charged on. */
function itemTaxable(item: AnyRecord): number {
  return round2(itemBase(item) - itemDiscount(item));
}

/** GST on this one line. */
function itemGst(item: AnyRecord): number {
  return round2(itemTaxable(item) * (toNumber(item.tax_pct) / 100));
}

/** Line total including its own GST. */
function itemLineTotal(item: AnyRecord): number {
  return round2(itemTaxable(item) + itemGst(item));
}

/** Line total including GST, for callers outside this file (e.g. the PO e-mail body). */
export function poItemLineTotal(item: AnyRecord): number {
  return itemLineTotal(item);
}

/**
 * Item totals of a PO. `gst` is the sum of each line's own GST (calculated on that line's taxable value) —
 * not GST worked out again on a total that already carries it.
 */
export function calcPoItemTotals(items: AnyRecord[]) {
  const net = round2(items.reduce((sum, item) => sum + itemBase(item), 0));
  const discount = round2(items.reduce((sum, item) => sum + itemDiscount(item), 0));
  const gst = round2(items.reduce((sum, item) => sum + itemGst(item), 0));
  return { net, discount, gst, total: round2(net - discount + gst) };
}

function isTruthyFlag(value: unknown): boolean {
  return value === true || value === 1 || /^(y|yes|true|1)$/i.test(String(value ?? '').trim());
}

function cleanFileName(value: string): string {
  const cleaned = value.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
  return cleaned || 'Purchase-Order';
}

// ── Billing / vendor blocks ──────────────────────────────────────────────────
// Plain address blocks on a soft tint: no borders, no line under each row, no label column on the left. A block is a title,
// a bold name, the address, then one short line per detail ("GST No. ...", "Ph ...", "Email ..."). A detail with no value is
// left out rather than printed as "-".
type PartyLine = { tag?: string; value: string };
type PartyBlock = { title: string; name: string; address: string; lines: PartyLine[] };

const PARTY_PAD_X = 4.4;
const PARTY_PAD_TOP = 3.6;
const PARTY_PAD_BOTTOM = 3.4;

function layoutParty(doc: jsPDF, block: PartyBlock, width: number) {
  const textWidth = width - PARTY_PAD_X * 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const nameLines = doc.splitTextToSize(block.name || '-', textWidth) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const addressLines = block.address ? doc.splitTextToSize(block.address, textWidth) as string[] : [];

  doc.setFontSize(6.8);
  const fields = block.lines.filter((line) => line.value.trim() !== '').map((line) => {
    const tagWidth = line.tag ? doc.getTextWidth(line.tag) + 1.4 : 0;
    doc.setFontSize(7.5);
    const valueLines = doc.splitTextToSize(line.value, textWidth - tagWidth) as string[];
    doc.setFontSize(6.8);
    return { ...line, tagWidth, valueLines };
  });

  const height = PARTY_PAD_TOP + 2.4 + 2.6
    + nameLines.length * 3.9 + 0.8
    + addressLines.length * 3.5
    + fields.reduce((sum, field) => sum + 1.3 + field.valueLines.length * 3, 0)
    + PARTY_PAD_BOTTOM;

  const draw = (x: number, y: number, blockHeight: number) => {
    doc.setFillColor(...LIGHT_BG);
    doc.roundedRect(x, y, width, blockHeight, 2, 2, 'F');

    let cursor = y + PARTY_PAD_TOP;
    doc.setFillColor(...ACCENT);
    doc.rect(x + PARTY_PAD_X, cursor, 2.4, 2.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...NAVY);
    doc.text(block.title.toUpperCase(), x + PARTY_PAD_X + 4.4, cursor + 2.1, { charSpace: 0.4 });
    cursor += 2.4 + 2.6;

    doc.setFontSize(9);
    doc.setTextColor(...INK);
    nameLines.forEach((line, index) => doc.text(line, x + PARTY_PAD_X, cursor + 2.7 + index * 3.9));
    cursor += nameLines.length * 3.9 + 0.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(55, 65, 81);
    addressLines.forEach((line, index) => doc.text(line, x + PARTY_PAD_X, cursor + 2.3 + index * 3.5));
    cursor += addressLines.length * 3.5;

    fields.forEach((field) => {
      cursor += 1.3;
      if (field.tag) {
        doc.setFontSize(6.8);
        doc.setTextColor(...MUTED);
        doc.text(field.tag, x + PARTY_PAD_X, cursor + 2.3);
      }
      doc.setFontSize(7.5);
      doc.setTextColor(...INK);
      field.valueLines.forEach((line, index) => doc.text(line, x + PARTY_PAD_X + field.tagWidth, cursor + 2.3 + index * 3));
      cursor += field.valueLines.length * 3;
    });
  };

  return { height, draw };
}

// ── Order terms strip: payment type / freight / required by ──────────────────
type FreightKind = 'PAID' | 'TO_PAY';
type StripCell = {
  weight: number;
  label: string;
  value?: string;                       // bold text
  tag?: { text: string; color: [number, number, number] };
  note?: string;                        // small text next to the tag
  sub?: string;                         // small grey line underneath
};

const STRIP_PAD_X = 3.6;
const STRIP_PAD_Y = 2.2;

function layoutStrip(doc: jsPDF, cells: StripCell[], width: number) {
  const totalWeight = cells.reduce((sum, cell) => sum + cell.weight, 0);
  const placed = cells.map((cell) => {
    const cellWidth = (width * cell.weight) / totalWeight;
    const textWidth = cellWidth - STRIP_PAD_X * 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const valueLines = cell.value ? doc.splitTextToSize(cell.value, textWidth) as string[] : [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    const subLines = cell.sub ? doc.splitTextToSize(cell.sub, textWidth) as string[] : [];
    const valueHeight = cell.tag ? 3.6 : Math.max(1, valueLines.length) * 3.4;
    return { cell, cellWidth, valueLines, subLines, valueHeight, height: STRIP_PAD_Y + 2.2 + 0.8 + valueHeight + 0.6 + subLines.length * 2.5 + STRIP_PAD_Y };
  });
  const height = Math.max(...placed.map((p) => p.height));

  const draw = (x: number, y: number) => {
    doc.setFillColor(...LIGHT_BG);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, y, width, height, 2, 2, 'FD');

    let cellX = x;
    placed.forEach(({ cell, cellWidth, valueLines, subLines }, index) => {
      if (index > 0) {
        doc.setDrawColor(229, 231, 235);
        doc.setLineWidth(0.15);
        doc.line(cellX, y + 0.8, cellX, y + height - 0.8);
      }
      const left = cellX + STRIP_PAD_X;
      let cursor = y + STRIP_PAD_Y;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(...MUTED);
      doc.text(cell.label.toUpperCase(), left, cursor + 1.8, { charSpace: 0.25 });
      cursor += 2.2 + 0.8;

      if (cell.tag) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        // + the letter-spacing (0.3 mm per character) that getTextWidth does not include
        const tagWidth = doc.getTextWidth(cell.tag.text) + 4 + cell.tag.text.length * 0.3;
        doc.setFillColor(...cell.tag.color);
        doc.roundedRect(left, cursor, tagWidth, 3.6, 0.8, 0.8, 'F');
        doc.setTextColor(255, 255, 255);
        doc.text(cell.tag.text, left + 2, cursor + 2.6, { charSpace: 0.3 });
        if (cell.note) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(...INK);
          doc.text(cell.note, left + tagWidth + 1.8, cursor + 2.6);
        }
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(...INK);
        valueLines.forEach((line, lineIndex) => doc.text(line, left, cursor + 2.7 + lineIndex * 3.4));
      }
      cursor += (cell.tag ? 3.6 : Math.max(1, valueLines.length) * 3.4) + 0.6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(75, 85, 99);
      subLines.forEach((line, lineIndex) => doc.text(line, left, cursor + 1.9 + lineIndex * 2.5));
      cellX += cellWidth;
    });
    doc.setLineWidth(0.2);
  };

  return { height, draw };
}

/** Full-width "Total amount in words" strip; returns the y where the next block can start. */
function drawAmountInWords(doc: jsPDF, y: number, words: string): number {
  const textWidth = CONTENT_WIDTH - 3.6 - 1.4 - 3.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  const lines = doc.splitTextToSize(words, textWidth) as string[];
  const height = 2.2 + 2.2 + 0.8 + lines.length * 3.6 + 2.2;

  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(PAGE_MARGIN, y, CONTENT_WIDTH, height, 1.2, 1.2, 'FD');
  doc.setFillColor(...ACCENT);
  doc.rect(PAGE_MARGIN, y, 1.4, height, 'F');

  const left = PAGE_MARGIN + 1.4 + 3.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...MUTED);
  doc.text('TOTAL AMOUNT IN WORDS', left, y + 2.2 + 1.8, { charSpace: 0.25 });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(...NAVY);
  lines.forEach((line, index) => doc.text(line, left, y + 2.2 + 2.2 + 0.8 + 2.7 + index * 3.6));
  doc.setLineWidth(0.2);
  return y + height;
}

function ensurePageSpace(doc: jsPDF, y: number, requiredHeight: number): number {
  if (y + requiredHeight <= PAGE_HEIGHT - 17) return y;
  doc.addPage();
  return 15;
}

function drawWatermark(doc: jsPDF, text: string): void {
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.saveGraphicsState();
    doc.setGState(new (doc as any).GState({ opacity: 0.08 }));
    doc.setFont('helvetica', 'bold');
    // Shrink long company names so the rotated text stays within the page.
    const maxTextWidth = 230;
    const baseFontSize = 70;
    doc.setFontSize(baseFontSize);
    const textWidth = doc.getTextWidth(text);
    if (textWidth > maxTextWidth) {
      doc.setFontSize(Math.max(20, (baseFontSize * maxTextWidth) / textWidth));
    }
    doc.setTextColor(...NAVY);
    doc.text(text, PAGE_WIDTH / 2, PAGE_HEIGHT / 2, {
      align: 'center',
      angle: 35,
    });
    doc.restoreGraphicsState();
  }
}

// const DEFAULT_PO_TERMS: string[] = [
//   'Payment Terms: As per agreed vendor contract.',
//   'Delivery must be completed within the agreed lead time.',
//   'This PO is valid for 30 days from the date of issue.',
// ];

// The PO's actual terms_conditions (buyer free text, or auto-filled from the
// Terms & Conditions Master — see TermsConditionsMaster.tsx) is one clause
// per line; split it the same way drawTermsBlock already expects (one
// bullet per array entry) rather than treating it as a single paragraph.
function splitTermsText(text: unknown): string[] | null {
  if (typeof text !== 'string') return null;
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  return lines.length > 0 ? lines : null;
}

// Draws the T&C box, wrapping long clauses and flowing onto new pages when
// the clauses don't fit in the space left on the current one.
function drawTermsBlock(doc: jsPDF, startY: number, terms: string[]): number {
  const LINE_H = 3.6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const wrapped = terms.map(t => doc.splitTextToSize(`\u2022 ${t}`, CONTENT_WIDTH - 6) as string[]);

  let y = ensurePageSpace(doc, startY, 8 + (wrapped[0]?.length ?? 1) * LINE_H);
  let boxTop = y;
  let cursor = y + 9;

  const closeBox = () => {
    const h = cursor - boxTop;
    doc.setFillColor(...LIGHT_BG);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(PAGE_MARGIN, boxTop, CONTENT_WIDTH, h, 1.5, 1.5, 'S');
  };
  const header = (top: number, continued: boolean) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(continued ? 'TERMS & CONDITIONS (contd.)' : 'TERMS & CONDITIONS', PAGE_MARGIN + 3, top + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(55, 65, 81);
  };
  header(boxTop, false);

  wrapped.forEach(lines => {
    lines.forEach((ln, idx) => {
      if (cursor + LINE_H > PAGE_HEIGHT - 17) {
        closeBox();
        doc.addPage();
        boxTop = 15;
        cursor = boxTop + 9;
        header(boxTop, true);
      }
      doc.text(idx === 0 ? ln : `  ${ln}`, PAGE_MARGIN + 3, cursor);
      cursor += LINE_H;
    });
  });
  cursor += 1.5;
  closeBox();
  return cursor + 6;
}

// function drawSignatureBlock(doc: jsPDF, y: number): number {
//   const colWidth = CONTENT_WIDTH / 3;
//   const labels = ['Prepared By', 'Checked By', 'Approved By'];
//   doc.setDrawColor(...BORDER);
//   labels.forEach((label, i) => {
//     const x = PAGE_MARGIN + i * colWidth;
//     doc.line(x + 5, y + 12, x + colWidth - 5, y + 12);
//     doc.setFont('helvetica', 'normal');
//     doc.setFontSize(7.5);
//     doc.setTextColor(...MUTED);
//     doc.text(label, x + 5, y + 16);
//   });
//   return y + 22;
// }

function drawHeader(
  doc: jsPDF,
  companyName: string,
  companyAddress: string,
  companyGstNo: string,
  poNo: string,
  poDate: unknown,
  logoDataUrl?: string,
  qrDataUrl?: string,
): number {
  const titleY = 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text('PURCHASE ORDER', PAGE_WIDTH / 2, titleY, { align: 'center', charSpace: 1 });

  const startY = titleY + 6;
  let cursorY = startY;
  let logoDrawn = false;

  if (logoDataUrl) {
    try {
      const properties = doc.getImageProperties(logoDataUrl);
      const maxWidth = 60;
      const maxHeight = 30;
      const ratio = properties.width / properties.height;
      const width = Math.min(maxWidth, maxHeight * ratio);
      const height = width / ratio;
      doc.addImage(logoDataUrl, PAGE_MARGIN, cursorY, width, height, undefined, 'FAST');
      cursorY += height + 2.5;
      logoDrawn = true;
    } catch (error) {
      // Company text still identifies the issuer if the image is invalid.
      console.warn('Unable to draw company logo on the PO PDF:', error);
    }
  }

  // The logo already carries the company identity; repeat the name only without it.
  if (!logoDrawn) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...NAVY);
    doc.text(companyName, PAGE_MARGIN, cursorY);
    cursorY += 4.5;
  }

  if (companyAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5);
    doc.setTextColor(55, 65, 81);
    const addressLines = doc.splitTextToSize(companyAddress, 90) as string[];
    doc.text(addressLines, PAGE_MARGIN, cursorY);
    cursorY += addressLines.length * 2.9;
  }

  if (companyGstNo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(55, 65, 81);
    doc.text(`GST No.: ${companyGstNo}`, PAGE_MARGIN, cursorY);
    cursorY += 3;
  }

  // QR, PO number and date sit directly on the page - no card around them - centred in a column against the right margin.
  const qrBlockWidth = 42;
  const qrBlockCenterX = PAGE_WIDTH - PAGE_MARGIN - qrBlockWidth / 2;
  const qrSize = 16;
  const qrY = startY - 1;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const poNoLines = doc.splitTextToSize(poNo, qrBlockWidth) as string[];
  const poNoY = qrY + qrSize + 3.6;
  const dateY = poNoY + (poNoLines.length - 1) * 3.4 + 3.4;
  const qrBlockBottom = dateY + 1;

  if (qrDataUrl) {
    try {
      doc.addImage(
        qrDataUrl,
        qrBlockCenterX - qrSize / 2,
        qrY,
        qrSize,
        qrSize,
        undefined,
        'FAST',
      );
    } catch {
      // The PO number text below still identifies the order if the QR image is invalid.
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text(poNoLines, qrBlockCenterX, poNoY, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...MUTED);
  doc.text(`Date: ${formatDate(poDate)}`, qrBlockCenterX, dateY, { align: 'center' });

  const headerBottom = Math.max(cursorY, qrBlockBottom) + 2;
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.8);
  doc.line(PAGE_MARGIN, headerBottom, PAGE_WIDTH - PAGE_MARGIN, headerBottom);
  return headerBottom + 3.5;
}

function addFooters(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const generatedOn = new Date().toLocaleString('en-IN');

  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.2);
    doc.line(PAGE_MARGIN, PAGE_HEIGHT - 12, PAGE_WIDTH - PAGE_MARGIN, PAGE_HEIGHT - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(156, 163, 175);
    doc.text(`System-generated Purchase Order | Generated on ${generatedOn}`, PAGE_MARGIN, PAGE_HEIGHT - 8);
    doc.text(`Page ${page} of ${pageCount}`, PAGE_WIDTH - PAGE_MARGIN, PAGE_HEIGHT - 8, { align: 'right' });
  }
}

async function generateQrCodeDataUrl(text: string): Promise<string | undefined> {
  if (!text) return undefined;
  try {
    return await QRCode.toDataURL(text, {
      margin: 0,
      width: 256,
      color: { dark: '#1E3A5F', light: '#FFFFFF' },
    });
  } catch {
    return undefined;
  }
}

export async function createPOApprovalPdfDocument(
  pr: AnyRecord,
  quotation: AnyRecord,
  approvalData?: AnyRecord,
  logoDataUrl?: string,
  terms?: string[],
  bankDetails?: VendorBankDetails | null,
): Promise<{ doc: jsPDF; fileName: string }> {
  const poHeader = parseJSON<AnyRecord>(approvalData?.po_header, {});
  // Caller-supplied clauses win; otherwise use the PO's own terms_conditions
  // (already resolved server-side from the T&C master for the PO's
  // company/division/branch/department scope when the buyer left it blank).
  const resolvedTerms = terms ?? splitTermsText(poHeader.terms_conditions);
  const vendor = parseJSON<AnyRecord>(approvalData?.vendor, {});
  const approvedItems = parseJSON<AnyRecord[]>(approvalData?.po_items, []);
  const quotationItems = parseJSON<AnyRecord[]>(
    quotation?.quotation_item_details ?? quotation?.items,
    [],
  );
  const items = Array.isArray(approvedItems) && approvedItems.length > 0
    ? approvedItems
    : Array.isArray(quotationItems) ? quotationItems : [];

  // GST is the sum of every line's own GST; the item total is net - discount + that GST.
  const {
    net: netCostTotal,
    discount: discountTotal,
    gst: taxTotal,
    total: itemsGrandTotal,
  } = calcPoItemTotals(items);
  // Transportation / freight and other charges (with their own GST %) agreed on the approved quotation.
  const chargeAmount = (key: string) => toNumber(firstValue([poHeader, quotation ?? {}], [key]));
  // "To Pay" freight is paid by the receiver directly (nothing billed), so no freight amount or GST is ever added for it.
  const freightType = String(firstValue([poHeader, quotation ?? {}], ['freight_type']) ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const freightToPay = freightType === 'TO_PAY';
  const freightAmount = freightToPay ? 0 : chargeAmount('freight_charges');
  const freightGstPct = chargeAmount('freight_gst_pct');
  const otherAmount = chargeAmount('other_charges');
  const otherGstPct = chargeAmount('other_charges_gst_pct');
  const freightGst = round2(freightAmount * (freightGstPct / 100));
  const otherGst = round2(otherAmount * (otherGstPct / 100));
  // PAID = the supplier bills the freight (it is in the total); TO PAY = the receiver pays the transporter.
  // Unknown (an old PO with no freight at all) shows nothing rather than guessing.
  const freightKind: FreightKind | null = freightToPay ? 'TO_PAY' : (freightType === 'PAY' || freightAmount > 0) ? 'PAID' : null;
  const freightChip = { text: freightKind === 'TO_PAY' ? 'TO PAY' : 'PAID', color: freightKind === 'TO_PAY' ? AMBER : ACCENT };
  // Buyback (trade-in credit the supplier gives for the old asset) is taken off what is payable. A buyback amount with
  // no availability flag still counts, because the quotation form zeroes the amount whenever buyback is switched off.
  const buybackFlag = firstValue([poHeader, quotation ?? {}], ['buyback_available']);
  const buybackAmount = buybackFlag === '' || isTruthyFlag(buybackFlag)
    ? Math.max(0, round2(toNumber(firstValue([poHeader, quotation ?? {}], ['buyback_value']))))
    : 0;
  const grandTotal = round2(itemsGrandTotal + freightAmount + freightGst + otherAmount + otherGst - buybackAmount);
  const totalInWords = amountInWords(grandTotal);

  // Payment type = the Payment Terms picked on the quotation (Net 30, On Delivery, Advance 50% Balance on Delivery ...),
  // with a note on whether an advance is required. Nothing is claimed when the quotation does not say.
  const paymentTerms = String(firstValue([poHeader, quotation ?? {}], ['payment_terms']) || '').trim();
  const advanceFlag = firstValue([poHeader, quotation ?? {}], ['advance_payment_required']);
  const advanceRequired = advanceFlag !== '' && isTruthyFlag(advanceFlag);
  const advancePct = toNumber(firstValue([poHeader, quotation ?? {}], ['advance_payment_pct']))
    || toNumber(parseJSON<AnyRecord>(quotation?.advance_details, {}).advance_payment_pct);
  const advanceNote = advanceFlag === '' ? ''
    : advanceRequired ? (advancePct > 0 ? `Advance required: ${formatQuantity(advancePct)}%` : 'Advance required')
      : 'No advance';
  // The advance agreed on the Service Agreement behind a Service PO (sql/177): Returnable or Non-Returnable, plus the amount this
  // PO carries. Goods POs have no such columns, so nothing is drawn for them.
  const agreementAdvanceType = String(poHeader.advance_type ?? '').trim().toUpperCase();
  const agreementAdvanceAmount = Math.max(0, round2(toNumber(poHeader.advance_amount)));
  const agreementAdvanceLabel = agreementAdvanceType === 'RETURNABLE' ? 'Returnable advance'
    : agreementAdvanceType === 'NON_RETURNABLE' ? 'Non-returnable advance' : '';
  const requiredBy = firstValue([poHeader, pr ?? {}], ['pr_required_date', 'required_date', 'req_by_date']);
  const prReference = String(firstValue([poHeader, pr ?? {}], ['po_pr_no', 'source_pr_no', 'pr_no']) || '');

  const poNo = String(poHeader.po_df_no
    ?? approvalData?.po_no
    ?? `${String(pr?.pr_no ?? '').replace(/^PR-?/, '')}-${Date.now().toString().slice(-4)}`);
  const poDate = poHeader.po_date ?? approvalData?.final_approved_on ?? new Date().toISOString();
  const companyName = String(poHeader.com_name ?? pr?.com_name ?? 'Company Name');
  // The Billing and Delivery Address box names the division, not the branch.
  const divisionName = displayBranchName(String(firstValue([poHeader, pr ?? {}], ['div_name']) || '-'));
  const companyAddress = formatCompanyAddress(pr ?? {}, poHeader);
  const branchAddress = formatBranchAddress(pr ?? {}, poHeader);
  const vendorAddress = formatVendorAddress(vendor, quotation ?? {});
  const vendorName = String(vendor.vendor_name ?? vendor.company_name ?? quotation?.company_name ?? '-');
  const vendorGstNo = String(vendor.gst_no ?? quotation?.gst_no ?? '');
  const vendorMobile = String(firstValue([vendor, quotation ?? {}], ['vendor_mobile', 'mobile_number', 'mobile', 'phone']) || '');
  const vendorEmail = String(firstValue([vendor, quotation ?? {}], ['vendor_email', 'email']) || '');
  // Contact at the delivery location = the PO branch's Phone / Email from the Branch master (po_header.brn_mobile /
  // brn_email, sql/170). Branches without one - and Service PO headers, which do not return them - simply omit the line.
  const deliveryPhone = String(firstValue([poHeader, pr ?? {}], ['brn_mobile']) || '');
  const deliveryEmail = String(firstValue([poHeader, pr ?? {}], ['brn_email']) || '');
  const rawCompanyAddress = companyAddressValue(pr ?? {}, poHeader);
  const rawBranchAddress = branchAddressValue(pr ?? {}, poHeader);
  const companyGstNo = String(firstValue([poHeader, pr ?? {}], [
    'com_gst_no',
    'company_gst_no',
    'com_gstin',
    'company_gstin',
  ]) || addressField(rawCompanyAddress, ['add_gst', 'gst_no', 'gstin']));
  const branchGstNo = String(firstValue([poHeader, pr ?? {}], [
    'brn_gst_no',
    'branch_gst_no',
    'brn_gstin',
    'branch_gstin',
  ]) || addressField(rawBranchAddress, ['add_gst', 'gst_no', 'gstin']) || companyGstNo);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  doc.setProperties({
    title: `Purchase Order - ${poNo}`,
    subject: 'Purchase Order',
    author: companyName,
    creator: 'Non-Trade Purchase Order System',
  });

  const qrDataUrl = await generateQrCodeDataUrl(poNo);
  let cursorY = drawHeader(
    doc,
    companyName,
    companyAddress,
    companyGstNo,
    poNo,
    poDate,
    logoDataUrl,
    qrDataUrl,
  );

  const boxGap = 6;
  const boxWidth = (CONTENT_WIDTH - boxGap) / 2;
  const deliveryBlock = layoutParty(doc, {
    title: 'Billing and Delivery Address',
    name: divisionName,
    address: branchAddress,
    lines: [
      { value: branchGstNo ? `GST No. ${branchGstNo}` : '' },
      { tag: 'Ph', value: deliveryPhone },
      { tag: 'Email', value: deliveryEmail },
    ],
  }, boxWidth);
  const vendorBlock = layoutParty(doc, {
    title: 'Vendor Details',
    name: vendorName,
    address: vendorAddress,
    lines: [
      { value: vendorGstNo ? `GST No. ${vendorGstNo}` : '' },
      { tag: 'Ph', value: vendorMobile },
      { tag: 'Email', value: vendorEmail },
    ],
  }, boxWidth);
  const blockHeight = Math.max(deliveryBlock.height, vendorBlock.height);
  cursorY = ensurePageSpace(doc, cursorY, blockHeight);
  deliveryBlock.draw(PAGE_MARGIN, cursorY, blockHeight);
  vendorBlock.draw(PAGE_MARGIN + boxWidth + boxGap, cursorY, blockHeight);
  cursorY += blockHeight;

  // Payment type / freight / required by - only the cells the PO has data for.
  const stripCells: StripCell[] = [];
  if (paymentTerms || advanceRequired) {
    stripCells.push({ weight: 1.15, label: 'Payment type', value: paymentTerms || 'Advance', sub: advanceNote || undefined });
  }
  if (agreementAdvanceLabel && agreementAdvanceAmount > 0) {
    stripCells.push({ weight: 1.15, label: 'Advance', value: formatMoney(agreementAdvanceAmount), sub: agreementAdvanceLabel });
  }
  if (freightKind) {
    stripCells.push({
      weight: 1.15,
      label: 'Freight',
      tag: freightChip,
      note: freightKind === 'TO_PAY' ? 'paid by the receiver' : 'billed by the supplier',
      sub: freightKind === 'TO_PAY' ? 'Paid by the receiver to the transporter on delivery' : 'Freight is included in this bill',
    });
  }
  if (requiredBy) {
    stripCells.push({ weight: 0.9, label: 'Required by', value: formatDate(requiredBy), sub: prReference || undefined });
  }
  if (stripCells.length > 0) {
    const strip = layoutStrip(doc, stripCells, CONTENT_WIDTH);
    cursorY = ensurePageSpace(doc, cursorY + 4, strip.height);
    strip.draw(PAGE_MARGIN, cursorY);
    cursorY += strip.height;
  }
  cursorY += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('ITEMS ORDERED', PAGE_MARGIN, cursorY);
  cursorY += 2;

  const itemRows = items.map((item, index) => {
    const itemDescription = [item.prod_name ?? item.item_name ?? '-', item.prod_code, item.specification]
      .filter((value) => value != null && String(value).trim() !== '')
      .map(String)
      .join('\n');
    return [
      String(index + 1),
      itemDescription,
      formatQuantity(item.qty ?? item.quantity),
      String(item.uom_name ?? item.unit_name ?? '-'),
      formatMoney(itemUnitPrice(item)),
      `${formatQuantity(item.discount_pct)}%\n${formatMoney(itemDiscount(item))}`,
      `${formatQuantity(item.tax_pct)}%\n${formatMoney(itemGst(item))}`,
      formatMoney(itemLineTotal(item)),
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [[
      '#',
      'Item / Product',
      'Qty',
      'Unit',
      'Unit Price',
      'Discount',
      'GST',
      'Total Cost',
    ]],
    body: itemRows.length > 0
      ? itemRows
      : [['', 'No items', '', '', '', '', '', '']],
    theme: 'grid',
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 30 },
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      cellPadding: 1.5,
      lineColor: [229, 231, 235],
      lineWidth: 0.15,
      textColor: [31, 41, 55],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.4,
      halign: 'left',
    },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 42 },
      2: { cellWidth: 11, halign: 'right' },
      3: { cellWidth: 14 },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 50, halign: 'right', fontStyle: 'bold' },
    },
  });

  const tableDoc = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  cursorY = (tableDoc.lastAutoTable?.finalY ?? cursorY) + 7;

  const totalsWidth = 78;
  const totalsX = PAGE_WIDTH - PAGE_MARGIN - totalsWidth;
  type TotalRow = { label: string; value: string; chip?: { text: string; color: [number, number, number] } };
  const totalRows: TotalRow[] = [
    { label: 'Net Cost', value: formatMoney(netCostTotal) },
    { label: 'Discount', value: `- ${formatMoney(discountTotal)}` },
    { label: 'GST', value: formatMoney(taxTotal) },
  ];
  if (freightAmount > 0) {
    totalRows.push({ label: 'Transportation / Freight', value: formatMoney(freightAmount), chip: freightChip });
    if (freightGstPct > 0) totalRows.push({ label: `GST on Freight (${formatQuantity(freightGstPct)}%)`, value: formatMoney(freightGst) });
  } else if (freightKind === 'TO_PAY') {
    // Nothing is billed for it: the receiver pays the transporter, so it is not part of the total.
    totalRows.push({ label: 'Transportation / Freight', value: 'Not billed', chip: freightChip });
  }
  if (otherAmount > 0) {
    totalRows.push({ label: 'Other Charges', value: formatMoney(otherAmount) });
    if (otherGstPct > 0) totalRows.push({ label: `GST on Other (${formatQuantity(otherGstPct)}%)`, value: formatMoney(otherGst) });
  }
  if (buybackAmount > 0) totalRows.push({ label: 'Buyback', value: `- ${formatMoney(buybackAmount)}` });
  const ROW_H = 5;
  const BAND_H = 8;
  const totalsHeight = 4.5 + totalRows.length * ROW_H + BAND_H;
  // Totals, then the amount-in-words strip under them (about 15 mm for two lines) must stay on one page.
  cursorY = ensurePageSpace(doc, cursorY, totalsHeight + 22);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.2);
  doc.rect(totalsX, cursorY, totalsWidth, totalsHeight, 'S');
  totalRows.forEach(({ label, value, chip }, index) => {
    const rowY = cursorY + 4.5 + (index * ROW_H);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(label, totalsX + 3, rowY);
    if (chip) {
      const chipX = totalsX + 3 + doc.getTextWidth(label) + 1.6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      const chipWidth = doc.getTextWidth(chip.text) + 2.4 + chip.text.length * 0.2; // + letter-spacing
      doc.setFillColor(...chip.color);
      doc.roundedRect(chipX, rowY - 2.6, chipWidth, 3, 0.8, 0.8, 'F');
      doc.setTextColor(255, 255, 255);
      doc.text(chip.text, chipX + 1.2, rowY - 0.5, { charSpace: 0.2 });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
    }
    doc.setTextColor(31, 41, 55);
    doc.text(value, totalsX + totalsWidth - 3, rowY, { align: 'right' });
  });
  // Supplier bank account, left of the totals — same boxed breakup layout as the amounts.
  if (bankDetails && (bankDetails.ac_number || bankDetails.ac_holder_name || bankDetails.ifsc)) {
    const bankWidth = totalsX - PAGE_MARGIN - 6;
    const bankRows: string[][] = [
      ['Account Name', String(bankDetails.ac_holder_name ?? '-')],
      ['Account No.', String(bankDetails.ac_number ?? '-')],
      ['IFSC', String(bankDetails.ifsc ?? '-')],
    ];
    doc.setDrawColor(...BORDER);
    doc.rect(PAGE_MARGIN, cursorY, bankWidth, Math.max(totalsHeight, BAND_H + 5 + bankRows.length * ROW_H), 'S');
    doc.setFillColor(...NAVY);
    doc.rect(PAGE_MARGIN, cursorY, bankWidth, BAND_H, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('Supplier Bank Details', PAGE_MARGIN + 3, cursorY + 5.5);
    bankRows.forEach(([label, value], index) => {
      const rowY = cursorY + BAND_H + 5 + (index * ROW_H);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(label, PAGE_MARGIN + 3, rowY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(31, 41, 55);
      doc.text(value, PAGE_MARGIN + bankWidth - 3, rowY, { align: 'right', maxWidth: bankWidth - 32 });
    });
  }
  const grandY = cursorY + 4.5 + totalRows.length * ROW_H;
  doc.setFillColor(...ACCENT);
  doc.rect(totalsX, grandY, totalsWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('Total Cost', totalsX + 3, grandY + 5.5);
  doc.text(formatMoney(grandTotal), totalsX + totalsWidth - 3, grandY + 5.5, { align: 'right' });

  // The bank block is at least as tall as its three rows; the totals block is taller once it has more rows.
  const blockBottom = cursorY + Math.max(totalsHeight, bankDetails ? BAND_H + 5 + 3 * ROW_H : 0);
  cursorY = drawAmountInWords(doc, blockBottom + 4, totalInWords) + 6;
  if (resolvedTerms && resolvedTerms.length > 0) {
    cursorY = drawTermsBlock(doc, cursorY, resolvedTerms);
  }
  cursorY = ensurePageSpace(doc, cursorY, 25);
    // drawSignatureBlock(doc, cursorY);

  addFooters(doc);
  // if (approvalData?.final_approved_on) drawWatermark(doc, companyName);

  return { doc, fileName: `${cleanFileName(poNo)}.pdf` };
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read company logo'));
    reader.readAsDataURL(blob);
  });
}

// jsPDF only decodes PNG/JPEG, so SVG/WebP logos must be redrawn onto a canvas.
async function rasterizeToPngDataUrl(src: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(undefined), 4000);
    image.onload = () => {
      window.clearTimeout(timeout);
      try {
        const width = image.naturalWidth || image.width;
        const height = image.naturalHeight || image.height;
        if (!width || !height) return resolve(undefined);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) return resolve(undefined);
        context.drawImage(image, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(undefined);
      }
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve(undefined);
    };
    image.src = src;
  });
}

const API_BASE = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

// The DB can store a fully-qualified logo URL baked in from whichever backend
// host was active at upload time (e.g. a dev/UAT host). Re-basing it onto the
// currently configured API host keeps the request same-origin (or routed
// through the app's own proxy) instead of hitting a foreign host that has no
// CORS headers for the production origin.
function resolveLogoUrl(rawUrl: string): string {
  if (!rawUrl || rawUrl.startsWith('data:')) return rawUrl;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    return `${API_BASE}${parsed.pathname}${parsed.search}`;
  } catch {
    return `${API_BASE}/${rawUrl.replace(/^\//, '')}`;
  }
}

async function loadLogoDataUrl(url: string): Promise<string | undefined> {
  if (!url) return undefined;
  const resolvedUrl = resolveLogoUrl(url);
  if (resolvedUrl.startsWith('data:image/png') || resolvedUrl.startsWith('data:image/jpeg')) return resolvedUrl;
  if (resolvedUrl.startsWith('data:')) return rasterizeToPngDataUrl(resolvedUrl);
console.log(resolvedUrl)
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(resolvedUrl, { signal: controller.signal });
    if (!response.ok) throw new Error(`Logo request failed with status ${response.status}`);
    const blob = await response.blob();
    if (blob.type === 'image/png' || blob.type === 'image/jpeg') {
      return await blobToDataUrl(blob);
    }
    return await rasterizeToPngDataUrl(await blobToDataUrl(blob));
  } catch (error) {
    console.warn('Falling back to direct image load for company logo:', error);
    return rasterizeToPngDataUrl(resolvedUrl);
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Builds the final approved Purchase Order PDF without saving it, so callers
 * can both save it locally and upload the same document elsewhere.
 * API PO data is preferred, with the PR and quotation retained as fallbacks.
 */
export async function buildPOApprovalPdf(
  pr: AnyRecord,
  quotation: AnyRecord,
  approvalData?: AnyRecord,
): Promise<{ doc: jsPDF; fileName: string }> {
  const poHeader = parseJSON<AnyRecord>(approvalData?.po_header, {});
  const logoUrl = String(firstValue([poHeader, pr ?? {}], ['com_logo', 'company_logo']));
  const logoDataUrl = await loadLogoDataUrl(logoUrl);
  const vendor = parseJSON<AnyRecord>(approvalData?.vendor, {});
  const vendorSno = firstValue([vendor, quotation ?? {}], ['vendor_sno', 'kyc_basic_info_sno']);
  let bankDetails: VendorBankDetails | null = null;
  if (vendorSno) {
    try {
      const res = await axios.get(purchaseTeamGetVendorBankDetails(String(vendorSno)));
      bankDetails = res.data?.data ?? null;
    } catch (error) {
      // The PO is still valid without the bank block.
      console.warn('Unable to load supplier bank details for the PO PDF:', error);
    }
  }
  return createPOApprovalPdfDocument(pr, quotation, approvalData, logoDataUrl, undefined, bankDetails);
}

/**
 * Creates and directly downloads the final approved Purchase Order as a PDF.
 */
export async function generatePOApprovalPdf(
  pr: AnyRecord,
  quotation: AnyRecord,
  approvalData?: AnyRecord,
): Promise<void> {
  try {
    const { doc, fileName } = await buildPOApprovalPdf(pr, quotation, approvalData);
    doc.save(fileName);
  } catch (error) {
    console.error('Unable to generate Purchase Order PDF:', error);
    alert('Unable to download the Purchase Order PDF. Please try again.');
  }
}