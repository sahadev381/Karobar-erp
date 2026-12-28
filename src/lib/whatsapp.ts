import { Product, Supplier, formatMoney } from '../types/erp';

export function normalizeNepalPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('9')) return `977${digits}`;
  return digits;
}

export function buildSupplierReorderText(
  shopName: string,
  supplierName: string,
  items: Product[]
): string {
  const lines = items.map((p, idx) => {
    const orderQty = Math.max(1, Math.round(p.reorderLevel * 2 - p.stockQty));
    const est = orderQty * p.costPrice;
    return `${idx + 1}. ${p.name} (${p.sku}) — Stock: ${p.stockQty} ${p.unit}, Order: ${orderQty} ${p.unit}${
      p.costPrice > 0 ? ` (~${formatMoney(est, 'NPR')})` : ''
    }`;
  });
  const totalEst = items.reduce(
    (sum, p) => sum + Math.max(1, Math.round(p.reorderLevel * 2 - p.stockQty)) * p.costPrice,
    0
  );

  return [
    `Namaste ${supplierName || 'ji'},`,
    `${shopName} bata Purchase Order (Restock):`,
    '',
    ...lines,
    '',
    totalEst > 0 ? `Approx. Total: ${formatMoney(totalEst, 'NPR')}` : '',
    'Kripaya rate ra delivery time confirm garidinu hola. Dhanyabad!',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function buildSupplierWhatsAppHref(
  shopName: string,
  supplier: Supplier | undefined,
  items: Product[],
  fallbackSupplierName = ''
): string {
  const name = supplier?.name || fallbackSupplierName || 'Supplier';
  const msg = buildSupplierReorderText(shopName, name, items);
  const digits = normalizeNepalPhone(supplier?.phone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildOrderToShopWhatsAppHref(params: {
  shopName: string;
  shopWhatsapp?: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  deliveryArea: string;
  addressLandmark: string;
  paymentMethod: string;
  paymentRef?: string;
  items: { name: string; qty: number; unit: string; lineTotal: number }[];
  subtotal: number;
  deliveryFee: number;
  total: number;
}): string {
  const lines = params.items.map(
    (it, idx) =>
      `${idx + 1}. ${it.name} (${it.qty} ${it.unit}) — ${formatMoney(it.lineTotal, 'NPR')}`
  );
  const msg = [
    `Namaste ${params.shopName}!`,
    `New Online Order: ${params.orderNo}`,
    '',
    ...lines,
    '',
    `Subtotal: ${formatMoney(params.subtotal, 'NPR')}`,
    `Delivery (${params.deliveryArea}): ${
      params.deliveryFee > 0 ? formatMoney(params.deliveryFee, 'NPR') : 'Free'
    }`,
    `Total: ${formatMoney(params.total, 'NPR')}`,
    `Payment: ${params.paymentMethod}${params.paymentRef ? ` (Ref: ${params.paymentRef})` : ''}`,
    '',
    `Customer: ${params.customerName} (${params.customerPhone})`,
    `Address: ${params.addressLandmark}, ${params.deliveryArea}`,
  ].join('\n');
  const digits = normalizeNepalPhone(params.shopWhatsapp);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildOrderStatusWhatsAppHref(params: {
  shopName: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  status: string;
  total: number;
}): string {
  const msg = [
    `Namaste ${params.customerName} ji,`,
    `Update from ${params.shopName} for your order ${params.orderNo}:`,
    `Status: ${params.status}`,
    `Order Total: ${formatMoney(params.total, 'NPR')}`,
    '',
    'Thank you for shopping with us!',
  ].join('\n');
  const digits = normalizeNepalPhone(params.customerPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildPosReceiptWhatsAppHref(params: {
  shopName: string;
  shopPhone?: string;
  panVatNo?: string;
  invoiceNo: string;
  dateAd: string;
  dateBs?: string;
  customerName: string;
  customerPhone?: string;
  items: { name: string; qty: number; unitPrice: number; total: number }[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  paidAmount?: number;
  dueAmount?: number;
  paymentMethod: string;
  footerNote?: string;
}): string {
  const lines = params.items.map(
    (it, idx) =>
      `${idx + 1}. ${it.name} — ${it.qty} × ${formatMoney(it.unitPrice, 'NPR')} = ${formatMoney(it.total, 'NPR')}`
  );
  const msg = [
    `*${params.shopName}*`,
    params.panVatNo ? `PAN/VAT: ${params.panVatNo}` : '',
    params.shopPhone ? `Tel: ${params.shopPhone}` : '',
    `Receipt: *${params.invoiceNo}*`,
    `Date: ${params.dateAd}${params.dateBs ? ` (${params.dateBs})` : ''}`,
    `Customer: ${params.customerName}`,
    '',
    ...lines,
    '',
    `Subtotal: ${formatMoney(params.subtotal, 'NPR')}`,
    params.discount > 0 ? `Discount: -${formatMoney(params.discount, 'NPR')}` : '',
    params.taxAmount > 0 ? `VAT: ${formatMoney(params.taxAmount, 'NPR')}` : '',
    `*Grand Total: ${formatMoney(params.total, 'NPR')}*`,
    `Payment: ${params.paymentMethod}`,
    typeof params.paidAmount === 'number' ? `Paid: ${formatMoney(params.paidAmount, 'NPR')}` : '',
    typeof params.dueAmount === 'number' && params.dueAmount > 0.01
      ? `Balance Due: ${formatMoney(params.dueAmount, 'NPR')}`
      : '',
    '',
    params.footerNote || 'Thank you for shopping with us!',
  ]
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n')
    .trim();

  const digits = normalizeNepalPhone(params.customerPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildDailyClosingWhatsAppHref(params: {
  shopName: string;
  ownerPhone?: string;
  dateAd: string;
  dateBs?: string;
  billCount: number;
  totalSales: number;
  grossProfit: number;
  expenses: number;
  cashSales: number;
  digitalSales: number;
  bankCardSales: number;
  creditSales: number;
  lowStockCount: number;
  outOfStockCount: number;
  chequesDueCount: number;
  totalReceivables: number;
}): string {
  const netDay = params.grossProfit - params.expenses;
  const msg = [
    `*${params.shopName} — Daily Closing Summary*`,
    `Date: ${params.dateAd}${params.dateBs ? ` (${params.dateBs})` : ''}`,
    '',
    `Bills: ${params.billCount}`,
    `Total Sales: *${formatMoney(params.totalSales, 'NPR')}*`,
    `  · Cash: ${formatMoney(params.cashSales, 'NPR')}`,
    `  · Digital Wallet: ${formatMoney(params.digitalSales, 'NPR')}`,
    `  · Bank / Card: ${formatMoney(params.bankCardSales, 'NPR')}`,
    `  · Credit (Udhaaro): ${formatMoney(params.creditSales, 'NPR')}`,
    '',
    `Gross Profit: ${formatMoney(params.grossProfit, 'NPR')}`,
    `Expenses: -${formatMoney(params.expenses, 'NPR')}`,
    `*Day Net: ${formatMoney(netDay, 'NPR')}*`,
    '',
    `Open Receivables: ${formatMoney(params.totalReceivables, 'NPR')}`,
    `Stock Alerts: ${params.outOfStockCount} out · ${params.lowStockCount} low`,
    params.chequesDueCount > 0 ? `PDC Cheques Pending: ${params.chequesDueCount}` : '',
  ]
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n')
    .trim();

  const digits = normalizeNepalPhone(params.ownerPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildUdhaaroReminderWhatsAppHref(params: {
  shopName: string;
  customerName: string;
  customerPhone?: string;
  balanceDue: number;
  ageDays?: number;
  bucket?: string;
  lang?: 'ne' | 'en';
}): string {
  const amt = formatMoney(params.balanceDue, 'NPR');
  const ageInfo =
    params.ageDays && params.ageDays > 0
      ? params.lang === 'en'
        ? ` (overdue ~${params.ageDays} days)`
        : ` (करिब ${params.ageDays} दिन पुरानो)`
      : '';
  const msg =
    params.lang === 'en'
      ? [
          `Namaste ${params.customerName} ji,`,
          `Friendly payment reminder from *${params.shopName}*.`,
          `Your outstanding balance is *${amt}*${ageInfo}.`,
          'Kindly settle it at your earliest convenience. Thank you!',
        ].join('\n')
      : [
          `नमस्ते ${params.customerName} ज्यू,`,
          `*${params.shopName}* बाट विनम्र भुक्तानी स्मरण पत्र।`,
          `तपाईंको बाँकी उधारो रकम *${amt}* छ${ageInfo}।`,
          'कृपया सुविधा अनुसार छिट्टै भुक्तानी गरिदिनुहुन अनुरोध छ। धन्यवाद!',
        ].join('\n');

  const digits = normalizeNepalPhone(params.customerPhone);
  return digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}


