import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Printer,
  ReceiptText,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { DateDisplayMode, formatMoney } from '../types/erp';
import {
  getShareableStorefrontUrl,
  OnlineOrder,
  OnlineOrderStatus,
  STOREFRONT_ORDER_STATUSES,
} from '../types/storefront';
import { formatDisplayDate } from '../lib/nepaliDate';
import { buildOrderStatusWhatsAppHref } from '../lib/whatsapp';
import { useLanguage } from '../context/LanguageContext';

interface OnlineOrdersSheetProps {
  shopName: string;
  slug: string;
  isPublished: boolean;
  dateMode: DateDisplayMode;
  orders: OnlineOrder[];
  onOpenBuilder: () => void;
  onUpdateStatus: (orderId: string, status: OnlineOrderStatus) => Promise<void>;
  onConvertToSale: (order: OnlineOrder) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
}

const STATUS_TEXT_CLASS: Record<OnlineOrderStatus, string> = {
  New: 'text-amber-700 font-semibold',
  Confirmed: 'text-emerald-700 font-medium',
  Packed: 'text-sky-700 font-medium',
  Delivered: 'text-slate-700 font-medium',
  Cancelled: 'text-rose-600 font-medium',
};

const STATUS_LABELS: Record<OnlineOrderStatus, { ne: string; en: string }> = {
  New: { ne: 'नयाँ', en: 'New' },
  Confirmed: { ne: 'पक्का', en: 'Confirmed' },
  Packed: { ne: 'प्याक', en: 'Packed' },
  Delivered: { ne: 'पुर्‍याइयो', en: 'Delivered' },
  Cancelled: { ne: 'रद्द', en: 'Cancelled' },
};

const PROGRESS_STEPS: OnlineOrderStatus[] = ['New', 'Confirmed', 'Packed', 'Delivered'];

export function OnlineOrdersSheet({
  shopName,
  slug,
  isPublished,
  dateMode,
  orders,
  onOpenBuilder,
  onUpdateStatus,
  onConvertToSale,
  onDeleteOrder,
}: OnlineOrdersSheetProps) {
  const { t } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<'All' | OnlineOrderStatus>('All');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: orders.length };
    STOREFRONT_ORDER_STATUSES.forEach((s) => {
      map[s] = orders.filter((o) => o.status === s).length;
    });
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (q) {
        const hay = `${o.orderNo} ${o.customerName} ${o.customerPhone} ${o.deliveryArea} ${o.paymentMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) || filtered[0] || null;

  const shopUrl = slug ? getShareableStorefrontUrl(slug) : '';

  const handleConvert = async (order: OnlineOrder) => {
    setBusyId(order.id);
    try {
      await onConvertToSale(order);
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (order: OnlineOrder, next: OnlineOrderStatus) => {
    setBusyId(order.id);
    try {
      await onUpdateStatus(order.id, next);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      {/* Header Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {t('अनलाइन अर्डर इनबक्स', 'Online Orders Inbox')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              'वेब पसलका अर्डरहरू प्रत्यक्ष देखिन्छन् — स्थिति बदल्दा ग्राहकको ट्र्याकिङ पनि अपडेट हुन्छ।',
              'Web shop orders synced live — status updates sync straight to customer order tracking.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('अर्डर वा फोन खोज्नुहोस्...', 'Search order or phone...')}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md outline-none focus:border-[#107c41] w-full sm:w-56"
            />
          </div>
          {isPublished && shopUrl ? (
            <a
              href={shopUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <span>{t('पसल खोल्नुहोस्', 'Open Shop')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenBuilder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md whitespace-nowrap shrink-0"
            >
              {t('वेब पसल सेटअप', 'Setup Storefront')}
            </button>
          )}
        </div>
      </div>

      {/* Status Filter Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {(['All', ...STOREFRONT_ORDER_STATUSES] as const).map((tab) => {
          const active = statusFilter === tab;
          const label =
            tab === 'All'
              ? t('सबै', 'All')
              : t(STATUS_LABELS[tab].ne, STATUS_LABELS[tab].en);
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                active
                  ? 'bg-emerald-50 text-[#107c41] border-emerald-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label} ({counts[tab] ?? 0})
            </button>
          );
        })}
      </div>

      {/* Main Split View */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div
          className={`flex-1 overflow-auto bg-white ${
            selectedOrderId ? 'hidden lg:block' : 'block'
          }`}
        >
          {filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {t('अहिलेसम्म अनलाइन अर्डर छैन', 'No online orders yet')}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isPublished
                  ? t(
                      'ग्राहकहरूले अर्डर गर्न तपाईंको वेब पसल लिंक वा QR सेयर गर्नुहोस्।',
                      'Share your Web Shop link or QR standee so customers can start placing orders.'
                    )
                  : t(
                      'अर्डर प्राप्त गर्न वेब स्टोरफ्रन्ट बिल्डरबाट पसल प्रकाशित गर्नुहोस्।',
                      'Publish your storefront in Web Storefront Builder to start receiving customer orders here.'
                    )}
              </p>
              {!isPublished && (
                <button
                  type="button"
                  onClick={onOpenBuilder}
                  className="mt-2 px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                >
                  {t('स्टोरफ्रन्ट बिल्डर खोल्नुहोस्', 'Open Web Storefront Builder')}
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                <tr className="text-left text-slate-600">
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('अर्डर', 'Order')}</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('मिति', 'Date')}</th>
                  <th className="py-2.5 px-3 font-semibold">{t('ग्राहक', 'Customer')}</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">{t('क्षेत्र', 'Area')}</th>
                  <th className="py-2.5 px-3 font-semibold hidden md:table-cell">{t('भुक्तानी', 'Payment')}</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">{t('जम्मा', 'Total')}</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('स्थिति', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((order) => {
                  const selected = selectedOrder?.id === order.id;
                  return (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {order.orderNo}
                        {order.linkedSaleId && (
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-emerald-700">
                            · {t('बिल भयो', 'Billed')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(order.dateAd, dateMode)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 truncate max-w-[160px]">
                          {order.customerName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {order.customerPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 hidden sm:table-cell">
                        {order.deliveryArea}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 hidden md:table-cell whitespace-nowrap">
                        {order.paymentMethod}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(order.total, 'NPR')}
                      </td>
                      <td className={`py-2.5 px-3 whitespace-nowrap ${STATUS_TEXT_CLASS[order.status]}`}>
                        {t(STATUS_LABELS[order.status].ne, STATUS_LABELS[order.status].en)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Right Detail Panel */}
        {selectedOrder && (
          <aside
            className={`w-full lg:w-[360px] bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex-col shrink-0 flex-1 lg:flex-initial overflow-hidden ${
              selectedOrderId ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedOrderId(null)}
                  className="lg:hidden inline-flex items-center gap-1 min-h-[36px] px-2 -ml-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md shrink-0"
                  aria-label={t('अर्डर सूचीमा फर्कनुहोस्', 'Back to orders list')}
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{t('फर्कनुहोस्', 'Back')}</span>
                </button>
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">{t('अर्डर विवरण', 'Order Detail')}</p>
                  <p className="text-sm font-bold font-mono text-slate-900 truncate">
                    {selectedOrder.orderNo}
                  </p>
                </div>
              </div>
              <select
                disabled={busyId === selectedOrder.id}
                value={selectedOrder.status}
                onChange={(e) =>
                  handleStatusChange(selectedOrder, e.target.value as OnlineOrderStatus)
                }
                className="px-2 py-1.5 text-xs border border-slate-200 rounded bg-white outline-none focus:border-[#107c41]"
              >
                {STOREFRONT_ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(STATUS_LABELS[s].ne, STATUS_LABELS[s].en)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Compact live tracking bar */}
              {selectedOrder.status !== 'Cancelled' && (
                <div className="grid grid-cols-4 gap-1">
                  {PROGRESS_STEPS.map((st, idx) => {
                    const activeIdx = PROGRESS_STEPS.indexOf(selectedOrder.status);
                    const done = idx <= activeIdx;
                    return (
                      <div key={st} className="space-y-1">
                        <div className={`h-1.5 rounded-full ${done ? 'bg-[#107c41]' : 'bg-slate-200'}`} />
                        <p className={`text-[10px] truncate ${done ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>
                          {t(STATUS_LABELS[st].ne, STATUS_LABELS[st].en)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Items */}
              <div>
                <p className="font-semibold text-slate-900 mb-2">
                  {t('अर्डर गरिएका सामानहरू', 'Ordered Items')}
                </p>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                  {selectedOrder.items.map((it, idx) => (
                    <div key={`${it.productId}-${idx}`} className="px-3 py-2 flex justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{it.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {it.qty} {it.unit} × {formatMoney(it.unitPrice, 'NPR')}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatMoney(it.lineTotal, 'NPR')}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1 text-xs px-1">
                  <div className="flex justify-between text-slate-600">
                    <span>{t('उप-जम्मा', 'Subtotal')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(selectedOrder.subtotal, 'NPR')}
                    </span>
                  </div>
                  {selectedOrder.couponCode && (selectedOrder.discount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        {t('कुपन छुट', 'Coupon Discount')}{' '}
                        <span className="font-mono text-[11px] font-semibold">
                          ({selectedOrder.couponCode})
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(selectedOrder.discount ?? 0, 'NPR')}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>{t('डेलिभरी', 'Delivery')}</span>
                    <span className="font-mono tabular-nums">
                      {selectedOrder.deliveryFee === 0
                        ? t('निःशुल्क', 'Free')
                        : formatMoney(selectedOrder.deliveryFee, 'NPR')}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                    <span>{t('जम्मा', 'Total')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(selectedOrder.total, 'NPR')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Customer & Delivery */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <p className="font-semibold text-slate-900">
                  {t('ग्राहक र डेलिभरी', 'Customer & Delivery')}
                </p>
                <p className="text-slate-900 font-medium">{selectedOrder.customerName}</p>
                <p className="font-mono text-slate-600">{selectedOrder.customerPhone}</p>
                <p className="text-slate-600">
                  {selectedOrder.addressLandmark}, {selectedOrder.deliveryArea}
                </p>
                {selectedOrder.notes && (
                  <p className="text-slate-500 italic">
                    {t('नोट:', 'Note:')} {selectedOrder.notes}
                  </p>
                )}
              </div>

              {/* Payment Verification */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('भुक्तानी माध्यम', 'Payment Method')}</span>
                  <span className="font-semibold text-slate-900">
                    {selectedOrder.paymentMethod}
                  </span>
                </div>
                {selectedOrder.paymentRef && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{t('रेफरेन्स', 'Reference')}</span>
                    <span className="font-mono text-slate-900 truncate">
                      {selectedOrder.paymentRef}
                    </span>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="space-y-2 pt-1">
                {selectedOrder.linkedSaleId ? (
                  <div className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md">
                    <CheckCircle2 className="w-4 h-4" />
                    {t('बिलमा रूपान्तरित', 'Converted to Bill')} ({selectedOrder.linkedSaleId})
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === selectedOrder.id}
                    onClick={() => handleConvert(selectedOrder)}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                  >
                    <ReceiptText className="w-3.5 h-3.5" />
                    {busyId === selectedOrder.id
                      ? t('बनाइँदैछ...', 'Converting...')
                      : t('बिक्री बिल बनाउनुहोस्', 'Convert to Sale Bill')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('प्याकिङ स्लिप प्रिन्ट', 'Print Packing Slip')}
                </button>
                <a
                  href={buildOrderStatusWhatsAppHref({
                    shopName,
                    orderNo: selectedOrder.orderNo,
                    customerName: selectedOrder.customerName,
                    customerPhone: selectedOrder.customerPhone,
                    status: selectedOrder.status,
                    total: selectedOrder.total,
                  })}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  {t('WhatsApp अपडेट पठाउनुहोस्', 'Send WhatsApp Update')}
                </a>

                <div className="pt-2 border-t border-slate-100 flex justify-end">
                  {confirmDeleteId === selectedOrder.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-rose-600">
                        {t('अर्डर मेट्ने?', 'Delete order?')}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteOrder(selectedOrder.id);
                          setConfirmDeleteId(null);
                          setSelectedOrderId(null);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-600 rounded"
                      >
                        {t('मेट्नुहोस्', 'Confirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 text-[11px] text-slate-600 border border-slate-200 rounded"
                      >
                        {t('रद्द', 'Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedOrder.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                      {t('हटाउनुहोस्', 'Remove')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
