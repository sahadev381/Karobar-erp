import { useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FilePlus2,
  History,
  MessageCircle,
  PhoneOff,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  Product,
  Supplier,
  formatMoney,
  makeSafeId,
  todayIso,
} from '../types/erp';
import { PurchaseInput } from '../lib/erpService';
import {
  RestockReminderLog,
  RestockReminderSettings,
  buildItemizedPoReminderText,
  buildItemizedPoWhatsAppHref,
  getLastReminderForSupplier,
  getSuggestedOrderQty,
  groupLowStockBySupplier,
  isSupplierReminderDue,
} from '../lib/restockReminders';
import { addDaysIso, formatBsCompactNe } from '../lib/nepaliDate';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface RestockRemindersModalProps {
  shopName: string;
  currency: CurrencyCode;
  products: Product[];
  suppliers: Supplier[];
  existingPoCount: number;
  settings: RestockReminderSettings;
  logs: RestockReminderLog[];
  onSaveSettings: (next: RestockReminderSettings) => void;
  onRecordLog: (entry: RestockReminderLog) => void;
  onClearLogs: () => void;
  onCreatePurchaseOrder?: (input: PurchaseInput, currentStock?: number) => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

type ModalTab = 'alerts' | 'rules' | 'history';

export function RestockRemindersModal({
  shopName,
  currency,
  products,
  suppliers,
  existingPoCount,
  settings,
  logs,
  onSaveSettings,
  onRecordLog,
  onClearLogs,
  onCreatePurchaseOrder,
  onNotify,
  onClose,
}: RestockRemindersModalProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<ModalTab>('alerts');
  const [orderDate, setOrderDate] = useState(todayIso());
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [qtyOverrides, setQtyOverrides] = useState<Record<string, number>>({});
  const [uncheckedIds, setUncheckedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [creatingPoKey, setCreatingPoKey] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const groups = useMemo(
    () => groupLowStockBySupplier(products, suppliers, settings.includeOutOfStockOnly),
    [products, suppliers, settings.includeOutOfStockOnly]
  );

  const today = todayIso();

  const dueCount = useMemo(
    () => groups.filter((g) => isSupplierReminderDue(g.supplierName, settings, logs, today)).length,
    [groups, settings, logs, today]
  );

  const getItemQty = (p: Product) =>
    qtyOverrides[p.id] !== undefined
      ? Math.max(0, qtyOverrides[p.id])
      : getSuggestedOrderQty(p, settings.multiplier);

  const buildGroupPayload = (groupKey: string, idxOffset: number) => {
    const group = groups.find((g) => g.key === groupKey);
    if (!group) return null;
    const selectedItems = group.items
      .filter((p) => !uncheckedIds[p.id])
      .map((p) => ({ product: p, orderQty: getItemQty(p) }))
      .filter((it) => it.orderQty > 0);
    const poRef = `PO-${2001 + existingPoCount + idxOffset}`;
    const totalEstCost = selectedItems.reduce(
      (sum, it) => sum + it.orderQty * it.product.costPrice,
      0
    );
    const text = buildItemizedPoReminderText({
      shopName,
      supplierName: group.supplierName,
      poRef,
      orderDateAd: orderDate,
      leadTimeDays: group.leadTimeDays,
      items: selectedItems,
      language: settings.language,
      customNote: settings.customNote,
    });
    const waHref = buildItemizedPoWhatsAppHref({
      phone: group.phone,
      text,
    });
    return { group, selectedItems, poRef, totalEstCost, text, waHref };
  };

  const handleCopyMessage = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(t('WhatsApp सन्देश कपी भयो।', 'WhatsApp message copied.'));
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onNotify(t('कपी गर्न सकिएन — प्रिभ्यूबाट म्यानुअल कपी गर्नुहोस्।', 'Copy failed — please copy manually from preview.'));
    }
  };

  const recordReminder = (payload: NonNullable<ReturnType<typeof buildGroupPayload>>) => {
    const entry: RestockReminderLog = {
      id: makeSafeId('wpo'),
      sentAt: new Date().toISOString(),
      sentDateAd: today,
      supplierName: payload.group.supplierName,
      phone: payload.group.phone,
      itemCount: payload.selectedItems.length,
      totalEstCost: Number(payload.totalEstCost.toFixed(2)),
      poRef: payload.poRef,
      itemsSummary: payload.selectedItems
        .map((it) => `${it.product.name} ×${it.orderQty}`)
        .join(', '),
    };
    onRecordLog(entry);
    onNotify(t(`${payload.group.supplierName} को रिमाइन्डर इतिहासमा सेभ भयो।`, `Reminder saved to history for ${payload.group.supplierName}.`));
  };

  const handleLogDraftPo = async (groupKey: string, idxOffset: number) => {
    if (!onCreatePurchaseOrder) return;
    const payload = buildGroupPayload(groupKey, idxOffset);
    if (!payload || payload.selectedItems.length === 0) {
      onNotify(t('कम्तीमा एउटा सामान छान्नुहोस्।', 'Select at least one item.'));
      return;
    }
    setCreatingPoKey(groupKey);
    try {
      for (let i = 0; i < payload.selectedItems.length; i++) {
        const it = payload.selectedItems[i];
        const linePoNo =
          payload.selectedItems.length > 1 ? `${payload.poRef}-${i + 1}` : payload.poRef;
        await onCreatePurchaseOrder(
          {
            poNo: linePoNo,
            date: orderDate,
            supplierName: payload.group.supplierName,
            productId: it.product.id,
            sku: it.product.sku,
            productName: it.product.name,
            qty: it.orderQty,
            unitCost: it.product.costPrice,
            status: 'Ordered',
            paymentStatus: 'Unpaid',
          },
          it.product.stockQty
        );
      }
      onNotify(t(`${payload.poRef} (${payload.selectedItems.length} सामान) खरिद पानामा सेभ भयो।`, `${payload.poRef} (${payload.selectedItems.length} item(s)) saved to Purchases.`));
    } finally {
      setCreatingPoKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-2.5 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                {t('स्वचालित WhatsApp PO रिमाइन्डर र कम स्टक अलर्ट', 'Automated WhatsApp PO Reminders & Low Stock Alerts')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {groups.length} {t('आपूर्तिकर्तामा कम स्टक सामान', 'supplier(s) with low stock')} ·{' '}
                <span className="font-semibold text-amber-700">{dueCount} {t('आज बाँकी', 'due today')}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-md shrink-0"
            aria-label={t('बन्द गर्नुहोस्', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-nav Tabs + Dual PO Date */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setTab('alerts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                tab === 'alerts'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#107c41]" />
              <span>{t('रिमाइन्डर अलर्ट', 'Alerts')} ({groups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                tab === 'rules'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{t('अटो नियम', 'Rules')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                tab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{t('इतिहास', 'History')} ({logs.length})</span>
            </button>
          </div>

          {tab === 'alerts' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium whitespace-nowrap">{t('PO मिति:', 'PO Date:')}</span>
              <DualDatePicker
                value={orderDate}
                onChange={setOrderDate}
                compact
                className="w-[215px]"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50">
          {tab === 'alerts' && (
            <div className="space-y-3">
              {groups.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
                  <Check className="w-8 h-8 text-[#107c41] mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-900">
                    {t('सबै सामान पर्याप्त स्टकमा छन्', 'All items are well stocked')}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('कुनै पनि आपूर्तिकर्तालाई पठाउनुपर्ने कम स्टक रिमाइन्डर छैन।', 'No supplier restock reminders are due.')}
                  </p>
                </div>
              ) : (
                groups.map((group, idx) => {
                  const isOpen = expandedKey === group.key || (expandedKey === null && idx === 0);
                  const payload = buildGroupPayload(group.key, idx)!;
                  const lastLog = getLastReminderForSupplier(group.supplierName, logs);
                  const due = isSupplierReminderDue(group.supplierName, settings, logs, today);
                  const expectedAd = addDaysIso(orderDate, group.leadTimeDays);
                  const showPreview = previewKey === group.key;

                  return (
                    <div
                      key={group.key}
                      className={`bg-white border rounded-lg overflow-hidden ${
                        due ? 'border-amber-300' : 'border-slate-200'
                      }`}
                    >
                      {/* Group header */}
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isOpen ? '__none__' : group.key)}
                        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {group.supplierName}
                            </span>
                            {group.outOfStockCount > 0 && (
                              <span className="text-[11px] font-semibold text-red-700">
                                {group.outOfStockCount} {t('सकिएको', 'out of stock')}
                              </span>
                            )}
                            {due ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                <Clock className="w-3 h-3" />
                                {t('रिमाइन्डर बाँकी', 'Reminder due')}
                              </span>
                            ) : lastLog ? (
                              <span className="text-[11px] font-medium text-emerald-700">
                                {t('पठाइएको', 'Sent')} ({lastLog.sentDateAd})
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="font-mono">
                              {group.hasPhone ? group.phone : t('फोन नम्बर छैन', 'No phone')}
                            </span>
                            <span>
                              {group.items.length} {t('कम स्टक सामान', 'low-stock item(s)')}
                            </span>
                            <span>
                              {t('डेलिभरी:', 'ETA:')} {formatBsCompactNe(expectedAd)} ({group.leadTimeDays} {t('दिन', 'd')})
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-[10.5px] text-slate-400">{t('अनुमानित जम्मा', 'Est. Total')}</div>
                            <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                              {formatMoney(payload.totalEstCost, currency)}
                            </div>
                          </div>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                      </button>

                      {/* Expanded itemized list */}
                      {isOpen && (
                        <div className="border-t border-slate-200">
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[600px] text-xs border-collapse">
                              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                <tr>
                                  <th className="w-9 px-3 py-2 text-center">#</th>
                                  <th className="px-3 py-2 text-left font-semibold">{t('सामान / SKU', 'Product / SKU')}</th>
                                  <th className="px-3 py-2 text-right font-semibold">{t('बाँकी स्टक', 'In Stock')}</th>
                                  <th className="px-3 py-2 text-right font-semibold">{t('सीमा', 'Reorder')}</th>
                                  <th className="px-3 py-2 text-right font-semibold w-28">
                                    {t('अर्डर परिमाण', 'Order Qty')}
                                  </th>
                                  <th className="px-3 py-2 text-right font-semibold">{t('अनुमानित रकम', 'Est. Cost')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {group.items.map((p) => {
                                  const checked = !uncheckedIds[p.id];
                                  const oQty = getItemQty(p);
                                  const est = oQty * p.costPrice;
                                  return (
                                    <tr
                                      key={p.id}
                                      className={checked ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                                    >
                                      <td className="px-3 py-2 text-center">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={(e) =>
                                            setUncheckedIds((prev) => ({
                                              ...prev,
                                              [p.id]: !e.target.checked,
                                            }))
                                          }
                                          className="accent-[#107c41]"
                                        />
                                      </td>
                                      <td className="px-3 py-2">
                                        <div className="font-medium text-slate-900">{p.name}</div>
                                        <div className="font-mono text-[10.5px] text-slate-500">
                                          {p.sku}
                                        </div>
                                      </td>
                                      <td
                                        className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                                          p.stockQty <= 0 ? 'text-red-700' : 'text-amber-700'
                                        }`}
                                      >
                                        {p.stockQty} {p.unit}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                                        {p.reorderLevel}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        <input
                                          type="number"
                                          min="0"
                                          step="1"
                                          value={oQty}
                                          onChange={(e) =>
                                            setQtyOverrides((prev) => ({
                                              ...prev,
                                              [p.id]: Math.max(0, Number(e.target.value) || 0),
                                            }))
                                          }
                                          className="w-20 px-2 py-1 text-right font-mono tabular-nums border border-slate-200 rounded focus:border-[#107c41] outline-none bg-white"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-800">
                                        {formatMoney(est, currency)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {showPreview && (
                            <div className="px-4 py-3 bg-emerald-50/50 border-t border-slate-200">
                              <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                                {t('WhatsApp सन्देश प्रिभ्यू', 'WhatsApp Message Preview')} ({payload.poRef}):
                              </div>
                              <pre className="whitespace-pre-wrap text-[11.5px] leading-relaxed font-sans bg-white border border-slate-200 rounded-md p-3 text-slate-800 max-h-52 overflow-y-auto">
                                {payload.text}
                              </pre>
                            </div>
                          )}

                          {/* Action bar */}
                          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewKey(showPreview ? null : group.key)}
                                className="px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                              >
                                {showPreview ? t('प्रिभ्यू लुकाउनुहोस्', 'Hide Preview') : t('सन्देश हेर्नुहोस्', 'Preview Message')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(group.key, payload.text)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                              >
                                {copiedKey === group.key ? (
                                  <Check className="w-3.5 h-3.5 text-[#107c41]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedKey === group.key ? t('कपी भयो', 'Copied') : t('कपी', 'Copy')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => recordReminder(payload)}
                                className="px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                              >
                                {t('रिमाइन्डर चिन्ह लगाउनुहोस्', 'Mark Sent')}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {!group.hasPhone && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                                  <PhoneOff className="w-3 h-3" />
                                  {t('फोन नम्बर छैन — पठाउँदा छान्नुहोस्', 'No phone — pick contact when sending')}
                                </span>
                              )}
                              {onCreatePurchaseOrder && (
                                <button
                                  type="button"
                                  disabled={
                                    creatingPoKey === group.key ||
                                    payload.selectedItems.length === 0
                                  }
                                  onClick={() => handleLogDraftPo(group.key, idx)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-md"
                                >
                                  <FilePlus2 className="w-3.5 h-3.5" />
                                  <span>
                                    {creatingPoKey === group.key
                                      ? t('सेभ हुँदै...', 'Saving...')
                                      : t('PO सेभ गर्नुहोस्', 'Save Draft PO')}
                                  </span>
                                </button>
                              )}
                              <a
                                href={payload.waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => recordReminder(payload)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md ${
                                  payload.selectedItems.length === 0
                                    ? 'pointer-events-none opacity-50'
                                    : ''
                                }`}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{t('WhatsApp PO पठाउनुहोस्', 'Send WhatsApp PO')}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'rules' && (
            <div className="max-w-2xl bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t('स्वचालित कम स्टक रिमाइन्डर चालु गर्नुहोस्', 'Enable automatic low-stock reminders')}
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    {t(
                      'चालु हुँदा ड्यासबोर्ड र खरिद पानामा बाँकी WhatsApp PO रिमाइन्डर स्वतः देखाउँछ।',
                      'Shows pending WhatsApp PO reminders on Dashboard and Purchases.'
                    )}
                  </p>
                </div>
                <label className="inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) => onSaveSettings({ ...settings, enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#107c41]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('रिमाइन्डर आवृत्ति', 'Reminder Frequency')}
                  </label>
                  <select
                    value={settings.frequency}
                    onChange={(e) =>
                      onSaveSettings({
                        ...settings,
                        frequency: e.target.value as RestockReminderSettings['frequency'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
                  >
                    <option value="daily">{t('दैनिक (दिनमा एक पटक)', 'Daily (once per day)')}</option>
                    <option value="weekly">{t('साप्ताहिक (हप्तामा एक पटक)', 'Weekly (once per week)')}</option>
                    <option value="manual">{t('म्यानुअल मात्र', 'Manual only')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('सुझाव समय', 'Preferred Time')}
                  </label>
                  <input
                    type="time"
                    value={settings.preferredTime}
                    onChange={(e) =>
                      onSaveSettings({ ...settings, preferredTime: e.target.value })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('अर्डर लक्ष्य गुणक (Reorder × N)', 'Order Target Multiplier (Reorder × N)')}
                  </label>
                  <select
                    value={settings.multiplier}
                    onChange={(e) =>
                      onSaveSettings({ ...settings, multiplier: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
                  >
                    <option value={1.5}>{t('1.5× (थोरै स्टक)', '1.5× (light stock)')}</option>
                    <option value={2}>{t('2× (सिफारिस गरिएको)', '2× (recommended)')}</option>
                    <option value={3}>{t('3× (ठूलो थोक अर्डर)', '3× (bulk order)')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">{t('सन्देश भाषा', 'Message Language')}</label>
                  <select
                    value={settings.language}
                    onChange={(e) =>
                      onSaveSettings({
                        ...settings,
                        language: e.target.value as 'ne' | 'en',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md bg-white focus:border-[#107c41] outline-none"
                  >
                    <option value="ne">नेपाली (Devanagari)</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={settings.includeOutOfStockOnly}
                  onChange={(e) =>
                    onSaveSettings({ ...settings, includeOutOfStockOnly: e.target.checked })
                  }
                  className="accent-[#107c41]"
                />
                <span>
                  {t('स्टक ० भएको (सकिएको) सामान मात्र अलर्टमा देखाउनुहोस्', 'Show only out-of-stock (0 qty) items in alerts')}
                </span>
              </label>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t('थप सन्देश / नोट (ऐच्छिक)', 'Custom Note (optional)')}
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={settings.customNote}
                  onChange={(e) => onSaveSettings({ ...settings, customNote: e.target.value })}
                  placeholder={t(
                    'जस्तै: कृपया बिहान १० बजे भित्र पठाइदिनुहोस् वा VAT बिल सहित पठाउनुहोस्।',
                    'e.g. Please deliver before 10 AM and include VAT invoice.'
                  )}
                  className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">
                  {t('पठाइएका WhatsApp PO रिमाइन्डरहरू', 'Sent WhatsApp PO Reminders')} ({logs.length})
                </span>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('इतिहास सफा गर्नुहोस्', 'Clear History')}
                  </button>
                )}
              </div>

              {logs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
                  {t('अहिलेसम्म कुनै WhatsApp PO रिमाइन्डर पठाइएको छैन।', 'No WhatsApp PO reminders sent yet.')}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full min-w-[620px] text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">{t('मिति (BS / AD)', 'Date (BS / AD)')}</th>
                        <th className="px-3 py-2 text-left font-semibold">PO #</th>
                        <th className="px-3 py-2 text-left font-semibold">{t('आपूर्तिकर्ता', 'Supplier')}</th>
                        <th className="px-3 py-2 text-left font-semibold">{t('सामान विवरण', 'Items Summary')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t('अनुमानित जम्मा', 'Est. Total')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {logs.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {formatBsCompactNe(entry.sentDateAd)}
                            </div>
                            <div className="font-mono text-[10.5px] text-slate-400">
                              {entry.sentDateAd}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                            {entry.poRef}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-900">{entry.supplierName}</div>
                            {entry.phone && (
                              <div className="font-mono text-[10.5px] text-slate-400">
                                {entry.phone}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600 max-w-[260px] truncate">
                            {entry.itemsSummary}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(entry.totalEstCost, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
