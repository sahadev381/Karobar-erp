import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  History,
  MessageSquareText,
  PhoneOff,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CurrencyCode,
  Customer,
  Sale,
  formatMoney,
  todayIso,
} from '../types/erp';
import { useLanguage } from '../context/LanguageContext';
import { formatBsCompactNe } from '../lib/nepaliDate';
import {
  CreateSmsLogInput,
  OverdueCustomerItem,
  SmsGatewayStatus,
  SmsMessageLang,
  SmsProviderPref,
  SmsReminderLog,
  SmsReminderSettings,
  buildKhataSmsMessage,
  computeOverdueCustomers,
  dispatchSmsReminders,
  estimateSmsSegments,
  fetchSmsGatewayStatus,
} from '../lib/smsReminders';

interface SmsRemindersModalProps {
  shopName: string;
  currency: CurrencyCode;
  customers: Customer[];
  sales: Sale[];
  settings: SmsReminderSettings;
  logs: SmsReminderLog[];
  onSaveSettings: (next: SmsReminderSettings) => Promise<void>;
  onRecordLogs: (entries: CreateSmsLogInput[]) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onClearLogs: () => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

type ModalTab = 'queue' | 'rules' | 'history';
type QueueFilter = 'eligible' | 'all' | 'missing_phone' | 'cooldown';

function providerLabel(p: string): string {
  if (p === 'sparrow') return 'SparrowSMS';
  if (p === 'twilio') return 'Twilio';
  if (p === 'manual_sms') return 'Manual SMS';
  if (p === 'whatsapp') return 'WhatsApp';
  return 'Not Configured';
}

export function SmsRemindersModal({
  shopName,
  currency,
  customers,
  sales,
  settings,
  logs,
  onSaveSettings,
  onRecordLogs,
  onDeleteLog,
  onClearLogs,
  onNotify,
  onClose,
}: SmsRemindersModalProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<ModalTab>('queue');
  const [filter, setFilter] = useState<QueueFilter>('eligible');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendingSingleId, setSendingSingleId] = useState<string | null>(null);
  const [draftSettings, setDraftSettings] = useState<SmsReminderSettings>(settings);
  const [savingRules, setSavingRules] = useState(false);
  const [gateway, setGateway] = useState<SmsGatewayStatus | null>(null);
  const [checkingGateway, setCheckingGateway] = useState(false);
  const [batchSummary, setBatchSummary] = useState<{
    sent: number;
    failed: number;
    unconfigured: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const loadGateway = async () => {
    setCheckingGateway(true);
    try {
      const status = await fetchSmsGatewayStatus();
      setGateway(status);
    } finally {
      setCheckingGateway(false);
    }
  };

  useEffect(() => {
    loadGateway();
  }, []);

  const today = todayIso();

  const overdueList = useMemo(
    () => computeOverdueCustomers(customers, sales, logs, settings, today),
    [customers, sales, logs, settings, today]
  );

  const counts = useMemo(() => {
    let eligible = 0;
    let missingPhone = 0;
    let cooldown = 0;
    let totalDue = 0;
    for (const item of overdueList) {
      totalDue += item.balanceDue;
      if (item.isEligibleNow) eligible += 1;
      if (!item.hasValidPhone) missingPhone += 1;
      if (item.inCooldown) cooldown += 1;
    }
    const sentToday = logs.filter((l) => l.sentDateAd === today && l.status === 'sent').length;
    return {
      all: overdueList.length,
      eligible,
      missingPhone,
      cooldown,
      totalDue,
      sentToday,
    };
  }, [overdueList, logs, today]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overdueList.filter((item) => {
      if (filter === 'eligible' && !item.isEligibleNow) return false;
      if (filter === 'missing_phone' && item.hasValidPhone) return false;
      if (filter === 'cooldown' && !item.inCooldown) return false;
      if (!q) return true;
      return (
        item.customer.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.oldestInvoiceNo.toLowerCase().includes(q)
      );
    });
  }, [overdueList, filter, search]);

  // If no customers are eligible right now on initial open, show all due automatically
  useEffect(() => {
    if (filter === 'eligible' && counts.eligible === 0 && counts.all > 0) {
      setFilter('all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedItems = useMemo(
    () => overdueList.filter((it) => selectedIds[it.customer.id] && it.hasValidPhone),
    [overdueList, selectedIds]
  );

  const buildMsg = (item: OverdueCustomerItem, overrideSettings?: SmsReminderSettings) => {
    const cfg = overrideSettings || settings;
    return buildKhataSmsMessage({
      shopName,
      customerName: item.customer.name,
      amountDue: item.balanceDue,
      daysOverdue: item.daysOverdue,
      oldestDueDateAd: item.oldestDueDateAd,
      language: cfg.language,
      paymentNote: cfg.paymentNote,
    });
  };

  const handleToggleAllVisible = (checked: boolean) => {
    const next = { ...selectedIds };
    for (const item of filteredList) {
      if (item.hasValidPhone) {
        if (checked) next[item.customer.id] = true;
        else delete next[item.customer.id];
      }
    }
    setSelectedIds(next);
  };

  const handleCopyMsg = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify(t('SMS सन्देश कपी भयो।', 'SMS message copied.'));
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onNotify(t('कपी गर्न सकिएन।', 'Could not copy message.'));
    }
  };

  const handleMarkManual = async (item: OverdueCustomerItem, channel: 'manual_sms' | 'whatsapp') => {
    const text = buildMsg(item);
    await onRecordLogs([
      {
        customerId: item.customer.id,
        customerName: item.customer.name,
        phone: item.phone,
        amountDue: item.balanceDue,
        daysOverdue: item.daysOverdue,
        sentDateAd: today,
        provider: channel,
        status: 'manual',
        providerRef: '',
        error: '',
        messagePreview: text,
      },
    ]);
    onNotify(
      t(
        `${item.customer.name} को रिमाइन्डर इतिहासमा रेकर्ड भयो।`,
        `Logged manual reminder for ${item.customer.name}.`
      )
    );
  };

  const handleSendItems = async (items: OverdueCustomerItem[], singleId?: string) => {
    const valid = items.filter((it) => it.hasValidPhone).slice(0, 25);
    if (valid.length === 0) {
      onNotify(
        t('मान्य फोन नम्बर भएका ग्राहक छान्नुहोस्।', 'Select customers with a valid mobile number.')
      );
      return;
    }

    if (singleId) setSendingSingleId(singleId);
    else setSending(true);
    setConfirmBatch(false);
    setBatchSummary(null);

    try {
      const payloadRecipients = valid.map((it) => ({
        customerId: it.customer.id,
        customerName: it.customer.name,
        phone: it.phone,
        message: buildMsg(it),
        amountDue: it.balanceDue,
      }));

      const res = await dispatchSmsReminders({
        provider: settings.provider,
        recipients: payloadRecipients,
      });

      const logEntries: CreateSmsLogInput[] = valid.map((it, idx) => {
        const result = res.results[idx];
        return {
          customerId: it.customer.id,
          customerName: it.customer.name,
          phone: result?.phone || it.phone,
          amountDue: it.balanceDue,
          daysOverdue: it.daysOverdue,
          sentDateAd: today,
          provider: result?.provider || 'none',
          status: result?.status || 'failed',
          providerRef: result?.providerRef || '',
          error: result?.error || '',
          messagePreview: payloadRecipients[idx].message,
        };
      });

      await onRecordLogs(logEntries);

      if (!res.configured) {
        const msg =
          res.results[0]?.error ||
          t(
            'SparrowSMS वा Twilio सर्भर Secrets मा सेट गरिएको छैन।',
            'Configure SparrowSMS or Twilio in server Secrets to dispatch live SMS.'
          );
        setBatchSummary({
          sent: 0,
          failed: 0,
          unconfigured: res.unconfiguredCount,
          message: msg,
        });
        onNotify(t('SMS गेटवे कन्फिगर गरिएको छैन — इतिहासमा रेकर्ड भयो।', 'SMS gateway not configured — logged in history.'));
      } else {
        setBatchSummary({
          sent: res.sentCount,
          failed: res.failedCount,
          unconfigured: 0,
          message:
            res.sentCount > 0
              ? t(
                  `${res.sentCount} SMS पठाइयो (${providerLabel(res.provider)})${
                    res.failedCount > 0 ? ` · ${res.failedCount} असफल` : ''
                  }।`,
                  `Sent ${res.sentCount} SMS via ${providerLabel(res.provider)}${
                    res.failedCount > 0 ? ` · ${res.failedCount} failed` : ''
                  }.`
                )
              : t(
                  `SMS पठाउन सकिएन (${res.failedCount} असफल)। विवरण SMS इतिहासमा हेर्नुहोस्।`,
                  `Failed to send (${res.failedCount} failed). Check Delivery Log for details.`
                ),
        });
        if (!singleId) setSelectedIds({});
        onNotify(
          res.sentCount > 0
            ? t(`${res.sentCount} SMS पठाइयो।`, `${res.sentCount} SMS sent.`)
            : t('SMS पठाउन असफल भयो।', 'SMS delivery failed.')
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMS dispatch error.';
      setBatchSummary({ sent: 0, failed: valid.length, unconfigured: 0, message: msg });
      onNotify(msg);
    } finally {
      setSending(false);
      setSendingSingleId(null);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await onSaveSettings(draftSettings);
      onNotify(t('स्वचालित SMS नियम सेभ भयो।', 'Automated SMS trigger rules saved.'));
    } finally {
      setSavingRules(false);
    }
  };

  const sampleMessage = useMemo(
    () =>
      buildKhataSmsMessage({
        shopName,
        customerName: overdueList[0]?.customer.name || 'Sita Sharma',
        amountDue: overdueList[0]?.balanceDue || 2450,
        daysOverdue: overdueList[0]?.daysOverdue || 14,
        oldestDueDateAd: overdueList[0]?.oldestDueDateAd || today,
        language: draftSettings.language,
        paymentNote: draftSettings.paymentNote,
      }),
    [shopName, overdueList, today, draftSettings.language, draftSettings.paymentNote]
  );

  const sampleStats = estimateSmsSegments(sampleMessage);
  const anyGatewayReady = Boolean(gateway?.sparrowConfigured || gateway?.twilioConfigured);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-2.5 sm:p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#e8f4ed] text-[#107c41] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <MessageSquareText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                {t(
                  'स्वचालित SMS भुक्तानी रिमाइन्डर (SparrowSMS / Twilio)',
                  'Automated SMS Payment Reminders (SparrowSMS / Twilio)'
                )}
              </h2>
              <p className="text-[11px] text-slate-500">
                {counts.all} {t('उधारो ग्राहक', 'overdue customers')} ·{' '}
                <span className={counts.eligible > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'}>
                  {counts.eligible} {t('SMS पठाउन तयार', 'ready to trigger')}
                </span>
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

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-xs">
            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors ${
                tab === 'queue'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Send className="w-3.5 h-3.5 text-[#107c41]" />
              <span>
                {t('बक्यौता र SMS', 'Overdue Khata')} ({counts.all})
              </span>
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
              <span>{t('अटो नियम', 'Auto Triggers')}</span>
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
              <span>
                {t('SMS इतिहास', 'Delivery Log')} ({logs.length})
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                gateway?.sparrowConfigured ? 'text-emerald-700' : 'text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gateway?.sparrowConfigured ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              />
              SparrowSMS
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                gateway?.twilioConfigured ? 'text-emerald-700' : 'text-slate-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gateway?.twilioConfigured ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              />
              Twilio
            </span>
            <button
              type="button"
              onClick={loadGateway}
              disabled={checkingGateway}
              title={t('गेटवे स्थिति जाँच गर्नुहोस्', 'Refresh gateway status')}
              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingGateway ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50 space-y-4">
          {tab === 'queue' && (
            <>
              {/* Server gateway status notice */}
              {gateway && !anyGatewayReady && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {t(
                          'लाइभ SMS पठाउन सर्भर Secrets सेट गर्नुहोस्',
                          'Add SMS gateway credentials in server Secrets to send live SMS'
                        )}
                      </div>
                      <p className="text-[11px] text-amber-800">
                        {t(
                          'SparrowSMS: SPARROW_SMS_TOKEN, SPARROW_SMS_FROM · Twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER। तबसम्म तलको Manual SMS / कपी विकल्प प्रयोग गर्न सकिन्छ।',
                          'SparrowSMS: SPARROW_SMS_TOKEN, SPARROW_SMS_FROM · Twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER. Keys stay safely on the server; manual SMS links remain available anytime.'
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">
                    {t('कुल उधारो ग्राहक', 'Overdue Customers')}
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                    {counts.all}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">
                    {t('जम्मा उठाउनुपर्ने रकम', 'Total Overdue Balance')}
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-amber-800 mt-0.5">
                    {formatMoney(counts.totalDue, currency)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">
                    {t('आज SMS पठाउन तयार', 'Eligible Now')}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono tabular-nums text-lg font-bold text-[#107c41]">
                      {counts.eligible}
                    </span>
                    {counts.eligible > 0 && (
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    )}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">
                    {t('आज पठाइएको SMS', 'Sent Today')}
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                    {counts.sentToday}
                  </div>
                </div>
              </div>

              {batchSummary && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                    batchSummary.sent > 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : batchSummary.unconfigured > 0
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <span className="font-medium">{batchSummary.message}</span>
                  <button
                    type="button"
                    onClick={() => setBatchSummary(null)}
                    className="p-0.5 hover:opacity-70"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Filters & Batch Send Toolbar */}
              <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t('ग्राहक वा फोन खोज्नुहोस्...', 'Search customer or phone...')}
                      className="pl-8 pr-3 py-1.5 w-48 sm:w-56 text-xs border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                    />
                  </div>
                  <div className="inline-flex border border-slate-200 rounded-md overflow-hidden text-[11px]">
                    {(
                      [
                        ['eligible', `${t('तयार', 'Ready')} (${counts.eligible})`],
                        ['all', `${t('सबै', 'All')} (${counts.all})`],
                        ['cooldown', `${t('कुलडाउन', 'Cooldown')} (${counts.cooldown})`],
                        ['missing_phone', `${t('फोन छैन', 'No Phone')} (${counts.missingPhone})`],
                      ] as [QueueFilter, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFilter(id)}
                        className={`px-2.5 py-1.5 font-medium transition-colors border-r last:border-r-0 border-slate-200 ${
                          filter === id
                            ? 'bg-[#107c41] text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {confirmBatch ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-amber-800">
                        {t(
                          `${Math.min(25, selectedItems.length)} SMS पठाउने?`,
                          `Send ${Math.min(25, selectedItems.length)} SMS now?`
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSendItems(selectedItems)}
                        disabled={sending}
                        className="px-2.5 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] rounded-md"
                      >
                        {t('हो, पठाउनुहोस्', 'Confirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBatch(false)}
                        className="px-2 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded-md"
                      >
                        {t('रद्द', 'Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={sending || selectedItems.length === 0}
                      onClick={() => setConfirmBatch(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded-md"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {sending
                          ? t('पठाउँदै...', 'Sending...')
                          : t(
                              `छानिएका SMS पठाउनुहोस् (${selectedItems.length})`,
                              `Send Selected (${selectedItems.length})`
                            )}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Overdue Customers Table */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full min-w-[760px] text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="w-9 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          className="accent-[#107c41]"
                          checked={
                            filteredList.some((i) => i.hasValidPhone) &&
                            filteredList
                              .filter((i) => i.hasValidPhone)
                              .every((i) => selectedIds[i.customer.id])
                          }
                          onChange={(e) => handleToggleAllVisible(e.target.checked)}
                          aria-label={t('सबै छान्नुहोस्', 'Select all visible')}
                        />
                      </th>
                      <th className="px-3 py-2.5 text-left font-semibold">
                        {t('ग्राहक', 'Customer')}
                      </th>
                      <th className="px-3 py-2.5 text-left font-semibold">
                        {t('मोबाइल नं.', 'Phone')}
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        {t('बाँकी उधारो', 'Balance Due')}
                      </th>
                      <th className="px-3 py-2.5 text-left font-semibold">
                        {t('पुरानो बिल (BS / AD)', 'Oldest Bill')}
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold">
                        {t('म्याद नाघेको', 'Overdue')}
                      </th>
                      <th className="px-3 py-2.5 text-left font-semibold">
                        {t('अन्तिम SMS', 'Last Sent')}
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        {t('कार्य', 'Actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredList.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                          {counts.all === 0
                            ? t(
                                'कुनै ग्राहकको उधारो बाँकी छैन।',
                                'No customers currently have an overdue khata balance.'
                              )
                            : t(
                                'यो फिल्टरमा मिल्ने ग्राहक भेटिएनन्।',
                                'No customers match the selected filter.'
                              )}
                        </td>
                      </tr>
                    ) : (
                      filteredList.map((item) => {
                        const msg = buildMsg(item);
                        const seg = estimateSmsSegments(msg);
                        const isPreview = previewId === item.customer.id;
                        const smsHref = item.phone
                          ? `sms:${item.phone.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(msg)}`
                          : '';
                        return (
                          <tr key={item.customer.id} className="hover:bg-slate-50/80 align-top">
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                className="accent-[#107c41] mt-0.5"
                                disabled={!item.hasValidPhone}
                                checked={Boolean(selectedIds[item.customer.id])}
                                onChange={(e) => {
                                  setSelectedIds((prev) => {
                                    const next = { ...prev };
                                    if (e.target.checked) next[item.customer.id] = true;
                                    else delete next[item.customer.id];
                                    return next;
                                  });
                                }}
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-900">
                                {item.customer.name}
                              </div>
                              {item.oldestInvoiceNo && (
                                <div className="font-mono text-[10.5px] text-slate-400">
                                  {item.oldestInvoiceNo}
                                </div>
                              )}
                              {isPreview && (
                                <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md max-w-md">
                                  <div className="text-[11px] text-slate-800 whitespace-pre-wrap leading-relaxed">
                                    {msg}
                                  </div>
                                  <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-500">
                                    <span className="font-mono">
                                      {seg.chars} chars · {seg.segments} SMS (
                                      {seg.isUnicode ? 'Unicode' : 'GSM-7'})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyMsg(item.customer.id, msg)}
                                      className="inline-flex items-center gap-1 text-[#107c41] font-medium hover:underline"
                                    >
                                      {copiedId === item.customer.id ? (
                                        <Check className="w-3 h-3" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                      {copiedId === item.customer.id
                                        ? t('कपी भयो', 'Copied')
                                        : t('कपी', 'Copy')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {item.hasValidPhone ? (
                                <span className="font-mono text-slate-700">{item.phone}</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-red-600 font-medium">
                                  <PhoneOff className="w-3 h-3" />
                                  {item.phone || t('नम्बर छैन', 'Missing')}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-amber-800 whitespace-nowrap">
                              {formatMoney(item.balanceDue, currency)}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="text-slate-800 font-medium">
                                {formatBsCompactNe(item.oldestDueDateAd)}
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-400">
                                {item.oldestDueDateAd}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 font-mono font-semibold text-[11px] ${
                                  item.urgency === 'critical'
                                    ? 'text-red-700'
                                    : item.urgency === 'overdue'
                                      ? 'text-amber-700'
                                      : 'text-slate-500'
                                }`}
                              >
                                {item.urgency === 'critical' && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
                                )}
                                {item.daysOverdue} {t('दिन', 'd')}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {item.lastSentLog ? (
                                <div>
                                  <div className="text-[11px] font-medium text-slate-700 flex items-center gap-1">
                                    {item.inCooldown && (
                                      <Clock className="w-3 h-3 text-slate-400" />
                                    )}
                                    <span>
                                      {item.daysSinceLastSent === 0
                                        ? t('आज', 'Today')
                                        : `${item.daysSinceLastSent} ${t('दिन अघि', 'd ago')}`}
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] text-slate-400">
                                    {providerLabel(item.lastSentLog.provider)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  {t('पठाइएको छैन', 'Never')}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewId(isPreview ? null : item.customer.id)
                                  }
                                  title={t('सन्देश प्रिभ्यू', 'Preview SMS')}
                                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {item.hasValidPhone && (
                                  <>
                                    <a
                                      href={smsHref}
                                      onClick={() => handleMarkManual(item, 'manual_sms')}
                                      title={t('डिभाइस SMS एपबाट पठाउनुहोस्', 'Open device SMS app')}
                                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded"
                                    >
                                      sms:
                                    </a>
                                    <button
                                      type="button"
                                      disabled={sendingSingleId === item.customer.id || sending}
                                      onClick={() => handleSendItems([item], item.customer.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-50 rounded"
                                    >
                                      <Send className="w-3 h-3" />
                                      {sendingSingleId === item.customer.id
                                        ? '...'
                                        : t('पठाउनुहोस्', 'Send')}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'rules' && (
            <form
              onSubmit={handleSaveRules}
              className="max-w-2xl bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t(
                      'स्वचालित उधारो SMS ट्रिगर चालु गर्नुहोस्',
                      'Enable automated overdue khata SMS triggers'
                    )}
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    {t(
                      'नियम मिल्ने बित्तिकै ग्राहक पाना र ड्यासबोर्डमा SMS पठाउन तयार ग्राहकहरूको संकेत देखाउँछ।',
                      'Highlights eligible overdue customers across Dashboard and Customers sheet based on these thresholds.'
                    )}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftSettings.enabled}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, enabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#107c41] mt-1 shrink-0"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('SMS गेटवे प्रदायक', 'SMS Gateway Provider')}
                  </label>
                  <select
                    value={draftSettings.provider}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        provider: e.target.value as SmsProviderPref,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  >
                    <option value="auto">
                      {t('स्वचालित (SparrowSMS → Twilio)', 'Auto (SparrowSMS → Twilio)')}
                    </option>
                    <option value="sparrow">SparrowSMS (Nepal)</option>
                    <option value="twilio">Twilio (Global)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('सन्देश भाषा', 'Message Language')}
                  </label>
                  <select
                    value={draftSettings.language}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        language: e.target.value as SmsMessageLang,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  >
                    <option value="roman_ne">
                      {t('रोमन नेपाली (१ SMS किफायती)', 'Roman Nepali (1 SMS GSM-7)')}
                    </option>
                    <option value="ne">
                      {t('नेपाली देवनागरी (Unicode)', 'Nepali Devanagari (Unicode)')}
                    </option>
                    <option value="en">English</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('कति दिन नाघेपछि ट्रिगर गर्ने?', 'Overdue Threshold (Days)')}
                  </label>
                  <select
                    value={draftSettings.overdueThresholdDays}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        overdueThresholdDays: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  >
                    <option value={0}>{t('० दिन (सबै उधारो)', '0 days (All balances due)')}</option>
                    <option value={7}>{t('७ दिन पछि', 'After 7 days')}</option>
                    <option value={15}>{t('१५ दिन पछि', 'After 15 days')}</option>
                    <option value={30}>{t('३० दिन पछि', 'After 30 days')}</option>
                    <option value={45}>{t('४५ दिन पछि', 'After 45 days')}</option>
                    <option value={60}>{t('६० दिन पछि', 'After 60 days')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('पुनः SMS पठाउने अन्तराल (कुलडाउन)', 'Reminder Cooldown (Days)')}
                  </label>
                  <select
                    value={draftSettings.cooldownDays}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        cooldownDays: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  >
                    <option value={1}>{t('हरेक १ दिनमा', 'Every 1 day')}</option>
                    <option value={3}>{t('हरेक ३ दिनमा', 'Every 3 days')}</option>
                    <option value={7}>{t('हरेक ७ दिनमा (सिफारिस)', 'Every 7 days (Recommended)')}</option>
                    <option value={14}>{t('हरेक १४ दिनमा', 'Every 14 days')}</option>
                    <option value={30}>{t('हरेक ३० दिनमा', 'Every 30 days')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('न्यूनतम उधारो रकम (NRS)', 'Minimum Balance Due (NRS)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    step={50}
                    value={draftSettings.minBalanceDue}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        minBalanceDue: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {t('भुक्तानी जानकारी (ऐच्छिक)', 'Payment Note (Optional)')}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={draftSettings.paymentNote}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, paymentNote: e.target.value })
                    }
                    placeholder="eSewa 98XXXXXXXX / Fonepay"
                    className="w-full px-3 py-2 border border-slate-200 rounded-md focus:border-[#107c41] outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={draftSettings.autoPromptOnOpen}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, autoPromptOnOpen: e.target.checked })
                  }
                  className="accent-[#107c41]"
                />
                <span>
                  {t(
                    'एप खोल्दा SMS पठाउन तयार ग्राहक भएमा सूचना देखाउनुहोस्',
                    'Show a notification when app opens if overdue SMS triggers are ready'
                  )}
                </span>
              </label>

              {/* Live Preview */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">
                    {t('SMS सन्देश नमूना प्रिभ्यू', 'Live SMS Preview')}
                  </span>
                  <span className="font-mono text-slate-500">
                    {sampleStats.chars} chars · {sampleStats.segments} SMS (
                    {sampleStats.isUnicode ? 'Unicode' : 'GSM-7'})
                  </span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {sampleMessage}
                </p>
              </div>

              {/* Security note */}
              <div className="flex items-start gap-2 p-3 bg-emerald-50/60 border border-emerald-200/70 rounded-lg text-[11px] text-emerald-900">
                <ShieldCheck className="w-4 h-4 text-[#107c41] shrink-0 mt-0.5" />
                <span>
                  {t(
                    'SparrowSMS र Twilio टोकनहरू सर्भरको Secrets मा मात्र सुरक्षित राखिन्छन् र ब्राउजरमा कहिल्यै पठाइँदैनन्।',
                    'SparrowSMS and Twilio credentials stay exclusively on the server in environment Secrets and are never exposed to the browser.'
                  )}
                </span>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingRules}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md"
                >
                  {savingRules ? t('सेभ हुँदै...', 'Saving...') : t('नियम सेभ गर्नुहोस्', 'Save Trigger Rules')}
                </button>
              </div>
            </form>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 font-medium">
                  {t('SMS वितरण इतिहास', 'SMS Delivery Log')} ({logs.length})
                </span>
                {logs.length > 0 && (
                  confirmClearLogs ? (
                    <div className="flex items-center gap-2">
                      <span className="text-red-700 font-medium">
                        {t('सबै इतिहास मेटाउने?', 'Clear all delivery logs?')}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await onClearLogs();
                          setConfirmClearLogs(false);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                      >
                        {t('हो, मेटाउनुहोस्', 'Clear')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearLogs(false)}
                        className="px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-200 rounded"
                      >
                        {t('रद्द', 'Cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearLogs(true)}
                      className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('इतिहास सफा गर्नुहोस्', 'Clear History')}
                    </button>
                  )
                )}
              </div>

              {logs.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
                  {t(
                    'अहिलेसम्म कुनै SMS भुक्तानी रिमाइन्डर पठाइएको छैन।',
                    'No SMS payment reminders have been logged yet.'
                  )}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full min-w-[720px] text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold">
                          {t('मिति (BS / AD)', 'Date')}
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          {t('ग्राहक', 'Customer')}
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          {t('गेटवे', 'Provider')}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          {t('बाँकी रकम', 'Due')}
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          {t('स्थिति', 'Status')}
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          {t('सन्देश', 'Message')}
                        </th>
                        <th className="w-10 px-2 py-2" />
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
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{entry.customerName}</div>
                            <div className="font-mono text-[10.5px] text-slate-400">
                              {entry.phone || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                            {providerLabel(entry.provider)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(entry.amountDue, currency)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {entry.status === 'sent' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {t('पठाइयो', 'Sent')}
                              </span>
                            ) : entry.status === 'manual' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                                <Check className="w-3.5 h-3.5" />
                                {t('म्यानुअल', 'Manual')}
                              </span>
                            ) : entry.status === 'unconfigured' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {t('सेटअप बाँकी', 'Setup Needed')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                                <XCircle className="w-3.5 h-3.5" />
                                {t('असफल', 'Failed')}
                              </span>
                            )}
                            {entry.error && (
                              <div className="text-[10.5px] text-red-600 max-w-[180px] truncate" title={entry.error}>
                                {entry.error}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600 max-w-[240px] truncate" title={entry.messagePreview}>
                            {entry.messagePreview}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteLog(entry.id)}
                              title={t('हटाउनुहोस्', 'Delete log')}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
