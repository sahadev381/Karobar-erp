import { useState } from 'react';
import { X, FileDown } from 'lucide-react';
import {
  CurrencyCode,
  DateDisplayMode,
  PRICE_TIERS,
  PriceTier,
  ShopPrefs,
  ShopProfile,
} from '../types/erp';
import { downloadTemplate } from '../lib/excelIO';
import { DualDatePicker } from './DualDatePicker';

interface SettingsModalProps {
  profile: ShopProfile;
  prefs: ShopPrefs;
  onSave: (
    updates: { shopName: string; currency: CurrencyCode; taxRate: number },
    nextPrefs: ShopPrefs
  ) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({ profile, prefs, onSave, onClose }: SettingsModalProps) {
  const [shopName, setShopName] = useState(profile.shopName);
  const [taxRate, setTaxRate] = useState(String(profile.taxRate));
  const [dateMode, setDateMode] = useState<DateDisplayMode>(prefs.dateMode);
  const [defaultPriceTier, setDefaultPriceTier] = useState<PriceTier>(prefs.defaultPriceTier);
  const [preventOutOfStock, setPreventOutOfStock] = useState(prefs.preventOutOfStock);
  const [periodLockDate, setPeriodLockDate] = useState(prefs.periodLockDate ?? '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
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
        }
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Workbook Settings</h2>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Shop Name</label>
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
              <label className="block font-medium text-slate-700 mb-1">Currency</label>
              <div className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-slate-50 text-slate-700 font-medium">
                Nepali Rupee (NRS)
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Default VAT / Tax (%)</label>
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
              <label className="block font-medium text-slate-700 mb-1">Date Format (AD / BS)</label>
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
              <label className="block font-medium text-slate-700 mb-1">Default Price Tier</label>
              <select
                value={defaultPriceTier}
                onChange={(e) => setDefaultPriceTier(e.target.value as PriceTier)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
              >
                {PRICE_TIERS.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-2.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={preventOutOfStock}
              onChange={(e) => setPreventOutOfStock(e.target.checked)}
              className="mt-0.5 accent-[#107c41]"
            />
            <div>
              <div className="font-medium text-slate-900">Prevent Sale When Out of Stock</div>
              <div className="text-[11px] text-slate-500">
                Blocks billing in Quick POS and New Sale if requested quantity exceeds stock.
              </div>
            </div>
          </label>

          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-medium text-slate-900">Fiscal Period Lock Date (Optional)</label>
              {periodLockDate && (
                <button
                  type="button"
                  onClick={() => setPeriodLockDate('')}
                  className="text-[11px] font-medium text-red-600 hover:underline"
                >
                  Unlock
                </button>
              )}
            </div>
            <DualDatePicker
              value={periodLockDate}
              onChange={setPeriodLockDate}
              placeholder="No lock set (allow all dates)"
            />
            <div className="text-[11px] text-slate-500">
              Prevents posting new manual journal vouchers on or before this closed date.
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <p className="font-medium text-slate-700 mb-2">Excel Import Templates</p>
            <div className="grid grid-cols-3 gap-2">
              {(['inventory', 'sales', 'expenses'] as const).map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => downloadTemplate(tpl)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md transition-colors capitalize"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{tpl}</span>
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
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
