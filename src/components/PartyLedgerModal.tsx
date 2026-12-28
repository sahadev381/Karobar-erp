import { useMemo, useState } from 'react';
import { X, Printer, ArrowDownLeft, ArrowUpRight, MessageSquare, Copy, Check, Send } from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  DateDisplayMode,
  PartyType,
  Payment,
  Purchase,
  Sale,
  SalesReturn,
  Supplier,
  formatMoney,
  todayIso,
} from '../types/erp';
import { formatDisplayDate } from '../lib/nepaliDate';
import {
  CreateSmsLogInput,
  SmsProviderPref,
  dispatchSmsReminders,
  isValidSmsPhone,
} from '../lib/smsReminders';
import { useLanguage } from '../context/LanguageContext';

interface LedgerRow {
  id: string;
  date: string;
  refNo: string;
  particulars: string;
  debit: number;
  credit: number;
  balance: number;
}

interface PartyLedgerModalProps {
  partyType: PartyType;
  customer?: Customer;
  supplier?: Supplier;
  shopName: string;
  currency: CurrencyCode;
  dateMode: DateDisplayMode;
  sales: Sale[];
  purchases: Purchase[];
  payments: Payment[];
  salesReturns?: SalesReturn[];
  smsProviderPref?: SmsProviderPref;
  onRecordSmsLog?: (entry: CreateSmsLogInput) => Promise<void>;
  onNotify?: (msg: string) => void;
  onRecordPayment: (type: 'in' | 'out', partyType: PartyType, partyId: string, partyName: string) => void;
  onClose: () => void;
}

function cleanPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  // Default Nepal country code for 10-digit mobile numbers starting with 9
  if (digits.length === 10 && digits.startsWith('9')) return `977${digits}`;
  return digits;
}

export function PartyLedgerModal({
  partyType,
  customer,
  supplier,
  shopName,
  currency,
  dateMode,
  sales,
  purchases,
  payments,
  salesReturns = [],
  smsProviderPref = 'auto',
  onRecordSmsLog,
  onNotify,
  onRecordPayment,
  onClose,
}: PartyLedgerModalProps) {
  const { t, lang: appLang } = useLanguage();
  const [msgLang, setMsgLang] = useState<'ne' | 'en'>(appLang);
  const [copied, setCopied] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [smsStatusText, setSmsStatusText] = useState<string | null>(null);

  const party = partyType === 'customer' ? customer : supplier;
  const partyId = party?.id ?? '';
  const partyName = party?.name ?? '';

  const dueAmount =
    partyType === 'customer' ? (customer?.balanceDue ?? 0) : (supplier?.balanceOwed ?? 0);

  const { rows, totalDebit, totalCredit } = useMemo(() => {
    if (!partyId && !partyName) {
      return { rows: [] as LedgerRow[], totalDebit: 0, totalCredit: 0 };
    }
    const events: Omit<LedgerRow, 'balance'>[] = [];
    if (partyType === 'customer') {
      // Group sales by invoiceNo for cleaner statement lines
      const byInv = new Map<string, { date: string; total: number; count: number; status: string }>();
      for (const s of sales) {
        if (s.customerName !== partyName || s.status === 'Voided') continue;
        const prev = byInv.get(s.invoiceNo);
        if (prev) {
          prev.total += s.totalAmount;
          prev.count += 1;
        } else {
          byInv.set(s.invoiceNo, { date: s.date, total: s.totalAmount, count: 1, status: s.status });
        }
      }
      for (const [inv, info] of byInv.entries()) {
        events.push({
          id: `inv_${inv}`,
          date: info.date,
          refNo: inv,
          particulars: `Sale Invoice (${info.count} item${info.count === 1 ? '' : 's'} · ${info.status})`,
          debit: info.total,
          credit: 0,
        });
      }
      for (const p of payments) {
        if (p.partyType === 'customer' && (p.partyId === partyId || p.partyName === partyName)) {
          events.push({
            id: p.id,
            date: p.date,
            refNo: p.refNo,
            particulars: `Payment ${p.type === 'in' ? 'Received' : 'Paid'} (${p.paymentMethod})`,
            debit: p.type === 'out' ? p.amount : 0,
            credit: p.type === 'in' ? p.amount : 0,
          });
        }
      }
      for (const r of salesReturns) {
        if (r.customerId === partyId || r.customerName === partyName) {
          events.push({
            id: `ret_${r.id}`,
            date: r.date,
            refNo: r.creditNoteNo,
            particulars: `Credit Note / Return (${r.invoiceNo} · ${r.refundMethod})`,
            debit: 0,
            credit: r.totalRefund,
          });
        }
      }
    } else {
      for (const po of purchases) {
        if (po.supplierName !== partyName || po.status === 'Cancelled') continue;
        events.push({
          id: po.id,
          date: po.date,
          refNo: po.poNo,
          particulars: `Purchase: ${po.productName} (${po.qty})`,
          debit: 0,
          credit: po.totalCost,
        });
      }
      for (const p of payments) {
        if (p.partyType === 'supplier' && (p.partyId === partyId || p.partyName === partyName)) {
          events.push({
            id: p.id,
            date: p.date,
            refNo: p.refNo,
            particulars: `Payment ${p.type === 'out' ? 'Made' : 'Refund'} (${p.paymentMethod})`,
            debit: p.type === 'out' ? p.amount : 0,
            credit: p.type === 'in' ? p.amount : 0,
          });
        }
      }
    }

    events.sort((a, b) => a.date.localeCompare(b.date) || a.refNo.localeCompare(b.refNo));

    let running = 0;
    let sumD = 0;
    let sumC = 0;
    const withBalance: LedgerRow[] = events.map((ev) => {
      sumD += ev.debit;
      sumC += ev.credit;
      running += partyType === 'customer' ? ev.debit - ev.credit : ev.credit - ev.debit;
      return { ...ev, balance: running };
    });

    return { rows: withBalance, totalDebit: sumD, totalCredit: sumC };
  }, [partyType, partyId, partyName, sales, purchases, payments, salesReturns]);

  if (!party) return null;

  const reminderMessage =
    msgLang === 'ne'
      ? `Namaste ${party.name} ji, ${shopName} bata samjhana: Tapai ko baki udhaaro rakam ${formatMoney(dueAmount, currency)} cha. Kripaya chhito bhanda chhito bhuktani garidinu hola. Dhanyabad!`
      : `Hello ${party.name}, friendly reminder from ${shopName}: your pending balance is ${formatMoney(dueAmount, currency)}. Please clear the payment at your earliest convenience. Thank you!`;

  const phoneDigits = cleanPhone(party.phone);
  const waHref = phoneDigits
    ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(reminderMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(reminderMessage)}`;
  const smsHref = party.phone
    ? `sms:${party.phone.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(reminderMessage)}`
    : `sms:?body=${encodeURIComponent(reminderMessage)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reminderMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const canDirectSms = partyType === 'customer' && dueAmount > 0 && isValidSmsPhone(party.phone);

  const handleSendGatewaySms = async () => {
    if (!canDirectSms) return;
    setSendingSms(true);
    setSmsStatusText(null);
    try {
      const res = await dispatchSmsReminders({
        provider: smsProviderPref,
        recipients: [
          {
            customerId: party.id,
            customerName: party.name,
            phone: party.phone,
            message: reminderMessage,
            amountDue: dueAmount,
          },
        ],
      });
      const r = res.results[0];
      if (onRecordSmsLog) {
        await onRecordSmsLog({
          customerId: party.id,
          customerName: party.name,
          phone: r?.phone || party.phone,
          amountDue: dueAmount,
          daysOverdue: 0,
          sentDateAd: todayIso(),
          provider: r?.provider || 'none',
          status: r?.status || 'failed',
          providerRef: r?.providerRef || '',
          error: r?.error || '',
          messagePreview: reminderMessage,
        });
      }
      if (!res.configured) {
        const msg = r?.error || 'Configure SparrowSMS or Twilio in server Secrets to send live SMS.';
        setSmsStatusText(msg);
        onNotify?.(msg);
      } else if (res.sentCount > 0) {
        const msg = `SMS sent via ${r?.provider === 'sparrow' ? 'SparrowSMS' : 'Twilio'}.`;
        setSmsStatusText(msg);
        onNotify?.(msg);
      } else {
        const msg = r?.error || 'SMS delivery failed.';
        setSmsStatusText(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMS request failed.';
      setSmsStatusText(msg);
      onNotify?.(msg);
    } finally {
      setSendingSms(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-3 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl shadow-xl overflow-hidden my-auto">
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              {partyType === 'customer'
                ? t('ग्राहक खाता / लेजर', 'Customer Khata / Ledger')
                : t('आपूर्तिकर्ता खाता / लेजर', 'Supplier Khata / Ledger')}{' '}
              · {party.name}
            </h2>
            <p className="text-[11px] text-slate-500">
              {party.phone ? `${party.phone} · ` : ''}
              {party.email || t('सम्पूर्ण बिल र भुक्तानी विवरण', 'Complete bills & payment statement')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('बन्द गर्नुहोस्', 'Close')}
            className="p-1.5 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto print:max-h-none print:p-6">
          {/* Print header */}
          <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
            <div className="text-lg font-bold text-slate-900">{shopName}</div>
            <div className="text-xs text-slate-600">
              {t('पार्टी विवरण', 'Party Statement')} · {party.name} {party.phone ? `(${party.phone})` : ''}
            </div>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 border border-slate-200 rounded-md bg-slate-50">
              <div className="text-[11px] text-slate-500">
                {partyType === 'customer' ? t('जम्मा बिल', 'Total Billed') : t('जम्मा खरिद', 'Total Purchased')}
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-slate-900 mt-0.5">
                {formatMoney(partyType === 'customer' ? totalDebit : totalCredit, currency)}
              </div>
            </div>
            <div className="p-3 border border-slate-200 rounded-md bg-slate-50">
              <div className="text-[11px] text-slate-500">
                {partyType === 'customer' ? t('प्राप्त भुक्तानी', 'Payments Received') : t('गरिएको भुक्तानी', 'Payments Made')}
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-[#107c41] mt-0.5">
                {formatMoney(partyType === 'customer' ? totalCredit : totalDebit, currency)}
              </div>
            </div>
            <div className="p-3 border border-slate-200 rounded-md bg-amber-50/70">
              <div className="text-[11px] text-amber-800">
                {partyType === 'customer' ? t('बाँकी उधारो', 'Current Udhaaro Due') : t('तिर्न बाँकी रकम', 'Current Balance Owed')}
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-amber-900 mt-0.5">
                {formatMoney(dueAmount, currency)}
              </div>
            </div>
          </div>

          {/* Reminder bar for Customer with due */}
          {partyType === 'customer' && dueAmount > 0 && (
            <div className="no-print p-3 bg-[#f6fbf8] border border-[#cde6d7] rounded-md space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#0d6835] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{t('भुक्तानी स्मरण पठाउनुहोस्', 'Send Payment Reminder')}</span>
                </div>
                <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMsgLang('ne')}
                    className={`px-2 py-0.5 rounded font-medium ${msgLang === 'ne' ? 'bg-[#107c41] text-white' : 'text-slate-600'}`}
                  >
                    Nepali
                  </button>
                  <button
                    type="button"
                    onClick={() => setMsgLang('en')}
                    className={`px-2 py-0.5 rounded font-medium ${msgLang === 'en' ? 'bg-[#107c41] text-white' : 'text-slate-600'}`}
                  >
                    English
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{reminderMessage}</p>
              <div className="flex flex-wrap items-center gap-2">
                {canDirectSms && (
                  <button
                    type="button"
                    disabled={sendingSms}
                    onClick={handleSendGatewaySms}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingSms ? t('पठाइँदै...', 'Sending...') : 'SparrowSMS / Twilio'}
                  </button>
                )}
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                >
                  {t('WhatsApp स्मरण', 'WhatsApp Reminder')}
                </a>
                <a
                  href={smsHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                >
                  {t('SMS लिङ्क', 'SMS Link')}
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#107c41]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? t('कपी भयो', 'Copied') : t('कपी', 'Copy')}
                </button>
              </div>
              {smsStatusText && (
                <p className="text-[11px] font-medium text-slate-700">{smsStatusText}</p>
              )}
            </div>
          )}

          {/* Statement table */}
          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[600px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">{t('मिति', 'Date')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('सन्दर्भ #', 'Ref #')}</th>
                  <th className="px-3 py-2 text-left font-semibold">{t('विवरण', 'Particulars')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('डेबिट', 'Debit')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('क्रेडिट', 'Credit')}</th>
                  <th className="px-3 py-2 text-right font-semibold">{t('बाँकी मौज्दात', 'Running Bal.')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-slate-400">
                      {t('यो पार्टीको कुनै बिल वा भुक्तानी अभिलेख छैन।', 'No bills or payments recorded for this party yet.')}
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(r.date, dateMode)}
                      </td>
                      <td className="px-3 py-2 font-mono font-medium text-slate-800 whitespace-nowrap">{r.refNo}</td>
                      <td className="px-3 py-2 text-slate-800">{r.particulars}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                        {r.debit > 0 ? formatMoney(r.debit, currency) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#107c41]">
                        {r.credit > 0 ? formatMoney(r.credit, currency) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(r.balance, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="no-print px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onRecordPayment(partyType === 'customer' ? 'in' : 'out', partyType, party.id, party.name);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
          >
            {partyType === 'customer' ? (
              <ArrowDownLeft className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5" />
            )}
            {partyType === 'customer'
              ? t('भुक्तानी प्राप्त दर्ता', 'Record Payment In')
              : t('भुक्तानी गरिएको दर्ता', 'Record Payment Out')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              {t('विवरण प्रिन्ट', 'Print Statement')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-md"
            >
              {t('बन्द गर्नुहोस्', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
