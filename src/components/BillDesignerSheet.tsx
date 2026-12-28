import { useState } from 'react';
import { Printer, Save, RotateCcw, Copy, Check, Phone, MapPin, Mail, QrCode } from 'lucide-react';
import {
  BillPaperSize,
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Sale,
  createDefaultBillTemplate,
  todayIso,
} from '../types/erp';
import { BillPreview } from './BillPreview';
import { useLanguage } from '../context/LanguageContext';

const ACCENT_SWATCHES = [
  { hex: '#107c41', name: 'Emerald' },
  { hex: '#0f172a', name: 'Slate' },
  { hex: '#1d4ed8', name: 'Royal Blue' },
  { hex: '#b91c1c', name: 'Crimson' },
  { hex: '#0f766e', name: 'Teal' },
];

const PAPER_SIZES: { id: BillPaperSize; label: string }[] = [
  { id: 'A4', label: 'A4 Invoice' },
  { id: '80mm', label: '80mm Thermal' },
  { id: '58mm', label: '58mm Mini' },
];

interface BillDesignerSheetProps {
  shopName: string;
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  template: BillTemplate;
  sales: Sale[];
  customers: Customer[];
  onSaveTemplate: (next: BillTemplate) => Promise<void>;
}

export function BillDesignerSheet({
  shopName,
  currency,
  dateMode = 'ad_bs',
  template,
  sales,
  customers,
  onSaveTemplate,
}: BillDesignerSheetProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<BillTemplate>(template);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'bill' | 'card'>('bill');
  const [copiedCard, setCopiedCard] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState<string>(sales[0]?.id ?? '');
  const [mobilePane, setMobilePane] = useState<'design' | 'preview'>('design');

  const sampleSale: Sale = {
    id: 'preview',
    ownerId: 'preview',
    invoiceNo: 'INV-1024',
    date: todayIso(),
    customerName: customers[0]?.name ?? 'Sita Sharma',
    productId: '',
    sku: 'BEV-101',
    productName: 'Organic Arabica Coffee 500g',
    qty: 2,
    unitPrice: 1450,
    unitCost: 720,
    discount: 100,
    taxAmount: 364,
    totalAmount: 3164,
    grossProfit: 1360,
    paymentMethod: 'Cash',
    status: 'Paid',
  };

  const previewSale = sales.find((s) => s.id === selectedSaleId) ?? sampleSale;
  const previewCustomer = customers.find((c) => c.name === previewSale.customerName);

  const updateField = <K extends keyof BillTemplate>(key: K, value: BillTemplate[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveTemplate(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft(createDefaultBillTemplate(shopName));
  };

  const toggles: { key: keyof BillTemplate; label: string }[] = [
    { key: 'showPanVat', label: t('PAN / VAT नम्बर देखाउनुहोस्', 'Show PAN / VAT Number') },
    { key: 'showCustomerPhone', label: t('ग्राहकको फोन देखाउनुहोस्', 'Show Customer Phone') },
    { key: 'showSku', label: t('SKU कोलम देखाउनुहोस्', 'Show SKU Column') },
    { key: 'showDiscount', label: t('छुट लाइन देखाउनुहोस्', 'Show Discount Line') },
    { key: 'showTax', label: t('VAT / कर लाइन देखाउनुहोस्', 'Show VAT / Tax Line') },
    { key: 'showPaymentMethod', label: t('भुक्तानी माध्यम देखाउनुहोस्', 'Show Payment Method') },
    { key: 'showSignature', label: t('हस्ताक्षर लाइन देखाउनुहोस्', 'Show Signature Lines') },
    { key: 'showTerms', label: t('नियम तथा सर्त देखाउनुहोस्', 'Show Terms & Conditions') },
  ];

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-slate-50">
      {/* Mobile segmented switcher */}
      <div className="lg:hidden no-print shrink-0 grid grid-cols-2 bg-white border-b border-slate-200">
        <button
          type="button"
          onClick={() => setMobilePane('design')}
          className={`min-h-[44px] px-3 text-xs font-semibold border-b-2 transition-colors ${
            mobilePane === 'design'
              ? 'border-[#107c41] text-[#0d6835] bg-[#f4fbf7]'
              : 'border-transparent text-slate-600'
          }`}
        >
          {t('डिजाइन', 'Design')}
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`min-h-[44px] px-3 text-xs font-semibold border-b-2 transition-colors ${
            mobilePane === 'preview'
              ? 'border-[#107c41] text-[#0d6835] bg-[#f4fbf7]'
              : 'border-transparent text-slate-600'
          }`}
        >
          {t('पूर्वावलोकन', 'Preview')}
        </button>
      </div>

      {/* Left Controls Panel */}
      <aside
        className={`no-print w-full lg:w-[360px] xl:w-[390px] shrink-0 bg-white lg:border-r border-slate-200 flex-col min-h-0 ${
          mobilePane === 'design' ? 'flex flex-1 lg:flex-initial' : 'hidden lg:flex'
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('बिल डिजाइनर', 'Bill Designer')}</h2>
            <p className="text-[11px] text-slate-500">
              {t('प्रिन्ट हुने बिलमा स्वतः लागू हुन्छ', 'Applied automatically to printed bills')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            title={t('पूर्वनिर्धारित ढाँचामा रिसेट गर्नुहोस्', 'Reset to default layout')}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-5 text-xs">
          {/* Paper Format */}
          <div>
            <label className="block font-semibold text-slate-800 mb-2">{t('कागजको साइज', 'Paper Format')}</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md">
              {PAPER_SIZES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateField('paperSize', p.id)}
                  className={`py-1.5 px-2 rounded text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                    draft.paperSize === p.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Accent Color */}
          <div>
            <label className="block font-semibold text-slate-800 mb-2">{t('मुख्य रङ', 'Accent Color')}</label>
            <div className="flex items-center gap-2.5">
              {ACCENT_SWATCHES.map((s) => (
                <button
                  key={s.hex}
                  type="button"
                  title={s.name}
                  onClick={() => updateField('accentColor', s.hex)}
                  style={{ backgroundColor: s.hex }}
                  className={`w-7 h-7 rounded-md transition-transform ${
                    draft.accentColor.toLowerCase() === s.hex.toLowerCase()
                      ? 'ring-2 ring-offset-2 ring-slate-900 scale-105'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Business Header */}
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <p className="font-semibold text-slate-800">{t('पसल र बिल हेडर', 'Shop & Invoice Header')}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">{t('बिल शीर्षक', 'Bill Heading')}</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.invoiceTitle}
                  onChange={(e) => updateField('invoiceTitle', e.target.value)}
                  placeholder="TAX INVOICE / CASH MEMO"
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">{t('पसलको नाम', 'Shop Name')}</label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.shopName}
                  onChange={(e) => updateField('shopName', e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">{t('ट्यागलाइन', 'Tagline')}</label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.tagline}
                  onChange={(e) => updateField('tagline', e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">{t('ठेगाना', 'Address')}</label>
                <input
                  type="text"
                  maxLength={180}
                  value={draft.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('फोन', 'Phone')}</label>
                <input
                  type="text"
                  maxLength={40}
                  value={draft.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">PAN / VAT No.</label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="601234567"
                  value={draft.panVatNo}
                  onChange={(e) => updateField('panVatNo', e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-600 mb-1">Email (optional)</label>
                <input
                  type="email"
                  maxLength={120}
                  value={draft.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">QR Label (eSewa/Fonepay)</label>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Scan to Pay (eSewa)"
                  value={draft.qrLabel ?? ''}
                  onChange={(e) => updateField('qrLabel', e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">QR Payment ID</label>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="9800000000 / Merchant ID"
                  value={draft.qrPaymentId ?? ''}
                  onChange={(e) => updateField('qrPaymentId', e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <p className="font-semibold text-slate-800 mb-1">{t('देखिने भागहरू', 'Visible Sections')}</p>
            <div className="grid grid-cols-1 gap-1.5">
              {toggles.map((item) => (
                <label key={item.key} className="flex items-center justify-between py-1 cursor-pointer">
                  <span className="text-slate-700">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(draft[item.key])}
                    onChange={(e) => updateField(item.key, e.target.checked as never)}
                    className="w-4 h-4 accent-[#107c41] rounded"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Footer & Terms */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <p className="font-semibold text-slate-800">{t('फुटर नोट', 'Footer Notes')}</p>
            <div>
              <label className="block text-slate-600 mb-1">{t('धन्यवाद सन्देश', 'Thank You Message')}</label>
              <input
                type="text"
                maxLength={180}
                value={draft.footerNote}
                onChange={(e) => updateField('footerNote', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{t('नियम तथा सर्तहरू', 'Terms & Conditions')}</label>
              <textarea
                rows={2}
                maxLength={240}
                value={draft.termsNote}
                onChange={(e) => updateField('termsNote', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? t('सुरक्षित हुँदै...', 'Saving...') : t('डिजाइन सेभ गर्नुहोस्', 'Save Design')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('प्रिन्ट', 'Print')}</span>
          </button>
        </div>
      </aside>

      {/* Right Live Preview Canvas */}
      <section
        className={`flex-1 flex-col min-h-0 overflow-hidden ${
          mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="no-print h-11 shrink-0 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3 text-xs">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setMode('bill')}
              className={`px-3 py-1 rounded font-medium ${mode === 'bill' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {t('बिल ढाँचा', 'Bill Layout')} ({draft.paperSize})
            </button>
            <button
              type="button"
              onClick={() => setMode('card')}
              className={`px-3 py-1 rounded font-medium ${mode === 'card' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {t('डिजिटल भिजिटिङ कार्ड', 'Digital Visiting Card')}
            </button>
          </div>
          {mode === 'bill' && sales.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 hidden sm:inline">{t('पूर्वावलोकन बिल:', 'Preview invoice:')}</span>
              <select
                value={selectedSaleId}
                onChange={(e) => setSelectedSaleId(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono outline-none focus:border-[#107c41]"
              >
                {sales.slice(0, 30).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.invoiceNo} · {s.customerName}
                  </option>
                ))}
              </select>
            </div>
          )}
          {mode === 'card' && (
            <button
              type="button"
              onClick={async () => {
                const text = [
                  draft.shopName,
                  draft.tagline,
                  draft.address,
                  draft.phone ? `Phone: ${draft.phone}` : '',
                  draft.email ? `Email: ${draft.email}` : '',
                  draft.panVatNo ? `PAN/VAT: ${draft.panVatNo}` : '',
                  draft.qrPaymentId ? `${draft.qrLabel || 'Payment ID'}: ${draft.qrPaymentId}` : '',
                ]
                  .filter(Boolean)
                  .join('\n');
                try {
                  await navigator.clipboard.writeText(text);
                  setCopiedCard(true);
                  setTimeout(() => setCopiedCard(false), 1800);
                } catch {
                  // Ignore clipboard restrictions
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md font-medium text-slate-700"
            >
              {copiedCard ? <Check className="w-3.5 h-3.5 text-[#107c41]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCard ? 'Copied Details' : 'Copy Card Info'}
            </button>
          )}
        </div>

        <div className="flex-1 overflow-auto p-6 lg:p-10 bg-slate-100 print:p-0 print:bg-white">
          {mode === 'bill' ? (
            <BillPreview
              template={draft}
              sale={previewSale}
              customer={previewCustomer}
              currency={currency}
              dateMode={dateMode}
            />
          ) : (
            <div className="max-w-md mx-auto bg-white rounded-xl overflow-hidden shadow-md border border-slate-200 print:shadow-none">
              <div className="p-6 text-white" style={{ backgroundColor: draft.accentColor }}>
                <div className="text-[11px] uppercase tracking-widest opacity-80">Digital Visiting Card</div>
                <h3 className="text-2xl font-bold mt-1 leading-tight">{draft.shopName}</h3>
                {draft.tagline && <p className="text-xs opacity-90 mt-1">{draft.tagline}</p>}
              </div>
              <div className="p-6 space-y-3 text-sm text-slate-700">
                {draft.phone && (
                  <div className="flex items-center gap-2.5 font-mono">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{draft.phone}</span>
                  </div>
                )}
                {draft.address && (
                  <div className="flex items-center gap-2.5">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{draft.address}</span>
                  </div>
                )}
                {draft.email && (
                  <div className="flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{draft.email}</span>
                  </div>
                )}
                {draft.panVatNo && (
                  <div className="pt-2 border-t border-slate-100 text-xs font-mono text-slate-600">
                    PAN / VAT No: <span className="font-semibold text-slate-900">{draft.panVatNo}</span>
                  </div>
                )}
                {draft.qrPaymentId && (
                  <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-3">
                    <QrCode className="w-8 h-8 shrink-0" style={{ color: draft.accentColor }} />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-900">{draft.qrLabel || 'Digital Payment'}</div>
                      <div className="font-mono text-slate-700 mt-0.5">{draft.qrPaymentId}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
