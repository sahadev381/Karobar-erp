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
