import { useRef, useState } from 'react';
import {
  DatabaseBackup,
  FileDown,
  History,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  DateDisplayMode,
  PRICE_TIERS,
  PriceTier,
  ShopPrefs,
  ShopProfile,
} from '../types/erp';
import { downloadTemplate } from '../lib/excelIO';
import { hashRolePin } from '../lib/pinLock';
import {
  WorkbookBackupPayload,
  parseWorkbookBackupJson,
  summarizeBackupCounts,
} from '../lib/workbookBackup';
import { DualDatePicker } from './DualDatePicker';
import { useLanguage } from '../context/LanguageContext';

interface SettingsModalProps {
  profile: ShopProfile;
  prefs: ShopPrefs;
  onSave: (
    updates: { shopName: string; currency: CurrencyCode; taxRate: number },
    nextPrefs: ShopPrefs
  ) => Promise<void>;
  onExportBackup?: () => void;
  onRestoreBackup?: (
    payload: WorkbookBackupPayload,
    onProgress?: (done: number, total: number) => void
  ) => Promise<{ restoredCount: number; skippedCollections: string[] }>;
  onOpenAuditLog?: () => void;
  onClose: () => void;
}

const TEMPLATE_KEYS = [
  'inventory',
  'sales',
  'expenses',
  'customers',
  'suppliers',
  'purchases',
] as const;

export function SettingsModal({
  profile,
  prefs,
  onSave,
  onExportBackup,
  onRestoreBackup,
  onOpenAuditLog,
  onClose,
}: SettingsModalProps) {
  const { t } = useLanguage();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [shopName, setShopName] = useState(profile.shopName);
  const [taxRate, setTaxRate] = useState(String(profile.taxRate));
  const [dateMode, setDateMode] = useState<DateDisplayMode>(prefs.dateMode);
  const [defaultPriceTier, setDefaultPriceTier] = useState<PriceTier>(prefs.defaultPriceTier);
  const [preventOutOfStock, setPreventOutOfStock] = useState(prefs.preventOutOfStock);
  const [periodLockDate, setPeriodLockDate] = useState(prefs.periodLockDate ?? '');
  const [ownerWhatsapp, setOwnerWhatsapp] = useState(prefs.ownerWhatsapp ?? '');
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(prefs.loyaltyEnabled ?? true);
  const [loyaltyEarnPerAmount, setLoyaltyEarnPerAmount] = useState(String(prefs.loyaltyEarnPerAmount ?? 100));
  const [loyaltyPointValue, setLoyaltyPointValue] = useState(String(prefs.loyaltyPointValue ?? 1));

  // PIN lock controls
  const [hasPin, setHasPin] = useState(Boolean(prefs.rolePinHash));
  const [newPin, setNewPin] = useState('');
  const [clearPin, setClearPin] = useState(false);

  // Restore controls
  const [pendingBackup, setPendingBackup] = useState<WorkbookBackupPayload | null>(null);
  const [backupError, setBackupError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState('');
  const [saving, setSaving] = useState(false);

  const backupSummary = pendingBackup ? summarizeBackupCounts(pendingBackup) : null;

  const handleSelectBackupFile = async (file: File) => {
    setBackupError('');
    setPendingBackup(null);
    try {
      const text = await file.text();
      const parsed = parseWorkbookBackupJson(text);
      setPendingBackup(parsed);
    } catch {
      setBackupError(
        t(
          'अमान्य ब्याकअप फाइल। कृपया LedgerSheet JSON ब्याकअप छान्नुहोस्।',
          'Invalid backup file. Please select a LedgerSheet JSON backup.'
        )
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup || !onRestoreBackup) return;
    setRestoring(true);
    setBackupError('');
    setRestoreProgress(t('रिस्टोर सुरु हुँदै...', 'Starting restore...'));
    try {
      const res = await onRestoreBackup(pendingBackup, (done, total) => {
        setRestoreProgress(`${done} / ${total}`);
      });
      setPendingBackup(null);
      setRestoreProgress(
        res.skippedCollections.length > 0
          ? t(
              `${res.restoredCount} रेकर्ड रिस्टोर भयो (छोडिएको: ${res.skippedCollections.join(', ')})`,
              `Restored ${res.restoredCount} records (skipped: ${res.skippedCollections.join(', ')})`
            )
          : t(
              `${res.restoredCount} रेकर्ड सफलतापूर्वक रिस्टोर भयो।`,
              `Restored ${res.restoredCount} records successfully.`
            )
      );
    } catch {
      setBackupError(t('रिस्टोर गर्दा त्रुटि भयो।', 'Failed to restore backup file.'));
      setRestoreProgress('');
    } finally {
      setRestoring(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let nextPinHash = clearPin ? '' : prefs.rolePinHash ?? '';
      if (!clearPin && /^\d{4}$/.test(newPin)) {
        nextPinHash = await hashRolePin(newPin);
      }
      await onSave(
        {
          shopName: shopName.trim() || 'My Retail Shop',
          currency: 'NPR',
          taxRate: Math.max(0, Math.min(50, Number(taxRate) || 0)),
        },
        {
          dateMode,
          defaultPriceTier,
          preventOutOfStock,
          periodLockDate: periodLockDate.trim(),
          rolePinHash: nextPinHash || undefined,
          ownerWhatsapp: ownerWhatsapp.trim() || undefined,
          loyaltyEnabled,
          loyaltyEarnPerAmount: Math.max(1, Number(loyaltyEarnPerAmount) || 100),
          loyaltyPointValue: Math.max(0.01, Number(loyaltyPointValue) || 1),
        }
      );
      setHasPin(Boolean(nextPinHash));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('कार्यक्षेत्र सेटिङ र ब्याकअप', 'Workbook Settings & Backup')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {t('पसलको नाम', 'Shop Name')}
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('मुद्रा', 'Currency')}
              </label>
              <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-medium">
                Nepali Rupee (NRS)
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('पूर्वनिर्धारित VAT / कर (%)', 'Default VAT / Tax (%)')}
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('मिति ढाँचा (AD / BS)', 'Date Format (AD / BS)')}
              </label>
              <select
                value={dateMode}
                onChange={(e) => setDateMode(e.target.value as DateDisplayMode)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              >
                <option value="ad_bs">AD + BS (Dual)</option>
                <option value="bs">Nepali BS Only</option>
                <option value="ad">English AD Only</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                {t('मूल्य स्तर (Price Tier)', 'Default Price Tier')}
              </label>
              <select
                value={defaultPriceTier}
                onChange={(e) => setDefaultPriceTier(e.target.value as PriceTier)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              >
                {PRICE_TIERS.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {t('मालिकको WhatsApp नम्बर (दैनिक सारांशका लागि)', 'Owner WhatsApp (for Daily Summary)')}
            </label>
            <input
              type="tel"
              maxLength={24}
              value={ownerWhatsapp}
              onChange={(e) => setOwnerWhatsapp(e.target.value)}
              placeholder="98XXXXXXXX"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 p-2.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={preventOutOfStock}
              onChange={(e) => setPreventOutOfStock(e.target.checked)}
              className="mt-0.5 accent-[#107c41]"
            />
            <div>
              <div className="font-medium text-slate-900">
                {t('स्टक सकिँदा बिक्री रोक्नुहोस्', 'Prevent Sale When Out of Stock')}
              </div>
              <div className="text-[11px] text-slate-500">
                {t(
                  'मौज्दात भन्दा बढी परिमाण POS र नयाँ बिलमा रोक्छ।',
                  'Blocks billing in Quick POS and New Sale if requested quantity exceeds stock.'
                )}
              </div>
            </div>
          </label>

          {/* Customer Loyalty Points */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={loyaltyEnabled}
                onChange={(e) => setLoyaltyEnabled(e.target.checked)}
                className="mt-0.5 accent-[#107c41]"
              />
              <div>
                <div className="font-semibold text-slate-900">
                  {t('ग्राहक लोयल्टी पोइन्ट (POS)', 'Customer Loyalty Points (POS)')}
                </div>
                <div className="text-[11px] text-slate-500">
                  {t(
                    'दर्ता भएका ग्राहकलाई बिलअनुसार पोइन्ट दिनुहोस् र अर्को किनमेलमा छुटको रूपमा प्रयोग गर्नुहोस्।',
                    'Earn points automatically on registered customer bills and redeem as instant discounts.'
                  )}
                </div>
              </div>
            </label>
            {loyaltyEnabled && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {t('१ पोइन्ट पाउने खर्च (NRS)', 'Spend per 1 Point (NRS)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={loyaltyEarnPerAmount}
                    onChange={(e) => setLoyaltyEarnPerAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded outline-none focus:border-[#107c41]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {t('१ पोइन्टको छुट मूल्य (NRS)', 'Value of 1 Point (NRS)')}
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="0.1"
                    value={loyaltyPointValue}
                    onChange={(e) => setLoyaltyPointValue(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded outline-none focus:border-[#107c41]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4-Digit Role PIN Lock */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Lock className="w-3.5 h-3.5 text-[#107c41]" />
                <span>{t('४-अंकको रोल सुरक्षा PIN', '4-Digit Role Lock PIN')}</span>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                {clearPin
                  ? t('हटाइनेछ', 'Will be cleared')
                  : hasPin
                  ? t('सक्रिय छ', 'Enabled')
                  : t('सेट छैन', 'Not set')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setClearPin(false);
                }}
                placeholder={
                  hasPin
                    ? t('नयाँ ४-अंक PIN (बदलन मात्र)', 'New 4-digit PIN (to change)')
                    : t('४-अंक PIN राख्नुहोस् (जस्तै 1234)', 'Set 4-digit PIN (e.g. 1234)')
                }
                className="flex-1 px-3 py-1.5 font-mono text-sm bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              />
              {hasPin && !clearPin && (
                <button
                  type="button"
                  onClick={() => {
                    setClearPin(true);
                    setNewPin('');
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-red-600 bg-white border border-red-200 hover:bg-red-50 rounded-md"
                >
                  {t('हटाउनुहोस्', 'Remove')}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {t(
                'Cashier वा Stock मोडबाट Owner / Manager मा फर्कँदा यो PIN माग्छ।',
                'Requires this PIN when switching from Cashier or Stock back to Owner or Manager.'
              )}
            </p>
          </div>

          {/* Period lock */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-medium text-slate-900">
                {t('आर्थिक अवधि लक मिति (ऐच्छिक)', 'Fiscal Period Lock Date (Optional)')}
              </label>
              {periodLockDate && (
                <button
                  type="button"
                  onClick={() => setPeriodLockDate('')}
                  className="text-[11px] font-medium text-red-600 hover:underline"
                >
                  {t('अनलक', 'Unlock')}
                </button>
              )}
            </div>
            <DualDatePicker
              value={periodLockDate}
              onChange={setPeriodLockDate}
              placeholder={t('लक सेट छैन (सबै मिति खुला)', 'No lock set (allow all dates)')}
            />
            <div className="text-[11px] text-slate-500">
              {t(
                'यो मिति वा अघि म्यानुअल जर्नल भाउचर पोस्ट गर्न रोक्छ।',
                'Prevents posting new manual journal vouchers on or before this closed date.'
              )}
            </div>
          </div>

          {/* Full JSON Backup & Restore */}
          {(onExportBackup || onRestoreBackup) && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-800">
                  {t('पूर्ण कार्यपुस्तिका ब्याकअप र रिस्टोर (JSON)', 'Full Workbook Backup & Restore (JSON)')}
                </p>
                {onOpenAuditLog && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuditLog();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#107c41] hover:underline"
                  >
                    <History className="w-3.5 h-3.5" />
                    {t('अडिट लग', 'Audit Log')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {onExportBackup && (
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold text-[#0d6835] bg-[#e8f4ed] hover:bg-[#d7ebdf] border border-[#cde6d7] rounded-md"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5" />
                    {t('JSON ब्याकअप डाउनलोड', 'Download JSON Backup')}
                  </button>
                )}
                {onRestoreBackup && (
                  <>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={restoring}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('JSON ब्याकअप रिस्टोर', 'Restore JSON Backup')}
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleSelectBackupFile(file);
                        e.target.value = '';
                      }}
                    />
                  </>
                )}
              </div>

              {pendingBackup && backupSummary && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md space-y-2">
                  <div className="font-semibold text-amber-900">
                    {t(
                      `${backupSummary.totalRecords} रेकर्ड रिस्टोर गर्न तयार छ`,
                      `Ready to restore ${backupSummary.totalRecords} records`
                    )}
                    <span className="font-normal text-amber-800 ml-1">
                      ({pendingBackup.shopName})
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800 font-mono">
                    {backupSummary.byCollection.map((c) => `${c.key}: ${c.count}`).join(' · ')}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={handleConfirmRestore}
                      className="px-3 py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded"
                    >
                      {restoring
                        ? t('रिस्टोर हुँदै...', 'Restoring...')
                        : t('रिस्टोर पक्का गर्नुहोस्', 'Confirm Restore')}
                    </button>
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => setPendingBackup(null)}
                      className="px-2.5 py-1.5 text-slate-700 hover:bg-amber-100 rounded"
                    >
                      {t('रद्द', 'Cancel')}
                    </button>
                  </div>
                </div>
              )}

              {restoreProgress && (
                <p className="text-[11px] font-medium text-[#0d6835]">{restoreProgress}</p>
              )}
              {backupError && (
                <p className="text-[11px] font-medium text-red-700">{backupError}</p>
              )}
            </div>
          )}

          {/* Excel Templates */}
          <div className="pt-3 border-t border-slate-200">
            <p className="font-medium text-slate-700 mb-2">
              {t('Excel आयात टेम्प्लेटहरू', 'Excel Import Templates')}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {TEMPLATE_KEYS.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => downloadTemplate(tpl)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-2 font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md transition-colors capitalize"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tpl}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
            >
              {t('रद्द', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors"
            >
              {saving ? t('सेभ हुँदै...', 'Saving...') : t('सेटिङ सेभ गर्नुहोस्', 'Save Settings')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
